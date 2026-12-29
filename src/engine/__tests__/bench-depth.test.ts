import { describe, expect, it } from 'vitest';
import { createNewLeague, simNextDay, simToPhaseEnd } from '../league';
import { getPlayerDevStatus, getYearOdds } from '../archetypes';
import { benchPlayers, FRESH_SHARE, inPlayoffs, playoffWear, workload } from '../workload';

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
      expect(workload(state, p).share).toBeGreaterThan(FRESH_SHARE);
      expect(playoffWear(state, p)).toBeGreaterThan(0.02);
      expect(playoffWear(state, p)).toBeLessThanOrEqual(0.075);
    }
    // The news and the season review only mention it if the club made the playoffs
    const played = inPlayoffs(state, 0);
    expect(state.events.some((e) => e.id === `worn-${state.season}`)).toBe(played);
    expect(state.wornLog ?? []).toHaveLength(played ? 5 : 0);
  });

  it('keeps a club with two subs close to fresh', () => {
    const state = toPlayoffs(0);
    const worn = state.players.filter((p) => p.tid === 0).map((p) => workload(state, p).wear).filter((w) => w > 0);
    expect(worn.length).toBeLessThanOrEqual(2);
    for (const w of worn) expect(w).toBeLessThan(0.04);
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
