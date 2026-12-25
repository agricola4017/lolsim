import { LeagueState } from '../../types';
import { Round2 } from './types';

export const r2 = (state: LeagueState): Round2 => (state.r2 ??= {});

export const hashText = (text: string) => [...text].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);
