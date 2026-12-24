import { describe, expect, it } from 'vitest';
import { GameRecord, LeagueState } from '../../types';
import { buildWorldsTournament, simRemainingWorlds, simWorldsGame } from '../international';
import {
  advancePhase,
  createNewLeague,
  getStandings,
  releasePlayer,
  signFreeAgent,
  simPlayoffGame,
  simToPhaseEnd,
  updateGodModeSettings,
} from '../league';
import { getGameBadges } from '../playerGameBadges';

describe('Vision King', () => {
  it('is awarded in some games, but not most', () => {
    const state = simToPhaseEnd(createNewLeague());
    const count = state.games.filter((g) =>
      [...getGameBadges(g).values()].some((p) => p.badges.some((b) => b.id === 'vision'))
    ).length;
    expect(count).toBeGreaterThan(0);
    expect(count / state.games.length).toBeLessThan(0.5);
  }, 30_000);
});

describe('Rookie class', () => {
  it('debuts at the age and rating it was created with', () => {
    let state = updateGodModeSettings(createNewLeague(), { spectatorMode: true });
    const known = new Set(state.players.map((p) => p.pid));
    state.phase = 'RESIGNING';
    state = advancePhase(state);
    const rookies = state.players.filter((p) => !known.has(p.pid));
    expect(rookies.length).toBeGreaterThan(0);
    const before = new Map(rookies.map((p) => [p.pid, { age: p.age, ovr: p.ratings.ovr }]));

    state = advancePhase(state);
    expect(state.phase).toBe('PRESEASON');
    for (const p of state.players.filter((x) => before.has(x.pid))) {
      expect({ age: p.age, ovr: p.ratings.ovr }).toEqual(before.get(p.pid));
      expect(p.ratingsHistory).toHaveLength(1);
      expect(p.ratings.season).toBe(state.season);
    }
  });
});

describe('Playoff seeding', () => {
  it('gives the better seed the home slot in every series', () => {
    let upsetFinals = 0;
    for (let i = 0; i < 12; i++) {
      let state = simToPhaseEnd(createNewLeague());
      let guard = 0;
      while (state.phase === 'PLAYOFFS' && guard++ < 40) {
        const open = state.playoffs.find(
          (s) => s.winnerTid === undefined && s.highSeedTid >= 0 && s.lowSeedTid >= 0
        )!;
        state = simPlayoffGame(state, open.id).nextState;
      }
      const seeds = getStandings(state).map((t) => t.tid);
      for (const s of state.playoffs) {
        expect(s.highSeed).toBeLessThan(s.lowSeed);
        expect(seeds.indexOf(s.highSeedTid) + 1).toBe(s.highSeed);
        expect(seeds.indexOf(s.lowSeedTid) + 1).toBe(s.lowSeed);
      }
      const sf1 = state.playoffs.find((s) => s.id.endsWith('-sf1'))!;
      const final = state.playoffs.find((s) => s.round === 2)!;
      if (final.lowSeedTid === sf1.winnerTid) upsetFinals++;
    }
    expect(upsetFinals).toBeGreaterThan(0);
  }, 90_000);

  it('breaks ties on head-to-head, then kill difference, before OVR', () => {
    const state = createNewLeague();
    const byOvr = getStandings(state).map((t) => t.tid);
    const [best, worst, third] = [byOvr[0], byOvr[9], byOvr[5]];
    for (const t of state.teams) t.wins = t.losses = t.tid === best || t.tid === worst || t.tid === third ? 9 : 0;
    const game = (winner: number, loser: number, winKills: number, loseKills: number) =>
      ({
        season: state.season,
        winnerTid: winner,
        blue: { tid: winner, kills: winKills, players: [] },
        red: { tid: loser, kills: loseKills, players: [] },
      }) as unknown as GameRecord;

    state.games = [game(worst, best, 10, 9)];
    expect(getStandings(state).findIndex((t) => t.tid === worst)).toBeLessThan(
      getStandings(state).findIndex((t) => t.tid === best)
    );

    // One win each, so kill difference decides
    state.games = [game(worst, best, 30, 5), game(best, third, 11, 10), game(third, worst, 11, 10)];
    expect(getStandings(state).filter((t) => t.wins === 9).map((t) => t.tid)).toEqual([worst, third, best]);
  });
});

describe('Worlds trophy', () => {
  it('goes to the squad that entered and played, not to mid-Worlds signings', () => {
    let checked = 0;
    for (let i = 0; i < 40 && checked === 0; i++) {
      let state: LeagueState = createNewLeague({ userTid: 0 });
      for (const p of state.players) {
        if (p.tid === 0) for (const k of Object.keys(p.ratings) as (keyof typeof p.ratings)[]) if (k !== 'season') p.ratings[k] = 95;
      }
      state.worlds = buildWorldsTournament(state, 0, 1, 2);
      state.phase = 'WORLDS';
      const squad = state.players.filter((p) => p.tid === 0).map((p) => p.pid);
      const mine = state.worlds.series.find((s) => s.blueId === 'reg-0' || s.redId === 'reg-0')!;
      state = simWorldsGame(state, mine.id).nextState;

      const released = squad[0];
      state = releasePlayer(state, released, true);
      const signing = state.players.find((p) => p.tid === -1 && p.pid !== released)!.pid;
      const signed = signFreeAgent(state, 0, signing);
      expect(signed.ok).toBe(true);
      state = simRemainingWorlds(signed.state);
      if (state.worlds?.championId !== 'reg-0') continue;

      checked++;
      const winners = state.players
        .filter((p) => p.awards.some((a) => a.type === 'Worlds Champion'))
        .map((p) => p.pid);
      expect(new Set(winners)).toEqual(new Set(squad));
      expect(winners).toContain(released);
      expect(winners).not.toContain(signing);
    }
    expect(checked).toBe(1);
  }, 60_000);
});
