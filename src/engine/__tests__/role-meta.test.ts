import { describe, expect, it } from 'vitest';
import { PlayerRatings, RatingKey, Role, ROLES } from '../../types';
import { simulateGame } from '../gameSim';
import { createNewLeague } from '../league';
import { calcOvr, RATING_KEYS } from '../ratings';
import { carriesOf, DUTY_POINTS, dutyOf, roleFit, rolePoints, SELFISH_KEYS, sideRolePoints, TEAM_KEYS } from '../roleMeta';
import { withSeed } from '../../utils/seededRandom';

const league = withSeed(5, () => createNewLeague());
const template = league.players[0];
let pid = 9000;

/** A player at a set OVR who leans selfish (above zero), to the team (below zero) or neither. */
function build(role: Role, lean = 0, ovr = 60) {
  const ratings = { ...template.ratings } as PlayerRatings;
  for (const key of RATING_KEYS) {
    const side = SELFISH_KEYS.includes(key as RatingKey) ? 1 : TEAM_KEYS.includes(key as RatingKey) ? -1 : 0;
    ratings[key] = 60 + (side * lean) / 2;
  }
  for (let i = 0; i < 100; i++) {
    const off = ovr - calcOvr(ratings, role);
    if (off === 0) break;
    for (const key of RATING_KEYS) ratings[key] += off;
  }
  ratings.ovr = ovr;
  return {
    ...template,
    pid: pid++,
    role,
    secondaryRole: undefined,
    ratings,
    champMastery: Object.fromEntries(league.champions.map((c) => [c.id, 65])),
    traits: [],
    yearsWithTeam: 0,
    stats: [],
  };
}

const SEASON = 2026;
const flat = (ovr = 60) => ROLES.map((role) => build(role, 0, ovr));
const fitting = () => ROLES.map((role) => build(role, dutyOf(role, SEASON) === 'carry' ? 20 : -20));

/** Share of games the first five wins, changing sides each game. */
function winRate(mine: ReturnType<typeof flat>, theirs: ReturnType<typeof flat>, games: number, roleMeta = true) {
  let wins = 0;
  withSeed(11, () => {
    for (let i = 0; i < games; i++) {
      const blue = i % 2 === 0;
      const game = simulateGame({
        gid: i,
        season: SEASON,
        day: 1,
        blueTeam: league.teams[0],
        redTeam: league.teams[1],
        blueStarters: blue ? mine : theirs,
        redStarters: blue ? theirs : mine,
        champions: league.champions,
        context: { plans: ['fight', 'fight'], roleMeta },
      });
      if ((blue ? game.blue : game.red).won) wins += 1;
    }
  });
  return wins / games;
}

describe('the role meta', () => {
  it('names two carries a season, changes one at a time and never asks a support to carry', () => {
    const turns: Partial<Record<Role, number>> = {};
    for (let season = 2026; season < 2032; season++) {
      const now = carriesOf(season);
      expect(new Set(now).size).toBe(2);
      expect(now).not.toContain('SUP');
      expect(now.filter((r) => carriesOf(season + 1).includes(r))).toHaveLength(1);
      expect(ROLES.filter((r) => dutyOf(r, season) === 'support')).toHaveLength(3);
      for (const r of now) turns[r] = (turns[r] ?? 0) + 1;
    }
    expect(turns).toEqual({ TOP: 3, JGL: 3, MID: 3, ADC: 3 });
  });

  it('only ever adds, and more for a carry', () => {
    const selfish = build('MID', 30);
    const team = build('MID', -30);
    const carrySeason = 2026;
    const supportSeason = 2028;
    expect(rolePoints(selfish, 'MID', carrySeason)).toBe(DUTY_POINTS.carry);
    expect(rolePoints(team, 'MID', carrySeason)).toBe(0);
    expect(rolePoints(team, 'MID', supportSeason)).toBe(DUTY_POINTS.support);
    expect(rolePoints(selfish, 'MID', supportSeason)).toBe(0);
    expect(rolePoints(build('MID'), 'MID', carrySeason)).toBe(0);
    expect(roleFit(build('MID', 10), 'MID', carrySeason)).toBeCloseTo(0.5, 1);
    expect(DUTY_POINTS.carry).toBeGreaterThan(DUTY_POINTS.support);
    expect(sideRolePoints(fitting(), SEASON)).toBeCloseTo((2 * DUTY_POINTS.carry + 3 * DUTY_POINTS.support) / 5, 5);
  });

  it('helps a five that fits, and a much better five still beats it', () => {
    const mine = fitting();
    const without = winRate(mine, flat(), 1500, false);
    const withIt = winRate(mine, flat(), 1500);
    expect(withIt).toBeGreaterThan(without + 0.07);
    expect(winRate(mine, flat(68), 1500)).toBeLessThan(0.5);
  }, 60_000);
});
