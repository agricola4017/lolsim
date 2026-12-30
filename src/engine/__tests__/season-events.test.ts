import { describe, expect, it } from 'vitest';
import { LeagueState, Player, ROLES } from '../../types';
import { getAcademy } from '../academy';
import { withSeed } from '../../utils/seededRandom';
import { EVENING_DAYS } from '../evenings';
import { TRADE_DAY_LIST } from '../events/days';
import { EventId, subFor } from '../events/common';
import { raceStatus } from '../events/race';
import { rumouredFirst } from '../events/rumours';
import { simRemainingWorlds, simWorldsGame } from '../international';
import {
  advancePhase,
  createNewLeague,
  eventTools,
  getStandings,
  simNextDay,
  simPlayoffGame,
  simToPhaseEnd,
} from '../league';
import {
  afterMatchDay,
  afterSeries,
  answerQuestion,
  beforeMatchDay,
  buildPlan,
  EDGE_CAP,
  ensureEvents,
  eventEdge,
  eventLineup,
  eventsFreeAgencyClose,
  eventsFreeAgencyOpen,
  eventsRegularEnd,
  eventsResigning,
  eventsSeasonStart,
  eventsWorldsStart,
  EVENTS,
  OPTIONAL_QUESTIONS,
  openQuestion,
  QUESTION_DAYS,
} from '../seasonEvents';
import { pendingQuestions } from '../pendingQuestions';
import { TRADE_DAYS } from '../tradeOffers';

const league = (seed = 1) => withSeed(seed, () => createNewLeague());
/** A new league begins at day 0 of its first season, with the preseason events already open. */
const started = league;
const mine = (s: LeagueState, tid = s.userTid) =>
  s.players.filter((p) => p.tid === tid).sort((a, b) => a.rosterSlot - b.rosterSlot);
const byPid = (s: LeagueState, pid: number) => s.players.find((p) => p.pid === pid)!;
const teamOf = (s: LeagueState, tid: number) => s.teams.find((t) => t.tid === tid)!;
const stories = (s: LeagueState, id: EventId) => s.seasonEvents!.stories.filter((x) => x.event === id);
const answer = (s: LeagueState, choice: string) => answerQuestion(s, choice, eventTools);

/** Only these optional questions can be asked, and nothing is waiting. */
function only(s: LeagueState, ...plan: EventId[]) {
  const se = ensureEvents(s);
  Object.assign(se, { plan, asked: 0, queue: [], edges: [], out: [], done: [], stories: [], fired: {}, bounty: [] });
  return se;
}

/** Everything a match that counts would touch. */
const record = (s: LeagueState) =>
  JSON.stringify([
    s.teams.map((t) => [t.wins, t.losses, t.history, t.bonds]),
    s.players.map((p) => [p.stats, p.ratingsHistory, p.ratings, p.recentImpact, p.streak, p.splits, p.champMastery]),
    s.games.length,
    s.nextGid,
    s.rivalryTracker,
  ]);

/** Mark every match of `day` played, won by the side given. */
function playDay(s: LeagueState, day: number, winner: (blue: number, red: number) => number = (b) => b) {
  s.day = day;
  for (const g of s.schedule.filter((x) => x.day === day)) {
    g.played = true;
    const won = winner(g.blueTid, g.redTid);
    const side = (tid: number) => ({ tid, won: won === tid, kills: won === tid ? 10 : 5, players: [] });
    s.games.push({
      gid: s.nextGid++,
      season: s.season,
      day,
      playoffs: false,
      winnerTid: won,
      blue: side(g.blueTid),
      red: side(g.redTid),
    } as never);
    teamOf(s, won).wins++;
    teamOf(s, won === g.blueTid ? g.redTid : g.blueTid).losses++;
  }
}

const toWorlds = (state: LeagueState): LeagueState => {
  let s = state;
  while (s.phase !== 'WORLDS') s = simToPhaseEnd(s);
  return s;
};

/** Play on for a number of seasons, answering every question with the last choice offered. */
function career(state: LeagueState, seasons: number, watch?: (s: LeagueState) => void): LeagueState {
  let s = state;
  const end = s.season + seasons;
  for (let i = 0; i < 2000 && s.season < end; i++) {
    watch?.(s);
    const q = openQuestion(s);
    if (q) s = answer(s, [...q.choices].reverse().find((c) => !c.disabled)!.id);
    else if (s.phase === 'WORLDS') s = simNextDay(s);
    else if (['REGULAR_SEASON', 'PLAYOFFS', 'WORLDS_QUALIFIER'].includes(s.phase)) s = simNextDay(s);
    else s = advancePhase(s);
  }
  expect(s.season).toBe(end);
  return s;
}

