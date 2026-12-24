import { PlayByPlayEvent } from '../types';

export type LiveSpeed = 1 | 2 | 4;
export const LIVE_SPEEDS: LiveSpeed[] = [1, 2, 4];

/** How long a whole match takes to watch at 1x. */
const WATCH_MS = 4 * 60_000;
const KEY_HOLD_MS = 2500;
const SPEED_KEY = 'lolsim_live_speed_v1';

/**
 * How long each event stays up before the next one, following the game clock: quiet stretches take
 * longer than back-to-back plays. Plays hold for at least 2.5 seconds at 1x.
 */
export function eventDelays(events: PlayByPlayEvent[], speed: LiveSpeed): number[] {
  const weights = events
    .slice(0, -1)
    .map((e, i) => (e.type === 'draft' ? 0.6 : 1) + 0.6 * (events[i + 1].minute - e.minute));
  const total = weights.reduce((sum, w) => sum + w, 0) || 1;
  return weights.map((w) => Math.max(KEY_HOLD_MS, (w / total) * WATCH_MS) / speed);
}

export function loadLiveSpeed(): LiveSpeed {
  const saved = Number(localStorage.getItem(SPEED_KEY));
  return LIVE_SPEEDS.find((s) => s === saved) ?? 1;
}

export function saveLiveSpeed(speed: LiveSpeed): void {
  localStorage.setItem(SPEED_KEY, String(speed));
}
