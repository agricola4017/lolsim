import { Player } from '../types';

/**
 * Players get better in matches the longer they have been at their club. It is the same for every club,
 * and it starts again when a player moves.
 */

/** Rating points in matches for each year with the team. */
const POINTS_PER_YEAR = 0.8;
/** Years that count. */
export const VETERAN_YEARS = 5;

export const veteranBonus = (player: Player): number =>
  Math.min(VETERAN_YEARS, Math.max(0, player.yearsWithTeam ?? 0)) * POINTS_PER_YEAR;

/** A side's average bonus. */
export const averageBonus = (five: Player[]): number =>
  five.reduce((sum, p) => sum + veteranBonus(p), 0) / Math.max(1, five.length);

/** "+2.4", or "+0" for a newcomer. */
export const bonusText = (player: Player): string => `+${Number(veteranBonus(player).toFixed(1))}`;