describe('Season events: scheduler and limits', () => {
  it('has all 27 events', () => {
    expect(new Set(EVENTS.map((e) => e.id)).size).toBe(27);
  });

  it('keeps question days clear of evenings and trade days', () => {
    expect(TRADE_DAY_LIST).toEqual(TRADE_DAYS);
    expect(QUESTION_DAYS.filter((d) => EVENING_DAYS.includes(d) || TRADE_DAYS.includes(d))).toEqual([]);
  });

  it('never plans a random question two seasons running, and plans from the seed alone', () => {
    for (let season = 1; season < 30; season++) {
      expect(withSeed(1, () => buildPlan(7, season, {}))).toEqual(withSeed(2, () => buildPlan(7, season, {})));
      expect(buildPlan(7, season, { fluWeek: season - 1, showmatch: season - 1 })).not.toContain('fluWeek');
      expect(buildPlan(7, season, { showmatch: season - 1 })).not.toContain('showmatch');
    }
  });

  it('gives the same events however the dice fall elsewhere, so reloading cannot reroll', () => {
    const base = started(3);
    const run = (seed: number) => {
      const s = structuredClone(base);
      delete s.seasonEvents;
      withSeed(seed, () => eventsSeasonStart(s, eventTools));
      return s.seasonEvents;
    };
    expect(run(1)).toEqual(run(2));
  });

  it('asks one at a time and takes the default at the next match', () => {
    const s = started();
    expect(openQuestion(s)?.event).toBe('mediaDay');
    const next = withSeed(4, () => simNextDay(s));
    expect(openQuestion(next)).toBeUndefined();
    expect(next.seasonEvents!.queue).toEqual([]);
  });

  it('opens no optional question on the day the locker room mystery surfaces', () => {
    const s = started();
    only(s, 'academyCup');
    for (const k of s.players.filter((p) => p.tid === -3 && p.academyTid === undefined).slice(0, 2)) k.academyTid = s.userTid;
    s.mystery = { season: s.season, kind: 'leak', culprit: 0, suspects: [], clues: [] };
    s.day = 20;
    afterMatchDay(s, 20, eventTools);
    expect(s.seasonEvents!.queue.filter((q) => q.event === 'academyCup')).toEqual([]);
    expect(stories(s, 'academyCup').length).toBeGreaterThan(0);
  });

  it('ignores an answer that is not on offer', () => {
    const s = started();
    expect(answer(s, 'nonsense')).toBe(s);
  });

  it('caps the edge from events at 2 either way', () => {
    const s = started();
    const se = only(s);
    for (let i = 0; i < 4; i++) se.edges.push({ tid: 0, value: 1, event: 'mediaDay' });
    for (let i = 0; i < 4; i++) se.edges.push({ tid: 1, value: -1.5, event: 'fluWeek' });
    expect(eventEdge(s, 0, 1)).toBe(EDGE_CAP);
    expect(eventEdge(s, 1, 0)).toBe(-EDGE_CAP);
  });

  it('loads a save from before events, mid-season, and plays on', () => {
    let s = withSeed(8, () => {
      let x = createNewLeague();
      for (let i = 0; i < 9; i++) x = simNextDay(x);
      return x;
    });
    delete s.seasonEvents;
    s = JSON.parse(JSON.stringify(s)) as LeagueState;
    s = withSeed(9, () => career(s, 1));
    expect(s.seasonEvents).toBeDefined();
  });

  it('runs many seasons without stalling, within the question budget, firing every event', async () => {
    const seen = new Set<EventId>();
    const perSeason = new Map<string, number>();
    for (const seed of [11, 12]) {
      let league0 = league(seed);
      league0.settings.realBudget = true;
      let last = '';
      for (let year = 0; year < 9; year++) {
        // Let the test worker answer the runner between seasons
        await new Promise((done) => setTimeout(done));
        league0 = withSeed(seed * 100 + year, () => career(league0, 1, (s) => {
          for (const x of s.seasonEvents?.stories ?? []) seen.add(x.event);
          if (s.seasonEvents?.rumours.length) seen.add('rumours');
          const q = openQuestion(s);
          if (!q) return;
          seen.add(q.event);
          const key = `${s.season}:${q.event}`;
          const tally = `${seed}:${s.season}`;
          if (`${seed}:${key}` !== last) perSeason.set(tally, (perSeason.get(tally) ?? 0) + 1);
          last = `${seed}:${key}`;
          expect(s.seasonEvents!.asked).toBeLessThanOrEqual(OPTIONAL_QUESTIONS);
        }));
      }
    }
    // Media Day, the midseason review and the optional four, plus picking an opponent and the flight to Worlds
    expect(Math.max(...perSeason.values())).toBeLessThanOrEqual(OPTIONAL_QUESTIONS + 4);
    const missing = EVENTS.map((e) => e.id).filter((id) => !seen.has(id));
    // These depend on a rare match situation and have their own tests
    expect(missing.filter((id) => !['homecoming', 'streakRuns', 'race', 'tiebreaker', 'recordChase', 'spoilers', 'lateArrival', 'travelPlan'].includes(id))).toEqual([]);
  }, 600000);
});

