import {
  AwardRecipient,
  GamePlayerBox,
  GameRecord,
  LeagueState,
  Player,
  PlayerStatsLine,
  PlayoffSeries,
  Role,
  ROLES,
  SeasonAwards,
  Team,
  TimelineEvent,
} from '../types';
import { effectiveRating } from './ratings';

export type StatLeaderKey = 'kda' | 'dpm' | 'csm' | 'gd15' | 'vision' | 'kp' | 'kills';

export interface LiveAwardRaces {
  mvpRace: AwardRecipient[];
  royRace: AwardRecipient[];
  mipRace: AwardRecipient[];
  allLeagueByRole: Record<Role, AwardRecipient[]>;
  statLeaders: Record<StatLeaderKey, AwardRecipient[]>;
}

const ROLE_SCORE_WEIGHTS: Record<
  Role,
  { dpmW: number; dsW: number; visW: number; kpW: number; laneW: number }
> = {
  TOP: { dpmW: 1.0, dsW: 1.0, visW: 0.6, kpW: 0.8, laneW: 1.0 },
  JGL: { dpmW: 0.75, dsW: 0.75, visW: 1.15, kpW: 1.3, laneW: 0.75 },
  MID: { dpmW: 1.15, dsW: 1.15, visW: 0.65, kpW: 0.95, laneW: 1.0 },
  ADC: { dpmW: 1.2, dsW: 1.2, visW: 0.55, kpW: 0.9, laneW: 1.0 },
  SUP: { dpmW: 0.35, dsW: 0.35, visW: 1.65, kpW: 1.45, laneW: 0.45 },
};

function safeNum(val: number, fallback = 0): number {
  return Number.isFinite(val) ? val : fallback;
}

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

function softCap(val: number, knee: number, scale: number, hardMax: number): number {
  const clean = Math.max(0, safeNum(val, 0));
  if (clean <= knee) return clean;
  return Math.min(hardMax, knee + scale * Math.log1p((clean - knee) / scale));
}

/**
 * Merge all PlayerStatsLine entries for a given season and playoff flag into one aggregate line.
 */
export function aggregateSeasonStats(
  stats: PlayerStatsLine[],
  season: number,
  playoffs: boolean,
  fallbackTid: number
): PlayerStatsLine | null {
  const matching = stats.filter((s) => s.season === season && s.playoffs === playoffs && s.gp > 0);
  if (matching.length === 0) return null;

  const agg: PlayerStatsLine = {
    season,
    tid: fallbackTid >= 0 ? fallbackTid : matching[matching.length - 1].tid,
    playoffs,
    gp: 0,
    wins: 0,
    losses: 0,
    minutes: 0,
    kills: 0,
    deaths: 0,
    assists: 0,
    cs: 0,
    csAt15: 0,
    csDiff15: 0,
    gold: 0,
    goldDiff15: 0,
    damage: 0,
    damageShareSum: 0,
    kpSum: 0,
    visionScore: 0,
    wardsPlaced: 0,
    wardsCleared: 0,
    firstBloods: 0,
    soloKills: 0,
    towers: 0,
    dragons: 0,
    heralds: 0,
    barons: 0,
    mvpScoreSum: 0,
    champsPlayed: {},
    impactGp: 0,
    impactSum: 0,
    laningSum: 0,
    fightingSum: 0,
    visionImpactSum: 0,
    goodGames: 0,
  };

  for (const s of matching) {
    agg.gp += Math.max(0, safeNum(s.gp));
    agg.wins += Math.max(0, safeNum(s.wins));
    agg.losses += Math.max(0, safeNum(s.losses));
    agg.minutes += Math.max(0, safeNum(s.minutes));
    agg.kills += Math.max(0, safeNum(s.kills));
    agg.deaths += Math.max(0, safeNum(s.deaths));
    agg.assists += Math.max(0, safeNum(s.assists));
    agg.cs += Math.max(0, safeNum(s.cs));
    agg.csAt15 += Math.max(0, safeNum(s.csAt15));
    agg.csDiff15 += safeNum(s.csDiff15);
    agg.gold += Math.max(0, safeNum(s.gold));
    agg.goldDiff15 += safeNum(s.goldDiff15);
    agg.damage += Math.max(0, safeNum(s.damage));
    agg.damageShareSum += Math.max(0, safeNum(s.damageShareSum));
    agg.kpSum += Math.max(0, safeNum(s.kpSum));
    agg.visionScore += Math.max(0, safeNum(s.visionScore));
    agg.wardsPlaced += Math.max(0, safeNum(s.wardsPlaced));
    agg.wardsCleared += Math.max(0, safeNum(s.wardsCleared));
    agg.firstBloods += Math.max(0, safeNum(s.firstBloods));
    agg.soloKills += Math.max(0, safeNum(s.soloKills));
    agg.towers += Math.max(0, safeNum(s.towers));
    agg.dragons += Math.max(0, safeNum(s.dragons));
    agg.heralds += Math.max(0, safeNum(s.heralds));
    agg.barons += Math.max(0, safeNum(s.barons));
    agg.mvpScoreSum += Math.max(0, safeNum(s.mvpScoreSum));
    agg.impactGp! += safeNum(s.impactGp ?? 0);
    agg.impactSum! += safeNum(s.impactSum ?? 0);
    agg.laningSum! += safeNum(s.laningSum ?? 0);
    agg.fightingSum! += safeNum(s.fightingSum ?? 0);
    agg.visionImpactSum! += safeNum(s.visionImpactSum ?? 0);
    agg.goodGames! += safeNum(s.goodGames ?? 0);
    for (const [cid, count] of Object.entries(s.champsPlayed ?? {})) {
      agg.champsPlayed[cid] = (agg.champsPlayed[cid] ?? 0) + safeNum(count);
    }
  }

  return agg.gp > 0 ? agg : null;
}

