import { describe, expect, it } from 'vitest';
import { withSeed } from '../../utils/seededRandom';
import { simulateGame } from '../gameSim';
import { createNewLeague } from '../league';
import { planOdds } from '../matchPlans';
import { STYLES } from '../meta';
import { getTeamStarters } from '../ratings';
import { veteranBonus, VETERAN_YEARS } from '../veterancy';

describe('Years with the team', () => {
  it('add to a player until the cap', () => {
    const p = getTeamStarters(createNewLeague().players, 0)[0];
    const at = (yearsWithTeam: number) => veteranBonus({ ...p, yearsWithTeam });
    expect(at(0)).toBe(0);
    expect(at(2)).toBeGreaterThan(at(1));
    expect(at(VETERAN_YEARS + 4)).toBe(at(VETERAN_YEARS));
  });

  it('win matches between equal fives', () => {
    const wins = withSeed(5, () => {
      const s = createNewLeague();
      const five = getTeamStarters(s.players, 0);
      const settled = five.map((p) => ({ ...p, yearsWithTeam: VETERAN_YEARS }));
      const fresh = five.map((p) => ({ ...p, yearsWithTeam: 0 }));
      let won = 0;
      for (let g = 0; g < 600; g++) {
        const blue = g % 2 === 0;
        const game = simulateGame({
          gid: g,
          season: 2026,
          day: 1,
          blueTeam: s.teams[0],
          redTeam: { ...s.teams[0], tid: 1 },
          blueStarters: blue ? settled : fresh,
          redStarters: blue ? fresh : settled,
          champions: s.champions,
        });
        if (game.blue.won === blue) won += 1;
      }
      return won / 600;
    });
    expect(wins).toBeGreaterThan(0.58);
    expect(wins).toBeLessThan(0.78);
  });
});

describe('Reading a rival', () => {
  it('never gives one plan away, even when they have read yours', () => {
    const s = createNewLeague();
    const us = s.teams.find((t) => t.tid === s.userTid)!;
    for (const plan of STYLES) {
      us.planLog = { season: s.season, plan, times: 9 };
      for (const team of s.teams.filter((t) => t !== us)) {
        const odds = planOdds(s, team, us);
        expect(Math.max(...Object.values(odds))).toBeLessThanOrEqual(0.551);
        expect(STYLES.reduce((sum, x) => sum + odds[x], 0)).toBeCloseTo(1);
      }
    }
  });
});
