import { Role, PlayerStatsLine } from '../types';

/**
 * Format money amount in $K (e.g. 250 -> "$250K", 1250 -> "$1.25M")
 */
export function formatMoney(amountK: number): string {
  if (amountK >= 1000) {
    const millions = amountK / 1000;
    // Format to max 2 decimals, dropping trailing zeros if whole
    return `$${millions.toFixed(millions % 1 === 0 ? 0 : millions * 10 % 1 === 0 ? 1 : 2)}M`;
  }
  return `$${Math.round(amountK)}K`;
}

/**
 * Calculate raw KDA number: (k + a) / max(1, d)
 */
export function calcKdaNumber(k: number, d: number, a: number): number {
  return (k + a) / Math.max(1, d);
}

/**
 * Format KDA ratio string. If deaths === 0, shows e.g. "12.0★" or "∞".
 */
export function formatKda(k: number, d: number, a: number): string {
  if (d === 0) {
    return `${(k + a).toFixed(1)}★`;
  }
  const ratio = (k + a) / d;
  return ratio.toFixed(2);
}

/**
 * Format signed number (e.g. "+420", "-15", "0")
 */
export function formatSigned(n: number, decimals: number = 0): string {
  const fixed = n.toFixed(decimals);
  if (n > 0) {
    return `+${fixed}`;
  }
  return fixed;
}

/**
 * Format percentage ratio (e.g. 0.625 -> "62.5%")
 */
export function formatPct(ratio: number, decimals: number = 1): string {
  return `${(ratio * 100).toFixed(decimals)}%`;
}

/**
 * Format duration in minutes to mm:ss (e.g. 32.5 -> "32:30")
 */
export function formatDuration(min: number): string {
  const m = Math.floor(min);
  const s = Math.round((min - m) * 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

/**
 * Get rating color CSS class based on rebalanced BBGM tiers:
 * <40: below replacement (red)
 * 40-49: raw / bench (amber/muted)
 * 50-59: average pro (blue)
 * 60-69: great starter (green)
 * 70-79: star (emerald)
 * 80-89: superstar (gold)
 * 90-100: generational (cyan glow)
 * >100: God Mode transcendent (purple glow)
 */
export function getRatingColor(val: number): string {
  if (!Number.isFinite(val)) return 'rating-tier-low';
  if (val > 100) return 'rating-tier-god';
  if (val >= 90) return 'rating-tier-gen';
  if (val >= 80) return 'rating-tier-super';
  if (val >= 70) return 'rating-tier-star';
  if (val >= 60) return 'rating-tier-great';
  if (val >= 50) return 'rating-tier-avg';
  if (val >= 40) return 'rating-tier-bench';
  return 'rating-tier-low';
}

/**
 * Safely clamp rating for progress bars (0..100)
 */
export function getRatingBarWidth(val: number): number {
  return Math.max(0, Math.min(100, val));
}

/**
 * Get distinct crisp badge color classes for roles TOP, JGL, MID, ADC, SUP
 */
export function getRoleColor(role: Role): string {
  switch (role) {
    case 'TOP':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
    case 'JGL':
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
    case 'MID':
      return 'bg-blue-500/15 text-blue-300 border-blue-500/30';
    case 'ADC':
      return 'bg-rose-500/15 text-rose-300 border-rose-500/30';
    case 'SUP':
      return 'bg-purple-500/15 text-purple-300 border-purple-500/30';
  }
}

/**
 * Aggregate an array of PlayerStatsLine into cumulative stats.
 */
export function aggregateStats(lines: PlayerStatsLine[]): {
  gp: number;
  wins: number;
  losses: number;
  minutes: number;
  kills: number;
  deaths: number;
  assists: number;
  cs: number;
  csAt15: number;
  csDiff15: number;
  gold: number;
  goldDiff15: number;
  damage: number;
  dpm: number;
  csm: number;
  kda: number;
  damageShare: number;
  kp: number;
  visionScore: number;
  vspm: number;
  firstBloods: number;
  soloKills: number;
  towers: number;
  dragons: number;
  heralds: number;
  barons: number;
  avgMvpScore: number;
} {
  let gp = 0;
  let wins = 0;
  let losses = 0;
  let minutes = 0;
  let kills = 0;
  let deaths = 0;
  let assists = 0;
  let cs = 0;
  let csAt15 = 0;
  let csDiff15 = 0;
  let gold = 0;
  let goldDiff15 = 0;
  let damage = 0;
  let damageShareSum = 0;
  let kpSum = 0;
  let visionScore = 0;
  let firstBloods = 0;
  let soloKills = 0;
  let towers = 0;
  let dragons = 0;
  let heralds = 0;
  let barons = 0;
  let mvpScoreSum = 0;

  for (const l of lines) {
    gp += l.gp;
    wins += l.wins;
    losses += l.losses;
    minutes += l.minutes;
    kills += l.kills;
    deaths += l.deaths;
    assists += l.assists;
    cs += l.cs;
    // Stats lines store season totals, so these add up directly. Callers divide by gp.
    csAt15 += l.csAt15;
    csDiff15 += l.csDiff15;
    gold += l.gold;
    goldDiff15 += l.goldDiff15;
    damage += l.damage;
    damageShareSum += l.damageShareSum;
    kpSum += l.kpSum;
    visionScore += l.visionScore;
    firstBloods += l.firstBloods;
    soloKills += l.soloKills;
    towers += l.towers;
    dragons += l.dragons;
    heralds += l.heralds;
    barons += l.barons;
    mvpScoreSum += l.mvpScoreSum;
  }

  const dpm = minutes > 0 ? damage / minutes : 0;
  const csm = minutes > 0 ? cs / minutes : 0;
  const kda = calcKdaNumber(kills, deaths, assists);
  const damageShare = gp > 0 ? damageShareSum / gp : 0;
  const kp = gp > 0 ? kpSum / gp : 0;
  const vspm = minutes > 0 ? visionScore / minutes : 0;
  const avgMvpScore = gp > 0 ? mvpScoreSum / gp : 0;

  return {
    gp,
    wins,
    losses,
    minutes,
    kills,
    deaths,
    assists,
    cs,
    csAt15,
    csDiff15,
    gold,
    goldDiff15,
    damage,
    dpm,
    csm,
    kda,
    damageShare,
    kp,
    visionScore,
    vspm,
    firstBloods,
    soloKills,
    towers,
    dragons,
    heralds,
    barons,
    avgMvpScore,
  };
}

/** 1st, 2nd, 3rd, 4th and so on. */
export function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  const suffix = teen ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${n}${suffix}`;
}
