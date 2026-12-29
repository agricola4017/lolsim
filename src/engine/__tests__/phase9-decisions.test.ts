import { describe, expect, it } from 'vitest';
import { LeagueState } from '../../types';
import { withSeed } from '../../utils/seededRandom';
import { YearOdds } from '../archetypes';
import { CORNERSTONE_LOCK, CORNERSTONE_YEARS, cornerstonePrice, cornerstoneProblem, signCornerstone } from '../cornerstone';
import {
  answerMidseason,
  boldStakes,
  boldChance,
  choiceEdge,
  chooseMentor,
  chooseStaff,
  cornerstoneOf,
  growable,
  growthLifts,
  HOLD_EDGE,
  HOLD_FROM_DAY,
  isCornerstone,
  latestReview,
  mentees,
  mentorsFor,
  liftOdds,
  midseasonOpen,
  NOW_EDGE,
  planSeries,
  rollWithLifts,
  SAFE_EDGE,
  seriesPlanOf,
  squadHeld,
  tokenTargets,
  toggleToken,
} from '../decisions';
import { userSeries } from '../elimination';
import { advancePhase, createNewLeague, executeTrade, releasePlayer, simNextDay, simToPhaseEnd } from '../league';
import { aimProblem, ALL_IN_CASH, ALL_IN_DEBT, chooseAim, COMPETE_CASH, settleAimMoney } from '../owner';
import { payQuestReward } from '../quests';
import { runOffseasonProgression } from '../progression';
import { askingPrice } from '../storyline';
import { hydrateLeague } from '../storage';
import { takeStance } from '../tradeOffers';

const league = (seed = 4) => withSeed(seed, () => createNewLeague());
const me = (s: LeagueState) => s.teams.find((t) => t.tid === s.userTid)!;
const squad = (s: LeagueState) => s.players.filter((p) => p.tid === s.userTid);
const finish = (s: LeagueState, playoffResult: string) =>
  me(s).history.push({ season: s.season, wins: 11, losses: 11, playoffResult, teamOvr: 50, payroll: 0, rosterPids: [] });

/** Give the user two players the staff could bring on. */
function withKids(s: LeagueState): number[] {
  const kids = squad(s).slice(0, 2);
  for (const p of kids) {
    p.age = 19;
    p.ratings.pot = p.ratings.ovr + 20;
  }
  return kids.map((p) => p.pid);
}

function playTo(s: LeagueState, phase: LeagueState['phase']): LeagueState {
  for (let i = 0; i < 20 && s.phase !== phase; i++) {
    s = s.phase === 'REGULAR_SEASON' || s.phase === 'PLAYOFFS' ? simToPhaseEnd(s) : advancePhase(s);
  }
  return s;
}

describe('What the season is for', () => {
  it('pays for making the playoffs when you compete, which is also the default', () => {
    for (const aim of ['compete', undefined] as const) {
      const s = aim ? chooseAim(league(), aim) : league();
      const before = me(s).cash;
      finish(s, 'Quarterfinals');
      settleAimMoney(s);
      expect(me(s).cash - before).toBe(COMPETE_CASH);
    }
  });

  it('lends money for an all-in, collects unless you reach the final, and then waits a season', () => {
    const start = league();
    const s = chooseAim(start, 'all_in');
    expect(me(s).cash - me(start).cash).toBe(ALL_IN_CASH);
    expect(chooseAim(s, 'build')).toBe(s);
    const cash = (me(s).cash = 5000);

    const won = structuredClone(s);
    finish(won, 'Finals');
    settleAimMoney(won);
    expect(me(won).cash).toBe(cash);

    finish(s, 'Semifinals');
    settleAimMoney(s);
    expect(me(s).cash).toBe(cash - ALL_IN_DEBT);
    s.season += 1;
    s.owner!.meeting = { ...s.owner!.meeting!, season: s.season, aim: undefined };
    expect(aimProblem(s, 'all_in')).toBeTruthy();
    expect(aimProblem(s, 'compete')).toBeUndefined();
  });

  it('asks a building club for growth instead of the playoffs', () => {
    const s = league();
    s.owner!.meeting!.imperative = { kind: 'playoffs' };
    expect(chooseAim(s, 'build').owner!.meeting!.imperative.kind).toBe('grow');
    expect(chooseAim(s, 'compete').owner!.meeting!.imperative.kind).toBe('playoffs');
  });
});

