import { worldClub } from '../engine/worldLeagues';
import { GameRecord, LeagueState, TeamIconId } from '../types';

export interface MatchTeam {
  tid?: number;
  id?: string;
  name: string;
  abbrev: string;
  color: string;
  secondaryColor?: string;
  icon?: TeamIconId;
}

/** Every pool of saved matches: the league's own, the Midseason Clash's, then each Worlds, newest first. */
function getGamePools(state: LeagueState): GameRecord[][] {
  const pastWorlds = [...(state.worldsHistory ?? [])].reverse();
  return [state.games, state.clash?.games ?? [], state.worlds?.games ?? [], ...pastWorlds.map((w) => w.games ?? [])];
}

/** Find a match by id, in the league or at a Worlds. */
export function findGame(state: LeagueState, gid: number): GameRecord | undefined {
  for (const games of getGamePools(state)) {
    const game = games.find((g) => g.gid === gid);
    if (game) return game;
  }
  return undefined;
}

/** Whether a match was played at Worlds, where international teams have no league entry. */
export function isWorldsGame(game: GameRecord): boolean {
  return Boolean(game.seriesId?.startsWith('w-'));
}

/** Whether a match was played at the Midseason Clash. */
export const isClashGame = (game: GameRecord): boolean => Boolean(game.seriesId?.startsWith('c-'));

/** The two teams of a match. International teams are looked up through their series. */
export function getMatchTeams(
  state: LeagueState,
  game: GameRecord
): { blue?: MatchTeam; red?: MatchTeam } {
  if (isWorldsGame(game)) {
    const worlds = [state.worlds, ...(state.worldsHistory ?? [])].find((w) =>
      w?.series.some((s) => s.id === game.seriesId)
    );
    const series = worlds?.series.find((s) => s.id === game.seriesId);
    const byId = (id?: string) => worlds?.participants.find((p) => p.id === id);
    return { blue: byId(series?.blueId), red: byId(series?.redId) };
  }
  if (isClashGame(game)) {
    const series = state.clash?.series.find((s) => s.id === game.seriesId);
    const byId = (id?: string) => (id ? worldClub(state, id) : undefined);
    return { blue: byId(series?.blueId), red: byId(series?.redId) };
  }
  const byTid = (tid: number) => state.teams.find((t) => t.tid === tid);
  return { blue: byTid(game.blue.tid), red: byTid(game.red.tid) };
}

/** Wins for blue and red in this match's series, up to and including this match. */
export function getSeriesScore(state: LeagueState, game: GameRecord): [number, number] | undefined {
  if (!game.seriesId) return undefined;
  const pool = getGamePools(state).find((games) => games.some((g) => g.gid === game.gid)) ?? [];
  const played = pool.filter(
    (g) => g.seriesId === game.seriesId && g.season === game.season && g.gid <= game.gid
  );
  const wins = (tid: number) => played.filter((g) => g.winnerTid === tid).length;
  return [wins(game.blue.tid), wins(game.red.tid)];
}

/** The other league matches of the same day. Playoff, Clash and Worlds matches have none. */
export function sameDayGames(state: { games: GameRecord[] }, game: GameRecord): GameRecord[] {
  if (game.playoffs || isClashGame(game) || isWorldsGame(game)) return [];
  return state.games.filter(
    (g) => g.gid !== game.gid && g.season === game.season && g.day === game.day && !g.playoffs && !isClashGame(g)
  );
}
