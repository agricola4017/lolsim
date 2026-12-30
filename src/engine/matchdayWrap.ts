import { GameRecord, LeagueState } from '../types';
import { getOddsFor, UPSET_CHANCE } from './analysts';
import { getStandings } from './league';
import { computeGameOpggRatings } from './opggRatings';

/**
 * What the last league match day did to the season: results, table moves, runs, the best performance
 * and what to watch next. It only reads the league.
 */

const PLAYOFF_PLACES = 6;
const RUN = 3;

export interface WrapGame {
  gid: number;
  blueTid: number;
  redTid: number;
  blueKills: number;
  redKills: number;
  winnerTid: number;
  mine: boolean;
  /** Why this result stands out, if it does. */
  tag?: 'Upset' | 'Top clash';
  /** What analysts gave the winner beforehand. */
  winnerOdds?: number;
}

export interface TableMove {
  tid: number;
  from: number;
  to: number;
}

export interface Run {
  tid: number;
  /** Wins in a row, or losses when negative. */
  length: number;
  /** The run this result ended, as wins (or losses when negative). */
  ended?: number;
}

export interface MatchdayWrap {
  day: number;
  games: WrapGame[];
  moves: TableMove[];
  /** Clubs that crossed the playoff line. */
  into: number[];
  out: number[];
  runs: Run[];
  star?: { gid: number; pid: number; ign: string; tid: number; champ: string; kda: string; score: number };
  next?: { day: number; watch?: { blueTid: number; redTid: number }; mine?: { tid: number; place: number } };
  /** Where each club stands now, first place being 1. */
  places: Map<number, number>;
  /** How the user's club stands against the playoff line. */
  you?: { place: number; line: string };
}

const isLeagueGame = (g: GameRecord) => !g.playoffs && !g.seriesId;

/** The current run of a list of results, latest last: positive for wins, negative for losses. */
function runOf(results: boolean[]): number {
  let run = 0;
  for (let i = results.length - 1; i >= 0; i--) {
    const step = results[i] ? 1 : -1;
    if (run !== 0 && Math.sign(run) !== step) break;
    run += step;
  }
  return run;
}

export function matchdayWrap(state: LeagueState): MatchdayWrap | undefined {
  if (state.phase !== 'REGULAR_SEASON') return undefined;
  const season = state.games.filter((g) => g.season === state.season && isLeagueGame(g));
  if (season.length === 0) return undefined;
  const day = Math.max(...season.map((g) => g.day));
  const today = season.filter((g) => g.day === day);
  const standings = getStandings(state);
  const places = new Map(standings.map((t, i) => [t.tid, i + 1]));
  const mineTid = state.settings.spectatorMode ? undefined : state.userTid;
  const before = state.prevStandingsRanks;

  const games: WrapGame[] = today.map((g) => {
    const winnerOdds = getOddsFor(g, g.winnerTid);
    const places2 = [g.blue.tid, g.red.tid].map((tid) => before?.[tid] ?? places.get(tid)!);
    const tag =
      winnerOdds !== undefined && winnerOdds <= UPSET_CHANCE
        ? ('Upset' as const)
        : before && places2.every((p) => p <= 4)
          ? ('Top clash' as const)
          : undefined;
    return {
      gid: g.gid,
      blueTid: g.blue.tid,
      redTid: g.red.tid,
      blueKills: g.blue.kills,
      redKills: g.red.kills,
      winnerTid: g.winnerTid,
      mine: g.blue.tid === mineTid || g.red.tid === mineTid,
      tag,
      winnerOdds,
    };
  });
  // Yours first, then the results worth a second look
  games.sort((a, b) => Number(b.mine) - Number(a.mine) || Number(Boolean(b.tag)) - Number(Boolean(a.tag)));

  const moves: TableMove[] = [];
  const into: number[] = [];
  const out: number[] = [];
  if (before) {
    for (const t of standings) {
      const from = before[t.tid];
      const to = places.get(t.tid)!;
      if (from === undefined || from === to) continue;
      moves.push({ tid: t.tid, from, to });
      if (from > PLAYOFF_PLACES && to <= PLAYOFF_PLACES) into.push(t.tid);
      if (from <= PLAYOFF_PLACES && to > PLAYOFF_PLACES) out.push(t.tid);
    }
    moves.sort((a, b) => Math.abs(b.from - b.to) - Math.abs(a.from - a.to) || a.to - b.to);
  }

  const runs: Run[] = [];
  for (const t of standings) {
    const theirs = season.filter((g) => g.blue.tid === t.tid || g.red.tid === t.tid);
    const results = theirs.map((g) => g.winnerTid === t.tid);
    if (theirs[theirs.length - 1]?.day !== day) continue;
    const now = runOf(results);
    const was = runOf(results.slice(0, -1));
    const ended = Math.abs(was) >= RUN && Math.sign(was) !== Math.sign(now) ? was : undefined;
    if (ended !== undefined || Math.abs(now) >= RUN) runs.push({ tid: t.tid, length: now, ended });
  }
  runs.sort((a, b) => Math.abs(b.ended ?? b.length) - Math.abs(a.ended ?? a.length));

  let star: MatchdayWrap['star'];
  for (const g of today) {
    const ratings = computeGameOpggRatings(g);
    for (const box of [g.blue, g.red]) {
      for (const p of box.players) {
        const score = ratings.get(p.pid)?.score;
        if (score !== undefined && (!star || score > star.score)) {
          star = { gid: g.gid, pid: p.pid, ign: p.ign, tid: box.tid, champ: p.champName, kda: `${p.kills}/${p.deaths}/${p.assists}`, score };
        }
      }
    }
  }

  let next: MatchdayWrap['next'];
  const upcoming = state.schedule.filter((s) => !s.played);
  if (upcoming.length > 0) {
    const nextDay = Math.min(...upcoming.map((s) => s.day));
    const fixtures = upcoming.filter((s) => s.day === nextDay);
    const isMine = (s: { blueTid: number; redTid: number }) => s.blueTid === mineTid || s.redTid === mineTid;
    const weight = (s: { blueTid: number; redTid: number }) => places.get(s.blueTid)! + places.get(s.redTid)!;
    const watch = fixtures.filter((s) => !isMine(s)).sort((a, b) => weight(a) - weight(b))[0];
    const own = fixtures.find(isMine);
    const foe = own && (own.blueTid === mineTid ? own.redTid : own.blueTid);
    next = {
      day: nextDay,
      watch: watch && { blueTid: watch.blueTid, redTid: watch.redTid },
      mine: foe === undefined ? undefined : { tid: foe, place: places.get(foe)! },
    };
  }

  let you: MatchdayWrap['you'];
  if (mineTid !== undefined) {
    const place = places.get(mineTid)!;
    const me = standings[place - 1];
    const inside = place <= PLAYOFF_PLACES;
    const rival = standings[inside ? PLAYOFF_PLACES : PLAYOFF_PLACES - 1];
    if (me && rival) {
      const gap = inside ? me.wins - rival.wins : rival.wins - me.wins;
      const left = upcoming.filter((s) => s.blueTid === mineTid || s.redTid === mineTid).length;
      const margin = gap === 0 ? 'level with' : `${gap} ${gap === 1 ? 'win' : 'wins'} ${inside ? 'clear of' : 'behind'}`;
      you = { place, line: `${margin} ${inside ? '7th' : '6th'} (${rival.abbrev}), ${left} to play` };
    }
  }

  return { day, games, moves, into, out, runs, star, next, places, you };
}
