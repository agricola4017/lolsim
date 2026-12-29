import { describe, expect, it } from 'vitest';
import { LeagueState, Player } from '../../types';
import { withSeed } from '../../utils/seededRandom';
import { simulateGame } from '../gameSim';
import { summarizeImpact } from '../impact';
import { advancePhase, createNewLeague, simToPhaseEnd } from '../league';
import { getTeamStarters, RATING_KEYS } from '../ratings';
import { hydrateLeague } from '../storage';
import { ensureTraits, TRAITS } from '../traits';

/** The same player moved to an exact OVR with no traits. */
function atOvr(p: Player, ovr: number): Player {
  const copy = structuredClone(p);
  const shift = ovr - copy.ratings.ovr;
  for (const key of RATING_KEYS) copy.ratings[key] += shift;
  copy.ratings.ovr = ovr;
  copy.traits = [];
  delete copy.streak;
  return copy;
}

const correlation = (a: number[], b: number[]) => {
  const mean = (v: number[]) => v.reduce((x, y) => x + y, 0) / v.length;
  const ma = mean(a);
  const mb = mean(b);
  let both = 0;
  let va = 0;
  let vb = 0;
  for (let i = 0; i < a.length; i++) {
    both += (a[i] - ma) * (b[i] - mb);
    va += (a[i] - ma) ** 2;
    vb += (b[i] - mb) ** 2;
  }
  return both / Math.sqrt(va * vb);
};

describe('Impact', () => {
  it('barely moves when the same star has weak or strong teammates', () => {
    const impacts = withSeed(5, () => {
      const s = createNewLeague();
      const opponents = getTeamStarters(s.players, 3).map((p) => atOvr(p, 55));
      return [44, 68].map((mates) => {
        const squad = getTeamStarters(s.players, 0).map((p, i) => atOvr(p, i === 2 ? 72 : mates));
        let total = 0;
        const games = 1200;
        for (let g = 0; g < games; g++) {
          const blue = g % 2 === 0;
          const game = simulateGame({
            gid: g,
            season: 2026,
            day: 1,
            blueTeam: s.teams[blue ? 0 : 3],
            redTeam: s.teams[blue ? 3 : 0],
            blueStarters: blue ? squad : opponents,
            redStarters: blue ? opponents : squad,
            champions: s.champions,
          });
          total += (blue ? game.blue : game.red).players[2].impact!;
        }
        return total / games;
      });
    });
    // About 5 points on average; which star the seed deals moves it between 3 and 7
    expect(Math.abs(impacts[0] - impacts[1])).toBeLessThan(12);
    expect(impacts[0]).toBeGreaterThan(100);
  }, 30_000);

  it('tracks ratings without copying them', () => {
    const ovr: number[] = [];
    const impact: number[] = [];
    let streaking = 0;
    let starters = 0;
    for (const seed of [11, 12]) {
      withSeed(seed, () => {
        let s: LeagueState = createNewLeague();
        while (s.phase !== 'REGULAR_SEASON') s = advancePhase(s);
        s = simToPhaseEnd(s);
        for (const p of s.players) {
          if (p.tid >= 0 && p.rosterSlot < 5) {
            starters++;
            if (p.streak) streaking++;
          }
          const season = summarizeImpact(p.stats.filter((l) => !l.playoffs));
          if (!season || season.gp < 16) continue;
          ovr.push(p.ratings.ovr);
          impact.push(season.impact);
        }
      });
    }
    expect(correlation(ovr, impact)).toBeGreaterThan(0.65);
    // About 0.86 on average, and up to 0.9 in single samples, since ratings decide who gets the credit
    expect(correlation(ovr, impact)).toBeLessThan(0.91);
    expect(streaking / starters).toBeGreaterThan(0.07);
    expect(streaking / starters).toBeLessThan(0.3);
  }, 60_000);
});

describe('Hidden traits', () => {
  it('are spread about 45, 40 and 15 percent, and never double up on a situation', () => {
    const s = withSeed(3, () => createNewLeague());
    const counts = [0, 0, 0];
    for (let i = 0; i < 2000; i++) {
      const p: Player = { ...s.players[i % s.players.length], pid: i, traits: undefined };
      ensureTraits(p);
      counts[p.traits!.length]++;
      expect(new Set(p.traits!.map((t) => TRAITS[t.id].situation)).size).toBe(p.traits!.length);
    }
    expect(counts[0] / 2000).toBeCloseTo(0.45, 1);
    expect(counts[1] / 2000).toBeCloseTo(0.4, 1);
    expect(counts[2] / 2000).toBeCloseTo(0.15, 1);
  });

  it('come out the same every time an older save is loaded', () => {
    const s = withSeed(3, () => createNewLeague());
    const strip = () => {
      const copy = structuredClone(s);
      for (const p of copy.players) {
        delete p.traits;
        delete p.rumor;
      }
      return hydrateLeague(copy).players.map((p) => p.traits);
    };
    expect(strip()).toEqual(strip());
    expect(strip()).toEqual(s.players.map((p) => p.traits));
  });
});