describe('Season events: preseason', () => {
  it('Media Day: bold talk adds hype and fires up the rival; modest is the default', () => {
    const s = started();
    const hype = teamOf(s, s.userTid).hype;
    const before = s.seasonEvents!.edges.length;
    const bold = answer(s, 'bold');
    expect(teamOf(bold, s.userTid).hype).toBeCloseTo(Math.min(1, hype + 0.01));
    const edge = bold.seasonEvents!.edges[before];
    expect(edge.vs).toBe(s.userTid);
    expect(eventEdge(bold, edge.tid, s.userTid)).toBeGreaterThan(0);
    const quiet = answer(s, 'modest');
    expect(quiet.seasonEvents!.edges.length).toBe(before);
    // AI clubs talk too
    const talked = [1, 2, 3, 4].some((seed) => started(seed).seasonEvents!.edges.some((e) => e.vs !== s.userTid));
    expect(talked).toBe(true);
  });

  it('Kickoff Cup: runs every second year, pays a prize and leaves the season alone', () => {
    const s = started();
    const se = only(s, 'kickoffCup');
    if ((s.season + se.seed) % 2 !== 0) se.seed += 1;
    // A kid on the bench for the user
    const kid = mine(s).find((p) => p.rosterSlot >= 5) ?? s.players.find((p) => p.tid === -1)!;
    Object.assign(kid, { tid: s.userTid, rosterSlot: 6, age: 18 });
    eventsSeasonStart(s, eventTools);
    const q = () => s.seasonEvents!.queue.find((x) => x.event === 'kickoffCup');
    expect(q()?.fallback).toBe('starters');
    s.seasonEvents!.queue = [q()!];
    const before = record(s);
    const cash = s.teams.reduce((n, t) => n + t.cash, 0);
    for (const choice of ['starters', 'kids']) {
      const next = answer(s, choice);
      expect(stories(next, 'kickoffCup').length).toBeGreaterThan(0);
      expect(next.teams.reduce((n, t) => n + t.cash, 0)).toBe(cash + 75);
      expect(record(next)).toBe(before);
    }
    const off = started();
    const other = only(off, 'kickoffCup');
    if ((off.season + other.seed) % 2 === 0) other.seed += 1;
    eventsSeasonStart(off, eventTools);
    expect(stories(off, 'kickoffCup')).toEqual([]);
  });

  it('Late arrival: the new signing misses day 1 unless the user pays', () => {
    const s = started();
    only(s, 'lateArrival');
    const starter = mine(s)[0];
    starter.yearsWithTeam = 0;
    starter.storyline.push({ id: 'x', season: s.season, day: 0, type: 'signing', text: 'Signed.' });
    s.promises = [];
    const sub = s.players.find((p) => p.tid === -1 && p.role === starter.role)!;
    Object.assign(sub, { tid: s.userTid, rosterSlot: 7 });
    eventsSeasonStart(s, eventTools);
    s.seasonEvents!.queue = s.seasonEvents!.queue.filter((q) => q.event === 'lateArrival');
    expect(openQuestion(s)?.fallback).toBe('wait');

    const paid = answer(s, 'pay');
    expect(teamOf(paid, s.userTid).cash).toBe(teamOf(s, s.userTid).cash - 50);
    expect(paid.seasonEvents!.out.filter((a) => a.tid === s.userTid)).toEqual([]);

    const cover = subFor(s, starter)!;
    // Rest days are their own rule, and could sit the cover for the same match
    delete s.restRule;
    const waited = withSeed(2, () => simNextDay(s));
    const game = waited.games.find((g) => g.blue.tid === s.userTid || g.red.tid === s.userTid)!;
    const box = game.blue.tid === s.userTid ? game.blue : game.red;
    expect(box.players.map((p) => p.pid)).toContain(cover.pid);
    expect(box.players.map((p) => p.pid)).not.toContain(starter.pid);
  });
});

