import { describe, expect, it } from 'vitest';
import { withSeed } from '../../utils/seededRandom';
import { simulateGame } from '../gameSim';
import { createNewLeague, godModeAutoPlaySeasons } from '../league';
import { nextStyles, STYLES, teamEdge } from '../meta';

describe('Yearly meta', () => {
  it('starts with one strong and one weak style, and an edge for every club', () => {
    const s = createNewLeague();
    expect(s.meta!.strong).not.toBe(s.meta!.weak);
    for (const t of s.teams) {
      expect(STYLES).toContain(t.style);
      const edge = teamEdge(s, t.tid);
      expect(edge.season).toBeGreaterThanOrEqual(-3);
      expect(edge.season).toBeLessThanOrEqual(9);
      expect(edge.playoffs).toBeLessThanOrEqual(edge.season);
    }
  });

  it('boosts the worst style and never repeats the strong or weak one', () => {
    const meta = { season: 2026, strong: 'lane' as const, weak: 'fight' as const };
    const table = [
      { style: 'lane' as const, games: 10, wins: 1, expected: 5 },
      { style: 'fight' as const, games: 10, wins: 9, expected: 5 },
      { style: 'objectives' as const, games: 10, wins: 5, expected: 5 },
    ];
    expect(nextStyles(meta, table)).toEqual({ strong: 'objectives', weak: 'lane' });
  });

  it('patches each year', () => {
    withSeed(3, () => {
      let s = createNewLeague();
      let last = s.meta!;
      for (let year = 0; year < 3; year++) {
        s = godModeAutoPlaySeasons(s, 1);
        expect(s.meta!.season).toBe(s.season);
        expect(s.meta!.strong).not.toBe(last.strong);
        expect(s.meta!.weak).not.toBe(last.weak);
        last = s.meta!;
      }
    });
  }, 60_000);

  // One point of edge should be worth about one point of win chance
  it('moves win chance by about the edge it claims', () => {
    const s = createNewLeague();
    const [a, b] = s.teams;
    const five = (tid: number) => s.players.filter((p) => p.tid === tid && p.rosterSlot < 5).sort((x, y) => x.rosterSlot - y.rosterSlot);
    const rate = (edge: [number, number]) =>
      withSeed(11, () => {
        let wins = 0;
        const games = 3000;
        for (let i = 0; i < games; i++) {
          const g = simulateGame({
            gid: i, season: 2026, day: 1, blueTeam: a, redTeam: b,
            blueStarters: five(a.tid), redStarters: five(a.tid).map((p) => ({ ...p, pid: p.pid + 9000 })), champions: s.champions, context: { edge },
          });
          if (g.winnerTid === a.tid) wins += 1;
        }
        return (100 * wins) / games;
      });
    const swing = (rate([9, 0]) - rate([0, 9])) / 2;
    console.log('win chance swing for 9 points of edge', swing, rate([0, 0]));
    expect(swing).toBeGreaterThan(4);
    expect(swing).toBeLessThan(16);
  }, 120_000);
});
