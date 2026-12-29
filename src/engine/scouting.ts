import { LeagueState, Player } from '../types';
import { ACADEMY_LEVELS, ACADEMY_TID, academyLevel } from './academy';
import { canAfford, hasBudget } from './budget';
import { cloneState } from './cloneState';
import { ensureTraits, isTraitKnown } from './traits';

/**
 * Under a real budget, POT is an estimate. Other clubs' players carry a wider hidden error, your own
 * narrow as they play, and a scouting report narrows one player and shows their hidden habits.
 * Display uses the single median estimate from `potRange` via `potText`.
 */

export const REPORT_COST = 100;
const OUTSIDE_SPREAD = 7;
const SCOUTED_SPREAD = 2;
const OWN_SPREAD = 6;
const GAMES_PER_POINT = 8;

export interface PotRange {
  low: number;
  high: number;
}

export function potRange(state: LeagueState, player: Player): PotRange {
  const { pot, ovr } = player.ratings;
  if (!hasBudget(state) || state.settings.enabled || state.settings.spectatorMode) return { low: pot, high: pot };
  let spread = state.scouted?.includes(player.pid) ? SCOUTED_SPREAD : OUTSIDE_SPREAD;
  // A better academy judges kids better
  if (player.tid === ACADEMY_TID && (player.academyTid ?? state.userTid) === state.userTid) {
    spread = Math.min(spread, ACADEMY_LEVELS[academyLevel(state, state.userTid)].spread);
  }
  if (player.tid === state.userTid || player.academyTid === state.userTid) {
    const games = player.stats.reduce((sum, s) => sum + s.gp, 0);
    spread = Math.min(spread, Math.max(0, OWN_SPREAD - Math.floor(games / GAMES_PER_POINT)));
  }
  // The estimate is off centre by a fixed amount per player, so the middle gives nothing away
  const lean = spread > 0 ? ((player.pid * 37) % (2 * spread + 1)) - spread : 0;
  return { low: Math.max(ovr, pot + lean - spread), high: Math.max(ovr, Math.min(100, pot + lean + spread)) };
}

export function potEstimate(state: LeagueState, player: Player): number {
  return Math.round(potMid(state, player));
}

export function potText(state: LeagueState, player: Player): string {
  return `${potEstimate(state, player)}`;
}

/** For sorting, so a list's order doesn't give away the true POT. */
export function potMid(state: LeagueState, player: Player): number {
  const { low, high } = potRange(state, player);
  return (low + high) / 2;
}

/** Free in a league without a budget. */
export const reportCost = (state: LeagueState) => (hasBudget(state) ? REPORT_COST : 0);

export function reportProblem(state: LeagueState, player: Player): string | undefined {
  if (player.tid === state.userTid) return 'You watch your own players already.';
  if (state.scouted?.includes(player.pid)) return 'Already scouted.';
  if (hasBudget(state) && !canAfford(state, state.userTid, REPORT_COST)) return 'Not enough cash.';
  return undefined;
}

/** Every copy of a player: the league's own record and, for a starter abroad, the club's. */
const copiesOf = (state: LeagueState, pid: number): Player[] => [
  ...state.players.filter((p) => p.pid === pid),
  ...(state.internationalRivals ?? []).flatMap((r) => r.starters).filter((p) => p.pid === pid),
];

/** Mark a player as scouted and show every habit they have. Mutates the state. */
export function revealPlayer(state: LeagueState, pid: number): void {
  if (!state.scouted?.includes(pid)) state.scouted = [...(state.scouted ?? []), pid];
  for (const player of copiesOf(state, pid)) {
    ensureTraits(player);
    for (const trait of player.traits!) {
      if (!isTraitKnown(player, trait)) trait.revealed = true;
    }
  }
}

export function buyReport(state: LeagueState, pid: number): LeagueState {
  const target = copiesOf(state, pid)[0];
  if (!target || reportProblem(state, target)) return state;
  const next = cloneState(state);
  next.teams.find((t) => t.tid === next.userTid)!.cash -= reportCost(next);
  revealPlayer(next, pid);
  return next;
}
