import { BenchJob, LeagueState, Player, PlayoffSeries, RatingKey, ROLES } from '../types';
import { cloneState } from './cloneState';

/**
 * What the bench does when it isn't playing: a job between matches, and in the playoffs a swap that
 * answers the last loss or one pocket pick a series. Only the user's bench does any of it.
 */

export const BENCH_JOBS: Record<BenchJob, { label: string; desc: string }> = {
  scout: { label: 'Scout the next rival', desc: 'A small edge in every match.' },
  scrim: { label: 'Scrim partner', desc: 'The starter in their role sharpens a champion after every match day.' },
  voice: { label: 'Locker room voice', desc: 'Keeps the starters from sinking too low.' },
};
export const SCOUT_EDGE = 0.5;
export const SWAP_EDGE = 1;
export const POCKET_EDGE = 1;
/** Mastery at which a pocket pick is worth something more than the surprise. */
export const POCKET_MASTERY = 75;
const MOOD_FLOOR = 50;

const active = (state: LeagueState) => !state.settings.spectatorMode;
const roster = (state: LeagueState, tid: number) => state.players.filter((p) => p.tid === tid);
const bench = (state: LeagueState) => roster(state, state.userTid).filter((p) => p.rosterSlot >= 5);
const five = (state: LeagueState) =>
  roster(state, state.userTid).filter((p) => p.rosterSlot < 5).sort((a, b) => a.rosterSlot - b.rosterSlot);

const holder = (state: LeagueState, job: BenchJob) => bench(state).find((p) => p.benchJob === job);

/** Give a bench player a job, or take it away. Each job has one holder. */
export function setBenchJob(state: LeagueState, pid: number, job: BenchJob | undefined): LeagueState {
  const next = cloneState(state);
  const p = bench(next).find((x) => x.pid === pid);
  if (!p || !active(next)) return state;
  if (job) {
    for (const other of roster(next, next.userTid)) if (other.benchJob === job) delete other.benchJob;
    p.benchJob = job;
  } else delete p.benchJob;
  return next;
}

/** Win chance points the scout brings to a match. */
export function benchEdge(state: LeagueState, tid: number): number {
  return tid === state.userTid && active(state) && holder(state, 'scout') ? SCOUT_EDGE : 0;
}

/** Call after every match day. */
export function benchAfterDay(state: LeagueState): void {
  if (!active(state)) return;
  const partner = holder(state, 'scrim');
  const starter = partner && five(state)[ROLES.indexOf(partner.role)];
  if (starter) {
    const top = Object.entries(starter.champMastery)
      .filter(([, v]) => v < 99)
      .sort((a, b) => b[1] - a[1])[0];
    if (top) starter.champMastery[top[0]] = top[1] + 1;
  }
  if (holder(state, 'voice')) {
    for (const p of five(state)) {
      if ((p.happiness ?? 65) < MOOD_FLOOR) p.happiness = Math.min(MOOD_FLOOR, (p.happiness ?? 65) + 3);
    }
  }
}

/** What a player has done this season in the regular-season matches they were in for their club. */
export function benchCredit(state: LeagueState, p: Player): { gp: number; wins: number } {
  let gp = 0;
  let wins = 0;
  for (const g of state.games) {
    if (g.season !== state.season || g.playoffs) continue;
    for (const box of [g.blue, g.red]) {
      if (box.tid !== p.tid || !box.players.some((x) => x.pid === p.pid)) continue;
      gp++;
      if (g.winnerTid === box.tid) wins++;
    }
  }
  return { gp, wins };
}

export type LossReason = 'lane' | 'fights' | 'sense';

export const LOSS_TEXT: Record<LossReason, { why: string; key: RatingKey; strength: string }> = {
  lane: { why: 'You lost the lanes', key: 'laning', strength: 'laning' },
  fights: { why: 'You lost the fights', key: 'teamFighting', strength: 'teamfighting' },
  sense: { why: 'You were outplayed around the map', key: 'awareness', strength: 'map awareness' },
};

export interface SeriesOptions {
  series: PlayoffSeries;
  gameNumber: number;
  swap?: { reason: LossReason; sub: Player; starter: Player };
  /** Bench players with a champion good enough to spring on somebody. */
  pockets: { sub: Player; starter: Player; champId: string; champ: string; mastery: number }[];
}

const openSeries = (state: LeagueState) =>
  (state.phase === 'WORLDS_QUALIFIER' ? state.qualifier?.series : state.phase === 'PLAYOFFS' ? state.playoffs : undefined)?.find(
    (s) => s.winnerTid === undefined && s.highSeedTid >= 0 && s.lowSeedTid >= 0 && [s.highSeedTid, s.lowSeedTid].includes(state.userTid)
  );

