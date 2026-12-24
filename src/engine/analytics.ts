import { LeagueState, Player, PlayerStatsLine, Role } from '../types';
import { aggregateStats } from '../utils/format';

export interface AdvancedMetrics {
  gp: number;
  vorp: number; // Value Over Replacement Player (season or career cumulative)
  winShares: number; // Estimated wins contributed
  wsPer18: number; // Win Shares per 18-game season pace
  laneRating: number; // 0..100+ (50 = league avg)
  teamfightRating: number; // 0..100+ (50 = league avg)
  macroRating: number; // 0..100+ (50 = league avg)
  dmgPerGold: number; // Damage dealt per 1 gold earned (typically 0.9 - 2.1)
  killShare: number; // fraction of team kills (estimated via K / teamKills or kp*share)
  soloKillRate: number; // solo kills per game
  firstBloodRate: number; // fraction of games with first blood
  clutchRating: number; // playoff performance boost (0..100, null/50 if no playoff GP)
  hasPlayoffSample: boolean;
}

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

function round1(v: number): number {
  return Number.isFinite(v) ? Math.round(v * 10) / 10 : 0;
}

function round2(v: number): number {
  return Number.isFinite(v) ? Math.round(v * 100) / 100 : 0;
}

// Set against simulated regular seasons so an average starter's VORP is similar in every role
const ROLE_EXPECTED_DPM: Record<Role, number> = {
  TOP: 490,
  JGL: 460,
  MID: 610,
  ADC: 640,
  SUP: 136,
};

const ROLE_EXPECTED_KP: Record<Role, number> = {
  TOP: 0.56,
  JGL: 0.62,
  MID: 0.62,
  ADC: 0.62,
  SUP: 0.62,
};

const ROLE_EXPECTED_DAMAGE_SHARE: Record<Role, number> = {
  TOP: 0.2,
  JGL: 0.22,
  MID: 0.22,
  ADC: 0.22,
  SUP: 0.06,
};

const ROLE_EXPECTED_CSM: Record<Role, number> = {
  TOP: 7.4,
  JGL: 5.8,
  MID: 8.1,
  ADC: 8.6,
  SUP: 1.2,
};

const ROLE_EXPECTED_VISION_PER_MIN: Record<Role, number> = {
  TOP: 0.72,
  JGL: 1.05,
  MID: 0.75,
  ADC: 0.65,
  SUP: 2.35,
};

/**
 * Compute deep BBGM-inspired LoL advanced analytics from a set of PlayerStatsLines.
 * Safe for 0 GP and arbitrarily high God Mode stats.
 */
