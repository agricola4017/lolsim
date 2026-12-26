import { LeagueState } from '../../types';
import { Round2 } from './types';

export const r2 = (state: LeagueState): Round2 => (state.r2 ??= {});

export const hashText = (text: string) => [...text].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);

/** A fixed roll from 0 to 1 for a text. Texts that differ by one letter get unrelated rolls, unlike with hashText alone. */
export function rollText(text: string): number {
  let h = hashText(text);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
}
