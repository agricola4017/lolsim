import {
  GameRecord,
  HistoricalRosterSnapshot,
  LeagueState,
  Player,
  Role,
  Team,
} from '../types';
import { computeAdvancedMetrics } from './analytics';
import { seasonPerformance } from './impact';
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
  careerGp: number;
  /** Points from each part of the career. */
  awards: number;
  rings: number;
  impact: number;
  longevity: number;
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

export type GoatMeasure = 'balanced' | 'awards' | 'rings' | 'impact' | 'longevity';
export type GoatPillar = Exclude<GoatMeasure, 'balanced'>;

export const GOAT_MEASURES: Record<GoatMeasure, { label: string; desc: string }> = {
  balanced: { label: 'Balanced', desc: 'Awards, championships, Impact and longevity count equally.' },
  awards: { label: 'Awards', desc: 'Leans on MVPs, All-League teams and other honours.' },
  rings: { label: 'Championships', desc: 'Leans on league and Worlds titles.' },
  impact: { label: 'Impact', desc: 'Leans on how far above an ordinary player they performed.' },
  longevity: { label: 'Longevity', desc: 'Leans on seasons and matches played.' },
};

/** What the favoured pillar and the other three are multiplied by. */
const LEAN = 2.5;
const REST = 0.5;

export function goatScoreFor(pillars: Record<GoatPillar, number>, measure: GoatMeasure): number {
  const weight = (p: GoatPillar) => (measure === 'balanced' ? 1 : measure === p ? LEAN : REST);
  const total = (Object.keys(pillars) as GoatPillar[]).reduce((sum, p) => sum + pillars[p] * weight(p), 0);
  return Math.round(total * 10) / 10;
}

/** A career in four parts, each on a similar scale. */
export function goatPillars(state: LeagueState, p: Player): Record<GoatPillar, number> {
  const gp = p.stats.reduce((sum, s) => sum + s.gp, 0);
  const count = (type: string) => p.awards.filter((a) => a.type === type).length;
  const titles = titlesPlayed(p);
  const worlds = worldsTitles(state, p.pid);

  const awards =
    count('Regular Season MVP') * 30 +
    count('Finals MVP') * 18 +
    count('Semifinals MVP') * 6 +
    count('Outstanding Player') * 10 +
    count('1st Team All-League') * 12 +
    count('2nd Team All-League') * 7 +
    count('3rd Team All-League') * 4 +
    count('All-Star') * 2 +
    count('Rookie of the Year') * 5;

  // Seasons from before Impact was scored are estimated from KDA
  const seasons = [...new Set(p.stats.map((s) => s.season))];
  const rated = seasons.map((season) => seasonPerformance(p.stats, season));
  const impact = rated.reduce((sum, r) => sum + Math.max(0, r.impact - 95) * Math.min(r.gp, 30), 0) / 30;

  const fullSeasons = rated.filter((r) => r.gp >= 6).length;

  return {
    awards,
    rings: titles * 40 + worlds * 50,
    impact: Math.round(impact * 2 * 10) / 10,
    longevity: Math.round((fullSeasons * 12 + gp / 5) * 10) / 10,
  };
}

/** Titles only count for players who took the stage that season. */
function titlesPlayed(p: Player): number {
  const played = (season: number) => p.stats.filter((s) => s.season === season).reduce((n, s) => n + s.gp, 0) >= 3;
  return p.awards.filter((a) => a.type === 'Champion' && played(a.season)).length;
}

function worldsTitles(state: LeagueState, pid: number): number {
  const all = [...(state.worldsHistory ?? [])];
  if (state.worlds?.completed && !all.some((w) => w.season === state.worlds!.season)) all.push(state.worlds);
  return all.filter((w) => {
    const champion = w.participants.find((t) => t.id === w.championId);
    return champion?.rosterPids?.includes(pid) || champion?.starters.some((s) => s.pid === pid);
  }).length;
}

/**
 * GOAT rankings across all active and retired players, from awards, championships, Impact and
 * longevity. A measure other than balanced leans towards one of them.
 */
export function computeGoatRankings(state: LeagueState, limit = 50, measure: GoatMeasure = 'balanced'): GoatEntry[] {
  const teamMap = new Map(state.teams.map((t) => [t.tid, t]));

  const entries: GoatEntry[] = state.players
    .filter((p) => p.stats.some((s) => s.gp > 0))
    .map((p) => {
      const count = (type: string) => p.awards.filter((a) => a.type === type).length;
      const pillars = goatPillars(state, p);
      // A handful of matches is not a career
      const gp = p.stats.reduce((sum, s) => sum + s.gp, 0);
      const scale = Math.min(1, gp / 12);
      for (const key of Object.keys(pillars) as GoatPillar[]) pillars[key] = Math.round(pillars[key] * scale * 10) / 10;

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
        titles: titlesPlayed(p),
        mvps: count('Regular Season MVP'),
        finalsMvps: count('Finals MVP'),
        allLeague: count('1st Team All-League') + count('2nd Team All-League') + count('3rd Team All-League'),
        careerGp: gp,
        ...pillars,
        goatScore: goatScoreFor(pillars, measure),
      };
    })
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
  const sameAbbrev = blueSnap.abbrev === redSnap.abbrev;
  const makeTempTeam = (snap: HistoricalRosterSnapshot, tid: number, sideTag: string): Team => ({
    tid,
    name: `S${snap.season} ${snap.teamName}`,
    abbrev: sameAbbrev
      ? `S${String(snap.season).slice(-2)} ${snap.abbrev}${blueSnap.season === redSnap.season ? ` (${sideTag})` : ''}`
      : snap.abbrev,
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

  // Assign distinct side-scoped PIDs so mirror-era matchups (e.g. S2026 ICG vs S2027 ICG) never collide on MVP/stats!
  const blueStarters = blueSnap.starters.slice(0, 5).map((p, idx) => ({
    ...p,
    pid: 1_000_000 + idx,
  }));
  const redStarters = redSnap.starters.slice(0, 5).map((p, idx) => ({
    ...p,
    pid: 2_000_000 + idx,
  }));

  const blueTeam = makeTempTeam(blueSnap, 1000, 'B');
  const redTeam = makeTempTeam(redSnap, 2000, 'R');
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
      blueStarters,
      redStarters,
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

  // Series MVP strictly on winning side (keyed by side-scoped pid so mirror players never double-count)
  const scores = new Map<number, { ign: string; score: number }>();
  for (const g of games) {
    const box = g.blue.tid === winTid ? g.blue : g.red;
    for (const pb of box.players) {
      const prev = scores.get(pb.pid);
      scores.set(pb.pid, { ign: pb.ign, score: (prev?.score ?? 0) + pb.mvpScore });
    }
  }
  let mvpIgn = winnerSide === 'blue' ? blueSnap.starters[0]?.ign ?? 'MVP' : redSnap.starters[0]?.ign ?? 'MVP';
  let best = -1;
  for (const entry of scores.values()) {
    if (entry.score > best) {
      best = entry.score;
      mvpIgn = entry.ign;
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
