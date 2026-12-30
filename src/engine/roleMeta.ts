import { Player, RatingKey, Role, ROLES } from '../types';
import { effectiveRating } from './ratings';

/**
 * The role meta. Each season two positions are carries and three play in support of them. A carry who
 * leans to selfish ratings, or a support who leans to team ratings, gets rating points in matches. It
 * only ever adds: nobody is marked down for not fitting.
 */

export type RoleDuty = 'carry' | 'support';

export const SELFISH_KEYS: RatingKey[] = ['laning', 'lastHitting', 'skillShots', 'riskTaking'];
export const TEAM_KEYS: RatingKey[] = ['teamPlayer', 'leadership', 'awareness', 'adaptability'];

/** One position changes each season, and Support is never asked to carry. */
const CARRY_CYCLE: [Role, Role][] = [
  ['MID', 'ADC'],
  ['TOP', 'ADC'],
  ['TOP', 'JGL'],
  ['JGL', 'ADC'],
  ['JGL', 'MID'],
  ['TOP', 'MID'],
];

export const carriesOf = (season: number): [Role, Role] =>
  CARRY_CYCLE[(((season - 2026) % CARRY_CYCLE.length) + CARRY_CYCLE.length) % CARRY_CYCLE.length];

export const dutyOf = (role: Role, season: number): RoleDuty => (carriesOf(season).includes(role) ? 'carry' : 'support');

/**
 * Rating points for a player who fully fits. A carry's is bigger because matches already favour team
 * ratings, so a selfish carry starts from behind.
 */
export const DUTY_POINTS: Record<RoleDuty, number> = { carry: 8, support: 2 };
/** The lean, in rating points, at which a player fully fits. */
export const FULL_FIT = 20;

const average = (p: Player, keys: RatingKey[]) => keys.reduce((n, k) => n + effectiveRating(p.ratings[k]), 0) / keys.length;

/** Selfish ratings minus team ratings. Above zero is a selfish player. */
export const selfishLean = (p: Player): number => average(p, SELFISH_KEYS) - average(p, TEAM_KEYS);

/** 0 to 1: how well a player suits what this season asks of the position. */
export function roleFit(p: Player, role: Role, season: number): number {
  const lean = dutyOf(role, season) === 'carry' ? selfishLean(p) : -selfishLean(p);
  return Math.max(0, Math.min(1, lean / FULL_FIT));
}

/** Rating points the role meta adds to this player in a match. */
export const rolePoints = (p: Player, role: Role, season: number): number =>
  roleFit(p, role, season) * DUTY_POINTS[dutyOf(role, season)];

/** A five's points averaged over its players, ordered TOP to SUP: what it gains over a side with no fit. */
export const sideRolePoints = (five: (Player | undefined)[], season: number): number =>
  ROLES.reduce((sum, role, i) => sum + (five[i] ? rolePoints(five[i]!, role, season) : 0), 0) / ROLES.length;
