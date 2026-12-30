import { LeagueState, WhatIfRoster } from '../types';
import { playRosterSeason } from './rosterWorlds';

/** Plays a picked roster's season on its own thread, so the game stays smooth. */
const scope = self as unknown as { onmessage: (e: MessageEvent) => void; postMessage: (message: unknown) => void };

scope.onmessage = (e: MessageEvent<{ state: LeagueState; locked: NonNullable<WhatIfRoster['locked']> }>) => {
  scope.postMessage(playRosterSeason(e.data.state, e.data.locked));
};
