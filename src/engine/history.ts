import {
  GameRecord,
  HistoricalRosterSnapshot,
  LeagueState,
  Player,
  Role,
  Team,
} from '../types';
import { computeAdvancedMetrics } from './analytics';
import { simulateGame } from './gameSim';
import { calcTeamOvr, effectiveRating, getTeamStarters } from './ratings';
import { aggregateStats } from '../utils/format';

export interface GoatEntry {
  rank: number;
  pid: number;
  ign: string;
  role: Role;
  status: string; // team abbrev or Retired / FA
  peakOvr: number;
  titles: number;
  mvps: number;
  finalsMvps: number;
  allLeague: number;
  careerVorp: number;
  careerWs: number;
  careerGp: number;
  goatScore: number;
}

export interface BestSeasonEntry {
  rank: number;
  season: number;
  pid: number;
  ign: string;
  role: Role;
  tid: number;
  gp: number;
  wins: number;
  losses: number;
  kda: number;
  dpm: number;
  csm: number;
  vorp: number;
  winShares: number;
  awards: string[];
  seasonScore: number;
}

/**
 * Compute transparent BBGM-style GOAT Rankings across all active & retired players.
 */
export function computeGoatRankings(state: LeagueState, limit = 50): GoatEntry[] {
  const teamMap = new Map(state.teams.map((t) => [t.tid, t]));

  const entries: GoatEntry[] = state.players
    .map((p) => {
      const careerMetrics = computeAdvancedMetrics(p, p.stats, p.stats);
      const titles = p.awards.filter((a) => a.type === 'Champion').length;
      const mvps = p.awards.filter((a) => a.type === 'Regular Season MVP').length;
      const finalsMvps = p.awards.filter((a) => a.type === 'Finals MVP').length;
      const semiMvps = p.awards.filter((a) => a.type === 'Semifinals MVP').length;
      const firstTeam = p.awards.filter((a) => a.type === '1st Team All-League').length;
      const secondTeam = p.awards.filter((a) => a.type === '2nd Team All-League').length;
      const thirdTeam = p.awards.filter((a) => a.type === '3rd Team All-League').length;
      const allStar = p.awards.filter((a) => a.type === 'All-Star').length;
      const roy = p.awards.filter((a) => a.type === 'Rookie of the Year').length;

      // Balanced GOAT formula rewarding championships, MVPs, peak dominance, and VORP/WS longevity
      const peakTerm = Math.max(0, effectiveRating(p.peakOvr) - 52) * 1.1;
      const goatScore =
        Math.round(
          (titles * 18 +
            mvps * 22 +
            finalsMvps * 14 +
            semiMvps * 5 +
            firstTeam * 8 +
            secondTeam * 4.5 +
            thirdTeam * 2.5 +
            allStar * 1.5 +
            roy * 3 +
            careerMetrics.vorp * 3.4 +
            careerMetrics.winShares * 2.1 +
            peakTerm) *
            10
        ) / 10;

      const status =
        p.tid === -2
          ? `Retired${p.hof ? ' (HoF)' : ''}`
          : p.tid === -1
            ? 'FA'
            : (teamMap.get(p.tid)?.abbrev ?? 'Team');

      return {
        rank: 0,
        pid: p.pid,
        ign: p.ign,
        role: p.role,
        status,
        peakOvr: p.peakOvr,
        titles,
        mvps,
        finalsMvps,
        allLeague: firstTeam + secondTeam + thirdTeam,
        careerVorp: careerMetrics.vorp,
        careerWs: careerMetrics.winShares,
        careerGp: careerMetrics.gp,
        goatScore,
      };
    })
    .filter((e) => e.careerGp > 0 || e.goatScore > 5)
    .sort((a, b) => b.goatScore - a.goatScore)
    .slice(0, limit);

  entries.forEach((e, i) => {
    e.rank = i + 1;
  });
  return entries;
}

/**
 * Rank the greatest single-season performances across league history.
 */
export function computeBestSingleSeasons(state: LeagueState, limit = 40): BestSeasonEntry[] {
  const rows: BestSeasonEntry[] = [];

  for (const p of state.players) {
    const bySeason = new Map<number, typeof p.stats>();
    for (const s of p.stats) {
      if (s.playoffs) continue;
      const arr = bySeason.get(s.season) ?? [];
      arr.push(s);
      bySeason.set(s.season, arr);
    }

    for (const [season, lines] of bySeason.entries()) {
      const agg = aggregateStats(lines);
      if (agg.gp < 6) continue;
      const adv = computeAdvancedMetrics(p, lines, p.stats);
      const seasonAwards = p.awards
        .filter((a) => a.season === season)
        .map((a) => a.type);

      const awardBonus =
        (seasonAwards.includes('Regular Season MVP') ? 16 : 0) +
        (seasonAwards.includes('Finals MVP') ? 12 : 0) +
        (seasonAwards.includes('Champion') ? 8 : 0) +
        (seasonAwards.includes('1st Team All-League') ? 7 : 0);

      const winPct = agg.wins / agg.gp;
      const seasonScore =
        Math.round(
          (adv.vorp * 11 +
            adv.winShares * 7.5 +
            Math.min(12, agg.kda) * 3.5 +
            winPct * 18 +
            awardBonus) *
            10
        ) / 10;

      rows.push({
        rank: 0,
        season,
        pid: p.pid,
        ign: p.ign,
        role: p.role,
        tid: lines[lines.length - 1].tid,
        gp: agg.gp,
        wins: agg.wins,
        losses: agg.losses,
        kda: agg.kda,
        dpm: agg.dpm,
        csm: agg.csm,
        vorp: adv.vorp,
        winShares: adv.winShares,
        awards: seasonAwards,
        seasonScore,
      });
    }
  }

  rows.sort((a, b) => b.seasonScore - a.seasonScore);
  const top = rows.slice(0, limit);
  top.forEach((r, i) => {
    r.rank = i + 1;
  });
  return top;
}