/**
 * Compute a balanced MVP / All-League award score combining individual efficiency,
 * role-adjusted damage/vision/KP, laning, objectives, MVP game score, team winningness,
 * and games played availability. Safe for arbitrarily high God Mode stats.
 */
export function computePlayerAwardScore(
  player: Player,
  seasonStats: PlayerStatsLine,
  teamWinPct: number,
  teamGp?: number
): number {
  const gp = Math.max(0, safeNum(seasonStats.gp, 0));
  if (gp <= 0) return 0;

  const weights = ROLE_SCORE_WEIGHTS[player.role] ?? ROLE_SCORE_WEIGHTS.MID;
  const minutes =
    safeNum(seasonStats.minutes, 0) > 0 ? safeNum(seasonStats.minutes, 0) : gp * 30;

  // 1. KDA efficiency (logarithmically compressed above 8, capped at 18)
  const kills = Math.max(0, safeNum(seasonStats.kills));
  const deaths = Math.max(0, safeNum(seasonStats.deaths));
  const assists = Math.max(0, safeNum(seasonStats.assists));
  const rawKda = (kills + assists) / Math.max(1, deaths);
  const kdaEff = softCap(rawKda, 8, 3, 18);
  const kdaPts = (kdaEff / 5.0) * 18;

  // 2. DPM & Damage Share (weighted higher for MID/ADC/TOP)
  const rawDpm = Math.max(0, safeNum(seasonStats.damage)) / Math.max(1, minutes);
  const dpmEff = softCap(rawDpm, 900, 300, 2200);
  const avgDmgShare = clamp(safeNum(seasonStats.damageShareSum) / gp, 0, 1);
  const dmgPts =
    (dpmEff / 600) * 10 * weights.dpmW + (avgDmgShare / 0.25) * 8 * weights.dsW;

  // 3. Vision Score & Kill Participation (weighted higher for SUP/JGL)
  const visionPg = Math.max(0, safeNum(seasonStats.visionScore)) / gp;
  const visionEff = softCap(visionPg, 90, 30, 180);
  const avgKp = clamp(safeNum(seasonStats.kpSum) / gp, 0, 1);
  const utilPts =
    (visionEff / 45) * 9 * weights.visW + (avgKp / 0.65) * 8 * weights.kpW;

  // 4. Laning prowess (goldDiff15, csDiff15)
  const avgGd15 = clamp(safeNum(seasonStats.goldDiff15) / gp, -4000, 6000);
  const avgCsd15 = clamp(safeNum(seasonStats.csDiff15) / gp, -40, 60);
  const lanePts = clamp(
    ((avgGd15 / 500) * 3.5 + (avgCsd15 / 10) * 2.5) * weights.laneW,
    -8,
    18
  );

  // 5. Objective impact (towers / dragons / heralds / barons)
  const towersPg = Math.max(0, safeNum(seasonStats.towers)) / gp;
  const dragonsPg = Math.max(0, safeNum(seasonStats.dragons)) / gp;
  const heraldsPg = Math.max(0, safeNum(seasonStats.heralds)) / gp;
  const baronsPg = Math.max(0, safeNum(seasonStats.barons)) / gp;
  const objPts = Math.min(
    14,
    towersPg * 1.6 + dragonsPg * 2.2 + heraldsPg * 1.4 + baronsPg * 3.5
  );

  // 6. Per-game MVP score average
  const avgMvp = Math.max(0, safeNum(seasonStats.mvpScoreSum)) / gp;
  const mvpEff = softCap(avgMvp, 100, 35, 220);
  const mvpPts = (mvpEff / 75) * 20;

  // 7. Team winningness
  const fallbackWinPct = clamp(safeNum(seasonStats.wins) / gp, 0, 1);
  const cleanWinPct = clamp(safeNum(teamWinPct, fallbackWinPct), 0, 1);
  const teamPts = cleanWinPct * 18;

  // 8. Games played weight (gp / max(1, teamGp))
  const effectiveTeamGp = Math.max(1, safeNum(teamGp ?? gp, gp));
  const gpWeight = clamp(gp / effectiveTeamGp, 0, 1);

  const rawTotal = Math.max(
    0,
    kdaPts + dmgPts + utilPts + lanePts + objPts + mvpPts + teamPts
  );
  const finalScore = rawTotal * gpWeight;
  return Number.isFinite(finalScore) ? Number(finalScore.toFixed(2)) : 0;
}

