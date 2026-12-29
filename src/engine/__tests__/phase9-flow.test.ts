import { describe, expect, it } from 'vitest';
import { finishingOrder } from '../qualifier';
import { LeagueState } from '../../types';
import { withSeed } from '../../utils/seededRandom';
import { computeRegularAwards } from '../awards';
import { userSeries } from '../elimination';
import { getWorldsFinal, simRemainingWorlds } from '../international';
import { advancePhase, createNewLeague, simNextDay, simToPhaseEnd } from '../league';
import { acceptJob, writeReport } from '../owner';
import { recapNews } from '../../components/home/Recap';
import { clubGoals, goalsLine } from '../goals';
import { homeQuestions, pendingQuestions } from '../pendingQuestions';
import { canSkipToFinal, simToFinal, simToMyMatch, waitingForMatch } from '../skips';
import { getSeasonGuide, getStage, landsOnHome, Stage, STAGES, userStillIn } from '../stages';
import { hydrateLeague } from '../storage';

const league = (seed = 1) => withSeed(seed, () => createNewLeague());
const order = (stage: Stage) => STAGES.findIndex((s) => s.id === stage);

function playUntil(state: LeagueState, done: (s: LeagueState) => boolean): LeagueState {
  let s = state;
  for (let i = 0; i < 200 && !done(s); i++) s = simNextDay(s);
  expect(done(s)).toBe(true);
  return s;
}

/** A league at the point where the owner has just sacked the manager, in the preseason. */
function sacked(seed: number): LeagueState {
  return withSeed(seed, () => {
    let s = playUntil(createNewLeague(), (x) => x.phase === 'FREE_AGENCY');
    s.owner!.security = 0;
    s.owner!.meeting!.expectedRank = 1;
    s.owner!.meeting!.imperativeMet = false;
    const hist = s.teams[s.userTid].history;
    if (hist.length > 0) {
      hist[hist.length - 1] = {
        ...hist[hist.length - 1],
        wins: 0,
        losses: 30,
        playoffResult: 'Missed Playoffs',
      };
    } else {
      hist.push({
        season: s.season,
        wins: 0,
        losses: 30,
        playoffResult: 'Missed Playoffs',
        teamOvr: 30,
        payroll: 0,
        rosterPids: [],
      });
    }
    s.settings.disableFiring = false;
    s = advancePhase(s);
    expect(s.phase).toBe('PRESEASON');
    return s;
  });
}

describe('Season stages', () => {
  it('only moves forwards through a whole season, visiting every stage', () => {
    withSeed(3, () => {
      let s = createNewLeague();
      const season = s.season;
      const seen: Stage[] = [getStage(s)];
      for (let i = 0; i < 200 && !(s.season > season && s.phase === 'PRESEASON'); i++) {
        const prev = s;
        s = simNextDay(s);
        const stage = getStage(s);
        // Only the first eight get a roster window
        if (stage === 'playoff_awards') s = { ...s, userTid: finishingOrder(s)[1] };
        const last = seen[seen.length - 1];
        if (stage === last) continue;
        if (s.season === season) expect(order(stage)).toBeGreaterThan(order(last));
        expect(landsOnHome(prev, s)).toBe(!['season', 'playoffs', 'worlds'].includes(stage));
        seen.push(stage);
      }
      expect(seen.slice(0, -1)).toEqual([
        'opening', 'season', 'season_awards', 'playoffs', 'playoff_awards', 'window', 'qualifier', 'worlds_draw', 'worlds', 'resign', 'market',
      ]);
      expect(['setup', 'fired']).toContain(seen[seen.length - 1]);
    });
  }, 60_000);

  it('gives every phase of an old save a stage', () => {
    const base = league();
    for (const phase of ['PRESEASON', 'REGULAR_SEASON', 'PLAYOFFS', 'WORLDS_PREP', 'WORLDS', 'RESIGNING', 'FREE_AGENCY'] as const) {
      const old = structuredClone(base);
      delete old.owner;
      delete old.seasonPreviews;
      old.phase = phase;
      const loaded = hydrateLeague(old);
      expect(getStage(loaded)).toBeDefined();
      expect(getSeasonGuide(loaded).filter((g) => g.status === 'now')).toHaveLength(1);
    }
  });
});

