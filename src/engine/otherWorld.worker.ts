import { LeagueState, OtherWorld, PlayerRatings } from '../types';
import { playOtherYear } from './otherWorld';

/** Plays the other world on its own thread, so the game stays smooth. */
const scope = self as unknown as { onmessage: (e: MessageEvent) => void; postMessage: (message: unknown) => void };

scope.onmessage = (e: MessageEvent<{ state: LeagueState; world: OtherWorld; season: number; knownRatings?: Record<number, PlayerRatings> }>) => {
  const { state, world, season, knownRatings } = e.data;
  scope.postMessage(playOtherYear(state, world, season, knownRatings));
};