function formatAwardSummary(
  player: Player,
  stats: PlayerStatsLine,
  team?: Team
): string {
  const gp = Math.max(1, stats.gp);
  const minutes = stats.minutes > 0 ? stats.minutes : gp * 30;
  const kda = (stats.kills + stats.assists) / Math.max(1, stats.deaths);
  const record = team ? `${team.wins}-${team.losses}` : `${stats.wins}-${stats.losses}`;

  if (player.role === 'SUP') {
    const kp = Math.round((clamp(stats.kpSum / gp, 0, 1)) * 100);
    const vs = (stats.visionScore / gp).toFixed(0);
    return `${kda.toFixed(1)} KDA · ${kp}% KP · ${vs} VS · ${record}`;
  }
  const dpm = Math.round(stats.damage / Math.max(1, minutes));
  const gd15 = Math.round(stats.goldDiff15 / gp);
  const gdStr = gd15 >= 0 ? `+${gd15}` : `${gd15}`;
  return `${kda.toFixed(1)} KDA · ${dpm} DPM · ${gdStr} GD@15 · ${record}`;
}

function toRecipient(
  player: Player,
  tid: number,
  score: number,
  summary: string
): AwardRecipient {
  return {
    pid: player.pid,
    ign: player.ign,
    tid,
    role: player.role,
    ovr: player.ratings.ovr,
    score: Number.isFinite(score) ? Number(score.toFixed(2)) : 0,
    summary,
  };
}

/**
 * Compute live in-season award races, All-League by role, and statistical leaders.
 */
