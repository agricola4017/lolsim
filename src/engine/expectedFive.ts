import { LeagueState, Player } from '../types';
import { debutLineup } from './academyLife';
import { regularLineup, seriesLineup } from './benchCalls';
import { benchCallLineup } from './benchLife';
import { importCap } from './imports';
import { getTeamStarters } from './ratings';
import { eventLineup } from './seasonEvents';

/** A club's first-choice five, before anyone is rested. */
export function firstFive(state: LeagueState, tid: number): Player[] {
  const team = state.teams.find((t) => t.tid === tid);
  return getTeamStarters(state.players, tid, team && { team, importLimit: importCap(state) });
}

/**
 * The five a club is expected to field in its next league match, after rest days, illness and
 * the user's bench calls. Players come back as they are on the books, not tired.
 */
export function expectedFive(state: LeagueState, tid: number): Player[] {
  const first = firstFive(state, tid);
  if (first.length < 5) return first;

  let playing = first;
  if (state.phase === 'REGULAR_SEASON') {
    const day = state.schedule
      .filter((g) => !g.played && (g.blueTid === tid || g.redTid === tid))
      .reduce((soonest, g) => Math.min(soonest, g.day), Infinity);
    if (day !== Infinity) {
      const then = { ...state, day };
      playing = debutLineup(then, tid, regularLineup(then, tid, eventLineup(then, tid, first), importCap(state)));
    }
  } else if (state.phase === 'PLAYOFFS' || state.phase === 'WORLDS_QUALIFIER') {
    const list = state.phase === 'PLAYOFFS' ? state.playoffs : state.qualifier?.series;
    const series = list?.find((s) => s.winnerTid === undefined && (s.highSeedTid === tid || s.lowSeedTid === tid));
    if (series) {
      const game = series.highWins + series.lowWins + 1;
      playing = benchCallLineup(state, tid, series.id, game, seriesLineup(state, tid, series, first));
    }
  }
  const onBooks = new Map(state.players.map((p) => [p.pid, p]));
  return playing.map((p) => onBooks.get(p.pid) ?? p);
}

export interface Seat {
  player: Player;
  /** The first-choice player this one is on for. */
  inFor?: Player;
}

/** The expected five, seat by seat, saying who each substitute is on for. */
export function expectedSeats(state: LeagueState, tid: number): Seat[] {
  const first = firstFive(state, tid);
  const playing = expectedFive(state, tid);
  const inFirst = new Set(first.map((p) => p.pid));
  const fielded = new Set(playing.map((p) => p.pid));
  const sitting = first.filter((p) => !fielded.has(p.pid));
  return playing.map((player, seat) => {
    if (inFirst.has(player.pid)) return { player };
    return { player, inFor: sitting.find((p) => p.pid === first[seat]?.pid) ?? sitting.find((p) => p.role === player.role) };
  });
}
