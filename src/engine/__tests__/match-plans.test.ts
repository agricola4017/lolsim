import { describe, expect, it } from 'vitest';
import { GamePlan, LeagueState } from '../../types';
import { withSeed } from '../../utils/seededRandom';
import { spendRivalToken } from '../decisions';
import { createNewLeague, simDays, simToPhaseEnd } from '../league';
import { BEATS, beatenBy, COUNTER_EDGE, counterEdge, habitOf, planFor, planOdds } from '../matchPlans';
import { STYLES } from '../meta';
import { rollText } from '../round2/state';

const league = () => withSeed(3, () => simDays(createNewLeague(), 1));
const call = (state: LeagueState, plan?: GamePlan): LeagueState => ({
  ...state,
  teams: state.teams.map((t) => (t.tid === state.userTid ? { ...t, gamePlan: plan } : t)),
});
const clubs = (state: LeagueState) => ({
  us: state.teams.find((t) => t.tid === state.userTid)!,
  them: state.teams.find((t) => t.tid !== state.userTid)!,
});

describe('Match plans', () => {
  it('each beat one plan and lose to another', () => {
    for (const plan of STYLES) {
      expect(counterEdge(plan, BEATS[plan])).toBe(COUNTER_EDGE);
      expect(counterEdge(BEATS[plan], plan)).toBe(0);
      expect(counterEdge(plan, plan)).toBe(0);
      expect(BEATS[beatenBy(plan)]).toBe(plan);
    }
  });

  it('are read by rivals when you keep calling the same one', () => {
    let s = league();
    const { us, them } = clubs(s);
    const counter = beatenBy('lane');
    const before = planOdds(s, them, us)[counter];
    s = withSeed(4, () => {
      let next = s;
      for (let i = 0; i < 6; i++) next = simDays(call(next, 'lane'), 1);
      return next;
    });
    expect(habitOf(s, clubs(s).us)!.plan).toBe('lane');
    const odds = planOdds(s, clubs(s).them, clubs(s).us);
    expect(odds[counter]).toBeGreaterThan(before);
    expect(STYLES.reduce((sum, p) => sum + odds[p], 0)).toBeCloseTo(1);

    // Leaving it to the coach clears the habit
    s = withSeed(5, () => {
      let next = s;
      for (let i = 0; i < 3; i++) next = simDays(call(next), 1);
      return next;
    });
    expect(habitOf(s, clubs(s).us)).toBeUndefined();
  });

  it('are fixed for the day and follow the odds shown', () => {
    const s = league();
    const { us, them } = clubs(s);
    const odds = planOdds(s, them, us);
    const count: Record<string, number> = {};
    for (let day = 0; day < 4000; day++) {
      const plan = planFor(s, them, us, day);
      expect(planFor(s, them, us, day)).toBe(plan);
      count[plan] = (count[plan] ?? 0) + 1;
    }
    for (const plan of STYLES) expect(count[plan] / 4000).toBeCloseTo(odds[plan], 1);
  });

  it('end with the regular season', () => {
    const s = withSeed(6, () => simToPhaseEnd(call(league(), 'objectives')));
    expect(s.phase).toBe('PLAYOFFS');
    expect(clubs(s).us.gamePlan).toBeUndefined();
    expect(clubs(s).us.planLog).toBeUndefined();
  });
});

describe('Fixed rolls', () => {
  it('are unrelated for texts that differ by one letter', () => {
    let close = 0;
    for (let i = 0; i < 1000; i++) if (Math.abs(rollText(`coach-${i}-1`) - rollText(`coach-${i}-2`)) < 0.1) close += 1;
    expect(close / 1000).toBeCloseTo(0.19, 1);
  });
});

describe('A rival’s growth token', () => {
  it('goes to one of the best other clubs, and only with tougher rivals on', () => {
    const s = structuredClone(league());
    spendRivalToken(s);
    const holders = s.teams.filter((t) => t.choices?.tokenPids?.length);
    expect(holders).toHaveLength(1);
    expect(holders[0].tid).not.toBe(s.userTid);

    const classic = structuredClone(league());
    classic.settings.toughRivals = false;
    spendRivalToken(classic);
    expect(classic.teams.some((t) => t.choices?.tokenPids?.length)).toBe(false);
  });
});