export function computeLiveAwardRaces(state: LeagueState): LiveAwardRaces {
  const teamMap = new Map<number, Team>(state.teams.map((t) => [t.tid, t]));
  const allLeagueByRole: Record<Role, AwardRecipient[]> = {
    TOP: [],
    JGL: [],
    MID: [],
    ADC: [],
    SUP: [],
  };

  interface PlayerCandidate {
    player: Player;
    stats: PlayerStatsLine;
    tid: number;
    team?: Team;
    teamGp: number;
    teamWinPct: number;
    awardScore: number;
    recipient: AwardRecipient;
  }

  const candidates: PlayerCandidate[] = [];
  let maxLeagueGp = 0;

  for (const team of state.teams) {
    maxLeagueGp = Math.max(maxLeagueGp, team.wins + team.losses);
  }

  for (const p of state.players) {
    if (p.tid === -2) continue;
    const regStats = aggregateSeasonStats(p.stats, state.season, false, p.tid);
    if (!regStats || regStats.gp <= 0) continue;

    const activeTid = p.tid >= 0 ? p.tid : regStats.tid;
    const team = teamMap.get(activeTid);
    const rawTeamGp = team ? team.wins + team.losses : regStats.gp;
    const teamGp = Math.max(regStats.gp, rawTeamGp, 1);
    maxLeagueGp = Math.max(maxLeagueGp, teamGp);

    const teamWinPct =
      team && team.wins + team.losses > 0
        ? team.wins / (team.wins + team.losses)
        : regStats.wins / regStats.gp;

    const awardScore = computePlayerAwardScore(p, regStats, teamWinPct, teamGp);
    const recipient = toRecipient(
      p,
      activeTid,
      awardScore,
      formatAwardSummary(p, regStats, team)
    );

    candidates.push({
      player: p,
      stats: regStats,
      tid: activeTid,
      team,
      teamGp,
      teamWinPct,
      awardScore,
      recipient,
    });
  }

  const byAwardScore = [...candidates].sort((a, b) => {
    if (b.awardScore !== a.awardScore) return b.awardScore - a.awardScore;
    return b.player.ratings.ovr - a.player.ratings.ovr;
  });

  // 1. MVP Race (top 10)
  const mvpRace = byAwardScore.slice(0, 10).map((c) => c.recipient);

  // 2. ROY Race (top 5 rookies: young players with no earlier regular-season games).
  // In a league's first season nobody has earlier games, so only the youngest count.
  const isFirstSeason = state.teams.every((t) => !t.history.some((h) => h.season < state.season));
  const maxRookieAge = isFirstSeason ? 19 : 22;
  const royRace = byAwardScore
    .filter(
      (c) =>
        c.player.age <= maxRookieAge &&
        c.player.stats.filter((s) => !s.playoffs && s.season < state.season).length === 0
    )
    .slice(0, 5)
    .map((c) => c.recipient);

  // 3. MIP Race (top 5 most improved vs prior season)
  const mipEntries: { score: number; recipient: AwardRecipient }[] = [];
  for (const c of candidates) {
    const priorSeason = state.season - 1;
    const priorStats = aggregateSeasonStats(c.player.stats, priorSeason, false, -1);
    if (!priorStats || priorStats.gp <= 0) continue;

    // Judge last season by the teams they played for then, weighted by games for each
    let priorTeamGp = priorStats.gp;
    let weightedWinPct = 0;
    for (const line of c.player.stats) {
      if (line.season !== priorSeason || line.playoffs || line.gp <= 0) continue;
      const record = teamMap.get(line.tid)?.history.find((h) => h.season === priorSeason);
      const teamGames = record ? record.wins + record.losses : 0;
      priorTeamGp = Math.max(priorTeamGp, teamGames);
      weightedWinPct +=
        line.gp * (record && teamGames > 0 ? record.wins / teamGames : line.wins / line.gp);
    }
    const priorWinPct = weightedWinPct / priorStats.gp;

    const priorAwardScore = computePlayerAwardScore(
      c.player,
      priorStats,
      priorWinPct,
      priorTeamGp
    );
    // A rookie can have two entries for one season; the later one is what they played with
    const prevOvr =
      c.player.ratingsHistory.filter((r) => r.season === priorSeason).pop()?.ovr ??
      c.player.ratings.ovr;
    const ovrJump = c.player.ratings.ovr - prevOvr;
    const scoreJump = c.awardScore - priorAwardScore;

    if (scoreJump <= 0 && ovrJump <= 0) continue;

    const mipScore = scoreJump * 1.2 + ovrJump * 2.5 + c.awardScore * 0.25;
    if (mipScore <= 0 || !Number.isFinite(mipScore)) continue;

    const ovrArrow = `${prevOvr}->${c.player.ratings.ovr}`;
    const ovrSign = ovrJump >= 0 ? `+${ovrJump}` : `${ovrJump}`;
    const scoreSign = scoreJump >= 0 ? `+${scoreJump.toFixed(1)}` : scoreJump.toFixed(1);
    mipEntries.push({
      score: mipScore,
      recipient: toRecipient(
        c.player,
        c.tid,
        mipScore,
        `${ovrSign} OVR (${ovrArrow}) · ${scoreSign} Award Score`
      ),
    });
  }
  mipEntries.sort((a, b) => b.score - a.score);
  const mipRace = mipEntries.slice(0, 5).map((e) => e.recipient);

  // 4. All-League by role (top 5 per role)
  for (const role of ROLES) {
    allLeagueByRole[role] = byAwardScore
      .filter((c) => c.player.role === role)
      .slice(0, 5)
      .map((c) => c.recipient);
  }

  // 5. Stat Leaders with minimum GP threshold (scales cleanly for short/in-progress seasons)
  const minGp = Math.max(1, Math.ceil(maxLeagueGp * 0.4));
  const qualified = candidates.filter((c) => c.stats.gp >= minGp);

  const buildLeaders = (
    metricFn: (c: PlayerCandidate) => { value: number; summary: string }
  ): AwardRecipient[] => {
    return qualified
      .map((c) => {
        const { value, summary } = metricFn(c);
        const cleanVal = Number.isFinite(value) ? value : 0;
        return {
          sortVal: cleanVal,
          recipient: toRecipient(c.player, c.tid, cleanVal, summary),
        };
      })
      .sort((a, b) => b.sortVal - a.sortVal)
      .slice(0, 5)
      .map((x) => x.recipient);
  };

  const statLeaders: Record<StatLeaderKey, AwardRecipient[]> = {
    kda: buildLeaders((c) => {
      const kda = Math.min(
        999.9,
        (c.stats.kills + c.stats.assists) / Math.max(1, c.stats.deaths)
      );
      const gp = c.stats.gp;
      return {
        value: kda,
        summary: `${kda.toFixed(2)} KDA (${(c.stats.kills / gp).toFixed(1)}/${(c.stats.deaths / gp).toFixed(1)}/${(c.stats.assists / gp).toFixed(1)})`,
      };
    }),
    dpm: buildLeaders((c) => {
      const mins = c.stats.minutes > 0 ? c.stats.minutes : c.stats.gp * 30;
      const dpm = c.stats.damage / Math.max(1, mins);
      const ds = Math.round(clamp(c.stats.damageShareSum / c.stats.gp, 0, 1) * 1000) / 10;
      return {
        value: dpm,
        summary: `${Math.round(dpm)} DPM (${ds.toFixed(1)}% dmg share)`,
      };
    }),
    csm: buildLeaders((c) => {
      const mins = c.stats.minutes > 0 ? c.stats.minutes : c.stats.gp * 30;
      const csm = c.stats.cs / Math.max(1, mins);
      return {
        value: csm,
        summary: `${csm.toFixed(2)} CS/m (${Math.round(c.stats.cs / c.stats.gp)}/gm)`,
      };
    }),
    gd15: buildLeaders((c) => {
      const gd = c.stats.goldDiff15 / c.stats.gp;
      const csd = c.stats.csDiff15 / c.stats.gp;
      const gdSign = gd >= 0 ? `+${Math.round(gd)}` : `${Math.round(gd)}`;
      const csdSign = csd >= 0 ? `+${csd.toFixed(1)}` : csd.toFixed(1);
      return {
        value: gd,
        summary: `${gdSign} GD@15 (${csdSign} CSD@15)`,
      };
    }),
    vision: buildLeaders((c) => {
      const vs = c.stats.visionScore / c.stats.gp;
      const mins = c.stats.minutes > 0 ? c.stats.minutes : c.stats.gp * 30;
      const vpm = c.stats.visionScore / Math.max(1, mins);
      return {
        value: vs,
        summary: `${vs.toFixed(1)} VS/gm (${vpm.toFixed(2)}/m)`,
      };
    }),
    kp: buildLeaders((c) => {
      const kpPct = clamp(c.stats.kpSum / c.stats.gp, 0, 1) * 100;
      return {
        value: kpPct,
        summary: `${kpPct.toFixed(1)}% KP (${c.stats.kills + c.stats.assists} K+A)`,
      };
    }),
    kills: buildLeaders((c) => {
      const kpg = c.stats.kills / c.stats.gp;
      return {
        value: c.stats.kills,
        summary: `${c.stats.kills} kills (${kpg.toFixed(1)}/gm)`,
      };
    }),
  };

  return {
    mvpRace,
    royRace,
    mipRace,
    allLeagueByRole,
    statLeaders,
  };
}