describe('Season events: early season', () => {
  it('Rivalry Week: bills the hottest feud and counts it extra', () => {
    const s = started();
    only(s);
    const g = s.schedule.find((x) => x.day === 1)!;
    const [a, b] = [Math.min(g.blueTid, g.redTid), Math.max(g.blueTid, g.redTid)];
    s.rivalryTracker = {
      teamWinsVs: {}, teamLossesTo: {}, playerLossesTo: {},
      teamRivalries: {
        [`${a}-${b}`]: { key: `${a}-${b}`, tidA: a, tidB: b, heat: 50, tier: 'heated', title: '', winsA: 0, winsB: 0, playoffSeriesA: 0, playoffSeriesB: 0 },
      },
    };
    eventsSeasonStart(s, eventTools);
    expect(s.seasonEvents!.billed?.day).toBe(1);
    const hype = teamOf(s, g.blueTid).hype;
    playDay(s, 1);
    afterMatchDay(s, 1, eventTools);
    expect(s.rivalryTracker.teamRivalries![`${a}-${b}`].heat).toBe(58);
    expect(teamOf(s, g.blueTid).hype).toBeGreaterThanOrEqual(Math.min(1, hype + 0.02));
    expect(stories(s, 'rivalryWeek')).toHaveLength(2);
  });

  it('Bounty: a 5 win streak gets a price, and whoever ends it is paid', () => {
    const s = started();
    only(s);
    const hot = 0;
    for (let day = 1; day <= 5; day++) {
      playDay(s, day, (b, r) => (r === hot ? r : b));
      afterMatchDay(s, day, eventTools);
    }
    expect(s.seasonEvents!.bounty).toContain(hot);
    const g = s.schedule.find((x) => x.day === 6 && (x.blueTid === hot || x.redTid === hot))!;
    const hunter = g.blueTid === hot ? g.redTid : g.blueTid;
    const cash = teamOf(s, hunter).cash;
    playDay(s, 6, (b, r) => (r === hot ? b : b === hot ? r : b));
    afterMatchDay(s, 6, eventTools);
    expect(teamOf(s, hunter).cash).toBe(cash + 50);
    expect(s.seasonEvents!.bounty).not.toContain(hot);
  });

  it('Last unbeaten and last winless: a story when the run ends', () => {
    const s = started();
    only(s);
    for (let day = 1; day <= 5; day++) {
      // Team 0 keeps winning and team 1 keeps losing until day 5
      playDay(s, day, (b, r) => {
        const has = (t: number) => b === t || r === t;
        const other = (t: number) => (b === t ? r : b);
        if (day < 5 && has(0)) return 0;
        if (day < 5 && has(1)) return other(1);
        if (has(0)) return other(0);
        if (has(1)) return 1;
        // Everyone else alternates, so nobody else stays perfect
        return day % 2 ? b : r;
      });
    }
    for (const t of s.teams) if (t.tid > 1 && (t.wins === 0 || t.losses === 0)) Object.assign(t, { wins: 2, losses: 3 });
    afterMatchDay(s, 5, eventTools);
    const text = stories(s, 'streakRuns').map((x) => x.text).join(' ');
    expect(text).toContain('last unbeaten');
    expect(text).toContain('without a win');
  });

  it('Homecoming: the old club picks tribute or business; business is the default', () => {
    const s = started();
    only(s, 'homecoming');
    const g = s.schedule.find((x) => x.day === 1 && (x.blueTid === s.userTid || x.redTid === s.userTid))!;
    const visitor = g.blueTid === s.userTid ? g.redTid : g.blueTid;
    const star = mine(s, visitor)[0];
    star.ratings.ovr = 70;
    s.rivalryTracker = { teamWinsVs: {}, teamLossesTo: {}, playerLossesTo: {}, formerTeamMap: { [star.pid]: [s.userTid] } };
    eventsSeasonStart(s, eventTools);
    s.seasonEvents!.queue = s.seasonEvents!.queue.filter((q) => q.event === 'homecoming');
    expect(openQuestion(s)?.fallback).toBe('business');
    const edges = s.seasonEvents!.edges.length;
    expect(answer(s, 'business').seasonEvents!.edges.length).toBe(edges);
    const warm = answer(s, 'tribute');
    expect(eventEdge(warm, visitor, s.userTid)).toBeGreaterThan(0);
    expect(teamOf(warm, s.userTid).hype).toBeGreaterThan(teamOf(s, s.userTid).hype);

    // An AI club that needs the fans pays tribute by itself
    const ai = started();
    only(ai);
    ai.settings.spectatorMode = true;
    teamOf(ai, ai.userTid).hype = 0.2;
    ai.rivalryTracker = structuredClone(s.rivalryTracker);
    byPid(ai, star.pid).ratings.ovr = 70;
    eventsSeasonStart(ai, eventTools);
    expect(ai.seasonEvents!.edges.some((e) => e.event === 'homecoming' && e.tid === visitor)).toBe(true);
  });

  const fluReady = () => {
    const s = started();
    const se = only(s, 'fluWeek');
    s.promises = [];
    for (const starter of mine(s).slice(0, 5)) {
      const sub = s.players.find((p) => p.tid === -1 && p.role === starter.role)!;
      Object.assign(sub, { tid: s.userTid, rosterSlot: 5 + starter.rosterSlot });
    }
    for (let day = 1; day <= 2; day++) playDay(s, day);
    // Due at the first chance
    se.done = [];
    for (const day of [3, 6, 9, 12]) {
      if (openQuestion(s)) break;
      s.day = day;
      afterMatchDay(s, day, eventTools);
      s.seasonEvents!.queue = s.seasonEvents!.queue.filter((q) => q.event === 'fluWeek');
    }
    return s;
  };

  it('Flu week: rest is the default, the lineup stays whole and the ill player gets no game', () => {
    const s = fluReady();
    const q = openQuestion(s)!;
    expect(q.fallback).toBe('rest');
    const ill = byPid(s, q.n.pid);
    const rested = answer(s, 'rest');
    rested.day = rested.schedule.find((g) => !g.played)!.day;
    const five = eventLineup(rested, s.userTid, mine(rested).slice(0, 5));
    expect(five.map((p) => p.role)).toEqual(ROLES);
    expect(five.map((p) => p.pid)).not.toContain(ill.pid);

    const next = withSeed(3, () => simNextDay(rested));
    const game = next.games[next.games.length - 1 - next.games.slice().reverse().findIndex((g) => g.blue.tid === s.userTid || g.red.tid === s.userTid)];
    const box = game.blue.tid === s.userTid ? game.blue : game.red;
    expect(box.players).toHaveLength(5);
    expect(box.players.map((p) => p.pid)).not.toContain(ill.pid);
    // One match only
    expect(next.seasonEvents!.out.filter((a) => a.tid === s.userTid)).toEqual([]);
  });

  it('Flu week: playing sick costs 1.5, and it never hits a promised or nearly ineligible player', () => {
    const s = fluReady();
    const sick = answer(s, 'play');
    expect(eventEdge(sick, s.userTid, -1)).toBeCloseTo(-1.5);

    const promised = started();
    only(promised, 'fluWeek');
    promised.promises = mine(promised).map((p) => ({ pid: p.pid, tid: p.tid, kind: 'starter', season: promised.season, salary: 100 }));
    for (const day of [3, 6, 9, 12]) {
      promised.day = day;
      afterMatchDay(promised, day, eventTools);
    }
    expect(promised.seasonEvents!.queue.filter((q) => q.event === 'fluWeek')).toEqual([]);
    const starter: Player = mine(promised)[0];
    promised.seasonEvents!.out = [{ tid: promised.userTid, pid: starter.pid, day: promised.day, reason: 'flu' }];
    expect(eventLineup(promised, promised.userTid, mine(promised).slice(0, 5))[0].pid).toBe(starter.pid);
  });
});

describe('Season events: midseason', () => {
  const atDay = (day: number) =>
    withSeed(21, () => {
      let s = createNewLeague();
      while (s.day < day) s = simNextDay(s);
      return s;
    });

  it('All-Star Showmatch: counts for nothing; going all out costs half a point', () => {
    const s = atDay(15);
    only(s, 'showmatch');
    const star = s.midseason!.allStarBlue[0];
    byPid(s, star.pid).tid = s.userTid;
    s.midseason!.allStarBlue[0] = { ...star, tid: s.userTid };
    s.day = 16;
    // Playing day 16 clears day 15's offers, which would hold the question back
    s.tradeOffers = [];
    delete s.buyoutBid;
    afterMatchDay(s, 16, eventTools);
    s.seasonEvents!.queue = s.seasonEvents!.queue.filter((q) => q.event === 'showmatch');
    expect(openQuestion(s)?.fallback).toBe('easy');
    const before = record(s);
    for (const choice of ['easy', 'allout']) {
      const next = answer(s, choice);
      expect(record(next)).toBe(before);
      expect(stories(next, 'showmatch')).toHaveLength(1);
      expect(next.seasonEvents!.edges.some((e) => e.tid === s.userTid && e.value === -0.5)).toBe(choice === 'allout');
    }
  });

  it('Sponsor shoot: cash now for a point in the next match; declining is the default', () => {
    const s = atDay(16);
    only(s, 'sponsorShoot');
    const next = s.schedule.find((g) => !g.played && (g.blueTid === s.userTid || g.redTid === s.userTid))!;
    const foe = next.blueTid === s.userTid ? next.redTid : next.blueTid;
    teamOf(s, foe).wins = 40;
    afterMatchDay(s, 16, eventTools);
    s.seasonEvents!.queue = s.seasonEvents!.queue.filter((q) => q.event === 'sponsorShoot');
    expect(openQuestion(s)?.fallback).toBe('decline');
    const took = answer(s, 'take');
    expect(teamOf(took, s.userTid).cash).toBe(teamOf(s, s.userTid).cash + 75);
    expect(eventEdge(took, s.userTid, foe)).toBeLessThanOrEqual(-1 + eventEdge(s, s.userTid, foe));
    expect(teamOf(answer(s, 'decline'), s.userTid).cash).toBe(teamOf(s, s.userTid).cash);
  });

  it('Academy Cup: the winner gets hype and your prospect’s range narrows', () => {
    const s = atDay(20);
    only(s, 'academyCup');
    s.settings.realBudget = true;
    const kids = s.players.filter((p) => p.tid === -3 && p.academyTid === undefined).slice(0, 2);
    for (const k of kids) k.academyTid = s.userTid;
    s.day = 20;
    s.scouted = [];
    afterMatchDay(s, 20, eventTools);
    const best = getAcademy(s, s.userTid)[0];
    expect(s.seasonEvents!.queue.some((q) => q.event === 'academyCup')).toBe(false);
    expect(s.scouted).toContain(best.pid);
    expect(stories(s, 'academyCup').length).toBeGreaterThan(0);
  });
});