describe('Being sacked', () => {
  it('leaves the offers open and honours the choice, with a new owner and new quests', () => {
    const s = sacked(5);
    expect(getStage(s)).toBe('fired');
    expect(s.owner!.jobOffers).toHaveLength(3);
    const old = s.userTid;
    const { tid } = s.owner!.jobOffers![2];
    const moved = acceptJob(s, tid);
    expect(moved.userTid).toBe(tid);
    expect(getStage(moved)).toBe('setup');
    expect(moved.owner!.meeting!.season).toBe(moved.season);
    const open = moved.quests!.filter((q) => !q.completed);
    expect(open.length).toBeGreaterThan(0);
    for (const q of open) {
      expect(q.seasonCreated).toBe(moved.season);
      expect(q.targetTid).not.toBe(tid);
    }
    const youth = open.find((q) => q.type === 'youth_breakthrough');
    if (youth) expect(moved.players.find((p) => p.pid === youth.targetPid)!.tid).toBe(tid);
    expect(Object.keys(moved.rivalryTracker!.teamLossesTo)).toHaveLength(0);
    expect(old).not.toBe(tid);
  }, 60_000);

  it('takes the first offer only when the season is started without choosing', () => {
    const s = sacked(5);
    const first = s.owner!.jobOffers![0].tid;
    const next = advancePhase(s);
    expect(next.userTid).toBe(first);
    expect(next.phase).toBe('REGULAR_SEASON');
    expect(next.owner!.jobOffers).toBeUndefined();
    expect(next.owner!.meeting!.season).toBe(next.season);
  }, 60_000);

  it('does not take a job while the report is being written', () => {
    const s = league();
    s.owner!.security = 5;
    s.owner!.meeting!.imperativeMet = false;
    s.owner!.meeting!.expectedRank = 1;
    s.teams[s.userTid].history.push({
      season: s.season, wins: 0, losses: 22, playoffResult: 'Missed Playoffs', teamOvr: 30, payroll: 0, rosterPids: [],
    });
    writeReport(s);
    expect(s.owner!.jobOffers).toHaveLength(3);
  });
});

describe('Regular season awards', () => {
  it('are fixed when the season ends and used by the final awards', () => {
    withSeed(7, () => {
      let s = playUntil(createNewLeague(), (x) => x.phase === 'PLAYOFFS');
      const frozen = s.regularAwards!;
      expect(frozen.season).toBe(s.season);
      expect(frozen.mvp).toBeDefined();
      expect(s.awards).toHaveLength(0);
      // Playoff form must not reach the vote
      s.players.forEach((p, i) => (p.recentImpact = [i % 3 === 0 ? 400 : 1]));
      s = simToPhaseEnd(s);
      const final = s.awards[s.awards.length - 1];
      expect(final.mvp).toEqual(frozen.mvp);
      expect(final.mvpBallots).toEqual(frozen.mvpBallots);
      expect(final.allLeagueFirst).toEqual(frozen.allLeagueFirst);
      for (const pid of frozen.snubbed) expect(s.players.find((p) => p.pid === pid)!.snubbedSeason).toBe(s.season);
    });
  }, 60_000);

  it('are worked out at the end for a save that has none', () => {
    withSeed(8, () => {
      let s = playUntil(createNewLeague(), (x) => x.phase === 'PLAYOFFS');
      const expected = computeRegularAwards(s).allLeagueFirst.map((r) => r.pid);
      delete s.regularAwards;
      s = simToPhaseEnd(s);
      expect(s.awards[s.awards.length - 1].allLeagueFirst.map((r) => r.pid)).toEqual(expected);
    });
  }, 60_000);
});

describe('Skipping ahead', () => {
  const finalOf = (s: LeagueState) => s.playoffs.find((x) => x.round === 2)!;

  it('stops with the final set and unplayed, in the playoffs and at Worlds', () => {
    withSeed(11, () => {
      let s = playUntil(createNewLeague(), (x) => x.phase === 'PLAYOFFS');
      expect(canSkipToFinal(s)).toBe(true);
      s = simToFinal(s);
      expect(s.phase).toBe('PLAYOFFS');
      expect(finalOf(s).highSeedTid).toBeGreaterThanOrEqual(0);
      expect(finalOf(s).lowSeedTid).toBeGreaterThanOrEqual(0);
      expect(finalOf(s).gids).toHaveLength(0);
      expect(canSkipToFinal(s)).toBe(false);
      s = playUntil(s, (x) => x.phase === 'WORLDS_QUALIFIER');
      // A club with no part in the qualifier can go straight to the draw
      const out = { ...s, userTid: s.teams.find((t) => !s.qualifier!.places.includes(t.tid))!.tid };
      expect(canSkipToFinal(out)).toBe(true);
      const draw = simToFinal(out);
      expect(draw.phase).toBe('WORLDS');
      expect(draw.worlds!.games).toHaveLength(0);
      s = playUntil(s, (x) => x.phase === 'WORLDS');
      s = simToFinal(s);
      expect(s.phase).toBe('WORLDS');
      const final = getWorldsFinal(s.worlds!)!;
      expect(final.blueId && final.redId).toBeTruthy();
      expect(final.gids).toHaveLength(0);
    });
  }, 60_000);

  it('stops when the next series has an opponent', () => {
    withSeed(11, () => {
      const start = playUntil(createNewLeague(), (x) => x.phase === 'PLAYOFFS');
      // The top seed waits for the quarterfinals
      const s = { ...start, userTid: start.playoffs.find((x) => x.highSeed === 1)!.highSeedTid };
      expect(userStillIn(s)).toBe(true);
      expect(waitingForMatch(s)).toBe(true);
      const next = simToMyMatch(s);
      expect(userSeries(next)).toBeDefined();
      expect(userSeries(next)!.started).toBe(false);
    });
  }, 60_000);

  it('knows a club that is out', () => {
    withSeed(11, () => {
      let s = playUntil(createNewLeague(), (x) => x.phase === 'PLAYOFFS');
      const seeded = s.playoffs.flatMap((x) => [x.highSeedTid, x.lowSeedTid]);
      const missed = s.teams.find((t) => !seeded.includes(t.tid))!.tid;
      expect(userStillIn({ ...s, userTid: missed })).toBe(false);
      s = simRemainingWorlds(playUntil(s, (x) => x.phase === 'WORLDS'));
      expect(getStage(s)).toBe('resign');
    });
  }, 60_000);
});