function getSeriesGames(
  state: LeagueState,
  series: PlayoffSeries
): GameRecord[] {
  const gidSet = new Set(series.gids);
  return state.games.filter(
    (g) =>
      g.season === state.season &&
      g.playoffs &&
      (gidSet.has(g.gid) || (g.seriesId !== undefined && g.seriesId === series.id))
  );
}

function computeSeriesTeamMvp(
  games: GameRecord[],
  targetTid: number,
  state: LeagueState
): AwardRecipient | undefined {
  if (games.length === 0 || targetTid < 0) return undefined;

  const playerMap = new Map<number, Player>(state.players.map((p) => [p.pid, p]));
  const totals = new Map<
    number,
    {
      box: GamePlayerBox;
      gp: number;
      kills: number;
      deaths: number;
      assists: number;
      damage: number;
      minutes: number;
      mvpSum: number;
      kpSum: number;
    }
  >();

  for (const g of games) {
    const teamBox =
      g.blue.tid === targetTid ? g.blue : g.red.tid === targetTid ? g.red : undefined;
    if (!teamBox) continue;
    const dur = Math.max(1, safeNum(g.durationMin, 30));

    for (const pBox of teamBox.players) {
      const cur = totals.get(pBox.pid) ?? {
        box: pBox,
        gp: 0,
        kills: 0,
        deaths: 0,
        assists: 0,
        damage: 0,
        minutes: 0,
        mvpSum: 0,
        kpSum: 0,
      };
      cur.gp += 1;
      cur.kills += Math.max(0, safeNum(pBox.kills));
      cur.deaths += Math.max(0, safeNum(pBox.deaths));
      cur.assists += Math.max(0, safeNum(pBox.assists));
      cur.damage += Math.max(0, safeNum(pBox.damage));
      cur.minutes += dur;
      cur.mvpSum += Math.max(0, safeNum(pBox.mvpScore));
      cur.kpSum += clamp(safeNum(pBox.kp), 0, 1);
      totals.set(pBox.pid, cur);
    }
  }

  let best: { score: number; recipient: AwardRecipient } | undefined;

  for (const [pid, t] of totals.entries()) {
    const player = playerMap.get(pid);
    const kda = (t.kills + t.assists) / Math.max(1, t.deaths);
    const avgMvp = t.mvpSum / Math.max(1, t.gp);
    const avgKp = t.kpSum / Math.max(1, t.gp);
    const dpm = t.damage / Math.max(1, t.minutes);

    const perfScore =
      softCap(avgMvp, 100, 35, 220) * 0.65 +
      softCap(kda, 8, 3, 18) * 3.5 +
      avgKp * 15 +
      (t.box.role === 'SUP' ? 0 : softCap(dpm, 900, 300, 2000) * 0.015);

    const recipient: AwardRecipient = {
      pid,
      ign: player?.ign ?? t.box.ign,
      tid: targetTid,
      role: player?.role ?? t.box.role,
      ovr: player?.ratings.ovr ?? t.box.ovr,
      score: Number(perfScore.toFixed(2)),
      summary: `${(t.kills / t.gp).toFixed(1)}/${(t.deaths / t.gp).toFixed(1)}/${(t.assists / t.gp).toFixed(1)} (${kda.toFixed(1)} KDA) · ${t.gp}G`,
    };

    if (!best || perfScore > best.score) {
      best = { score: perfScore, recipient };
    }
  }

  return best?.recipient;
}

