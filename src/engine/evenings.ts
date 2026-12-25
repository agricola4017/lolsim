import { LeagueState, Player, RatingKey } from '../types';
import { cloneState } from './cloneState';
import { remember, userActive } from './memories';
import { calcOvr, limitRating, RATING_KEYS } from './ratings';
import { getRumor, isTraitKnown, TRAITS } from './traits';

/**
 * Six free evenings a season: three lights are still on in the team house and the user can knock on
 * one door. It teaches something about that player and lifts one of their ratings a little, and the
 * other two notice.
 */

/** Match days after which an evening comes up. */
export const EVENING_DAYS = [3, 6, 9, 13, 16, 19];
/** The rating one visit adds to. */
export const EVENING_GAIN = 2;
/** Visits that still add ratings, per player and season. */
export const EVENING_CAP = 2;

const tally = (p: Player, season: number) =>
  p.evening?.season === season ? p.evening : { season, gains: 0, skipped: 0 };

/** Call after a match day. An evening lasts until the next one. Mutates the state. */
export function openEvening(state: LeagueState): void {
  delete state.evening;
  if (!userActive(state) || !EVENING_DAYS.includes(state.day)) return;
  const roster = state.players.filter((p) => p.tid === state.userTid);
  if (roster.length < 3) return;
  // Different rooms each time, and the same ones if the save is reloaded
  const order = [...roster].sort((a, b) => hash(a.pid, state) - hash(b.pid, state));
  state.evening = { season: state.season, day: state.day, pids: order.slice(0, 3).map((p) => p.pid) };
}

const hash = (pid: number, state: LeagueState) =>
  Math.imul(pid * 31 + state.season * 977 + state.day * 131, 2654435761) >>> 0;

const LABELS: Partial<Record<RatingKey, string>> = {};
const label = (key: RatingKey) =>
  LABELS[key] ?? key.replace(/([A-Z])/g, ' $1').toLowerCase();

/** Raise the player's weakest ratings first, never past their potential. */
function practise(p: Player): string | undefined {
  const keys = [...RATING_KEYS].sort((a, b) => p.ratings[a] - p.ratings[b]);
  for (const key of keys.slice(0, 5)) {
    const ratings = { ...p.ratings, [key]: limitRating(p.ratings[key] + EVENING_GAIN, false) };
    ratings.ovr = calcOvr(ratings, p.role);
    if (ratings[key] === p.ratings[key] || ratings.ovr > p.ratings.pot) continue;
    p.ratings = ratings;
    p.peakOvr = Math.max(p.peakOvr, ratings.ovr);
    return label(key);
  }
  return undefined;
}

/** Something true about the player: a trait if one is still hidden, otherwise a line about them. */
function learn(p: Player): string {
  const hidden = (p.traits ?? []).find((t) => !isTraitKnown(p, t));
  if (hidden) {
    hidden.revealed = true;
    const info = TRAITS[hidden.id];
    return `You learn that ${p.ign} has a hidden trait, ${info.name}: ${info.desc.toLowerCase()}.`;
  }
  const rumor = getRumor(p);
  if (rumor) return `You ask about the ${rumor.name} talk. There’s nothing to it.`;
  const latest = p.memories?.[p.memories.length - 1];
  if (latest) return `${p.ign} brings it up without being asked: “${latest.text}”`;
  if (p.letter) return `${p.ign} won’t say what went in the letter, only that it isn’t about money.`;
  return `${p.ign} shows you the replays they watch at night.`;
}

/** Knock on one door. */
export function knock(state: LeagueState, pid: number): LeagueState {
  const evening = state.evening;
  if (!evening || evening.result || !evening.pids.includes(pid)) return state;
  const next = cloneState(state);
  const p = next.players.find((x) => x.pid === pid && x.tid === next.userTid);
  if (!p) return state;
  const lines = [learn(p)];
  const mine = tally(p, next.season);
  if (mine.gains < EVENING_CAP) {
    const gained = practise(p);
    if (gained) {
      lines.push(`You work on it together: ${gained} +${EVENING_GAIN}.`);
      mine.gains += 1;
    }
  }
  p.evening = mine;
  p.happiness = Math.min(100, (p.happiness ?? 65) + 4);

  for (const other of next.players.filter((x) => evening.pids.includes(x.pid) && x.pid !== pid)) {
    const count = tally(other, next.season);
    count.skipped += 1;
    other.evening = count;
    // Passing someone by once is nothing. Three times in a season is not
    if (count.skipped === 3) {
      remember(next, other, {
        id: `door-${next.season}-${other.pid}`,
        good: false,
        weight: 1,
        text: `My light was on three times in ${next.season}. You knocked on other doors.`,
      });
      lines.push(`${other.ign} has noticed you never knock.`);
    }
  }
  next.evening = { ...evening, result: lines.join(' ') };
  return next;
}
