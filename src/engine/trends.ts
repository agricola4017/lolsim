import { GamePlayerBox, LeagueState } from '../types';
import { computeGameOpggRatings } from './opggRatings';

export interface PlayerRecentGame {
  gid: number;
  season: number;
  day: number;
  won: boolean;
  oppAbbrev: string;
  champName: string;
  kills: number;
  deaths: number;
  assists: number;
  dpm: number;
  cs: number;
  csm: number;
  gd15: number;
  mvpScore: number;
  opScore: number;
}

export interface PlayerLastNStats {
  gp: number;
  wins: number;
  losses: number;
  kills: number;
  deaths: number;
  assists: number;
  kda: number;
  avgDpm: number;
  avgCsm: number;
  avgGd15: number;
  avgMvp: number;
  avgOp: number;
  trend: 'hot' | 'steady' | 'cold' | 'none';
  games: PlayerRecentGame[];
}

/**
 * Compute a player's Last N games (default Last 5) performance & W/L trend!
 */
export function getPlayerLastNStats(
  state: LeagueState,
  pid: number,
  n = 5
): PlayerLastNStats {
  const teamMap = new Map(state.teams.map((t) => [t.tid, t]));
  const recent: PlayerRecentGame[] = [];

  for (let i = state.games.length - 1; i >= 0 && recent.length < n; i--) {
    const g = state.games[i];
    let pb: GamePlayerBox | undefined = g.blue.players.find((p) => p.pid === pid);
    let won = g.blue.won;
    let oppTid = g.red.tid;

    if (!pb) {
      pb = g.red.players.find((p) => p.pid === pid);
      won = g.red.won;
      oppTid = g.blue.tid;
    }
    if (!pb) continue;

    const opScore = computeGameOpggRatings(g).get(pid)?.score ?? 5.0;
    recent.push({
      gid: g.gid,
      season: g.season,
      day: g.day,
      won,
      oppAbbrev: teamMap.get(oppTid)?.abbrev ?? 'OPP',
      champName: pb.champName,
      kills: pb.kills,
      deaths: pb.deaths,
      assists: pb.assists,
      dpm: pb.dpm,
      cs: pb.cs,
      csm: Math.round((pb.cs / Math.max(1, g.durationMin)) * 10) / 10,
      gd15: pb.goldDiff15,
      mvpScore: pb.mvpScore,
      opScore,
    });
  }

  // Chronological oldest -> newest for display chips
  const games = recent.reverse();
  const gp = games.length;
  if (gp === 0) {
    return {
      gp: 0,
      wins: 0,
      losses: 0,
      kills: 0,
      deaths: 0,
      assists: 0,
      kda: 0,
      avgDpm: 0,
      avgCsm: 0,
      avgGd15: 0,
      avgMvp: 0,
      avgOp: 0,
      trend: 'none',
      games: [],
    };
  }

  let wins = 0;
  let kills = 0;
  let deaths = 0;
  let assists = 0;
  let dpmSum = 0;
  let csmSum = 0;
  let gd15Sum = 0;
  let mvpSum = 0;
  let opSum = 0;

  for (const g of games) {
    if (g.won) wins++;
    kills += g.kills;
    deaths += g.deaths;
    assists += g.assists;
    dpmSum += g.dpm;
    csmSum += g.csm;
    gd15Sum += g.gd15;
    mvpSum += g.mvpScore;
    opSum += g.opScore;
  }

  const kda = Math.round(((kills + assists) / Math.max(1, deaths)) * 100) / 100;
  const avgMvp = Math.round((mvpSum / gp) * 10) / 10;
  const avgOp = Math.round((opSum / gp) * 10) / 10;
  const winRate = wins / gp;
  const trend: PlayerLastNStats['trend'] =
    gp >= 3 && (kda >= 4.5 || (winRate >= 0.75 && avgMvp >= 62))
      ? 'hot'
      : gp >= 3 && (kda <= 2.0 || (winRate <= 0.25 && avgMvp < 45))
        ? 'cold'
        : 'steady';

  return {
    gp,
    wins,
    losses: gp - wins,
    kills,
    deaths,
    assists,
    kda,
    avgDpm: Math.round(dpmSum / gp),
    avgCsm: Math.round((csmSum / gp) * 10) / 10,
    avgGd15: Math.round(gd15Sum / gp),
    avgMvp,
    avgOp,
    trend,
    games,
  };
}

/**
 * Compute a team's Last N games W-L results for current season.
 */
export function getTeamLastNForm(
  state: LeagueState,
  tid: number,
  n = 5
): { wins: number; losses: number; results: ('W' | 'L')[] } {
  const results: ('W' | 'L')[] = [];
  for (let i = state.games.length - 1; i >= 0 && results.length < n; i--) {
    const g = state.games[i];
    if (g.season !== state.season) break;
    if (g.blue.tid !== tid && g.red.tid !== tid) continue;
    results.push(g.winnerTid === tid ? 'W' : 'L');
  }
  results.reverse();
  const wins = results.filter((r) => r === 'W').length;
  return { wins, losses: results.length - wins, results };
}
