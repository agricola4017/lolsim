import { describe, expect, it } from 'vitest';
import { LeagueState, Player } from '../../types';
import { withSeed } from '../../utils/seededRandom';
import { getYearOdds, YEAR_ODDS_BY_AGE } from '../archetypes';
import { cloneState } from '../cloneState';
import { addMissingClubs, canAddClubs, defaultProtected } from '../expansion';
import {
  addRookieClass,
  advancePhase,
  createNewLeague,
  getMentorBlockReason,
  setMentorPair,
  simNextDay,
  simToPhaseEnd,
} from '../league';
import { chanceOfWins } from '../odds';
import { getNextOffseasonOdds, runOffseasonProgression } from '../progression';
import { formatTokenPieces, piecesForChance, refreshFranchiseQuests } from '../quests';
import { hydrateLeague } from '../storage';

const clone = <T,>(v: T): T => structuredClone(v);
const userRoster = (s: LeagueState) => s.players.filter((p) => p.tid === s.userTid);

describe('Seeded simulations', () => {
  it('repeat exactly', () => {
    const run = () =>
      withSeed(7, () => simNextDay(createNewLeague())).games.map((g) => [g.winnerTid, g.blue.gold]);
    expect(run()).toEqual(run());
  });
});

describe('Copies of the league', () => {
  it('share finished matches and past seasons, which nothing edits', () => {
    const freeze = (v: unknown): void => {
      if (!v || typeof v !== 'object' || Object.isFrozen(v)) return;
      Object.freeze(v);
      Object.values(v).forEach(freeze);
    };
    const freezeShared = (s: LeagueState) => {
      s.games.forEach(freeze);
      s.worlds?.games.forEach(freeze);
      s.worldsHistory?.forEach(freeze);
      s.historicalSnapshots?.forEach(freeze);
      Object.values(s.progressionHistory ?? {}).forEach(freeze);
      return s;
    };
    withSeed(4, () => {
      let s = freezeShared(createNewLeague());
      const first = s.season;
      while (s.season < first + 2) {
        const copy = cloneState(s);
        expect(copy).toEqual(s);
        expect(copy.players[0]).not.toBe(s.players[0]);
        // Any write to a shared record throws, because the records are frozen
        const playing = s.phase === 'REGULAR_SEASON' || s.phase === 'PLAYOFFS';
        s = freezeShared(playing ? simToPhaseEnd(simNextDay(s)) : advancePhase(s));
      }
      expect(s.worldsHistory).toHaveLength(2);
    });
  }, 30_000);
});

describe('Growth', () => {
  it('follows the yearly odds and never passes POT', () => {
    const counts = new Map<number, { n: number; gain: number; lose: number }>();
    withSeed(11, () => {
      const base = createNewLeague();
      for (const p of base.players) p.ratings.pot = p.ratings.ovr + 15;
      for (let i = 0; i < 40; i++) {
        const s = clone(base);
        const before = new Map(s.players.map((p) => [p.pid, p.ratings]));
        runOffseasonProgression(s);
        for (const p of s.players) {
          const old = before.get(p.pid)!;
          expect(p.ratings.ovr).toBeLessThanOrEqual(p.ratings.pot);
          expect(p.ratings.pot).toBeLessThanOrEqual(old.pot + 4);
          const band = YEAR_ODDS_BY_AGE.findIndex((b) => p.age <= b.maxAge);
          const c = counts.get(band) ?? { n: 0, gain: 0, lose: 0 };
          const d = p.ratings.ovr - old.ovr;
          counts.set(band, { n: c.n + 1, gain: c.gain + +(d >= 2), lose: c.lose + +(d <= -2) });
        }
      }
    });
    YEAR_ODDS_BY_AGE.slice(0, 4).forEach((odds, i) => {
      const c = counts.get(i)!;
      expect(c.gain / c.n).toBeGreaterThan(odds.gain - 0.15);
      expect(c.gain / c.n).toBeLessThan(odds.gain + 0.08);
      expect(Math.abs(c.lose / c.n - odds.lose)).toBeLessThan(0.1);
    });
  });

  it('boosts raise the odds without guaranteeing a gain', () => {
    const base = { age: 19, archetype: 'lane_bully' as const, ovr: 45, pot: 70, gp: 22 };
    const plain = getYearOdds(base);
    const all = getYearOdds({ ...base, focus: true, mentorScore: 100, token: true, form: 1 });
    for (const boost of [{ focus: true }, { mentorScore: 70 }, { token: true }]) {
      const o = getYearOdds({ ...base, ...boost });
      expect(o.gain).toBeGreaterThan(plain.gain);
      expect(o.lose).toBeLessThan(plain.lose);
    }
    expect(all.gain).toBeLessThanOrEqual(0.85);
    expect(all.lose).toBeGreaterThanOrEqual(0.05);
    expect(getYearOdds({ ...base, gp: 0 }).gain).toBeLessThan(plain.gain);
  });

  it('shows small odds for a player who has reached their POT', () => {
    const s = createNewLeague();
    const p = userRoster(s)[0];
    p.age = 23;
    p.ratings.pot = p.ratings.ovr;
    expect(getNextOffseasonOdds(s, p).gain).toBeLessThan(0.09);
    p.ratings.pot = p.ratings.ovr + 10;
    expect(getNextOffseasonOdds(s, p).gain).toBeGreaterThan(0.2);
  });

  it('a good season turns a veteran decline into a stall, not a gain', () => {
    const base = { age: 30, archetype: 'high_iq_vet' as const, ovr: 60, pot: 60 };
    const plain = getYearOdds(base);
    const good = getYearOdds({ ...base, form: 1 });
    expect(good.lose).toBeLessThan(plain.lose);
    expect(good.gain - plain.gain).toBeLessThanOrEqual(0.051);
    expect(getYearOdds({ ...base, mentoring: true }).lose).toBeCloseTo(plain.lose * 0.75);
  });

  it('gives a reason for every flat or bad year', () => {
    withSeed(3, () => {
      const { report } = runOffseasonProgression(createNewLeague());
      for (const r of report) expect(r.note.length).toBeGreaterThan(3);
      expect(report.some((r) => r.newOvr <= r.oldOvr)).toBe(true);
    });
  });
});

