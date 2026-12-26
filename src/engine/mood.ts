import { LeagueState, Player } from '../types';
import { feeling } from './memories';

/** A player's mood in one word, with the largest reason for it. */
export function moodOf(state: LeagueState, p: Player): { word: string; reason?: string } | undefined {
  const team = state.teams.find((t) => t.tid === p.tid);
  if (!team) return undefined;
  const value = p.happiness ?? 65;
  const word = value >= 78 ? 'Happy' : value >= 58 ? 'Settled' : value >= 42 ? 'Uneasy' : 'Unhappy';
  if (p.tradeRequested) return { word, reason: 'has asked for a trade' };

  const played = team.wins + team.losses;
  const share = played > 0 ? team.wins / played : 0.5;
  // The same weights the mood itself is worked out with, in evaluateStarAmbition
  const reasons: [number, string][] = [
    [(share - 0.5) * 65, share >= 0.5 ? 'the team is winning' : 'the team is losing'],
    [p.rosterSlot < 5 ? 10 : -14, p.rosterSlot < 5 ? 'they start' : 'they sit on the bench'],
    [p.snubbedSeason !== undefined && state.season - p.snubbedSeason <= 1 ? -12 : 0, 'they just missed an award'],
    [feeling(p, p.tid) * 4.5, feeling(p, p.tid) >= 0 ? 'of good memories here' : 'of bad memories here'],
  ];
  const good = value >= 58;
  const [size, reason] = reasons.filter(([n]) => (good ? n > 0 : n < 0)).sort((a, b) => Math.abs(b[0]) - Math.abs(a[0]))[0] ?? [0, ''];
  return { word, reason: size !== 0 ? `because ${reason}` : undefined };
}
