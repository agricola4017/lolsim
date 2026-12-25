import { LeagueState, Player } from '../types';

/**
 * A signature champion: 8 games on it at above-average Impact. One a player. It gives a small boost
 * when picked, rivals try to ban it, and it fades after a season without being played.
 */

export const SIGNATURE_GAMES = 8;
/** Rating points added when a player is on their signature. */
export const SIGNATURE_BOOST = 2;

/** Add a match to a player's champion record. Mutates the player. */
export function recordChampion(p: Player, champ: string, impact: number, season: number): void {
  const [games, total] = p.champLog?.[champ] ?? [0, 0];
  p.champLog = { ...p.champLog, [champ]: [games + 1, total + impact] };
  if (p.signature?.champ === champ) p.signature.season = season;
  else if (!p.signature && games + 1 >= SIGNATURE_GAMES && (total + impact) / (games + 1) > 100) {
    p.signature = { champ, season };
  }
}

/** At season end, drop signatures that went unused. Mutates the state. */
export function fadeSignatures(state: LeagueState): void {
  for (const p of state.players) {
    if (!p.signature || p.signature.season >= state.season) continue;
    delete p.champLog?.[p.signature.champ];
    delete p.signature;
  }
}