describe('What the staff work on', () => {
  it('gives an edge now or growth later, never both', () => {
    const s = league();
    const kids = withKids(s);
    const kid = (x: LeagueState) => x.players.find((p) => p.pid === kids[0])!;
    const now = chooseStaff(s, 'now');
    expect(choiceEdge(now, now.userTid).now).toBe(NOW_EDGE);
    expect(growthLifts(now, kid(now))).toEqual([]);
    const grow = chooseStaff(s, 'grow', kids);
    expect(choiceEdge(grow, grow.userTid).now).toBe(0);
    expect(growthLifts(grow, kid(grow)).map((l) => l.choice)).toEqual(['grow']);
  });

  it('is settled by the first match, by the coach if nobody chose, for every club', () => {
    const s = league();
    const kids = withKids(s);
    expect(chooseStaff(s, 'grow', [])).toBe(s);
    const next = withSeed(1, () => simNextDay(s));
    expect(chooseStaff(next, 'grow', kids)).toBe(next);
    expect(next.teams.every((t) => t.choices?.season === next.season && t.choices.staff && t.choices.squad)).toBe(true);
    expect(me(next).choices!.byCoach).toBe(true);
    const mine = withSeed(1, () => simNextDay(chooseStaff(s, 'now')));
    expect(me(mine).choices).toMatchObject({ staff: 'now', byCoach: false });
  });

  it('is credited only when the same roll would have been a worse year without it', () => {
    const odds: YearOdds = { gain: 0.3, lose: 0.3, leapShare: 0 };
    const read = (o: YearOdds, roll: number) => (roll < o.gain ? 'growth' : roll < 1 - o.lose ? 'stall' : 'regress');
    const lifts = [{ choice: 'grow' as const, shift: 0.35 }];
    expect(rollWithLifts(odds, lifts, read, 0.1)).toEqual({ kind: 'growth', thanksTo: undefined });
    expect(rollWithLifts(odds, lifts, read, 0.5)).toEqual({ kind: 'growth', thanksTo: 'grow' });
    expect(rollWithLifts(odds, lifts, read, 0.99)).toEqual({ kind: 'regress', thanksTo: undefined });
    const lifted = liftOdds({ gain: 0.8, lose: 0.1, leapShare: 0 }, 0.35);
    expect(lifted.gain + lifted.lose).toBeLessThanOrEqual(1);
  });
});

describe('Growth tokens', () => {
  it('come whole, from the harder quests only', () => {
    const s = league();
    const reward = { cashK: 150, hype: 0, badge: 'x' };
    const quest = { ...s.quests![0], completed: true, claimed: false };
    payQuestReward(s, { ...quest, reward });
    expect(s.growthTokens ?? 0).toBe(0);
    payQuestReward(s, { ...quest, reward: { ...reward, token: true } });
    expect(s.growthTokens).toBe(1);
  });

  it('make a player sure to grow, and can be taken back until then', () => {
    const s = league();
    withKids(s);
    expect(toggleToken(s, tokenTargets(s)[0].pid)).toBe(s);
    s.growthTokens = 1;
    const kid = tokenTargets(s)[0];
    const used = toggleToken(s, kid.pid);
    expect(used.growthTokens).toBe(0);
    expect(tokenTargets(used).map((p) => p.pid)).not.toContain(kid.pid);
    expect(toggleToken(used, kid.pid).growthTokens).toBe(1);
    withSeed(5, () => {
      for (let i = 0; i < 30; i++) {
        const year = structuredClone(used);
        const { report } = runOffseasonProgression(year);
        const entry = report.find((r) => r.pid === kid.pid)!;
        expect(entry.newOvr).toBeGreaterThan(entry.oldOvr);
      }
    });
  });

  it('make a breakout certain', () => {
    const odds: YearOdds = { gain: 0.4, lose: 0.2, leapShare: 0.25 };
    expect(liftOdds(odds, 1)).toEqual({ gain: 1, lose: 0, leapShare: 1 });
    expect(liftOdds(odds, 1.35)).toEqual({ gain: 1, lose: 0, leapShare: 1 });
  });
});

describe('The mentor pair', () => {
  it('is the user’s pick, whatever the staff work on, and the coach’s if nobody picks', () => {
    const s = league();
    withKids(s);
    squad(s)[2].age = 29;
    squad(s)[3].age = 30;
    const mentee = mentees(s, s.userTid)[0];
    const mentor = mentorsFor(s, mentee)[1];
    const chosen = chooseMentor(chooseStaff(s, 'now'), mentee.pid, mentor.pid, 'skill');
    const next = withSeed(1, () => simNextDay(chosen));
    expect(me(next).mentorPairs).toMatchObject([{ mentorPid: mentor.pid, menteePid: mentee.pid }]);
    expect(chooseMentor(next, mentee.pid)).toBe(next);
    const left = withSeed(1, () => simNextDay(chooseStaff(s, 'now')));
    expect(me(left).mentorPairs).toHaveLength(1);
  });
});

describe('Buy, sell or hold', () => {
  /** The user's club halfway through a season it has played with one squad. */
  const halfway = () => {
    const s = withSeed(2, () => simNextDay(league()));
    s.day = HOLD_FROM_DAY;
    s.tradeOffers = [];
    return s;
  };

  it('rewards a squad that stayed together, from the second half on', () => {
    const s = halfway();
    expect(midseasonOpen(s)).toBe(true);
    expect(choiceEdge(s, s.userTid).hold).toBe(0);
    s.day += 1;
    expect(choiceEdge(s, s.userTid).hold).toBe(HOLD_EDGE);
    const other = s.teams.find((t) => t.tid !== s.userTid)!;
    expect(choiceEdge(s, other.tid).hold).toBe(squadHeld(s, other) ? HOLD_EDGE : 0);
  });

  it('is lost by any move, and the question goes with it', () => {
    const s = halfway();
    s.day += 1;
    const bench = squad(s).sort((a, b) => b.rosterSlot - a.rosterSlot)[0];
    const next = releasePlayer(s, bench.pid);
    expect(squad(next)).toHaveLength(squad(s).length - 1);
    expect(choiceEdge(next, s.userTid).hold).toBe(0);
    expect(midseasonOpen(next)).toBe(false);
  });

  it('is asked once, and holding turns offers away', () => {
    const s = halfway();
    const held = takeStance(s, 'hold');
    expect(held.tradeOffers).toEqual([]);
    expect(midseasonOpen(held)).toBe(false);
    expect(answerMidseason(held, 'buy')).toBe(held);
  });
});