describe('Rookie classes', () => {
  it('arrive raw, with high ceilings for a few', () => {
    withSeed(5, () => {
      const s = createNewLeague();
      let readyNow = 0;
      for (let i = 0; i < 20; i++) {
        s.players = [];
        addRookieClass(s);
        expect(s.players).toHaveLength(24);
        const strong = s.players.filter((p) => p.ratings.pot >= 70).length;
        const elite = s.players.filter((p) => p.ratings.pot >= 80).length;
        expect(strong).toBeGreaterThanOrEqual(7);
        expect(strong).toBeLessThanOrEqual(8);
        expect(elite).toBeGreaterThanOrEqual(1);
        expect(elite).toBeLessThanOrEqual(3);
        const ready = s.players.filter((p) => p.ratings.ovr > 46).length;
        expect(ready).toBeLessThanOrEqual(1);
        readyNow += ready;
      }
      expect(readyNow).toBeGreaterThan(0);
      expect(readyNow).toBeLessThan(12);
    });
  });
});

describe('Mentor pairs', () => {
  const setup = () => {
    const s = createNewLeague();
    const roster = userRoster(s);
    roster.forEach((p) => (p.age = 22));
    roster[0].age = 27;
    return { s, mentor: roster[0], young: roster[1], third: roster[2] };
  };

  it('need a five-year gap, allow one pair, and lock once games are played', () => {
    const { s, mentor, young, third } = setup();
    expect(getMentorBlockReason(s, s.userTid)).toBeNull();
    expect(setMentorPair(s, s.userTid, young.pid, third.pid)).toBe(s);
    let next = setMentorPair(s, s.userTid, mentor.pid, young.pid);
    next = setMentorPair(next, next.userTid, mentor.pid, third.pid);
    expect(next.teams[next.userTid].mentorPairs).toEqual([
      { mentorPid: mentor.pid, menteePid: third.pid },
    ]);
    const played = simNextDay(next);
    expect(getMentorBlockReason(played, played.userTid)).toContain('locked');
    expect(setMentorPair(played, played.userTid, mentor.pid, young.pid)).toBe(played);

    mentor.age = 25;
    expect(getMentorBlockReason(s, s.userTid)).toContain('5 or more years older');
  });
});