describe('Season events: stretch run', () => {
  it('The Race: clinched, out and must-win follow from the wins that are left', () => {
    const table = [20, 19, 18, 17, 16, 14, 13, 6, 5, 4, 3, 2].map((wins, tid) => ({ tid, wins, left: 1 }));
    const race = raceStatus(table);
    expect(race[0].clinched).toBe(true);
    expect(race[11].out).toBe(true);
    expect(race[6].out).toBe(false);
    expect(race[6].clinched).toBe(false);
    // Losing would leave six teams out of reach
    expect(race[6].mustWin).toBe(true);
    expect(race[5].mustWin).toBe(false);
    const tight = raceStatus([20, 20, 20, 20, 20, 15, 15, 1, 1, 1, 1, 1].map((wins, tid) => ({ tid, wins: tid === 6 ? 14 : wins, left: 1 })));
    expect(tight[6].mustWin).toBe(true);
  });

  it('Spoilers: an eliminated team that beats one on the bubble makes news', () => {
    const s = started();
    only(s);
    const g = s.schedule.find((x) => x.day === 27)!;
    for (const x of s.schedule) if (x.day < 27) x.played = true;
    const wins = new Map([[g.blueTid, 2], [g.redTid, 14]]);
    let n = 0;
    for (const t of s.teams) {
      t.wins = wins.get(t.tid) ?? (n++ < 5 ? 24 : n === 6 ? 13 : 3);
      t.losses = 26 - t.wins;
    }
    playDay(s, 27, (b, r) => (b === g.blueTid ? b : r === g.blueTid ? r : b));
    afterMatchDay(s, 27, eventTools);
    expect(stories(s, 'spoilers').some((x) => x.tids?.[0] === g.blueTid)).toBe(true);
  });

  it('Deadline rumours: real ones match real interest and call first', () => {
    let real = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const s = withSeed(seed, () => {
        let x = createNewLeague();
        while (x.day < 19) x = simNextDay(x);
        return x;
      });
      only(s);
      s.day = 20;
      const interest = eventTools.tradeInterest(s);
      afterMatchDay(s, 20, eventTools);
      for (const r of s.seasonEvents!.rumours) {
        const truth = interest.some((i) => i.fromTid === r.fromTid);
        expect(truth).toBe(r.real);
        expect(r.text).toMatch(/Talk is|Unconfirmed/);
        if (r.real) {
          real++;
          expect(rumouredFirst(s, s.teams)[0].tid).toBe(r.fromTid);
        }
      }
    }
    expect(real).toBeGreaterThan(0);
  });

  it('Record chase: only with history, and hype when a record falls', () => {
    const s = started();
    only(s);
    for (let day = 1; day <= 24; day++) playDay(s, day);
    afterMatchDay(s, 24, eventTools);
    expect(stories(s, 'recordChase')).toEqual([]);
    teamOf(s, 0).history.push({ season: s.season - 1, wins: 2, losses: 28, playoffResult: 'Missed Playoffs', teamOvr: 50, payroll: 0, rosterPids: [] });
    const p = mine(s)[0];
    const line = (season: number, kills: number) => ({ season, tid: p.tid, playoffs: false, gp: 24, kills }) as never;
    p.stats = [line(s.season - 1, 50), line(s.season, 60)];
    s.season += 0;
    const hype = teamOf(s, s.userTid).hype;
    afterMatchDay(s, 25, eventTools);
    const text = stories(s, 'recordChase').map((x) => x.text).join(' ');
    expect(text).toContain('season kill record');
    expect(text).toContain('season record of 2 wins');
    expect(teamOf(s, s.userTid).hype).toBeGreaterThan(hype - 0.001);
  });

  const level = (tids: number) => {
    const s = started();
    only(s);
    for (const g of s.schedule) g.played = true;
    s.teams.forEach((t, i) => {
      t.wins = i < 5 ? 26 - i : i < 5 + tids ? 15 : 3;
      t.losses = 30 - t.wins;
    });
    return s;
  };

  it('Tiebreaker: one game for 6th that counts for seeding only', () => {
    const results = new Set<boolean>();
    for (let seed = 0; seed < 12; seed++) {
      const s = level(2);
      s.seasonEvents!.seed = seed;
      const table = getStandings(s);
      const before = record(s);
      eventsRegularEnd(s, eventTools);
      const tb = s.seasonEvents!.tiebreaker!;
      expect([tb.winnerTid, tb.loserTid].sort()).toEqual([table[5].tid, table[6].tid].sort());
      expect(record(s)).toBe(before);
      expect(getStandings(s)[5].tid).toBe(tb.winnerTid);
      expect(getStandings(s)[6].tid).toBe(tb.loserTid);
      results.add(tb.winnerTid === table[5].tid);
      const playoffs = withSeed(seed, () => simNextDay(s));
      expect(playoffs.playoffs.find((x) => x.id.endsWith('qf1'))!.lowSeedTid).toBe(tb.winnerTid);
    }
    expect(results.size).toBe(2);
  });

  it('Tiebreaker: three level means the best two on the line play; none when not level', () => {
    const three = level(3);
    const table = getStandings(three);
    eventsRegularEnd(three, eventTools);
    const tb = three.seasonEvents!.tiebreaker!;
    expect([tb.winnerTid, tb.loserTid].sort()).toEqual([table[5].tid, table[6].tid].sort());
    expect(getStandings(three)[7].tid).toBe(table[7].tid);
    const clear = level(1);
    eventsRegularEnd(clear, eventTools);
    expect(clear.seasonEvents!.tiebreaker).toBeUndefined();
  });
});

