import { LeagueState, PlayoffSeries, Qualifier } from '../types';
import { QUALIFIER_PLACES } from './events/race';
import { getStandings } from './league';

/**
 * The Worlds qualifier. The champion goes straight to Worlds, and the next seven clubs play for the
 * league's other two places. The better a club finished, the later it comes in. When the league has won
 * a fourth place at the Midseason Clash, both clubs in the last match go.
 */

export { QUALIFIER_PLACES };
/** Playoff rounds are 0 to 2, so these can't be taken for one. */
const FIRST_ROUND = 10;

const loserOf = (s: PlayoffSeries) => (s.winnerTid === s.highSeedTid ? s.lowSeedTid : s.highSeedTid);

/** Every club from first to last: how far it went in the playoffs, then the table. */
export function finishingOrder(state: LeagueState): number[] {
  const table = getStandings(state).map((t) => t.tid);
  const byTable = (tids: number[]) => tids.sort((a, b) => table.indexOf(a) - table.indexOf(b));
  const final = state.playoffs.find((s) => s.round === 2);
  const out = (round: number) => byTable(state.playoffs.filter((s) => s.round === round && s.winnerTid !== undefined).map(loserOf));
  const top = final?.winnerTid === undefined ? [] : [final.winnerTid, loserOf(final)];
  const placed = [...top, ...out(1), ...out(0)];
  return [...placed, ...table.filter((tid) => !placed.includes(tid))];
}

/** Call once the league has its champion. */
export function buildQualifier(state: LeagueState, places: number[], extraPlace = false): Qualifier {
  const season = state.season;
  const id = (key: string) => `wq-${season}-${key}`;
  const series = (key: string, round: number, roundName: string, high: number, low: number, next?: string): PlayoffSeries => ({
    id: id(key),
    round: FIRST_ROUND + round,
    roundName,
    bestOf: 5,
    highSeedTid: high > 0 ? places[high - 1] : -1,
    lowSeedTid: low > 0 ? places[low - 1] : -1,
    highSeed: high,
    lowSeed: low,
    highWins: 0,
    lowWins: 0,
    gids: [],
    ...(next && { nextSeriesId: id(next), nextSlot: 'low' as const }),
  });
  return {
    season,
    places: places.slice(0, QUALIFIER_PLACES),
    ...(extraPlace && { extraPlace }),
    series: [
      series('a', 0, 'Qualifier Round 1', 5, 8),
      series('b', 0, 'Qualifier Round 1', 6, 7),
      series('c', 1, 'Qualifier Round 2', 3, 0),
      series('d', 1, 'Qualifier Round 2', 4, 0),
      series('seed', 2, 'Second Seed Match', 2, 0),
      series('last', 3, extraPlace ? 'Third Seed Match' : 'Last Chance Match', 0, 0),
    ],
  };
}

const byKey = (q: Qualifier, key: string) => q.series.find((s) => s.id === `wq-${q.season}-${key}`)!;

/** Put clubs into the series they have now reached. The higher finisher takes the better side. Mutates. */
export function advanceQualifier(q: Qualifier): void {
  const place = (tid: number) => q.places.indexOf(tid) + 1;
  const seat = (key: string, clubs: number[]) => {
    const s = byKey(q, key);
    if (s.gids.length > 0) return;
    const [high, low] = [...clubs].sort((a, b) => place(a) - place(b));
    Object.assign(s, { highSeedTid: high, lowSeedTid: low, highSeed: place(high), lowSeed: place(low) });
  };
  const winners = (...keys: string[]) => {
    const won = keys.map((k) => byKey(q, k).winnerTid);
    return won.every((tid) => tid !== undefined) ? (won as number[]).sort((a, b) => place(a) - place(b)) : undefined;
  };
  const first = winners('a', 'b');
  if (first) {
    seat('c', [q.places[2], first[1]]);
    seat('d', [q.places[3], first[0]]);
  }
  const second = winners('c', 'd');
  if (second) seat('seed', [q.places[1], second[0]]);
  const seed = byKey(q, 'seed');
  if (second && seed.winnerTid !== undefined) seat('last', [loserOf(seed), second[1]]);
}

/** The league's clubs at Worlds so far, best seed first. */
export function worldsEntrants(q: Qualifier): number[] {
  const last = byKey(q, 'last');
  const fourth = q.extraPlace && last.winnerTid !== undefined ? loserOf(last) : undefined;
  return [q.places[0], byKey(q, 'seed').winnerTid, last.winnerTid, fourth].filter((tid) => tid !== undefined);
}

/** The league's places at this Worlds. */
export const qualifierPlaces = (q: Qualifier): number => (q.extraPlace ? 4 : 3);

/** Every league club known to be going to this season's Worlds. */
export function worldsBound(state: LeagueState): number[] {
  if (state.worlds?.season === state.season) return state.worlds.participants.flatMap((p) => p.tid ?? []);
  if (state.qualifier?.season === state.season) return worldsEntrants(state.qualifier);
  const champion = state.playoffs.find((s) => s.round === 2)?.winnerTid;
  return champion === undefined ? [] : [champion];
}

export const qualifierDone = (q: Qualifier) => byKey(q, 'last').winnerTid !== undefined;

export type QualifierStatus = 'through' | 'playing' | 'waiting' | 'out';

/** Where a club stands in the qualifier. */
export function qualifierStatus(q: Qualifier, tid: number): QualifierStatus {
  if (worldsEntrants(q).includes(tid)) return 'through';
  if (!q.places.includes(tid)) return 'out';
  if (q.series.some((s) => s.winnerTid === undefined && s.lowSeedTid >= 0 && [s.highSeedTid, s.lowSeedTid].includes(tid))) return 'playing';
  // One loss ends it, except in the match for the second seed
  const beaten = q.series.some((s) => s.winnerTid !== undefined && loserOf(s) === tid && s.id !== byKey(q, 'seed').id);
  return beaten ? 'out' : 'waiting';
}

/** What a club that finished in `place` has to do to reach Worlds. */
export function qualifierPath(place: number, extraPlace = false): string {
  if (place === 1) return 'straight to Worlds';
  if (place === 2 && extraPlace) return 'going to Worlds, and playing for a better seed';
  if (place === 2) return 'one win from Worlds, with a second chance';
  if (place <= 4) return 'in from round 2';
  return place <= QUALIFIER_PLACES ? 'in from round 1' : 'season over';
}
