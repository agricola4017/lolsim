import { describe, expect, it } from 'vitest';
import { GameRecord } from '../../types';
import { getLiveGame } from '../../utils/liveGame';
import { eventDelays, eventSeconds } from '../../utils/livePace';
import { findGame, getMatchTeams, getSeriesScore } from '../../utils/matchLookup';
import { withSeed } from '../../utils/seededRandom';
import { simulateGame } from '../gameSim';
import { simRemainingWorlds } from '../international';
import { createNewLeague, simToPhaseEnd } from '../league';
import { estimateLiveWinChance, estimateWinChance } from '../odds';
import { getGameBadges } from '../playerGameBadges';
import { getTeamStarters } from '../ratings';

/** Every pairing of a new league's teams, once on each side. */
function playRoundRobin(): { game: GameRecord; ovrDiff: number }[] {
  const s = createNewLeague();
  const line = s.teams.map((t) => getTeamStarters(s.players, t.tid));
  const ovr = line.map((ps) => ps.reduce((sum, p) => sum + p.ratings.ovr, 0) / 5);
  return s.teams.flatMap((blueTeam, a) =>
    s.teams.flatMap((redTeam, b) => {
      if (a === b) return [];
      const game = simulateGame({
        gid: a * 100 + b,
        season: s.season,
        day: 1,
        blueTeam,
        redTeam,
        blueStarters: line[a],
        redStarters: line[b],
        champions: s.champions,
      });
      return [{ game, ovrDiff: ovr[a] - ovr[b] }];
    })
  );
}

// Enough round robins that the rare numbers, like 1,000 DPM games, don't hang on the seed
const matches = withSeed(11, () => Array.from({ length: 15 }, playRoundRobin).flat());
const games = matches.map((m) => m.game);
const average = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;

describe('Match numbers', () => {
  it('look like real League of Legends', () => {
    const players = games.flatMap((g) => [...g.blue.players, ...g.red.players]);
    const dpmOf = (role: string) =>
      average(players.filter((p) => p.role === role).map((p) => p.dpm));
    for (const role of ['TOP', 'JGL', 'MID', 'ADC']) {
      expect(dpmOf(role)).toBeGreaterThan(300);
      expect(dpmOf(role)).toBeLessThan(800);
    }
    expect(players.filter((p) => p.dpm >= 1000).length / games.length).toBeLessThan(0.05);

    // ADCs lead damage often, but not in most games
    const adcLeads = games.filter((g) => {
      const all = [...g.blue.players, ...g.red.players];
      return all.reduce((best, p) => (p.dpm > best.dpm ? p : best)).role === 'ADC';
    });
    expect(adcLeads.length / games.length).toBeGreaterThan(0.25);
    expect(adcLeads.length / games.length).toBeLessThan(0.55);
  });

  it('gives one badge per player and one or two per game', () => {
    const perGame = games.map((g) => {
      const badges = [...getGameBadges(g).values()].map((p) => p.badges.length);
      expect(Math.max(...badges)).toBeLessThanOrEqual(1);
      return badges.reduce((sum, n) => sum + n, 0);
    });
    expect(average(perGame)).toBeGreaterThan(1.2);
    expect(average(perGame)).toBeLessThan(2.1);
  });
});

