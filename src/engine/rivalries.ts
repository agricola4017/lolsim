import {
  GameRecord,
  LeagueState,
  Player,
  PlayerRivalry,
  PlayoffSeries,
  RivalryTier,
  ROLES,
  TeamRivalry,
} from '../types';

export const RIVALRY_TIER_LABELS: Record<RivalryTier, { label: string; color: string }> = {
  none: { label: 'Neutral', color: 'var(--text-muted)' },
  spark: { label: 'Spark', color: '#3b82f6' },
  heated: { label: 'Heated Rivalry', color: '#f59e0b' },
  bitter_feud: { label: 'Bitter Feud', color: '#ef4444' },
  dynasty_clash: { label: 'Historic Dynasty Clash', color: '#a855f7' },
};

export function heatToTier(heat: number): RivalryTier {
  if (heat >= 88) return 'dynasty_clash';
  if (heat >= 68) return 'bitter_feud';
  if (heat >= 45) return 'heated';
  if (heat >= 22) return 'spark';
  return 'none';
}

export function teamRivalryKey(tid1: number, tid2: number): string {
  const a = Math.min(tid1, tid2);
  const b = Math.max(tid1, tid2);
  return `${a}-${b}`;
}

export function playerRivalryKey(pid1: number, pid2: number): string {
  const a = Math.min(pid1, pid2);
  const b = Math.max(pid1, pid2);
  return `${a}-${b}`;
}

function buildRivalryTitle(abbrevA: string, abbrevB: string, tier: RivalryTier): string {
  if (tier === 'dynasty_clash') return `The ${abbrevA}–${abbrevB} Dynasty War`;
  if (tier === 'bitter_feud') return `Blood Feud: ${abbrevA} vs ${abbrevB}`;
  if (tier === 'heated') return `${abbrevA} vs ${abbrevB} Grudge Match`;
  return `${abbrevA}–${abbrevB} Rivalry`;
}

export interface MatchStakesContext {
  heat: number;
  tier: RivalryTier;
  rivalryTitle?: string;
  revengePlayers: { pid: number; ign: string; formerTid: number }[];
  masterApprenticeClashes: { mentorIgn: string; menteeIgn: string }[];
  isMarquee: boolean;
  tags: string[];
}

/**
 * Inspect pre-game stakes between two teams (Rivalry Heat, Revenge Games, Master vs Apprentice).
 */
export function evaluateMatchStakes(
  state: LeagueState,
  blueTid: number,
  redTid: number,
  blueStarters: Player[],
  redStarters: Player[]
): MatchStakesContext {
  const tracker = state.rivalryTracker;
  const key = teamRivalryKey(blueTid, redTid);
  const riv = tracker?.teamRivalries?.[key];
  let heat = riv?.heat ?? 0;

  const formerMap = tracker?.formerTeamMap ?? {};
  const revengePlayers: { pid: number; ign: string; formerTid: number }[] = [];

  for (const p of blueStarters) {
    if ((formerMap[p.pid] ?? []).includes(redTid)) {
      revengePlayers.push({ pid: p.pid, ign: p.ign, formerTid: redTid });
      heat = Math.min(100, heat + 14);
    }
  }
  for (const p of redStarters) {
    if ((formerMap[p.pid] ?? []).includes(blueTid)) {
      revengePlayers.push({ pid: p.pid, ign: p.ign, formerTid: blueTid });
      heat = Math.min(100, heat + 14);
    }
  }

  // Check Master vs Apprentice clashes
  const masterApprenticeClashes: { mentorIgn: string; menteeIgn: string }[] = [];
  const blueMap = new Map(blueStarters.map((p) => [p.pid, p]));
  const redMap = new Map(redStarters.map((p) => [p.pid, p]));
  for (const pair of tracker?.mentorHistory ?? []) {
    const mBlue = blueMap.get(pair.mentorPid);
    const yRed = redMap.get(pair.menteePid);
    if (mBlue && yRed) {
      masterApprenticeClashes.push({ mentorIgn: mBlue.ign, menteeIgn: yRed.ign });
      heat = Math.min(100, heat + 12);
    }
    const mRed = redMap.get(pair.mentorPid);
    const yBlue = blueMap.get(pair.menteePid);
    if (mRed && yBlue) {
      masterApprenticeClashes.push({ mentorIgn: mRed.ign, menteeIgn: yBlue.ign });
      heat = Math.min(100, heat + 12);
    }
  }

  const tier = heatToTier(heat);
  const tags: string[] = [];
  if (tier !== 'none') tags.push(RIVALRY_TIER_LABELS[tier].label);
  if (revengePlayers.length > 0) tags.push(`Revenge Game: ${revengePlayers[0].ign}`);
  if (masterApprenticeClashes.length > 0) {
    const c = masterApprenticeClashes[0];
    tags.push(`Master vs Apprentice (${c.mentorIgn} vs ${c.menteeIgn})`);
  }

  return {
    heat,
    tier,
    rivalryTitle: riv?.title,
    revengePlayers,
    masterApprenticeClashes,
    isMarquee: heat >= 45 || revengePlayers.length > 0 || masterApprenticeClashes.length > 0,
    tags,
  };
}

