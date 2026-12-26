import { LeagueState } from '../types';
import { cloneState } from './cloneState';

/** The clubs the user follows, at home or abroad. */

export const MAX_FOLLOWS = 2;

/** A club's id as Worlds knows it, so one follow list can hold clubs from every league. */
export const clubKey = (tid: number) => `reg-${tid}`;
export const isFollowing = (state: LeagueState, key: string) => Boolean(state.following?.includes(key));

/** Follow or stop following. A third follow replaces the oldest. */
export function toggleFollow(state: LeagueState, key: string): LeagueState {
  const next = cloneState(state);
  const now = next.following ?? [];
  next.following = now.includes(key) ? now.filter((k) => k !== key) : [...now, key].slice(-MAX_FOLLOWS);
  return next;
}