describe('Season events: playoffs and Worlds', () => {
  const playoffs = (seed = 5) =>
    withSeed(seed, () => {
      const s = simToPhaseEnd(createNewLeague());
      expect(s.phase).toBe('PLAYOFFS');
      return s;
    });
  const get = (s: LeagueState, x: string) => s.playoffs.find((y) => y.id.endsWith(x))!;
  const finish = (s: LeagueState, x: string) => {
    let cur = s;
    for (let i = 0; i < 5 && get(cur, x).winnerTid === undefined; i++) cur = simPlayoffGame(cur, get(cur, x).id).nextState;
    return cur;
  };
  /** Make the user the #1 seed. */
  const asTop = (s: LeagueState) => {
    s.userTid = get(s, 'sf1').highSeedTid;
    s.seasonEvents!.queue = [];
    return s;
  };

  it('Pick your opponent: semifinals wait for both quarterfinals, then #1 chooses', () => {
    let s = asTop(playoffs());
    s = finish(s, 'qf1');
    expect(get(s, 'sf2').lowSeedTid).toBe(-1);
    s = finish(s, 'qf2');
    const [w1, w2] = [get(s, 'qf1').winnerTid!, get(s, 'qf2').winnerTid!];
    expect([get(s, 'sf1').lowSeedTid, get(s, 'sf2').lowSeedTid]).toEqual([w2, w1]);
    expect(openQuestion(s)?.event).toBe('pickOpponent');
    expect(openQuestion(s)?.fallback).toBe(String(w2));

    // The plan waits until the opponent is known
    expect(pendingQuestions(s).some((q) => q.id === 'plan')).toBe(false);

    const picked = answer(s, String(w1));
    expect(pendingQuestions(picked).some((q) => q.id === 'plan')).toBe(true);
    expect([get(picked, 'sf1').lowSeedTid, get(picked, 'sf2').lowSeedTid]).toEqual([w1, w2]);
    expect(get(picked, 'qf1').nextSeriesId).toBe(get(picked, 'sf1').id);
    expect(eventEdge(picked, w1, s.userTid, get(picked, 'sf1').id)).toBeGreaterThanOrEqual(1);

    // Simming past it takes the usual draw
    const lapsed = simPlayoffGame(s, get(s, 'sf1').id).nextState;
    expect(get(lapsed, 'sf1').lowSeedTid).toBe(w2);
    expect(openQuestion(lapsed)).toBeUndefined();
    expect(eventEdge(lapsed, w2, s.userTid, get(lapsed, 'sf1').id)).toBeGreaterThanOrEqual(1);
    const done = withSeed(6, () => toWorlds(lapsed));
    expect(done.phase).toBe('WORLDS');
  });

  it('Pick your opponent: an AI #1 chooses for itself, and simming never stalls', () => {
    let s = playoffs(7);
    s.userTid = get(s, 'qf1').lowSeedTid;
    s = finish(finish(s, 'qf1'), 'qf2');
    const sf1 = get(s, 'sf1');
    expect(s.seasonEvents!.edges.some((e) => e.series === sf1.id && e.tid === sf1.lowSeedTid)).toBe(true);
    expect(openQuestion(s)).toBeUndefined();
  });

  it('Pick your opponent: a bracket already under way keeps the old rule', () => {
    let s = playoffs();
    delete s.seasonEvents!.pickSeason;
    s = finish(s, 'qf1');
    expect(get(s, 'sf2').lowSeedTid).toBe(get(s, 'qf1').winnerTid);
    delete s.seasonEvents;
    s = withSeed(2, () => toWorlds(s));
    expect(s.phase).toBe('WORLDS');
  });

  it('Host city final: announced once both finalists are known', () => {
    let s = playoffs();
    s = withSeed(3, () => simToPhaseEnd(s));
    expect(stories(s, 'hostCity')).toHaveLength(1);
    const final = get(s, 'fin');
    // A finalist playing at home gains hype
    for (let seed = 0; seed < 200; seed++) {
      const copy = structuredClone(s);
      copy.seasonEvents!.seed = seed;
      copy.seasonEvents!.done = [];
      const hype = teamOf(copy, final.highSeedTid).hype;
      afterSeries(copy, eventTools);
      if (teamOf(copy, final.highSeedTid).hype > hype) return;
    }
    expect(teamOf(s, final.highSeedTid).hype).toBe(1);
  });

  it('Travel plan: no longer asked, since the roster window is how a club prepares', () => {
    const s = withSeed(5, () => toWorlds(playoffs()));
    s.userTid = s.worlds!.participants.find((p) => p.tid !== undefined)!.tid!;
    only(s);
    const cash = teamOf(s, s.userTid).cash;
    eventsWorldsStart(s, eventTools);
    expect(openQuestion(s)).toBeUndefined();
    expect(s.seasonEvents!.edges.some((e) => e.worlds)).toBe(false);
    expect(teamOf(s, s.userTid).cash).toBe(cash);
  });
});

