import { LeagueState, WhatIfRoster } from '../types';
import { cloneState } from './cloneState';
import { userActive } from './memories';

/**
 * Rosters the user picks to see play in a copy of the league. This part holds what the season flow and
 * the menus need. Kept apart from rosterWorlds.ts, which needs the whole engine to play one.
 */

export const MAX_ROSTERS = 3;

export const hasPicks = (roster: WhatIfRoster): boolean => Object.keys(roster.picks).length > 0;

/** The league as the newest season started, until it has been saved. */
let started: { key: string; state: LeagueState } | undefined;

/** Undefined if the app was closed since. */
export const takeSeasonStart = (key: string): LeagueState | undefined => (started?.key === key ? started.state : undefined);
export const dropSeasonStart = (key: string): void => {
  if (started?.key === key) started = undefined;
};

/** Tells one league's season apart from another's in the same save slot. */
const fingerprint = (state: LeagueState): string => {
  let hash = 0;
  for (const p of state.players) hash = (Math.imul(hash, 31) + p.pid * 64 + p.tid * 8 + p.ratings.ovr) | 0;
  return `${state.season}-${state.userTid}-${(hash >>> 0).toString(36)}`;
};

/** As a season starts, fix who each picked roster fields in it. Mutates `next`. */
export function lockRosters(next: LeagueState): void {
  if (!userActive(next) || !next.whatIfRosters?.some(hasPicks)) return;
  const key = fingerprint(next);
  next.whatIfRosters = next.whatIfRosters.map((r) =>
    hasPicks(r)
      ? { ...r, locked: { season: next.season, tid: next.userTid, key, picks: { ...r.picks } } }
      : { ...r, locked: undefined }
  );
  started = { key, state: cloneState(next) };
}

/** Results are shown once the season has also finished in the user's own league. */
export const seasonOver = (state: LeagueState, season: number): boolean =>
  state.season > season || (state.season === season && (state.phase === 'RESIGNING' || state.phase === 'FREE_AGENCY'));

/** The newest season with a roster result the user may read. */
export function latestRosterSeason(state: LeagueState): number | undefined {
  const seasons = (state.whatIfRosters ?? []).flatMap((r) => r.seasons.map((s) => s.season)).filter((s) => seasonOver(state, s));
  return seasons.length > 0 ? Math.max(...seasons) : undefined;
}
