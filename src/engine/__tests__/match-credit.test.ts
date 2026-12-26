import { describe, expect, it } from 'vitest';
import { GamePlayerBox, Player, PlayerRatings } from '../../types';
import { withSeed } from '../../utils/seededRandom';
import { simulateGame } from '../gameSim';
import { createNewLeague } from '../league';
import { getTeamStarters, RATING_KEYS } from '../ratings';

const average = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;

/** Matches between ten identical players, apart from the ratings given to one of them. */
function play(slot: number, changed: Partial<PlayerRatings>, games = 400) {
  return withSeed(21, () => {
    const s = createNewLeague();
    const even = (p: Player, more: Partial<PlayerRatings> = {}): Player => {
      const copy = structuredClone(p);
      for (const key of RATING_KEYS) copy.ratings[key] = 60;
      Object.assign(copy.ratings, { ovr: 60 }, more);
      copy.traits = [];
      copy.yearsWithTeam = 0;
      delete copy.streak;
      return copy;
    };
    const blue = getTeamStarters(s.players, 0).map((p, i) => even(p, i === slot ? changed : {}));
    const red = getTeamStarters(s.players, 1).map((p) => even(p));
    return Array.from({ length: games }, (_, gid) =>
      simulateGame({
        gid,
        season: 2026,
        day: 1,
        blueTeam: s.teams[0],
        redTeam: s.teams[1],
        blueStarters: blue,
        redStarters: red,
        champions: s.champions,
      })
    );
  });
}

const per = (slot: number, ratings: Partial<PlayerRatings>, of: (p: GamePlayerBox) => number) =>
  average(play(slot, ratings).map((g) => of(g.blue.players[slot])));

describe('Who gets the credit', () => {
  it('follows the ratings each stat is about', () => {
    const mid = 2;
    const sup = 4;
    expect(per(mid, { skillShots: 90 }, (p) => p.kills)).toBeGreaterThan(1.5 * per(mid, { skillShots: 30 }, (p) => p.kills));
    expect(per(mid, { positioning: 90 }, (p) => p.deaths)).toBeLessThan(0.85 * per(mid, { positioning: 30 }, (p) => p.deaths));
    expect(per(sup, { teamPlayer: 90 }, (p) => p.assists)).toBeGreaterThan(1.15 * per(sup, { teamPlayer: 30 }, (p) => p.assists));
    expect(per(sup, { teamPlayer: 90 }, (p) => p.saves!)).toBeGreaterThan(1.7 * per(sup, { teamPlayer: 30 }, (p) => p.saves!));
    expect(per(1, { summonerSpells: 90 }, (p) => p.steals!)).toBeGreaterThan(1.5 * per(1, { summonerSpells: 30 }, (p) => p.steals!));
  }, 30_000);

  it('adds up', () => {
    for (const g of play(0, {}, 150)) {
      for (const [own, other] of [[g.blue, g.red], [g.red, g.blue]]) {
        const taken = own.players.reduce((sum, p) => sum + p.damageTaken!, 0);
        expect(Math.abs(taken - other.damage)).toBeLessThan(10);
        expect(own.kills).toBe(other.deaths);
        for (const p of own.players) {
          expect(Object.values(p.killKinds!).reduce((a, b) => a + b, 0)).toBe(p.kills);
          expect(p.killKinds!.solo ?? 0).toBe(p.soloKills);
        }
      }
    }
  });

  it('gives solo kills only against the opponent in the same role', () => {
    let solos = 0;
    for (const g of play(0, {}, 150)) {
      for (const e of g.playByPlay) {
        if (!/^Solo kill!/.test(e.text)) continue;
        solos++;
        // An event also carries earlier kills that had no line of their own, so its own is the last
        const kill = e.kills![e.kills!.length - 1];
        expect(kill).toHaveLength(2);
        expect(kill[0] % 5).toBe(kill[1] % 5);
      }
    }
    expect(solos).toBeGreaterThan(100);
  });

  it('stays finite with God Mode ratings', () => {
    for (const g of play(2, Object.fromEntries(RATING_KEYS.map((k) => [k, 999_999])), 20)) {
      for (const p of [...g.blue.players, ...g.red.players]) {
        for (const v of [p.damage, p.damageTaken!, p.gold, p.impact!]) expect(Number.isFinite(v)).toBe(true);
      }
    }
  });
});