describe('Quests and tokens', () => {
  it('pays more for harder quests', () => {
    expect([0.8, 0.5, 0.2, 0.08, 0.01].map(piecesForChance)).toEqual([0, 1, 2, 4, 6]);
    expect([1, 4, 6, 0].map(formatTokenPieces)).toEqual(['¼ token', '1 token', '1½ tokens', '0 tokens']);
    expect(chanceOfWins(0.5, 2, 1)).toBeCloseTo(0.75);
    expect(chanceOfWins(0.5, 2, 2)).toBeCloseTo(0.25);
    expect(chanceOfWins(0.5, 1, 2)).toBe(0);
  });

  it('offers up to seven quests, pays on completion, and drops unfinished ones at season end', () => {
    withSeed(21, () => {
      let s = createNewLeague();
      expect(s.quests!.length).toBeGreaterThanOrEqual(4);
      s = simToPhaseEnd(s);
      expect(s.quests!.filter((q) => !q.completed).length).toBeLessThanOrEqual(8);
      expect(s.quests!.filter((q) => !q.completed && q.type === 'nemesis_player').length).toBeLessThanOrEqual(2);
      const done = s.quests!.filter((q) => q.completed);
      expect(done.every((q) => q.claimed)).toBe(true);
      expect(s.devTokenPieces).toBe(done.reduce((sum, q) => sum + q.reward.pieces, 0));

      s.season += 1;
      refreshFranchiseQuests(s);
      for (const q of s.quests!.filter((x) => !x.completed && x.type !== 'youth_breakthrough')) {
        expect(q.seasonCreated).toBe(s.season);
      }
    });
  });

  it('completes the old head quest for a veteran who mentors all season', () => {
    withSeed(2, () => {
      let s = createNewLeague();
      const vet = userRoster(s)[0];
      vet.age = 29;
      vet.yearsWithTeam = 0;
      const rookie = userRoster(s)[1];
      rookie.age = 18;
      s.quests = [];
      for (let y = 0; y < 5 && !s.quests!.some((q) => q.type === 'sign_veteran'); y++) {
        s.season += 1; // the offered set rotates by season
        s.quests = [];
        refreshFranchiseQuests(s);
      }
      s = setMentorPair(s, s.userTid, vet.pid, rookie.pid);
      s = simNextDay(s);
      const quest = () => s.quests!.find((q) => q.type === 'sign_veteran')!;
      expect(quest().progress).toBe(quest().goal);
      expect(quest().completed).toBe(false);
      s = simToPhaseEnd(s);
      expect(quest().completed).toBe(true);
    });
  });
});

describe('Older saves', () => {
  const oldSave = () => {
    const s = createNewLeague();
    s.version = 3;
    delete s.devTokenPieces;
    s.devMomentumTokens = 3;
    const pids = userRoster(s).map((p) => p.pid);
    s.teams[0].focusPids = [pids[0], pids[1]];
    s.quests = [
      {
        ...s.quests![0], id: 'old-done', completed: true, claimed: false,
        reward: { cashK: 100, hype: 0, devTokens: 1, badge: 'x' } as never,
      },
    ];
    // The 10-team league as it used to be
    s.teams = s.teams.slice(0, 10);
    s.players = s.players.filter((p) => p.tid < 10);
    return s;
  };

  it('keep the full value of their tokens and one focus prospect', () => {
    const old = oldSave();
    const first = old.teams[0].focusPids![0];
    const s = hydrateLeague(old);
    expect(s.devTokenPieces).toBe(16); // 3 held + 1 unclaimed, in quarters
    expect(s.devMomentumTokens).toBeUndefined();
    expect(s.teams[0].focusPids).toEqual([first]);
    expect(hydrateLeague(clone(s)).devTokenPieces).toBe(16);
  });

  it('can add both clubs between seasons, with an expansion draft', () => {
    withSeed(9, () => {
      const s = hydrateLeague(oldSave());
      expect(canAddClubs(s)).toBe(false); // mid-season
      s.phase = 'PRESEASON';
      expect(canAddClubs(s)).toBe(true);
      const mine = userRoster(s).sort((a, b) => a.ratings.ovr - b.ratings.ovr);
      const keep = mine.slice(0, 5).map((p) => p.pid); // protect the five worst
      const sizeBefore = new Map(s.teams.map((t) => [t.tid, s.players.filter((p) => p.tid === t.tid).length]));
      const safeElsewhere = s.teams.slice(1).flatMap((t) => defaultProtected(s, t.tid));

      const next = addMissingClubs(s, keep);
      expect(next.teams.map((t) => t.abbrev).slice(-2)).toEqual(['TYO', 'SYD']);
      expect(next.schedule).toHaveLength(132);
      const tidOf = (pid: number) => next.players.find((p) => p.pid === pid)!.tid;
      expect(keep.every((pid) => tidOf(pid) === s.userTid)).toBe(true);
      expect(safeElsewhere.every((pid) => tidOf(pid) < 10)).toBe(true);
      for (const t of next.teams) {
        const roster = next.players.filter((p) => p.tid === t.tid);
        expect(new Set(roster.slice(0, 5).map((p: Player) => p.role)).size).toBeGreaterThan(0);
        expect(roster.length).toBeGreaterThanOrEqual(5);
        expect(new Set(roster.map((p) => p.rosterSlot)).size).toBe(roster.length);
        if (t.tid < 10) expect(sizeBefore.get(t.tid)! - roster.length).toBeLessThanOrEqual(1);
      }
      expect(canAddClubs(next)).toBe(false);
      expect(simNextDay(advancePhase(next)).games.length).toBe(6);
    });
  });
});
