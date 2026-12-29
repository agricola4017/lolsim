import { LeagueState } from '../types';

const spare = new WeakSet<LeagueState>();

/** Let the next step change this league itself instead of a copy. Only for a league nobody else will read again. */
export function reuse(state: LeagueState): LeagueState {
  spare.add(state);
  return state;
}

/**
 * Copy the league so the copy can be changed freely. Finished matches and past seasons are never
 * edited after they are saved, so the copy shares those records instead of duplicating them. They
 * are most of a league's size, and copying them for every game made long simulations slow.
 */
export function cloneState(state: LeagueState): LeagueState {
  if (spare.delete(state)) return state;
  const {
    games,
    worlds,
    worldsHistory,
    worldsReports,
    seasonSummaries,
    clashHistory,
    historicalSnapshots,
    progressionHistory,
    otherWorlds,
    clash,
    ...rest
  } = state;
  const next = structuredClone(rest) as LeagueState;
  next.games = [...games];
  if ('worlds' in state) {
    if (worlds) {
      const { games: worldsGames, ...bracket } = worlds;
      next.worlds = { ...structuredClone(bracket), games: [...worldsGames] };
    } else {
      next.worlds = worlds;
    }
  }
  if (clash) {
    const { games: clashGames, ...bracket } = clash;
    next.clash = { ...structuredClone(bracket), games: [...clashGames] };
  }
  if (worldsHistory) next.worldsHistory = [...worldsHistory];
  if (worldsReports) next.worldsReports = [...worldsReports];
  if (seasonSummaries) next.seasonSummaries = [...seasonSummaries];
  if (clashHistory) next.clashHistory = [...clashHistory];
  if (otherWorlds) next.otherWorlds = [...otherWorlds];
  if (historicalSnapshots) next.historicalSnapshots = [...historicalSnapshots];
  if (progressionHistory) next.progressionHistory = { ...progressionHistory };
  return next;
}