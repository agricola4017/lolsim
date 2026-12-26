import { LeagueState, OtherWorld } from '../types';
import { playOtherYear } from './otherWorld';

/** Plays the other world on its own thread, so the game stays smooth. */
const scope = self as unknown as { onmessage: (e: MessageEvent) => void; postMessage: (message: unknown) => void };

scope.onmessage = (e: MessageEvent<{ state: LeagueState; world: OtherWorld; season: number }>) => {
  const { state, world, season } = e.data;
  scope.postMessage(playOtherYear(state, world, season));
};
