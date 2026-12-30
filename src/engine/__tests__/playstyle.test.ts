import { describe, expect, it } from 'vitest';
import { PlayerRatings, RatingKey, Role, ROLES } from '../../types';
import { simulateGame } from '../gameSim';
import { createNewLeague } from '../league';
import { PLAYSTYLES, playstyleOf } from '../playstyle';
import { calcOvr, RATING_KEYS } from '../ratings';
import { withSeed } from '../../utils/seededRandom';

const league = withSeed(5, () => createNewLeague());
const template = league.players[0];
let pid = 9000;

/** A player at OVR 60 who stands out in some ratings. */
function build(role: Role, strong: Partial<Record<RatingKey, number>> = {}) {
  const ratings = { ...template.ratings } as PlayerRatings;
  const spiked = Object.keys(strong).length > 0;
  for (const key of RATING_KEYS) ratings[key] = 60 + (strong[key] ? 10 + 3 * strong[key]! : spiked ? -6 : 0);
  for (let i = 0; i < 100; i++) {
    const off = 60 - calcOvr(ratings, role);
    if (off === 0) break;
    for (const key of RATING_KEYS) ratings[key] += off;
  }
  ratings.ovr = 60;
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

const flat = () => ROLES.map((role) => build(role));

function play(blue: ReturnType<typeof flat>, red: ReturnType<typeof flat>, gid: number) {
  return simulateGame({
    gid,
    season: 2026,
    day: 1,
    blueTeam: league.teams[0],
    redTeam: league.teams[1],
    blueStarters: blue,
    redStarters: red,
    champions: league.champions,
    context: { plans: ['fight', 'fight'] },
  });
}

/** Share of games won by a five with `player` in place of one flat starter, on alternating sides. */
function winRate(player: ReturnType<typeof build>, games = 4000) {
  return withSeed(player.role.length + 17, () => {
    const mine = flat().map((p) => (p.role === player.role ? player : p));
    const theirs = flat();
    let wins = 0;
    for (let i = 0; i < games; i++) {
      const blue = i % 2 === 0;
      const game = play(blue ? mine : theirs, blue ? theirs : mine, i + 1);
      if ((blue ? game.blue : game.red).won) wins++;
    }
    return wins / games;
  });
}

describe('Playstyles', () => {
  it('reads each style from the ratings it is built on', () => {
    for (const style of PLAYSTYLES) {
      expect(playstyleOf(build(style.role, style.mix))?.style.id).toBe(style.id);
    }
    for (const role of ROLES) expect(playstyleOf(build(role))).toBeUndefined();
  });

  it('shows in the box score and the match log', () => {
    const mine = ROLES.map((role) => build(role, PLAYSTYLES.find((s) => s.role === role)!.mix));
    const games = withSeed(3, () => Array.from({ length: 40 }, (_, i) => play(mine, flat(), i + 1)));
    for (const game of games) {
      for (const box of game.blue.players) expect(box.style).toBeDefined();
      for (const box of game.red.players) expect(box.style).toBeUndefined();
    }
    const moments = games.reduce((n, g) => n + g.blue.players.reduce((m, p) => m + (p.styleMoments ?? 0), 0), 0);
    expect(moments / games.length).toBeGreaterThan(3);
  });

  it('keeps every style playable', () => {
    for (const style of PLAYSTYLES) {
      const share = winRate(build(style.role, style.mix), 2000);
      expect(share, style.id).toBeGreaterThan(0.42);
      expect(share, style.id).toBeLessThan(0.62);
    }
  }, 120_000);

  it('favours a team fighter at ADC', () => {
    const fighter = build('ADC', { teamFighting: 2, positioning: 2, fortitude: 2 });
    const thinker = build('ADC', { awareness: 2, leadership: 2, adaptability: 2 });
    expect(winRate(fighter)).toBeGreaterThan(winRate(thinker));
  });
});
