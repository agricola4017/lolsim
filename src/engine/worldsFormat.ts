import { InternationalTeam, WorldsSeries, WorldsTournament } from '../types';
import { avgOvr } from './ratings';

/**
 * The 16-club Worlds. In the Swiss rounds clubs meet others on the same record: three wins and you
 * are through, three losses and you are out. The last eight play a knockout. Older saves hold an
 * eight-club bracket with fixed links, which the shared helpers here also understand.
 */

export const SWISS_ROUNDS = 5;
export const SWISS_TARGET = 3;
export const WORLDS_CLUBS = 16;
const KNOCKOUT = ['Quarterfinals', 'Semifinals', 'Grand Final'];

/** Rematches are worth a lot of trouble to avoid, and meeting your own region early a little. */
const REMATCH = 100;
const SAME_LEAGUE_OPENING = 10;
const SAME_LEAGUE = 1;
const SAME_HALF = 3;
/** The Midseason Clash winner opens against one of the four weakest clubs. */
const TOP_SEED_WEAKEST = 4;
const TOP_SEED_HARD = 8;
/** Pairings tried before settling for the best so far. */
const MOST_TRIES = 20_000;

export const isSwiss = (worlds: WorldsTournament): boolean => worlds.format === 'swiss';
export const isSwissRound = (worlds: WorldsTournament, s: WorldsSeries): boolean => isSwiss(worlds) && s.round < SWISS_ROUNDS;

const involves = (s: WorldsSeries, id: string) => s.blueId === id || s.redId === id;

/** The series that decides Worlds, once it exists. */
export function getWorldsFinal(worlds: WorldsTournament): WorldsSeries | undefined {
  return isSwiss(worlds) ? worlds.series.find((s) => s.final) : worlds.series.find((s) => !s.nextSeriesId);
}

/** Series won and lost in the Swiss rounds, leaving out any after `before`. */
export function swissRecord(worlds: WorldsTournament, id: string, before = SWISS_ROUNDS): { wins: number; losses: number } {
  const played = worlds.series.filter((s) => s.round < before && isSwissRound(worlds, s) && s.winnerId && involves(s, id));
  const wins = played.filter((s) => s.winnerId === id).length;
  return { wins, losses: played.length - wins };
}

/** Whether a club can no longer win. */
export function isKnockedOut(worlds: WorldsTournament, id: string): boolean {
  if (isSwiss(worlds) && swissRecord(worlds, id).losses >= SWISS_TARGET) return true;
  // A loss with nowhere to drop to ends the run
  return worlds.series.some((s) => s.winnerId && s.winnerId !== id && involves(s, id) && !s.loserSeriesId && !isSwissRound(worlds, s));
}

/** The round being played, or the last one if Worlds is over. */
export function currentRound(worlds: WorldsTournament): number {
  const open = worlds.series.find((s) => !s.winnerId && s.blueId && s.redId);
  return open?.round ?? Math.max(...worlds.series.map((s) => s.round));
}

/** Clubs from one league: the user's own counts as one, wherever its clubs are based. */
const leagueOf = (club: InternationalTeam) => (club.tid === undefined ? club.region : 'PRL');

const shuffled = <T>(list: T[]): T[] =>
  list.map((value) => ({ value, key: Math.random() })).sort((a, b) => a.key - b.key).map((x) => x.value);

/** Split clubs into pairs at the lowest total cost, choosing at random between equals. */
export function pairUp<T>(clubs: T[], cost: (a: T, b: T) => number): [T, T][] {
  let best: [T, T][] = [];
  let bestCost = Infinity;
  let tries = 0;
  const search = (left: T[], pairs: [T, T][], total: number) => {
    if (total >= bestCost || (tries > MOST_TRIES && best.length > 0)) return;
    if (left.length < 2) {
      tries += 1;
      best = [...pairs];
      bestCost = total;
      return;
    }
    tries += 1;
    const [first, ...rest] = left;
    for (const other of [...rest].sort((a, b) => cost(first, a) - cost(first, b))) {
      search(rest.filter((x) => x !== other), [...pairs, [first, other]], total + cost(first, other));
      if (bestCost === 0) return;
    }
  };
  search(shuffled(clubs), [], 0);
  return best;
}

function addSeries(worlds: WorldsTournament, key: string, round: number, name: string, bestOf: number, pair?: [string, string], extra?: Partial<WorldsSeries>): void {
  worlds.series.push({
    id: `w-${worlds.season}-${key}`,
    round,
    roundName: `Worlds ${name}`,
    bestOf,
    blueId: pair?.[0] ?? '',
    redId: pair?.[1] ?? '',
    blueWins: 0,
    redWins: 0,
    gids: [],
    ...extra,
  });
}

