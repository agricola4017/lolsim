import { GameRecord, LeagueState, Memory, Player } from '../types';

/**
 * What players remember about the user and their teammates. Every memory comes from something that
 * happened, is shown in words and never as a score, and a player keeps only five.
 */

export const MEMORY_LIMIT = 5;
/** Kills none and dies this often: a match a player remembers being trusted, or not, after. */
const ROUGH_DEATHS = 5;

export const userActive = (state: LeagueState) => !state.settings.spectatorMode;

/** Keep a memory, pushing out the weakest and oldest when there are too many. Mutates the player. */
export function remember(
  state: LeagueState,
  p: Player,
  memory: Omit<Memory, 'season' | 'day' | 'tid'> & { tid?: number; season?: number }
): void {
  if (!userActive(state)) return;
  if (p.memories?.some((m) => m.id === memory.id)) return;
  const full: Memory = { season: state.season, day: state.day, tid: state.userTid, ...memory };
  const all = [...(p.memories ?? []), full];
  if (all.length > MEMORY_LIMIT) {
    const weakest = all.reduce((a, b) => (b.weight < a.weight || (b.weight === a.weight && b.season < a.season) ? b : a));
    all.splice(all.indexOf(weakest), 1);
  }
  p.memories = all;
}

/** Cheer a player up when nothing about it will be remembered. It wears off instead of vanishing. */
export function cheerUp(p: Player, by: number): void {
  p.happiness = Math.min(100, (p.happiness ?? 65) + by);
  p.moodLift = (p.moodLift ?? 0) + by;
}

const LIFT_KEPT = 0.75;

/** What is left of past kindness, a little less each time mood is worked out. */
export function fadingLift(p: Player): number {
  const lift = p.moodLift ?? 0;
  const left = lift * LIFT_KEPT;
  if (left >= 1) p.moodLift = left;
  else delete p.moodLift;
  return lift;
}

/** Good weight minus bad weight of what a player remembers about one club. */
export function feeling(p: Player, tid: number): number {
  return (p.memories ?? []).filter((m) => m.tid === tid).reduce((sum, m) => sum + (m.good ? m.weight : -m.weight), 0);
}

/** How memories of the current club move a player's mood. */
export function moodFromMemories(p: Player): number {
  return (p.memories ?? [])
    .filter((m) => m.tid === p.tid)
    .reduce((sum, m) => sum + (m.good ? 4 * m.weight : -5 * m.weight), 0);
}

/** Share of the asking price: up to 10% off for good memories, up to 10% more for bad ones. */
export function memoryPrice(p: Player, tid: number): number {
  return 1 - Math.max(-6, Math.min(6, feeling(p, tid))) / 60;
}

/** A player who won't take the club's call, with the memory that is the reason. */
export function wontTakeCall(p: Player, tid: number): Memory | undefined {
  if (feeling(p, tid) > -5) return undefined;
  return (p.memories ?? [])
    .filter((m) => m.tid === tid && !m.good)
    .sort((a, b) => b.weight - a.weight || b.season - a.season)[0];
}

/**
 * After a match of the user's: who was trusted after a very bad game, who was dropped after one,
 * and who just had one.
 */
export function rememberMatch(state: LeagueState, game: GameRecord, players: Map<number, Player>): void {
  if (!userActive(state)) return;
  const box = game.blue.tid === state.userTid ? game.blue : game.red.tid === state.userTid ? game.red : undefined;
  if (!box) return;
  const played = new Set(box.players.map((b) => b.pid));

  for (const p of players.values()) {
    if (p.tid !== state.userTid || !p.roughGame) continue;
    const rough = p.roughGame;
    const sameSeries = rough.seriesId !== undefined && rough.seriesId === game.seriesId;
    if (rough.season === game.season) {
      if (played.has(p.pid) && (game.playoffs || sameSeries)) {
        const where = game.gameNumber ? `game ${game.gameNumber}` : 'the next match';
        remember(state, p, {
          id: `stood-${game.gid}-${p.pid}`,
          good: true,
          weight: (game.gameNumber ?? 0) >= 4 ? 3 : 2,
          text: `You started me in ${where} after I went ${rough.line} (${game.season}).`,
        });
      } else if (!played.has(p.pid) && sameSeries) {
        remember(state, p, {
          id: `benched-${game.gid}-${p.pid}`,
          good: false,
          weight: 2,
          text: `You benched me after I went ${rough.line} (${game.season} playoffs).`,
        });
      }
    }
    delete p.roughGame;
  }

  for (const pb of box.players) {
    const p = players.get(pb.pid);
    if (!p || pb.kills > 0 || pb.deaths < ROUGH_DEATHS) continue;
    p.roughGame = { season: game.season, line: `${pb.kills}/${pb.deaths}`, seriesId: game.seriesId };
  }
}

/** A title won together is remembered by everyone who was there. */
export function rememberTitle(state: LeagueState, championTid: number): void {
  if (championTid !== state.userTid) return;
  for (const p of state.players.filter((x) => x.tid === championTid)) {
    remember(state, p, {
      id: `title-${state.season}-${p.pid}`,
      good: true,
      weight: 3,
      text: `We won the ${state.season} title.`,
    });
  }
}

/** The teammate a player has been through most with, if anyone. */
export function closestTeammate(state: LeagueState, p: Player, tid: number): Player | undefined {
  if (p.duo) {
    const partner = state.players.find((x) => x.pid === p.duo!.pid);
    if (partner) return partner;
  }
  const bonds = state.teams.find((t) => t.tid === tid)?.bonds ?? {};
  const best = Object.entries(bonds)
    .map(([key, n]) => ({ pids: key.split('-').map(Number), n }))
    .filter((b) => b.pids.includes(p.pid) && b.n >= 20)
    .sort((a, b) => b.n - a.n)
    .map((b) => state.players.find((x) => x.pid === b.pids.find((id) => id !== p.pid) && x.tid === tid))
    .find(Boolean);
  return best;
}

export type Departure = 'traded' | 'released' | 'let_go';

/**
 * A player leaves the user's club. Call before the roster is tidied, while bonds still stand.
 * The one leaving remembers how, and their closest teammate remembers losing them.
 */
export function rememberDeparture(state: LeagueState, p: Player, how: Departure, toName?: string): void {
  if (!userActive(state)) return;
  const tid = state.userTid;
  const weight = how === 'let_go' ? 2 : 3;
  const text =
    how === 'traded'
      ? `You traded me to ${toName ?? 'another club'} (${state.season}).`
      : how === 'released'
        ? `You let me go in ${state.season}.`
        : `You let my contract run out (${state.season}).`;
  remember(state, p, { id: `left-${state.season}-${p.pid}`, good: false, weight, text });
  const friend = closestTeammate(state, p, tid);
  if (friend && friend.tid === tid) {
    remember(state, friend, {
      id: `lost-${state.season}-${friend.pid}-${p.pid}`,
      good: false,
      weight: 3,
      about: p.pid,
      text: `You ${how === 'traded' ? 'traded' : 'let go of'} my best friend, ${p.ign} (${state.season}).`,
    });
  }
}
