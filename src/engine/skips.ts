import { LeagueState } from '../types';
import { userSeries } from './elimination';
import { getWorldsFinal } from './international';
import { simNextDay } from './league';
import { qualifierStatus } from './qualifier';
import { userStillIn } from './stages';

/** Skips through the playoffs and Worlds. Both stop if the phase changes. */

/** The user is still in, but their next series has no opponent yet. */
export function waitingForMatch(state: LeagueState): boolean {
  // Already through the qualifier, the user has no match left in it
  if (state.phase === 'WORLDS_QUALIFIER') return !state.settings.spectatorMode && qualifierStatus(state.qualifier!, state.userTid) === 'waiting';
  return (state.phase === 'PLAYOFFS' || state.phase === 'WORLDS') && userStillIn(state) && !userSeries(state);
}

function finalSet(state: LeagueState): boolean {
  if (state.phase === 'WORLDS') {
    const final = state.worlds && getWorldsFinal(state.worlds);
    return Boolean(final?.blueId && final.redId);
  }
  const final = state.playoffs.find((s) => s.round === 2);
  return Boolean(final && final.highSeedTid >= 0 && final.lowSeedTid >= 0);
}

/** There is still something to play before the final. */
export function canSkipToFinal(state: LeagueState): boolean {
  return (state.phase === 'PLAYOFFS' || state.phase === 'WORLDS') && !finalSet(state);
}

function simWhile(state: LeagueState, more: (cur: LeagueState) => boolean): LeagueState {
  let cur = state;
  for (let i = 0; i < 80 && cur.phase === state.phase && more(cur); i++) cur = simNextDay(cur);
  return cur;
}

/** Play until the user's series has its next game ready. */
export const simToMyMatch = (state: LeagueState): LeagueState => simWhile(state, waitingForMatch);

/** Play until both finalists are known, leaving the final unplayed. */
export const simToFinal = (state: LeagueState): LeagueState => simWhile(state, (s) => !finalSet(s));