describe('Season events: offseason', () => {
  const resigning = () =>
    withSeed(31, () => {
      return simRemainingWorlds(toWorlds(createNewLeague()));
    });

  it('New money: every sixth year the least followed AI club gets cash and a win-now plan', () => {
    const s = resigning();
    expect(s.phase).toBe('RESIGNING');
    const se = only(s);
    se.seed = 6 - (s.season % 6);
    const low = s.teams.filter((t) => t.tid !== s.userTid).sort((a, b) => a.hype - b.hype || a.tid - b.tid)[0];
    const cash = low.cash;
    eventsResigning(s, eventTools);
    expect(teamOf(s, low.tid).cash).toBe(cash + 800);
    expect(teamOf(s, low.tid).strategy).toBe('win_now');
    let next = withSeed(2, () => advancePhase(advancePhase(s)));
    expect(next.season).toBe(s.season + 1);
    expect(teamOf(next, low.tid).strategy).toBe('win_now');
    next = structuredClone(s);
    next.seasonEvents!.seed += 1;
    next.seasonEvents!.done = [];
    const total = next.teams.reduce((n, t) => n + t.cash, 0);
    eventsResigning(next, eventTools);
    expect(next.teams.reduce((n, t) => n + t.cash, 0)).toBe(total);
  });

  const market = () => {
    const s = withSeed(32, () => advancePhase(resigning()));
    expect(s.phase).toBe('FREE_AGENCY');
    const se = only(s, 'worldsStar');
    se.seed = 3 - (s.season % 3);
    s.players = s.players.filter((p) => p.pid !== se.star?.pid);
    delete se.star;
    eventsFreeAgencyOpen(s, eventTools);
    s.seasonEvents!.queue = s.seasonEvents!.queue.filter((q) => q.event === 'worldsStar');
    return s;
  };

  it('Worlds star: bid against AI clubs, within roster and budget', () => {
    const s = market();
    s.settings.realBudget = true;
    const star = s.seasonEvents!.star!;
    expect(star.ratings.ovr).toBeGreaterThanOrEqual(68);
    expect(s.players.some((p) => p.pid === star.pid)).toBe(false);
    expect(openQuestion(s)?.fallback).toBe('pass');

    teamOf(s, s.userTid).cash = 50000;
    s.settings.capType = 'none';
    const bid = answer(s, 'bid');
    const signed = byPid(bid, star.pid);
    expect(signed.tid).toBeGreaterThanOrEqual(0);
    expect(mine(bid).length).toBeLessThanOrEqual(10);

    // Passing leaves AI clubs to bid
    const passed = structuredClone(s);
    for (const t of passed.teams) t.cash = 50000;
    eventsFreeAgencyClose(passed, eventTools);
    expect(byPid(passed, star.pid).tid).not.toBe(s.userTid);
    expect(byPid(passed, star.pid).tid).toBeGreaterThanOrEqual(0);

    // With no money anywhere the star simply waits in free agency
    const broke = structuredClone(s);
    for (const t of broke.teams) t.cash = 0;
    eventsFreeAgencyClose(broke, eventTools);
    expect(byPid(broke, star.pid).tid).toBe(-1);
  });

  it('Worlds star: with nobody to ask, signs only as free agency closes', () => {
    const s = withSeed(32, () => advancePhase(resigning()));
    s.settings.spectatorMode = true;
    const se = only(s, 'worldsStar');
    se.seed = 3 - (s.season % 3);
    delete se.star;
    for (const t of s.teams) t.cash = 50000;
    s.settings.capType = 'none';
    const count = s.players.length;
    eventsFreeAgencyOpen(s, eventTools);
    expect(s.players.length).toBe(count);
    const pid = s.seasonEvents!.star!.pid;
    eventsFreeAgencyClose(s, eventTools);
    expect(byPid(s, pid)).toBeDefined();
    expect(s.seasonEvents!.star).toBeUndefined();
  });

  it('Charity match: pick hype or cash, with nothing on the record', () => {
    const s = resigning();
    only(s, 'charity');
    s.seasonEvents!.seed = 1;
    while ((s.season + s.seasonEvents!.seed) % 3 === 0) s.seasonEvents!.seed++;
    eventsFreeAgencyOpen(s, eventTools);
    s.seasonEvents!.queue = s.seasonEvents!.queue.filter((q) => q.event === 'charity');
    expect(openQuestion(s)?.fallback).toBe('hype');
    const before = record(s);
    const cash = answer(s, 'cash');
    expect(teamOf(cash, s.userTid).cash).toBe(teamOf(s, s.userTid).cash + 75);
    expect(record(cash)).toBe(before);
    expect(stories(cash, 'charity')).toHaveLength(1);
    const hype = answer(s, 'hype');
    expect(teamOf(hype, s.userTid).hype).toBeGreaterThanOrEqual(teamOf(s, s.userTid).hype);
  });

  it('drops a question when the manager changes clubs', () => {
    const s = started();
    s.userTid = (s.userTid + 1) % s.teams.length;
    expect(openQuestion(s)).toBeUndefined();
    beforeMatchDay(s, 1, eventTools);
    expect(s.seasonEvents!.queue).toEqual([]);
  });
});

