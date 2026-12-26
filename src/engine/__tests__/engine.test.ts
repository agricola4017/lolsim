import { describe, expect, it } from 'vitest';
import {
  advancePhase,
  createNewLeague,
  godModeBulkAddFreeAgents,
  godModeBulkRelease,
  godModeEditPlayer,
  setMentorPair,
  setTeamScrimFocus,
  simNextDay,
  simPlayoffGame,
  simToPhaseEnd,
  updateGodModeSettings,
} from '../league';
import { simulateGame } from '../gameSim';
import { calcOvr, effectiveRating, limitRating, RATING_KEYS } from '../ratings';

describe('LoLSim Core Engine', () => {
  it('initializes a valid 12-team league with 22-game regular season schedule', () => {
    const state = createNewLeague();
    expect(state.teams).toHaveLength(12);
    expect(state.champions.length).toBeGreaterThanOrEqual(60);
    expect(state.schedule).toHaveLength(132); // 12 teams * 22 games / 2
    for (const t of state.teams) {
      const own = state.schedule.filter((g) => g.blueTid === t.tid || g.redTid === t.tid);
      expect(own).toHaveLength(22);
      expect(new Set(own.map((g) => g.day)).size).toBe(22);
    }
    expect(state.phase).toBe('REGULAR_SEASON');

    // Every team should have at least 5 starters
    for (const t of state.teams) {
      const roster = state.players.filter((p) => p.tid === t.tid);
      expect(roster.length).toBeGreaterThanOrEqual(5);
    }
  });

  it('clamps normal ratings to 100 while allowing arbitrarily high uncapped God Mode stats safely', () => {
    expect(limitRating(150, false)).toBe(100);
    expect(limitRating(-20, false)).toBe(0);
    expect(limitRating(9999, true)).toBe(9999);

    // effectiveRating is strictly monotonic and finite even for astronomical God Mode stats
    expect(effectiveRating(50)).toBe(50);
    expect(effectiveRating(100)).toBe(100);
    expect(effectiveRating(250)).toBeGreaterThan(100);
    expect(effectiveRating(9999)).toBeGreaterThan(effectiveRating(250));
    expect(Number.isFinite(effectiveRating(999999))).toBe(true);

    // Simulate a match with a 9999-rated God Mode superteam vs normal team — zero NaN/Infinity/stalls!
    let state = createNewLeague();
    state = updateGodModeSettings(state, { enabled: true });
    const team0Starters = state.players.filter((p) => p.tid === 0).slice(0, 5);
    const superRatings: Record<string, number> = {};
    for (const k of RATING_KEYS) superRatings[k] = 9999;

    for (const p of team0Starters) {
      state = godModeEditPlayer(state, p.pid, {
        ratings: superRatings,
        pot: 9999,
      });
    }

    const updatedT0 = state.players.filter((p) => p.tid === 0).slice(0, 5);
    expect(updatedT0[0].ratings.ovr).toBe(9999);
    expect(calcOvr(updatedT0[0].ratings, updatedT0[0].role)).toBe(9999);

    const t1Starters = state.players.filter((p) => p.tid === 1).slice(0, 5);
    const game = simulateGame({
      gid: 1,
      season: state.season,
      day: 1,
      blueTeam: state.teams[0],
      redTeam: state.teams[1],
      blueStarters: updatedT0,
      redStarters: t1Starters,
      champions: state.champions,
    });

    expect(game.durationMin).toBeGreaterThanOrEqual(1);
    expect(game.durationMin).toBeLessThanOrEqual(55);
    expect(Number.isFinite(game.blue.gold)).toBe(true);
    expect(Number.isFinite(game.blue.damage)).toBe(true);
    for (const pb of [...game.blue.players, ...game.red.players]) {
      expect(Number.isFinite(pb.dpm)).toBe(true);
      expect(Number.isFinite(pb.mvpScore)).toBe(true);
      expect(Number.isFinite(pb.goldDiff15)).toBe(true);
      expect(Number.isFinite(pb.visionScore)).toBe(true);
    }
  });

  it('simulates a full season through Playoffs, Awards, Interactive Progression, and into Season 2', () => {
    let state = createNewLeague();

    // Configure interactive scrim focus & mentorship on user team
    state = setTeamScrimFocus(state, 0, 'laning');
    const roster = state.players.filter((p) => p.tid === 0);
    state = setMentorPair(state, 0, roster[0].pid, roster[roster.length - 1].pid);

    // Sim full regular season
    state = simToPhaseEnd(state);
    expect(state.phase).toBe('PLAYOFFS');
    expect(state.playoffs).toHaveLength(5);

    // Test individual spectator playoff game sim
    const qf1 = state.playoffs[0];
    const single = simPlayoffGame(state, qf1.id);
    expect(single.game).toBeDefined();
    state = single.nextState;

    // Sim rest of playoffs -> enters Worlds International Championship!
    state = simToPhaseEnd(state);
    expect(state.phase).toBe('WORLDS_PREP');
    state = simToPhaseEnd(simToPhaseEnd(state));
    expect(state.phase).toBe('WORLDS');
    expect(state.awards).toHaveLength(1);
    expect(state.awards[0].mvp).toBeDefined();
    expect(state.awards[0].finalsMvp).toBeDefined();
    expect(state.awards[0].allLeagueFirst).toHaveLength(5);
    expect(state.awards[0].allLeagueSecond).toHaveLength(5);
    expect(state.awards[0].allLeagueThird).toHaveLength(5);

    // Sim Worlds Championship -> transitions to Re-Signing!
    state = simToPhaseEnd(state);
    expect(state.phase).toBe('RESIGNING');
    expect(state.worldsHistory?.length).toBe(1);

    // Advance through Re-Signing -> Free Agency -> Season 2 Preseason
    state = advancePhase(state);
    expect(state.phase).toBe('FREE_AGENCY');
    state = advancePhase(state);
    expect(state.phase).toBe('PRESEASON');
    expect(state.season).toBe(2027);
    expect(state.lastProgressionReport.length).toBeGreaterThan(0);

    // Start Season 2 and sim Day 1
    state = advancePhase(state);
    expect(state.phase).toBe('REGULAR_SEASON');
    state = simNextDay(state);
    expect(state.day).toBe(1);
  }, 30_000);

  it('supports God Mode bulk add free agents and filtered bulk release with no penalty', () => {
    let state = createNewLeague();
    const initialCount = state.players.length;
    const cashBefore = state.teams[0].cash;

    state = godModeBulkAddFreeAgents(state, {
      count: 15,
      role: 'MID',
      minAge: 18,
      maxAge: 21,
      minOvr: 110,
      maxOvr: 130,
      minPot: 130,
      maxPot: 150,
      region: 'KR',
      archetype: 'mechanical_prodigy',
    });
    expect(state.players.length).toBe(initialCount + 15);
    const added = state.players.slice(-15);
    expect(added.every((p) => p.role === 'MID' && p.tid === -1)).toBe(true);

    const { state: afterRelease, releasedCount } = godModeBulkRelease(state, {
      tid: 0,
      role: 'ANY',
      maxOvr: 999,
      noPenalty: true,
    });
    expect(releasedCount).toBeGreaterThanOrEqual(5);
    expect(afterRelease.teams[0].cash).toBe(cashBefore);
  });
});
