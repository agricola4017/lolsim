import { describe, expect, it } from 'vitest';
import { LeagueState } from '../../types';
import { withSeed } from '../../utils/seededRandom';
import { createNewLeague, simNextDay } from '../league';
import { growthDays, paidThisSeason, runGrowthCheckpoint, runOffseasonProgression } from '../progression';
import { hydrateLeague } from '../storage';

const copy = (s: LeagueState) => structuredClone(s);
const rostered = (s: LeagueState) => s.players.filter((p) => p.tid >= 0);
const lastDay = (s: LeagueState) => Math.max(...s.schedule.map((g) => g.day));

/** A league played up to the given matchday of its first season. */
function playedTo(day: number, settings: Partial<LeagueState['settings']> = {}) {
  let s = createNewLeague();
  Object.assign(s.settings, settings);
  while (s.phase !== 'REGULAR_SEASON' || s.day < day) s = simNextDay(s);
  return s;
}

describe('Mid-season growth', () => {
  it('pays out on two matchdays, a third and two thirds of the way in', () => {
    expect(growthDays(30)).toEqual([10, 20]);
    const s = withSeed(1, () => playedTo(10));
    const moved = rostered(s).filter((p) => paidThisSeason(s, p) !== 0);
    expect(moved.length).toBeGreaterThan(0);
    for (const p of moved) {
      expect(p.growthYear!.beats.every((b) => b.day === 10 && b.why.length > 0)).toBe(true);
      expect(p.ratings.ovr).toBeLessThanOrEqual(Math.max(p.ratings.pot, p.ratings.ovr - paidThisSeason(s, p)));
    }
  });

  it('pays nothing when turned off', () => {
    const s = withSeed(1, () => playedTo(20, { midSeasonGrowth: false }));
    expect(s.players.every((p) => !p.growthYear)).toBe(true);
  });

  it('ends the year where the same luck would have without checkpoints', () => {
    // Raw ratings are spread at random, so compare the OVR each player finishes on. One league is
    // only about a hundred players, so take the share over a few
    const shares = [0, 10, 20].map((k) => {
      const base = withSeed(2 + k, () => playedTo(25, { midSeasonGrowth: false }));
      const draws = new Map<number, { kind: number; size: number }>();
      withSeed(3 + k, () => rostered(base).forEach((p) => draws.set(p.pid, { kind: Math.random(), size: Math.random() })));
      const run = (checkpoints: boolean) => {
        const s = copy(base);
        s.settings.midSeasonGrowth = checkpoints;
        for (const p of rostered(s)) {
          p.growthYear = { season: s.season, ...draws.get(p.pid)!, beats: [], paid: {}, startSkills: [...p.skills] };
        }
        return withSeed(4 + k, () => {
          for (const day of growthDays(lastDay(s))) runGrowthCheckpoint(s, day);
          runOffseasonProgression(s);
          return new Map(s.players.map((p) => [p.pid, p.ratings.ovr]));
        });
      };
      const without = run(false);
      const withThem = run(true);
      const ids = [...draws.keys()];
      return ids.filter((pid) => Math.abs(without.get(pid)! - withThem.get(pid)!) <= 1).length / ids.length;
    });
    expect(shares.reduce((a, b) => a + b, 0) / shares.length).toBeGreaterThan(0.95);
  });

  it('clears the season’s beats in the offseason and reports from the season’s start', () => {
    const s = withSeed(5, () => playedTo(20));
    const p = rostered(s).find((x) => paidThisSeason(s, x) !== 0)!;
    const start = p.ratings.ovr - paidThisSeason(s, p);
    const next = copy(s);
    const { report } = withSeed(6, () => runOffseasonProgression(next));
    expect(next.players.every((x) => !x.growthYear)).toBe(true);
    expect(report.find((r) => r.pid === p.pid)!.oldOvr).toBe(start);
  });

  it('loads a save from before checkpoints and plays on', () => {
    const old = withSeed(10, () => playedTo(5));
    for (const p of old.players) delete p.growthYear;
    const loaded = hydrateLeague(old);
    const played = withSeed(11, () => {
      let s = loaded;
      while (s.day < 10) s = simNextDay(s);
      return s;
    });
    expect(rostered(played).some((p) => p.growthYear)).toBe(true);
  });
});