const spentKey = (state: LeagueState, seriesId: string) => `${state.season}:${seriesId}`;

/** What the bench can do about the next game of the user's series. */
export function seriesOptions(state: LeagueState): SeriesOptions | undefined {
  if (!active(state)) return undefined;
  const series = openSeries(state);
  if (!series) return undefined;
  const gameNumber = series.highWins + series.lowWins + 1;
  const starters = five(state);
  const subs = bench(state).flatMap((sub) => {
    const starter = starters[ROLES.indexOf(sub.role)];
    return starter ? [{ sub, starter }] : [];
  });

  let swap: SeriesOptions['swap'];
  const last = state.games.find((g) => g.gid === series.gids[series.gids.length - 1]);
  if (last && last.winnerTid !== state.userTid) {
    const [us, them] = last.blue.tid === state.userTid ? [last.blue, last.red] : [last.red, last.blue];
    const reason: LossReason =
      us.players.reduce((n, p) => n + p.goldDiff15, 0) < -1500 ? 'lane' : them.kills - us.kills >= 6 ? 'fights' : 'sense';
    const { key } = LOSS_TEXT[reason];
    const best = subs
      .filter(({ sub, starter }) => sub.ratings[key] > starter.ratings[key])
      .sort((a, b) => b.sub.ratings[key] - b.starter.ratings[key] - (a.sub.ratings[key] - a.starter.ratings[key]))[0];
    if (best) swap = { reason, ...best };
  }

  const pockets = state.pocketSpent?.includes(spentKey(state, series.id))
    ? []
    : subs.flatMap(({ sub, starter }) => {
        const top = state.champions
          .filter((c) => c.roles.includes(sub.role))
          .map((c) => ({ c, mastery: sub.champMastery[c.id] ?? 0 }))
          .sort((a, b) => b.mastery - a.mastery)[0];
        return top ? [{ sub, starter, champId: top.c.id, champ: top.c.name, mastery: top.mastery }] : [];
      });

  return { series, gameNumber, swap, pockets };
}

/** Call a swap or a pocket pick for the next game, or call it off. */
export function setBenchCall(state: LeagueState, kind: 'swap' | 'pocket' | undefined, pid?: number): LeagueState {
  const next = cloneState(state);
  if (kind === undefined) {
    delete next.benchCall;
    return next;
  }
  const options = seriesOptions(next);
  if (!options) return state;
  const found = kind === 'swap' ? (options.swap?.sub.pid === pid ? options.swap : undefined) : options.pockets.find((x) => x.sub.pid === pid);
  if (!found) return state;
  next.benchCall = {
    season: next.season,
    seriesId: options.series.id,
    gameNumber: options.gameNumber,
    kind,
    pid: found.sub.pid,
    forPid: found.starter.pid,
    ...('champId' in found && { champId: found.champId }),
  };
  return next;
}

const callFor = (state: LeagueState, seriesId: string, gameNumber: number) => {
  const call = state.benchCall;
  return call && active(state) && call.season === state.season && call.seriesId === seriesId && call.gameNumber === gameNumber
    ? call
    : undefined;
};

/** The five for this game with the called substitute in. */
export function benchCallLineup(state: LeagueState, tid: number, seriesId: string, gameNumber: number, lineup: Player[]): Player[] {
  const call = callFor(state, seriesId, gameNumber);
  if (!call || tid !== state.userTid) return lineup;
  const sub = bench(state).find((p) => p.pid === call.pid);
  if (!sub || lineup.some((p) => p.pid === sub.pid)) return lineup;
  const slot = ROLES.indexOf(sub.role);
  return lineup.map((p, i) => (i === slot ? sub : p));
}

/** The edge and any forced champion for a game. Spends the call. Mutates the state. */
export function spendBenchCall(
  state: LeagueState,
  seriesId: string,
  gameNumber: number
): { edge: number; pocket?: { pid: number; champId: string } } {
  const call = callFor(state, seriesId, gameNumber);
  if (!call) return { edge: 0 };
  delete state.benchCall;
  if (call.kind === 'swap') return { edge: SWAP_EDGE };
  state.pocketSpent = [...(state.pocketSpent ?? []), spentKey(state, seriesId)].slice(-20);
  const mastery = state.players.find((p) => p.pid === call.pid)?.champMastery[call.champId!] ?? 0;
  return {
    edge: mastery >= POCKET_MASTERY ? POCKET_EDGE : 0,
    pocket: { pid: call.pid, champId: call.champId! },
  };
}