/**
 * Produce official end-of-season awards, All-League 1st/2nd/3rd teams,
 * All-Star Blue/Red rosters, Finals MVP, and Semifinals MVPs.
 */
export function computeSeasonAwards(
  state: LeagueState,
  championTid: number,
  runnerUpTid: number
): SeasonAwards {
  const races = computeLiveAwardRaces(state);

  const mvp = races.mvpRace[0];
  const roy = races.royRace[0];
  const mip = races.mipRace[0];

  const allLeagueFirst: AwardRecipient[] = [];
  const allLeagueSecond: AwardRecipient[] = [];
  const allLeagueThird: AwardRecipient[] = [];
  const allStarBlue: AwardRecipient[] = [];
  const allStarRed: AwardRecipient[] = [];

  ROLES.forEach((role, idx) => {
    const rolePool = races.allLeagueByRole[role] ?? [];
    if (rolePool[0]) allLeagueFirst.push(rolePool[0]);
    if (rolePool[1]) allLeagueSecond.push(rolePool[1]);
    if (rolePool[2]) allLeagueThird.push(rolePool[2]);

    // Alternating top 2 per role for balanced All-Star Blue vs Red squads
    if (idx % 2 === 0) {
      if (rolePool[0]) allStarBlue.push(rolePool[0]);
      if (rolePool[1]) allStarRed.push(rolePool[1]);
    } else {
      if (rolePool[0]) allStarRed.push(rolePool[0]);
      if (rolePool[1]) allStarBlue.push(rolePool[1]);
    }
  });

  // Finals MVP: top performer on championTid in Finals series games
  let finalsMvp: AwardRecipient | undefined;
  const finalsSeries = state.playoffs.find(
    (s) =>
      s.round === 2 ||
      (s.roundName.toLowerCase().includes('final') &&
        !s.roundName.toLowerCase().includes('semi') &&
        !s.roundName.toLowerCase().includes('quarter'))
  );

  const finalsGames = finalsSeries
    ? getSeriesGames(state, finalsSeries)
    : state.games.filter(
        (g) =>
          g.season === state.season &&
          g.playoffs &&
          g.roundName?.toLowerCase() === 'finals'
      );

  if (finalsGames.length > 0 && championTid >= 0) {
    finalsMvp = computeSeriesTeamMvp(finalsGames, championTid, state);
  }

  // Semifinals MVPs: top performer on each Semifinals winning team (up to 2)
  const semifinalsMvps: AwardRecipient[] = [];
  const semiSeriesList = state.playoffs
    .filter((s) => s.round === 1 || s.roundName.toLowerCase().includes('semi'))
    .slice(0, 2);

  if (semiSeriesList.length > 0) {
    for (const semi of semiSeriesList) {
      const games = getSeriesGames(state, semi);
      const winTid =
        semi.winnerTid ??
        (semi.highWins > semi.lowWins
          ? semi.highSeedTid
          : semi.lowWins > semi.highWins
            ? semi.lowSeedTid
            : -1);
      if (winTid >= 0 && games.length > 0) {
        const semiMvp = computeSeriesTeamMvp(games, winTid, state);
        if (semiMvp) semifinalsMvps.push(semiMvp);
      }
    }
  } else {
    // Fallback if playoffs array wasn't populated in a test/partial state
    const semiGames = state.games.filter(
      (g) =>
        g.season === state.season &&
        g.playoffs &&
        g.roundName?.toLowerCase().includes('semi')
    );
    const bySeries = new Map<string, GameRecord[]>();
    for (const g of semiGames) {
      const key = g.seriesId ?? `semi-${Math.min(g.blue.tid, g.red.tid)}-${Math.max(g.blue.tid, g.red.tid)}`;
      const arr = bySeries.get(key) ?? [];
      arr.push(g);
      bySeries.set(key, arr);
    }
    for (const games of [...bySeries.values()].slice(0, 2)) {
      const winCounts = new Map<number, number>();
      for (const g of games) {
        winCounts.set(g.winnerTid, (winCounts.get(g.winnerTid) ?? 0) + 1);
      }
      const winTid = [...winCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? -1;
      if (winTid >= 0) {
        const semiMvp = computeSeriesTeamMvp(games, winTid, state);
        if (semiMvp) semifinalsMvps.push(semiMvp);
      }
    }
  }

  return {
    season: state.season,
    championTid,
    runnerUpTid,
    mvp,
    finalsMvp,
    semifinalsMvps,
    roy,
    mip,
    allLeagueFirst,
    allLeagueSecond,
    allLeagueThird,
    allStarBlue,
    allStarRed,
  };
}

/**
 * Basketball-GM-inspired Hall of Fame evaluation. Threshold >= 100.
 */
export function evaluateHallOfFame(player: Player): { eligible: boolean; score: number } {
  let awardScore = 0;

  for (const award of player.awards ?? []) {
    const t = award.type.toLowerCase().trim();
    if (
      t === 'finals_mvp' ||
      t === 'finalsmvp' ||
      t === 'finals mvp'
    ) {
      awardScore += 22;
    } else if (
      t === 'semifinals_mvp' ||
      t === 'semifinalsmvp' ||
      t === 'semifinals mvp' ||
      t === 'semi_mvp'
    ) {
      awardScore += 10;
    } else if (
      t === 'mvp' ||
      t === 'season_mvp' ||
      t === 'regular_season_mvp' ||
      t === 'regular season mvp'
    ) {
      awardScore += 32;
    } else if (
      t === 'champion' ||
      t === 'championship' ||
      t === 'title' ||
      t === 'worlds' ||
      t === 'worlds champion' ||
      t === 'worlds finals mvp'
    ) {
      awardScore += 22;
    } else if (
      t === 'all_league_1' ||
      t === 'allleaguefirst' ||
      t === 'all_league_first' ||
      t === 'all-league 1st' ||
      t === '1st team all-league'
    ) {
      awardScore += 14;
    } else if (
      t === 'all_league_2' ||
      t === 'allleaguesecond' ||
      t === 'all_league_second' ||
      t === 'all-league 2nd' ||
      t === '2nd team all-league'
    ) {
      awardScore += 9;
    } else if (
      t === 'all_league_3' ||
      t === 'allleaguethird' ||
      t === 'all_league_third' ||
      t === 'all-league 3rd' ||
      t === '3rd team all-league'
    ) {
      awardScore += 5;
    } else if (t === 'all_star' || t === 'allstar' || t === 'all-star') {
      awardScore += 3;
    } else if (t === 'roy' || t === 'rookie_of_the_year' || t === 'rookie of the year') {
      awardScore += 6;
    } else if (t === 'mip' || t === 'most_improved' || t === 'most improved player') {
      awardScore += 5;
    }
  }

  let careerGp = 0;
  let careerWins = 0;
  let careerKills = 0;
  let careerDeaths = 0;
  let careerAssists = 0;
  let careerDamage = 0;
  let careerMinutes = 0;

  for (const s of player.stats ?? []) {
    const gp = Math.max(0, safeNum(s.gp));
    if (gp <= 0) continue;
    careerGp += gp;
    careerWins += Math.max(0, safeNum(s.wins));
    careerKills += Math.max(0, safeNum(s.kills));
    careerDeaths += Math.max(0, safeNum(s.deaths));
    careerAssists += Math.max(0, safeNum(s.assists));
    careerDamage += Math.max(0, safeNum(s.damage));
    careerMinutes +=
      safeNum(s.minutes) > 0 ? safeNum(s.minutes) : gp * 30;
  }

  const maxHistOvr = (player.ratingsHistory ?? []).reduce(
    (mx, r) => Math.max(mx, safeNum(r.ovr)),
    0
  );
  const rawPeakOvr = Math.max(
    safeNum(player.peakOvr),
    safeNum(player.ratings?.ovr),
    maxHistOvr
  );
  const effPeakOvr = effectiveRating(rawPeakOvr);
  const peakPts = Math.min(80, Math.max(0, effPeakOvr - 72) * 1.4);

  const winsPts = Math.min(28, (careerWins / 120) * 16);
  const gpPts = Math.min(18, (careerGp / 220) * 12);

  let effPts = 0;
  if (careerGp > 0) {
    const sampleScale = Math.min(1, careerGp / 40);
    const careerKda = softCap(
      (careerKills + careerAssists) / Math.max(1, careerDeaths),
      8,
      3,
      15
    );
    const careerDpm = softCap(
      careerDamage / Math.max(1, careerMinutes),
      900,
      300,
      1800
    );
    const kdaPts = Math.min(12, Math.max(0, (careerKda - 2.5) * 2.2));
    const dpmPts =
      player.role === 'SUP'
        ? Math.min(6, (careerDpm / 250) * 3)
        : Math.min(10, Math.max(0, (careerDpm - 350) / 55));
    effPts = (kdaPts + dpmPts) * sampleScale;
  }

  const totalScore = Math.max(0, awardScore + peakPts + winsPts + gpPts + effPts);
  const cleanScore = Number.isFinite(totalScore) ? Number(totalScore.toFixed(1)) : 0;
  return {
    eligible: cleanScore >= 100,
    score: cleanScore,
  };
}

/**
 * Detect memorable single-game statistical feats for player storylines and league news.
 */
export function detectGameFeats(game: GameRecord, state: LeagueState): TimelineEvent[] {
  const feats: TimelineEvent[] = [];
  const teamMap = new Map<number, Team>(state.teams.map((t) => [t.tid, t]));
  const durationMin = Math.max(1, safeNum(game.durationMin, 30));

  const blueAbbrev = teamMap.get(game.blue.tid)?.abbrev ?? `T${game.blue.tid}`;
  const redAbbrev = teamMap.get(game.red.tid)?.abbrev ?? `T${game.red.tid}`;

  const sides: { box: typeof game.blue; abbrev: string; oppTid: number; oppAbbrev: string }[] = [
    { box: game.blue, abbrev: blueAbbrev, oppTid: game.red.tid, oppAbbrev: redAbbrev },
    { box: game.red, abbrev: redAbbrev, oppTid: game.blue.tid, oppAbbrev: blueAbbrev },
  ];

  for (const side of sides) {
    for (const p of side.box.players) {
      const kills = Math.max(0, safeNum(p.kills));
      const deaths = Math.max(0, safeNum(p.deaths));
      const assists = Math.max(0, safeNum(p.assists));
      const dpm = safeNum(p.dpm) > 0 ? safeNum(p.dpm) : safeNum(p.damage) / durationMin;
      const csm = safeNum(p.cs) / durationMin;
      const gd15 = safeNum(p.goldDiff15);
      const csd15 = safeNum(p.csDiff15);
      const soloKills = Math.max(0, safeNum(p.soloKills));

      if (kills >= 12 && deaths <= 1) {
        feats.push({
          id: `feat-${game.gid}-${p.pid}-carry`,
          season: game.season,
          day: game.day,
          type: 'feat',
          text: `${p.ign} (${side.abbrev}) erupted for a ${kills}/${deaths}/${assists} carry masterclass on ${p.champName} vs ${side.oppAbbrev}!`,
          pids: [p.pid],
          tids: [side.box.tid, side.oppTid],
          gid: game.gid,
        });
      }

      if (dpm >= 880 && durationMin >= 20) {
        const dmgSharePct = Math.round(clamp(safeNum(p.damageShare), 0, 1) * 100);
        feats.push({
          id: `feat-${game.gid}-${p.pid}-dpm`,
          season: game.season,
          day: game.day,
          type: 'feat',
          text: `${p.ign} (${side.abbrev}) unleashed ${Math.round(dpm)} DPM (${dmgSharePct}% team damage) on ${p.champName} vs ${side.oppAbbrev}!`,
          pids: [p.pid],
          tids: [side.box.tid, side.oppTid],
          gid: game.gid,
        });
      }

      if (csm >= 11 && durationMin >= 15) {
        feats.push({
          id: `feat-${game.gid}-${p.pid}-csm`,
          season: game.season,
          day: game.day,
          type: 'feat',
          text: `${p.ign} (${side.abbrev}) put on a farming clinic with ${csm.toFixed(1)} CS/m (${p.cs} CS in ${Math.round(durationMin)}m) vs ${side.oppAbbrev}.`,
          pids: [p.pid],
          tids: [side.box.tid, side.oppTid],
          gid: game.gid,
        });
      }

      if (gd15 >= 3000) {
        const csdStr = csd15 >= 0 ? `+${Math.round(csd15)}` : `${Math.round(csd15)}`;
        feats.push({
          id: `feat-${game.gid}-${p.pid}-lane`,
          season: game.season,
          day: game.day,
          type: 'feat',
          text: `${p.ign} (${side.abbrev}) stomped lane with +${Math.round(gd15)} GD@15 (${csdStr} CSD@15) on ${p.champName} vs ${side.oppAbbrev}!`,
          pids: [p.pid],
          tids: [side.box.tid, side.oppTid],
          gid: game.gid,
        });
      }

      if (soloKills >= 5) {
        feats.push({
          id: `feat-${game.gid}-${p.pid}-solo`,
          season: game.season,
          day: game.day,
          type: 'feat',
          text: `${p.ign} (${side.abbrev}) dominated 1v1s with ${soloKills} solo kills on ${p.champName} vs ${side.oppAbbrev}!`,
          pids: [p.pid],
          tids: [side.box.tid, side.oppTid],
          gid: game.gid,
        });
      }
    }
  }

  // Clutch playoff Game 5 win
  if (game.playoffs && game.gameNumber === 5) {
    const winSide = game.winnerTid === game.blue.tid ? sides[0] : sides[1];
    const loseSide = game.winnerTid === game.blue.tid ? sides[1] : sides[0];
    const star =
      winSide.box.players.find((p) => p.pid === game.mvpPid) ??
      [...winSide.box.players].sort((a, b) => safeNum(b.mvpScore) - safeNum(a.mvpScore))[0];

    if (star) {
      const roundLabel = game.roundName ? `${game.roundName} ` : 'Playoff ';
      feats.push({
        id: `feat-${game.gid}-game5`,
        season: game.season,
        day: game.day,
        type: 'feat',
        text: `${winSide.abbrev} pulled off a clutch ${roundLabel}Game 5 victory over ${loseSide.abbrev}, led by ${star.ign} (${star.kills}/${star.deaths}/${star.assists} on ${star.champName})!`,
        pids: [star.pid],
        tids: [winSide.box.tid, loseSide.box.tid],
        gid: game.gid,
      });
    }
  }

  // Keep feats memorable & prevent news-feed flooding: at most 1 single-game feat per regular game (2 in playoffs)
  const cap = game.playoffs ? 2 : 1;
  return feats.slice(0, cap);
}