/** Draw the next Swiss round. Series that can send a club through or home are best of three. Mutates. */
function drawSwissRound(worlds: WorldsTournament, round: number): void {
  const met = (a: string, b: string) => worlds.series.some((s) => involves(s, a) && involves(s, b));
  const byStrength = [...worlds.participants].sort((a, b) => avgOvr(b.starters) - avgOvr(a.starters));
  const strongest = byStrength.slice(0, WORLDS_CLUBS / 2);
  const easy = byStrength.filter((c) => c.id !== worlds.topSeed).slice(-TOP_SEED_WEAKEST);
  const groups = new Map<string, InternationalTeam[]>();
  for (const club of worlds.participants) {
    const { wins, losses } = swissRecord(worlds, club.id);
    if (wins >= SWISS_TARGET || losses >= SWISS_TARGET) continue;
    const key = `${wins}-${losses}`;
    groups.set(key, [...(groups.get(key) ?? []), club]);
  }
  let n = 0;
  for (const [key, clubs] of [...groups].sort((a, b) => Number(b[0][0]) - Number(a[0][0]))) {
    const deciding = key.includes(String(SWISS_TARGET - 1));
    const pairs = pairUp(clubs, (a, b) => {
      const same = leagueOf(a) === leagueOf(b) ? (round === 0 ? SAME_LEAGUE_OPENING : SAME_LEAGUE) : 0;
      // The opening round sets the stronger half against the weaker
      const half = round === 0 && strongest.includes(a) === strongest.includes(b) ? SAME_HALF : 0;
      const other = a.id === worlds.topSeed ? b : b.id === worlds.topSeed ? a : undefined;
      const seed = round === 0 && other && !easy.includes(other) ? TOP_SEED_HARD : 0;
      return same + half + seed + (met(a.id, b.id) ? REMATCH : 0);
    });
    for (const [a, b] of pairs) {
      n += 1;
      addSeries(worlds, `r${round + 1}m${n}`, round, `Swiss Round ${round + 1}`, deciding ? 3 : 1, [a.id, b.id]);
    }
  }
}

/** The clubs through the Swiss rounds, best record first and then by how good their opponents were. */
export function swissQualifiers(worlds: WorldsTournament): string[] {
  const faced = (id: string) =>
    worlds.series
      .filter((s) => isSwissRound(worlds, s) && involves(s, id))
      .reduce((sum, s) => sum + swissRecord(worlds, s.blueId === id ? s.redId : s.blueId).wins, 0);
  return worlds.participants
    .map((p) => ({ id: p.id, ...swissRecord(worlds, p.id), faced: faced(p.id) }))
    .filter((p) => p.wins >= SWISS_TARGET)
    .sort((a, b) => a.losses - b.losses || b.faced - a.faced)
    .map((p) => p.id);
}

function drawKnockout(worlds: WorldsTournament): void {
  const s = swissQualifiers(worlds);
  const link = (key: string, slot: 'blue' | 'red') => ({ nextSeriesId: `w-${worlds.season}-${key}`, nextSlot: slot });
  const [quarters, semis, final] = KNOCKOUT;
  const quarter = (n: number, a: number, b: number, next: string, slot: 'blue' | 'red') =>
    addSeries(worlds, `qf${n}`, SWISS_ROUNDS, quarters, 5, [s[a - 1], s[b - 1]], link(next, slot));
  quarter(1, 1, 8, 'sf1', 'blue');
  quarter(2, 4, 5, 'sf1', 'red');
  quarter(3, 2, 7, 'sf2', 'blue');
  quarter(4, 3, 6, 'sf2', 'red');
  addSeries(worlds, 'sf1', SWISS_ROUNDS + 1, semis, 5, undefined, link('fin', 'blue'));
  addSeries(worlds, 'sf2', SWISS_ROUNDS + 1, semis, 5, undefined, link('fin', 'red'));
  addSeries(worlds, 'fin', SWISS_ROUNDS + 2, final, 5, undefined, { final: true });
}

/** Draw whatever comes next once a Swiss round is finished. Call after each series, and once to begin. Mutates. */
export function advanceSwiss(worlds: WorldsTournament): void {
  if (!isSwiss(worlds) || worlds.series.some((s) => s.round >= SWISS_ROUNDS || !s.winnerId)) return;
  const round = worlds.series.length === 0 ? 0 : Math.max(...worlds.series.map((s) => s.round)) + 1;
  if (round < SWISS_ROUNDS) drawSwissRound(worlds, round);
  else drawKnockout(worlds);
}

/** Matches worth keeping once Worlds is over: the user's own and the knockout. */
export function keptGames(worlds: WorldsTournament, userTid: number): WorldsTournament['games'] {
  if (!isSwiss(worlds)) return worlds.games;
  const me = worlds.participants.find((p) => p.tid === userTid)?.id;
  const keep = new Set(
    worlds.series.filter((s) => s.round >= SWISS_ROUNDS || (me && involves(s, me))).flatMap((s) => s.gids)
  );
  return worlds.games.filter((g) => keep.has(g.gid));
}