/**
 * Update deep Team×Team & Same-Role Player×Player rivalry heat after every simulated game.
 */
export function updateDeepRivalriesAfterGame(state: LeagueState, game: GameRecord): void {
  if (!state.rivalryTracker) {
    state.rivalryTracker = { teamWinsVs: {}, teamLossesTo: {}, playerLossesTo: {} };
  }
  if (!state.rivalryTracker.teamRivalries) state.rivalryTracker.teamRivalries = {};
  if (!state.rivalryTracker.playerRivalries) state.rivalryTracker.playerRivalries = {};

  const tidA = Math.min(game.blue.tid, game.red.tid);
  const tidB = Math.max(game.blue.tid, game.red.tid);
  const key = teamRivalryKey(tidA, tidB);
  const teamA = state.teams.find((t) => t.tid === tidA);
  const teamB = state.teams.find((t) => t.tid === tidB);

  let riv = state.rivalryTracker.teamRivalries[key];
  if (!riv) {
    riv = {
      key,
      tidA,
      tidB,
      heat: 0,
      tier: 'none',
      title: `${teamA?.abbrev ?? 'T1'}–${teamB?.abbrev ?? 'T2'} Rivalry`,
      winsA: 0,
      winsB: 0,
      playoffSeriesA: 0,
      playoffSeriesB: 0,
    };
    state.rivalryTracker.teamRivalries[key] = riv;
  }

  if (game.winnerTid === tidA) riv.winsA += 1;
  else riv.winsB += 1;

  // Heat gains: close game, playoff game, Game 5 Silver Scrapes, or high kill chaos!
  const killMargin = Math.abs(game.blue.kills - game.red.kills);
  let heatGain = 4;
  let reason = `S${game.season} Day ${game.day} clash`;

  if (game.playoffs) {
    heatGain += 9;
    reason = `S${game.season} ${game.roundName ?? 'Playoffs'} G${game.gameNumber ?? 1}`;
  }
  if (game.playoffs && game.gameNumber === 5) {
    heatGain += 16;
    reason = `S${game.season} ${game.roundName ?? 'Playoffs'} Game 5 Silver Scrapes!`;
    riv.classicGid = game.gid;
  } else if (killMargin <= 4 && game.durationMin >= 33) {
    heatGain += 6;
    if (!riv.classicGid || game.playoffs) riv.classicGid = game.gid;
  }

  riv.heat = Math.min(100, riv.heat + heatGain);
  riv.tier = heatToTier(riv.heat);
  riv.title = buildRivalryTitle(teamA?.abbrev ?? 'T1', teamB?.abbrev ?? 'T2', riv.tier);
  riv.lastReason = reason;

  // Same-role Player×Player Lane Rivalries
  const mentorPairs = state.rivalryTracker.mentorHistory ?? [];
  for (let slot = 0; slot < 5; slot++) {
    const bp = game.blue.players[slot];
    const rp = game.red.players[slot];
    if (!bp || !rp) continue;

    const pKey = playerRivalryKey(bp.pid, rp.pid);
    const aIsBlue = bp.pid < rp.pid;
    const pA = aIsBlue ? bp : rp;
    const pB = aIsBlue ? rp : bp;
    const aWon = aIsBlue ? game.blue.won : game.red.won;

    let pr = state.rivalryTracker.playerRivalries[pKey];
    if (!pr) {
      const isMasterApprentice = mentorPairs.some(
        (m) =>
          (m.mentorPid === pA.pid && m.menteePid === pB.pid) ||
          (m.mentorPid === pB.pid && m.menteePid === pA.pid)
      );
      pr = {
        key: pKey,
        pidA: pA.pid,
        pidB: pB.pid,
        role: ROLES[slot],
        heat: isMasterApprentice ? MASTER_APPRENTICE_HEAT : 0,
        games: 0,
        winsA: 0,
        winsB: 0,
        avgGd15A: 0,
        soloKillsA: 0,
        soloKillsB: 0,
        isMasterApprentice,
      };
      state.rivalryTracker.playerRivalries[pKey] = pr;
    }

    const prevTotalGd = pr.avgGd15A * pr.games;
    pr.games += 1;
    if (aWon) pr.winsA += 1;
    else pr.winsB += 1;
    pr.avgGd15A = Math.round((prevTotalGd + pA.goldDiff15) / pr.games);
    pr.soloKillsA += pA.soloKills;
    pr.soloKillsB += pB.soloKills;

    const soloHeat = (pA.soloKills + pB.soloKills) * 4;
    pr.heat = Math.min(100, pr.heat + (game.playoffs ? 10 : 4) + soloHeat);
  }
}

/**
 * Escalate rivalry heat & detect Reverse Sweeps / Finals Wars when a playoff series finishes!
 */
