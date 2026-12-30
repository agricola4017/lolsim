import { describe, expect, it } from 'vitest';
import { createNewLeague, simNextDay, simToPhaseEnd } from '../league';
import { getPlayerDevStatus, getYearOdds } from '../archetypes';
import { benchPlayers, inPlayoffs, MAX_WEAR, playoffWear, wearFor, workload } from '../workload';
import { regularLineup } from '../benchCalls';
import { getTeamStarters } from '../ratings';

const toPlayoffs = (subsDropped: number) => {
  const state = createNewLeague({ userTid: 0 });
  let dropped = 0;
  for (const p of state.players) {
    if (p.tid === 0 && p.rosterSlot >= 5 && dropped < subsDropped) {
      p.tid = -1;
      dropped++;
    }
  }
  return simToPhaseEnd(state);
};

describe('bench depth', () => {
  it('wears starters who played every match, and tells the user', () => {
    const state = toPlayoffs(2);
    expect(state.phase).toBe('PLAYOFFS');
    const mine = state.players.filter((p) => p.tid === 0);
    expect(mine).toHaveLength(5);
    for (const p of mine) {
      expect(workload(state, p).played).toBeGreaterThan(workload(state, p).limit);
      expect(playoffWear(state, p)).toBeGreaterThan(0);
      expect(playoffWear(state, p)).toBeLessThanOrEqual(MAX_WEAR);
    }
    // The news and the season review only mention it if the club made the playoffs
    const played = inPlayoffs(state, 0);
    expect(state.events.some((e) => e.id === `worn-${state.season}`)).toBe(played);
    expect(state.wornLog ?? []).toHaveLength(played ? 5 : 0);
  });

  it('wears low stamina sooner and harder, and lets an early run of matches go', () => {
    expect(wearFor(10, 10, 50)).toBe(0);
    expect(wearFor(30, 30, 35)).toBeGreaterThan(wearFor(30, 30, 50));
    expect(wearFor(30, 30, 50)).toBeGreaterThan(wearFor(30, 30, 75));
    expect(wearFor(25, 30, 35)).toBeGreaterThan(wearFor(25, 30, 75));
    expect(wearFor(30, 30, 0)).toBeLessThanOrEqual(MAX_WEAR);
  });

  it('weakens a worn starter in a regular-season match', () => {
    const state = createNewLeague({ userTid: 0 });
    for (const p of state.players) if (p.tid === 0 && p.rosterSlot >= 5) p.tid = -1;
    const five = getTeamStarters(state.players, 0);
    const fresh = regularLineup(state, 0, five).map((p) => p.ratings.lastHitting);
    state.teams.find((t) => t.tid === 0)!.wins = 20;
    for (const p of five) {
      p.ratings.stamina = 40;
      p.stats = [{ ...p.stats[0], season: state.season, tid: 0, playoffs: false, gp: 20 }];
    }
    regularLineup(state, 0, five).forEach((p, i) => expect(p.ratings.lastHitting).toBeLessThan(fresh[i]));
  });

  it('only wears a club with two subs a little', () => {
    const state = toPlayoffs(0);
    for (const p of state.players.filter((x) => x.tid === 0)) expect(workload(state, p).wear).toBeLessThanOrEqual(0.045);
  });

  it('does not wear anyone in a save that was mid-season when the rule arrived', () => {
    const state = createNewLeague({ userTid: 0 });
    delete state.restRule;
    const done = simToPhaseEnd(state);
    for (const p of done.players) expect(playoffWear(done, p)).toBe(0);
  });

  it('names a Sixth Man who came off a bench', () => {
    let state = toPlayoffs(0);
    const season = state.season;
    const offBench = benchPlayers(state.games.filter((g) => g.season === season && !g.playoffs));
    const picked = state.regularAwards!.sixthMan!;
    expect(offBench.get(picked.tid)!.has(picked.pid)).toBe(true);
    for (let i = 0; i < 40 && state.phase === 'PLAYOFFS'; i++) state = simNextDay(state);
    const winner = state.players.find((p) => p.pid === picked.pid)!;
    expect(winner.awards.some((a) => a.type === 'Sixth Man of the Year')).toBe(true);
  });

  it('never holds a few games off the bench against growth', () => {
    const base = { age: 19, archetype: 'exciting_newbie' as const, ovr: 45, pot: 70 };
    const none = getYearOdds({ ...base, gp: 0 }).gain;
    const unknown = getYearOdds({ ...base }).gain;
    expect(none).toBeLessThan(unknown);
    for (const gp of [1, 4, 7]) expect(getYearOdds({ ...base, gp }).gain).toBeCloseTo(unknown, 10);
    const state = createNewLeague();
    const veteran = { ...state.players[0], age: 29, rosterSlot: 6, stats: [{ ...state.players[0].stats[0], season: state.season, gp: 2 }] };
    expect(getPlayerDevStatus(veteran, state.season).cushionStatus).not.toBe('At Risk');
    expect(getPlayerDevStatus(veteran, state.season).playingTimeTier).toBe('Rotation');
  });
});