describe('Safe or bold', () => {
  it('is worth a little less than playing safe on the odds alone', () => {
    for (const chance of [0.3, 0.4, 0.5, 0.6, 0.7]) {
      const { gain, cost } = boldStakes(chance);
      const worth = chance * gain - (1 - chance) * cost;
      expect(worth).toBeLessThan(SAFE_EDGE);
      expect(worth).toBeGreaterThan(SAFE_EDGE - 3);
    }
  });

  it('defaults to safe', () => {
    withSeed(6, () => {
      const s = playTo(createNewLeague(), 'PLAYOFFS');
      s.userTid = s.playoffs.find((x) => x.highSeedTid >= 0 && x.lowSeedTid >= 0)!.highSeedTid;
      const series = userSeries(s)!;
      expect(seriesPlanOf(s, series.id)).toBe('safe');
      expect(boldChance(s, series)).toBeGreaterThan(0);
      expect(boldChance(s, series)).toBeLessThan(1);
      const bold = planSeries(s, series, 'bold');
      expect(seriesPlanOf(bold, series.id)).toBe('bold');
      const played = simNextDay(bold);
      expect(planSeries(played, { ...series, started: true }, 'safe')).toBe(played);
      expect(played.decisions!.series[0].right).toBeTypeOf('boolean');
    });
  }, 60_000);
});

describe('Cornerstone', () => {
  it('signs cheap for four years, then can’t be traded or released for two seasons', () => {
    withSeed(3, () => {
      const s = playTo(createNewLeague(), 'RESIGNING');
      me(s).cash = 5000;
      s.settings.capType = 'soft';
      // Someone paid more than the minimum, so there is a discount to see
      const p = [...squad(s)].sort((a, b) => b.ratings.ovr - a.ratings.ovr)[0];
      p.age = 24;
      p.contract.exp = s.season;
      p.tradeRequested = undefined;
      const price = askingPrice(s, p).amount;
      const res = signCornerstone(s, p.pid);
      expect(res.error).toBeUndefined();
      const signed = res.state.players.find((x) => x.pid === p.pid)!;
      expect(signed.contract).toMatchObject({ amount: cornerstonePrice(price, s.settings.minContract), exp: s.season + CORNERSTONE_YEARS });
      expect(signed.contract.amount).toBeLessThan(price);
      expect(cornerstoneOf(res.state, s.userTid)?.pid).toBe(p.pid);
      expect(squad(releasePlayer(res.state, p.pid)).some((x) => x.pid === p.pid)).toBe(true);
      const foe = res.state.players.find((x) => x.tid !== s.userTid && x.tid >= 0)!;
      expect(executeTrade(res.state, s.userTid, foe.tid, [p.pid], [foe.pid]).ok).toBe(false);
      // One at a time
      const second = squad(res.state).find((x) => x.pid !== p.pid)!;
      Object.assign(second, { age: 25, contract: { ...second.contract, exp: s.season } });
      expect(cornerstoneProblem(res.state, second)).toContain(signed.ign);
      res.state.season += CORNERSTONE_LOCK + 1;
      expect(isCornerstone(res.state, signed)).toBe(false);
    });
  }, 60_000);
});

describe('The season review', () => {
  it('says what each choice did once the season is over', () => {
    withSeed(8, () => {
      const s = playTo(chooseStaff(chooseAim(createNewLeague(), 'compete'), 'now'), 'PRESEASON');
      const review = latestReview(s)!;
      expect(review.lines.map((l) => l.choice)).toEqual(expect.arrayContaining(['Compete', 'Win now']));
      expect(review.lines.every((l) => l.text.length > 0 && !/undefined|NaN/.test(l.text))).toBe(true);
    });
  }, 60_000);
});

describe('Saves from before these choices', () => {
  it('load, lose the old boosts and can be played on', () => {
    const old = league();
    Object.assign(old.teams[1], { scrimFocus: 'laning', specialist: { season: old.season, kind: 'closer', name: 'x' }, sponsor: { season: old.season, id: 'safe' } });
    Object.assign(me(old), { perks: { season: old.season, ids: ['bootcamp'] } });
    const cash = me(old).cash;
    const s = hydrateLeague(structuredClone(old));
    expect(JSON.stringify(s.teams)).not.toMatch(/scrimFocus|specialist|sponsor|perks/);
    expect(me(s).cash).toBeGreaterThan(cash);
    const next = withSeed(1, () => simNextDay(s));
    expect(next.games.length).toBeGreaterThan(0);
  });
});
