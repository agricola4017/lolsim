import { momentOf } from '../components/live/moments';
import { PlayByPlayEvent } from '../types';

export type LiveSpeed = 1 | 2 | 4;
export const LIVE_SPEEDS: LiveSpeed[] = [1, 2, 4];

/** How long a whole match takes to watch at 1x. */
const WATCH_MS = 90_000;
const KEY_HOLD_MS = 1000;
const SPEED_KEY = 'lolsim_live_speed_v1';

/**
 * How long each event stays up before the next one, following the game clock: quiet stretches take
 * longer than back-to-back plays, and big moments stay up longer. Plays hold for at least a second at 1x.
 */
export function eventDelays(events: PlayByPlayEvent[], speed: LiveSpeed): number[] {
  const weights = events
    .slice(0, -1)
    .map((e, i) => (e.type === 'draft' ? 0.6 : momentOf(e).big ? 2.4 : 1) + 0.6 * (events[i + 1].minute - e.minute));
  const total = weights.reduce((sum, w) => sum + w, 0) || 1;
  return weights.map((w) => Math.max(KEY_HOLD_MS, (w / total) * WATCH_MS) / speed);
}

/**
 * The game second each event happens at. Events that share a minute are spread through it, so the
 * clock always has somewhere to tick towards.
 */
export function eventSeconds(events: PlayByPlayEvent[]): number[] {
  return events.map((e, i) => {
    const before = events.slice(0, i).filter((x) => x.minute === e.minute).length;
    const shared = events.filter((x) => x.minute === e.minute).length;
    return e.minute * 60 + Math.floor((before * 60) / shared);
  });
}

export const formatClock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

export function loadLiveSpeed(): LiveSpeed {
  const saved = Number(localStorage.getItem(SPEED_KEY));
  return LIVE_SPEEDS.find((s) => s === saved) ?? 1;
}

export function saveLiveSpeed(speed: LiveSpeed): void {
  localStorage.setItem(SPEED_KEY, String(speed));
}
