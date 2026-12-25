import { LeagueState, Player, PlayoffSeries, ROLES } from '../types';
import { RATING_KEYS } from './ratings';

/** Skill lost per match after the second in a series, for a player with no stamina at all. */
const FATIGUE_PER_MATCH = 0.05;

export function matchesInSeries(state: LeagueState, series: PlayoffSeries, pid: number): number {
  const gids = new Set(series.gids);
  return state.games.filter(
    (g) => gids.has(g.gid) && [...g.blue.players, ...g.red.players].some((p) => p.pid === pid)
  ).length;
}

/** How much of their skill a player has going into the next match of a series. 1 is fresh. */
export function freshness(player: Player, played: number): number {
  const tiring = Math.max(0, played - 1);
  const stamina = Math.min(100, player.ratings.stamina);
  return 1 - tiring * ((100 - stamina) / 100) * FATIGUE_PER_MATCH;
}

function tire(player: Player, factor: number): Player {
  if (factor >= 1) return player;
  const ratings = { ...player.ratings };
  for (const key of RATING_KEYS) {
    if (key !== 'stamina') ratings[key] = ratings[key] * factor;
  }
  return { ...player, ratings };
}

/**
 * Who plays the next match of a series. Unless the user has taken over, coaches bring on a
 * substitute when a rested one is better than the tired starter.
 */
export function seriesLineup(
  state: LeagueState,
  tid: number,
  series: PlayoffSeries,
  starters: Player[]
): Player[] {
  const team = state.teams.find((t) => t.tid === tid);
  const manual = tid === state.userTid && !state.settings.spectatorMode && team?.manualBench;
  const starting = new Set(starters.map((p) => p.pid));
  const now = (p: Player) => freshness(p, matchesInSeries(state, series, p.pid));
  return starters.map((starter, slot) => {
    let pick = starter;
    if (!manual) {
      for (const sub of state.players) {
        if (sub.tid !== tid || starting.has(sub.pid) || sub.role !== ROLES[slot]) continue;
        if (sub.ratings.ovr * now(sub) > pick.ratings.ovr * now(pick)) pick = sub;
      }
    }
    return tire(pick, now(pick));
  });
}
