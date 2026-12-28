import { Player } from '../types';

/**
 * Players get better in matches the longer they have been at their club. It is the same for every club,
 * and it starts again when a player moves.
 */

/** Rating points in matches for each year with the team. */
const POINTS_PER_YEAR = 0.8;
/** Years that count. */
export const VETERAN_YEARS = 5;
/** Minimum regular-season games played with the club to count as a season started. */
export const STARTER_SEASON_GP = 11;

export const veteranBonus = (player: Player): number =>
  Math.min(VETERAN_YEARS, Math.max(0, player.yearsWithTeam ?? 0)) * POINTS_PER_YEAR;

/** Seasons spent as a regular starter with the player's current club (falls back cleanly for older saves). */
export function getYearsStarted(player: Player): number {
  if (player.yearsStarted !== undefined) return Math.max(0, player.yearsStarted);
  if (player.tid < 0) return 0;
  const bySeason = new Map<number, number>();
  for (const s of player.stats) {
    if (s.playoffs || s.tid !== player.tid) continue;
    bySeason.set(s.season, (bySeason.get(s.season) ?? 0) + s.gp);
  }
  let started = 0;
  for (const gp of bySeason.values()) {
    if (gp >= STARTER_SEASON_GP) started += 1;
  }
  return Math.min(Math.max(0, player.yearsWithTeam ?? 0), started);
}

/** A side's average bonus. */
export const averageBonus = (five: Player[]): number =>
  five.reduce((sum, p) => sum + veteranBonus(p), 0) / Math.max(1, five.length);

/** "+2.4", or "+0" for a newcomer. */
export const bonusText = (player: Player): string => `+${Number(veteranBonus(player).toFixed(1))}`;