describe('Season events: midseason, bootcamp, camera crew, trials and call-outs', () => {
  /** Nothing waiting, and only the named optional question can be asked, on the day given. */
  const at = (s: LeagueState, day: number, ...plan: EventId[]) => {
    only(s, ...plan);
    s.day = day;
    afterMatchDay(s, day, eventTools);
    return s.seasonEvents!.queue.find((q) => plan.includes(q.event));
  };
  const pick = (s: LeagueState, choice: string) => answer(s, choice);
  const front = (s: LeagueState, id: EventId) => {
    s.seasonEvents!.queue = s.seasonEvents!.queue.filter((q) => q.event === id);
    return s;
  };

  it('midseason review: asked once, and a promised job is remembered until the end', () => {
    const s = started();
    at(s, 12);
    front(s, 'midseason');
    const q = openQuestion(s)!;
    expect(q.choices.map((c) => c.id)).toEqual(['playoffs', 'back', 'rest', 'none']);
    const backed = pick(s, 'back');
    expect(backed.seasonEvents!.vow).toEqual({ kind: 'job', pid: q.n.pid });
    const last = backed.schedule[backed.schedule.length - 1].day;
    const before = byPid(backed, q.n.pid).happiness ?? 65;
    byPid(backed, q.n.pid).rosterSlot = 7;
    backed.day = last;
    afterMatchDay(backed, last, eventTools);
    expect(byPid(backed, q.n.pid).happiness).toBeLessThan(before);
    expect(backed.seasonEvents!.vow).toBeUndefined();
  });

  it('bootcamp: solo queue sharpens champions and tires the starters; staying home changes nothing', () => {
    const s = started();
    expect(at(s, 9, 'bootcamp')).toBeDefined();
    front(s, 'bootcamp');
    const total = (x: LeagueState) =>
      mine(x).slice(0, 5).reduce((n, p) => n + Object.values(p.champMastery).reduce((a, b) => a + b, 0), 0);
    const trained = pick(s, 'soloq');
    expect(total(trained)).toBeGreaterThan(total(s));
    expect(mine(trained)[0].fatigue).toBeGreaterThan(mine(s)[0].fatigue ?? 0);
    expect(total(pick(s, 'stay'))).toBe(total(s));
  });

  it('documentary: five matches on camera, then it lands one way or the other', () => {
    const s = started();
    expect(at(s, 3, 'documentary')).toBeDefined();
    front(s, 'documentary');
    const star = s.seasonEvents!.queue[0].choices[0].id;
    const filming = pick(s, star);
    const days = [...new Set(filming.schedule.map((g) => g.day))].filter((d) => d > 3).slice(0, 5);
    for (const day of days) {
      playDay(filming, day, (b, r) => (r === filming.userTid ? r : b));
      afterMatchDay(filming, day, eventTools);
    }
    expect(filming.seasonEvents!.film).toBeUndefined();
    expect(stories(filming, 'documentary').length).toBe(7);
  });

  it('prove it: the sub starts, and goes back to the bench without the better scores', () => {
    const s = started();
    const starter = mine(s)[0];
    const sub = mine(s).find((p) => p.rosterSlot >= 5) ?? mine(s, (s.userTid + 1) % s.teams.length)[0];
    Object.assign(sub, { tid: s.userTid, rosterSlot: 9, role: starter.role, region: starter.region });
    sub.ratings.ovr = starter.ratings.ovr;
    for (const other of mine(s)) if (other.rosterSlot >= 5 && other.pid !== sub.pid) other.role = 'SUP';
    expect(at(s, 6, 'proveIt')).toBeDefined();
    front(s, 'proveIt');
    const q = openQuestion(s)!;
    const trying = pick(s, 'start');
    expect(byPid(trying, q.n.pid).rosterSlot).toBeLessThan(5);
    expect(byPid(trying, q.n.forPid).rosterSlot).toBeGreaterThanOrEqual(5);
    trying.seasonEvents!.trial!.bar = 1000;
    const days = [...new Set(trying.schedule.map((g) => g.day))].filter((d) => d > 6).slice(0, 3);
    for (const day of days) {
      playDay(trying, day);
      const game = trying.games.find((g) => g.day === day && (g.blue.tid === trying.userTid || g.red.tid === trying.userTid))!;
      game.blue.players = [{ pid: q.n.pid, mvpScore: 10 } as never];
      afterMatchDay(trying, day, eventTools);
    }
    expect(trying.seasonEvents!.trial).toBeUndefined();
    expect(byPid(trying, q.n.pid).rosterSlot).toBeGreaterThanOrEqual(5);
    expect(byPid(trying, q.n.forPid).rosterSlot).toBeLessThan(5);
  });

  it('called out: letting the player answer gives them an edge and something to lose', () => {
    const s = started();
    // The next opponent has to matter: give the two clubs a heated history
    const match = s.schedule.find((g) => !g.played && [g.blueTid, g.redTid].includes(s.userTid))!;
    const vs = match.blueTid === s.userTid ? match.redTid : match.blueTid;
    const [a, b] = [Math.min(vs, s.userTid), Math.max(vs, s.userTid)];
    s.rivalryTracker ??= { teamRivalries: {} } as never;
    s.rivalryTracker!.teamRivalries ??= {};
    s.rivalryTracker!.teamRivalries[`${a}-${b}`] = {
      key: `${a}-${b}`, tidA: a, tidB: b, heat: 60, tier: 'heated', title: 'Old grudge', winsA: 0, winsB: 0, playoffSeriesA: 0, playoffSeriesB: 0,
    } as never;
    expect(at(s, 9, 'calledOut')).toBeDefined();
    front(s, 'calledOut');
    const q = openQuestion(s)!;
    const answered = pick(s, 'let');
    expect(eventEdge(answered, answered.userTid, q.n.vs)).toBe(1);
    expect(answered.seasonEvents!.callout).toMatchObject({ pid: q.n.pid, vs: q.n.vs });
    expect(eventEdge(pick(s, 'quiet'), s.userTid, q.n.vs)).toBe(0);
  });
});
