import { LeaguePhase } from '../types';

const PLAYING_PHASES: LeaguePhase[] = ['PRESEASON', 'REGULAR_SEASON', 'PLAYOFFS', 'WORLDS_QUALIFIER', 'WORLDS'];

/**
 * Whether the S / Alt+W shortcuts may sim. Simming closes the roster window, and in Re-Signing and
 * Free Agency it releases unsigned players, so those must be a deliberate Play menu choice.
 */
export function canQuickSim(opts: { phase: LeaguePhase; repeat: boolean; popupOpen: boolean }): boolean {
  return !opts.repeat && !opts.popupOpen && PLAYING_PHASES.includes(opts.phase);
}

/** Match Ctrl+K (Windows/Linux) or Cmd+K (macOS) for opening the Quick-Jump Command Palette. */
export function isPaletteShortcut(e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey'>): boolean {
  return (e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k';
}