describe('Questions waiting', () => {
  it('counts what closes at the first match, and nothing once it is answered or past', () => {
    const s = league(2);
    const ids = () => pendingQuestions(s).map((q) => q.id);
    expect(ids()).toEqual(expect.arrayContaining(['aim', 'staff']));
    s.owner!.meeting!.aim = 'compete';
    s.teams[s.userTid].choices = { season: s.season, staff: 'now' };
    expect(ids()).not.toContain('aim');
    expect(ids()).not.toContain('staff');
  });

  it('puts the season’s big choices first, then what lapses at the next match day, and never blocks playing', () => {
    const s = league(2);
    s.tradeOffers = [{ id: 'o', fromTid: 1, season: s.season, day: 0, gives: [], wants: [] } as never];
    // All three close at the first match
    expect(pendingQuestions(s).slice(0, 3).map((q) => q.id)).toEqual(['aim', 'staff', 'trade']);
    const next = withSeed(2, () => simNextDay(s));
    expect(next.games.length).toBeGreaterThan(0);
    expect(pendingQuestions(next).map((q) => q.id)).not.toContain('aim');
    next.evening = { result: undefined } as never;
    next.tradeOffers = s.tradeOffers;
    expect(pendingQuestions(next)[0].id).toBe('trade');
  });

  it('asks invitations on Home after what is waiting, without counting them', () => {
    const s = league(2);
    const waiting = pendingQuestions(s).length;
    const p = s.players.find((x) => x.tid === s.userTid)!;
    s.chapterQuestion = { pid: p.pid, chapter: 'prime' } as never;
    expect(pendingQuestions(s)).toHaveLength(waiting);
    expect(homeQuestions(s).at(-1)).toEqual({ id: 'chapter', label: `A new chapter for ${p.ign}` });
    // Not once the player has left
    p.tid = -1;
    expect(homeQuestions(s)).toHaveLength(waiting);
  });

  it('puts your club first in the news', () => {
    const s = league(2);
    const story = (id: string, tids: number[]) => ({ id, season: s.season, day: 1, type: 'league', text: id, tids }) as never;
    const other = s.userTid === 0 ? 1 : 0;
    s.events = [story('ours', [s.userTid]), story('theirs', [other]), story('newest', [other])];
    expect(recapNews(s).map((e) => e.id)).toEqual(['ours', 'newest', 'theirs']);
  });

  it('asks nothing of a spectator', () => {
    const s = league(2);
    s.settings.spectatorMode = true;
    expect(pendingQuestions(s)).toEqual([]);
  });
});

describe('Goals', () => {
  it('lists the must first, then goals, the aim and quests, and sums them up in a line', () => {
    const s = league(2);
    const meeting = s.owner!.meeting!;
    meeting.aim = 'compete';
    s.settings.realBudget = true;
    const goals = clubGoals(s);
    expect(goals.slice(0, 4).map((g) => g.from)).toEqual(['A must', 'Owner', 'Owner', 'Aim']);
    expect(goals.slice(4).every((g) => g.from === 'Quest')).toBe(true);
    // Nothing is on track by luck before a match
    expect(goals.slice(0, 3).every((g) => g.met === undefined)).toBe(true);
    s.teams[s.userTid].wins = 9;
    expect(goalsLine(clubGoals(s))).toMatch(/^The owner’s main goal is (on track|behind)/);
    // Growth comes in the offseason, so it isn't behind during the season
    meeting.imperative = { kind: 'grow', value: 2 };
    expect(clubGoals(s)[0].met).toBeUndefined();
  });
});