export function computeAdvancedMetrics(
  player: Player,
  lines: PlayerStatsLine[],
  allPlayerLines?: PlayerStatsLine[]
): AdvancedMetrics {
  const agg = aggregateStats(lines);
  if (agg.gp === 0) {
    return {
      gp: 0,
      vorp: 0,
      winShares: 0,
      wsPer18: 0,
      laneRating: 50,
      teamfightRating: 50,
      macroRating: 50,
      dmgPerGold: 0,
      killShare: 0,
      soloKillRate: 0,
      firstBloodRate: 0,
      clutchRating: 50,
      hasPlayoffSample: false,
    };
  }

  const role = player.role;
  const avgGd15 = agg.goldDiff15 / agg.gp;
  const avgCsd15 = agg.csDiff15 / agg.gp;
  const soloKillRate = agg.soloKills / agg.gp;
  const firstBloodRate = agg.firstBloods / agg.gp;
  const winRate = agg.wins / agg.gp;
  const kdaSafe = Math.min(15, agg.kda);
  const dpmRatio = clamp(agg.dpm / ROLE_EXPECTED_DPM[role], 0.35, 2.2);
  const csmRatio = clamp(agg.csm / ROLE_EXPECTED_CSM[role], 0.35, 2.0);
  const vspmRatio = clamp(agg.vspm / ROLE_EXPECTED_VISION_PER_MIN[role], 0.35, 2.2);

  // 1. Lane Rating (50 = average, 65+ elite, 80+ dominant)
  const laneRaw =
    50 +
    clamp(avgGd15 / 38, -22, 32) +
    clamp(avgCsd15 * 1.1, -14, 20) +
    (csmRatio - 1) * 18 +
    soloKillRate * 14 +
    firstBloodRate * 10;
  const laneRating = round1(clamp(laneRaw, 15, 115));

  // 2. Teamfight Rating (DPM vs role, DMG%, KP%, KDA)
  const tfRaw =
    50 +
    (dpmRatio - 1) * 28 +
    (agg.kp - ROLE_EXPECTED_KP[role]) * 45 +
    (kdaSafe - 3.2) * 5.2 +
    (agg.damageShare - ROLE_EXPECTED_DAMAGE_SHARE[role]) * 55;
  const teamfightRating = round1(clamp(tfRaw, 15, 115));

  // 3. Macro / Objective Rating (Vision vs role, Dragons/Barons/Towers per game, Win%)
  const objPerGame = (agg.towers + agg.dragons * 1.3 + agg.barons * 2.5 + agg.heralds) / agg.gp;
  const macroRaw =
    50 +
    (vspmRatio - 1) * 24 +
    (objPerGame - 2.2) * 14 +
    (winRate - 0.5) * 26;
  const macroRating = round1(clamp(macroRaw, 15, 115));

  // 4. Composite Per-Game Impact above Replacement (replacement level ~ 43 composite rating)
  const roleWeights =
    role === 'SUP'
      ? { lane: 0.2, tf: 0.35, macro: 0.45 }
      : role === 'JGL'
        ? { lane: 0.22, tf: 0.36, macro: 0.42 }
        : { lane: 0.34, tf: 0.44, macro: 0.22 };

  const composite =
    laneRating * roleWeights.lane +
    teamfightRating * roleWeights.tf +
    macroRating * roleWeights.macro;

  // VORP: scaled to ~[-1.5 .. +5.5] for an 18-game regular season (cumulative over career)
  const impactAboveRepl = (composite - 44) / 10;
  const vorp = round2((impactAboveRepl * agg.gp) / 10);

  // Win Shares: positive contribution scaled by win rate & impact (~0.0 .. 5.5 in 18 games)
  const wsPerGame = Math.max(0, (composite - 34) / 100) * (0.6 + winRate * 0.8);
  const winShares = round2(wsPerGame * agg.gp);
  const wsPer18 = round2(wsPerGame * 18);

  // Damage per Gold (Efficiency)
  const dmgPerGold = round2(agg.gold > 0 ? agg.damage / agg.gold : 0);

  // Kill Share approximation (kills / (kills + assists / kp))
  const estTeamKills = agg.kp > 0.05 ? (agg.kills + agg.assists) / agg.kp : agg.kills * 4;
  const killShare = estTeamKills > 0 ? clamp(agg.kills / estTeamKills, 0, 1) : 0;

  // Playoff Clutch Rating (from playoff stats if available)
  const poLines = (allPlayerLines ?? player.stats).filter((s) => s.playoffs);
  const poAgg = aggregateStats(poLines);
  let clutchRating = 50;
  const hasPlayoffSample = poAgg.gp > 0;
  if (hasPlayoffSample) {
    const poWin = poAgg.wins / poAgg.gp;
    const poKda = Math.min(14, poAgg.kda);
    const poMvp = poAgg.avgMvpScore;
    clutchRating = round1(
      clamp(45 + (poWin - 0.5) * 32 + (poKda - 3.0) * 4.5 + (poMvp - 55) * 0.4, 20, 110)
    );
  }

  return {
    gp: agg.gp,
    vorp,
    winShares,
    wsPer18,
    laneRating,
    teamfightRating,
    macroRating,
    dmgPerGold,
    killShare,
    soloKillRate: round2(soloKillRate),
    firstBloodRate: round2(firstBloodRate),
    clutchRating,
    hasPlayoffSample,
  };
}

/**
 * Compute advanced metrics for a player in a specific season (or career if season === undefined).
 */
export function getPlayerAdvancedStats(
  player: Player,
  season?: number,
  includePlayoffs = false
): AdvancedMetrics {
  const lines = player.stats.filter((s) => {
    if (season !== undefined && s.season !== season) return false;
    if (!includePlayoffs && s.playoffs) return false;
    return true;
  });
  return computeAdvancedMetrics(player, lines, player.stats);
}

/**
 * Convenience: league-wide current season advanced stats sorted by VORP descending.
 */
export function getLeagueAdvancedLeaderboard(
  state: LeagueState,
  season = state.season,
  playoffs = false
): { player: Player; metrics: AdvancedMetrics }[] {
  return state.players
    .map((player) => {
      const lines = player.stats.filter((s) => s.season === season && s.playoffs === playoffs);
      return { player, metrics: computeAdvancedMetrics(player, lines, player.stats) };
    })
    .filter((entry) => entry.metrics.gp > 0)
    .sort((a, b) => b.metrics.vorp - a.metrics.vorp);
}