/**
 * Snapshot all current teams into HistoricalRosterSnapshots (called at end of each season,
 * and also used live to represent current-season squads in the Dream Matchup Simulator).
 */
export function buildLiveTeamSnapshots(state: LeagueState): HistoricalRosterSnapshot[] {
  return state.teams.map((t) => {
    const starters = getTeamStarters(state.players, t.tid).map((p) => structuredClone(p));
    const gp = t.wins + t.losses;
    const winPct = gp > 0 ? t.wins / gp : 0.5;
    const teamOvr = calcTeamOvr(state.players, t.tid);
    const dominanceScore = Math.round((winPct * 55 + teamOvr * 0.65) * 10) / 10;

    return {
      season: state.season,
      tid: t.tid,
      teamName: t.name,
      abbrev: t.abbrev,
      color: t.color,
      secondaryColor: t.secondaryColor,
      wins: t.wins,
      losses: t.losses,
      playoffResult: 'Active Season',
      teamOvr,
      dominanceScore,
      starters,
    };
  });
}

/**
 * Return ranked Best Teams of All Time (completed historical snapshots + active season if desired).
 */
export function getBestTeamsOfAllTime(
  state: LeagueState,
  includeCurrent = false
): HistoricalRosterSnapshot[] {
  const saved = state.historicalSnapshots ?? [];
  const list = includeCurrent ? [...saved, ...buildLiveTeamSnapshots(state)] : [...saved];
  return list.sort((a, b) => b.dominanceScore - a.dominanceScore);
}

export interface DreamMatchupResult {
  blueSnapshot: HistoricalRosterSnapshot;
  redSnapshot: HistoricalRosterSnapshot;
  bestOf: number;
  blueWins: number;
  redWins: number;
  winnerSide: 'blue' | 'red';
  mvpIgn: string;
  games: GameRecord[];
}

/**
 * Historical Dream Matchup Simulator!
 * Pit ANY two historical (or current) team snapshots against each other in a Bo1, Bo3, or Bo5
 * exhibition series with full Box Scores & Play-by-Play — without mutating LeagueState!
 */
export function simulateDreamMatchup(
  state: LeagueState,
  blueSnap: HistoricalRosterSnapshot,
  redSnap: HistoricalRosterSnapshot,
  bestOf: 1 | 3 | 5 = 5
): DreamMatchupResult {
  const makeTempTeam = (snap: HistoricalRosterSnapshot, tid: number): Team => ({
    tid,
    name: `S${snap.season} ${snap.teamName}`,
    abbrev: snap.abbrev,
    region: 'NA',
    color: snap.color,
    secondaryColor: snap.secondaryColor,
    wins: snap.wins,
    losses: snap.losses,
    cash: 1500,
    hype: 0.7,
    scrimFocus: 'balanced',
    mentorPairs: [],
    focusPids: [],
    history: [],
  });

  const blueTeam = makeTempTeam(blueSnap, 1000);
  const redTeam = makeTempTeam(redSnap, 2000);
  const needed = Math.ceil(bestOf / 2);

  let blueWins = 0;
  let redWins = 0;
  const games: GameRecord[] = [];
  let gameNum = 1;

  while (blueWins < needed && redWins < needed && gameNum <= bestOf) {
    const game = simulateGame({
      gid: 900_000 + gameNum,
      season: state.season,
      day: gameNum,
      blueTeam,
      redTeam,
      blueStarters: blueSnap.starters.slice(0, 5),
      redStarters: redSnap.starters.slice(0, 5),
      champions: state.champions,
      playoffs: bestOf > 1,
      roundName: 'Dream Matchup',
      gameNumber: gameNum,
    });

    games.push(game);
    if (game.winnerTid === blueTeam.tid) blueWins++;
    else redWins++;
    gameNum++;
  }

  const winnerSide = blueWins >= redWins ? 'blue' : 'red';
  const winTid = winnerSide === 'blue' ? blueTeam.tid : redTeam.tid;

  // Series MVP on winning side
  const scores = new Map<string, number>();
  for (const g of games) {
    const box = g.blue.tid === winTid ? g.blue : g.red;
    for (const pb of box.players) {
      scores.set(pb.ign, (scores.get(pb.ign) ?? 0) + pb.mvpScore);
    }
  }
  let mvpIgn = winnerSide === 'blue' ? blueSnap.starters[0]?.ign ?? 'MVP' : redSnap.starters[0]?.ign ?? 'MVP';
  let best = -1;
  for (const [ign, sc] of scores.entries()) {
    if (sc > best) {
      best = sc;
      mvpIgn = ign;
    }
  }

  return {
    blueSnapshot: blueSnap,
    redSnapshot: redSnap,
    bestOf,
    blueWins,
    redWins,
    winnerSide,
    mvpIgn,
    games,
  };
}
