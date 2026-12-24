import { LeaguePhase } from '../types';

const PLAYING_PHASES: LeaguePhase[] = ['PRESEASON', 'REGULAR_SEASON', 'PLAYOFFS', 'WORLDS'];

/**
 * Whether the S / Alt+W shortcuts may sim. In Re-Signing and Free Agency, simming moves the
 * offseason on and releases unsigned players, so that must be a deliberate Play menu choice.
 */
export function canQuickSim(opts: { phase: LeaguePhase; repeat: boolean; popupOpen: boolean }): boolean {
  return !opts.repeat && !opts.popupOpen && PLAYING_PHASES.includes(opts.phase);
}