describe('Win chance', () => {
  /** Largest gap between stated and actual win rates, in five groups from unlikely to likely. */
  const worstGap = (said: [chance: number, won: boolean][]) =>
    Math.max(
      ...[0, 1, 2, 3, 4].map((k) => {
        const group = said.filter(([p]) => Math.min(4, Math.floor(p * 5)) === k);
        if (group.length < 40) return 0;
        return Math.abs(average(group.map(([p]) => p)) - average(group.map(([, w]) => Number(w))));
      })
    );

  it('matches how often teams really win', () => {
    // The groups hold about 130 matches each, so allow for luck
    const pregame = matches.map(({ game, ovrDiff }): [number, boolean] => [
      estimateWinChance(ovrDiff),
      game.blue.won,
    ]);
    expect(worstGap(pregame)).toBeLessThan(0.12);

    const at20 = games.flatMap((g): [number, boolean][] => {
      const point = g.goldTimeline.find((p) => p.min === 20);
      return point?.win === undefined ? [] : [[point.win / 100, g.blue.won]];
    });
    expect(at20.length).toBeGreaterThan(500);
    expect(worstGap(at20)).toBeLessThan(0.12);
  });

  it('is even in an even game and rises with every lead', () => {
    const even = {
      minute: 25,
      strengthDiff: 0,
      goldDiff: 0,
      towerDiff: 0,
      dragonDiff: 0,
      buffDiff: 0,
      aliveDiff: 0,
      baseDiff: 0,
    };
    expect(estimateLiveWinChance(even)).toBe(0.5);
    for (const key of Object.keys(even).filter((k) => k !== 'minute')) {
      expect(estimateLiveWinChance({ ...even, [key]: 2 })).toBeGreaterThan(0.5);
    }
  });
});

describe('Watching a match', () => {
  it('ends on the final score, with each player on their final kills, deaths and assists', () => {
    for (const g of games.slice(0, 40)) {
      const end = getLiveGame(g, g.playByPlay.length - 1);
      for (const side of ['blue', 'red'] as const) {
        expect(end[side].kills).toBe(g[side].kills);
        expect(end[side].players.map((p) => p.kda)).toEqual(
          g[side].players.map((p) => [p.kills, p.deaths, p.assists])
        );
      }
    }
  });

  it('never goes backwards', () => {
    for (const g of games.slice(0, 40)) {
      const steps = g.playByPlay.map((_, i) => getLiveGame(g, i));
      for (let i = 1; i < steps.length; i++) {
        expect(steps[i].blue.kills).toBeGreaterThanOrEqual(steps[i - 1].blue.kills);
        expect(steps[i].red.kills).toBeGreaterThanOrEqual(steps[i - 1].red.kills);
        steps[i].blue.players.forEach((p, k) =>
          expect(p.cs).toBeGreaterThanOrEqual(steps[i - 1].blue.players[k].cs)
        );
      }
    }
  });

  it('takes about a minute and a half, with at least a second per play', () => {
    for (const g of games.slice(0, 40)) {
      const delays = eventDelays(g.playByPlay, 1);
      const minutes = delays.reduce((sum, d) => sum + d, 0) / 60_000;
      expect(delays).toHaveLength(g.playByPlay.length - 1);
      expect(Math.min(...delays)).toBeGreaterThanOrEqual(1000);
      expect(minutes).toBeGreaterThan(1.4);
      expect(minutes).toBeLessThan(2.2);
      const seconds = eventSeconds(g.playByPlay);
      expect(seconds).toEqual([...seconds].sort((a, b) => a - b));
      expect(eventDelays(g.playByPlay, 4)[0]).toBeCloseTo(delays[0] / 4);
    }
  });

  it('still works for a match saved before scores were recorded', () => {
    const old = structuredClone(games[0]);
    for (const e of old.playByPlay) {
      delete e.score;
      delete e.win;
      delete e.kills;
    }
    const end = getLiveGame(old, old.playByPlay.length - 1);
    expect(end.win).toBeUndefined();
    expect(end.blue.players.every((p) => p.kda === undefined)).toBe(true);
  });
});

describe('Match page', () => {
  it('finds playoff and Worlds matches with their teams and series score', () => {
    const state = withSeed(3, () => {
      let s = createNewLeague();
      while (s.phase !== 'WORLDS') s = simToPhaseEnd(s);
      return simRemainingWorlds(s);
    });
    const worlds = state.worldsHistory![state.worldsHistory!.length - 1];
    const played = [...state.games.filter((g) => g.playoffs), ...worlds.games];
    expect(worlds.games.length).toBeGreaterThan(0);
    for (const g of played) {
      expect(findGame(state, g.gid)).toEqual(g);
      const { blue, red } = getMatchTeams(state, g);
      expect(blue?.name).toBeTruthy();
      expect(red?.name).toBeTruthy();
      const [b, r] = getSeriesScore(state, g)!;
      expect(b + r).toBe(g.gameNumber);
    }
  });
});