export function updateDeepRivalriesAfterSeries(state: LeagueState, series: PlayoffSeries): void {
  if (series.winnerTid === undefined || series.highSeedTid < 0 || series.lowSeedTid < 0) return;
  if (!state.rivalryTracker) {
    state.rivalryTracker = { teamWinsVs: {}, teamLossesTo: {}, playerLossesTo: {} };
  }
  if (!state.rivalryTracker.teamRivalries) state.rivalryTracker.teamRivalries = {};

  const tidA = Math.min(series.highSeedTid, series.lowSeedTid);
  const tidB = Math.max(series.highSeedTid, series.lowSeedTid);
  const key = teamRivalryKey(tidA, tidB);
  const teamA = state.teams.find((t) => t.tid === tidA);
  const teamB = state.teams.find((t) => t.tid === tidB);

  let riv = state.rivalryTracker.teamRivalries[key];
  if (!riv) {
    riv = {
      key,
      tidA,
      tidB,
      heat: 0,
      tier: 'none',
      title: `${teamA?.abbrev ?? 'T1'}–${teamB?.abbrev ?? 'T2'} Rivalry`,
      winsA: 0,
      winsB: 0,
      playoffSeriesA: 0,
      playoffSeriesB: 0,
    };
    state.rivalryTracker.teamRivalries[key] = riv;
  }

  if (series.winnerTid === tidA) riv.playoffSeriesA += 1;
  else riv.playoffSeriesB += 1;

  const seriesGames = state.games.filter((g) => series.gids.includes(g.gid));
  const wentFive = seriesGames.length === 5;
  const isReverseSweep =
    wentFive &&
    seriesGames[0]?.winnerTid !== series.winnerTid &&
    seriesGames[1]?.winnerTid !== series.winnerTid;

  let bonusHeat = series.round === 2 ? 26 : 15;
  if (wentFive) bonusHeat += 12;
  if (isReverseSweep) bonusHeat += 15;

  riv.heat = Math.min(100, riv.heat + bonusHeat);
  riv.tier = heatToTier(riv.heat);
  riv.title = buildRivalryTitle(teamA?.abbrev ?? 'T1', teamB?.abbrev ?? 'T2', riv.tier);
  if (seriesGames.length > 0) {
    riv.classicGid = seriesGames[seriesGames.length - 1].gid;
  }

  if (isReverseSweep) {
    const winTeam = state.teams.find((t) => t.tid === series.winnerTid);
    const loseTid = series.winnerTid === series.highSeedTid ? series.lowSeedTid : series.highSeedTid;
    const loseTeam = state.teams.find((t) => t.tid === loseTid);
    riv.lastReason = `S${state.season} ${series.roundName} 0–2 Reverse Sweep!`;
    state.events.push({
      id: `revsweep-${series.id}`,
      season: state.season,
      day: state.day,
      type: 'playoffs',
      text: `REVERSE SWEEP! ${winTeam?.name ?? 'Winner'} stormed back from 0–2 down to defeat ${loseTeam?.name ?? 'Opponent'} 3–2 in the ${series.roundName}!`,
      tids: [series.winnerTid, loseTid],
      gid: riv.classicGid,
    });
    for (const p of state.players.filter((pl) => pl.tid === series.winnerTid && pl.rosterSlot < 5)) {
      p.awards.push({ season: state.season, type: 'Reverse Sweep Hero', tid: series.winnerTid });
    }
  }
}

/** Share of its heat a rivalry keeps over an offseason. */
const OFFSEASON_HEAT_KEPT = 0.6;
/** Former mentor and student never cool below this. */
const MASTER_APPRENTICE_HEAT = 30;

/**
 * Cool every rivalry between seasons, so only pairs that keep meeting in big games stay at the top.
 */
export function coolRivalriesForOffseason(state: LeagueState): void {
  const abbrev = (tid: number, fallback: string) =>
    state.teams.find((t) => t.tid === tid)?.abbrev ?? fallback;

  for (const riv of Object.values(state.rivalryTracker?.teamRivalries ?? {})) {
    riv.heat = Math.round(riv.heat * OFFSEASON_HEAT_KEPT);
    riv.tier = heatToTier(riv.heat);
    riv.title = buildRivalryTitle(abbrev(riv.tidA, 'T1'), abbrev(riv.tidB, 'T2'), riv.tier);
  }
  for (const pr of Object.values(state.rivalryTracker?.playerRivalries ?? {})) {
    const floor = pr.isMasterApprentice ? Math.min(pr.heat, MASTER_APPRENTICE_HEAT) : 0;
    pr.heat = Math.max(floor, Math.round(pr.heat * OFFSEASON_HEAT_KEPT));
  }
}

export function getTopTeamRivalries(state: LeagueState, limit = 12): TeamRivalry[] {
  const all = Object.values(state.rivalryTracker?.teamRivalries ?? {});
  return all
    .filter((r) => r.heat >= 15)
    .sort((a, b) => b.heat - a.heat)
    .slice(0, limit);
}

export function getTopPlayerRivalries(state: LeagueState, limit = 12): PlayerRivalry[] {
  const all = Object.values(state.rivalryTracker?.playerRivalries ?? {});
  return all
    .filter((r) => r.games >= 2 || r.isMasterApprentice)
    .sort((a, b) => b.heat - a.heat)
    .slice(0, limit);
}
