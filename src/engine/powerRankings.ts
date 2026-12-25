import { LeagueState, TeamIconId } from '../types';
import { forecastSeason } from './forecast';
import { calcTeamOvr } from './ratings';

export interface PowerRankingRow {
  rank: number;
  prevRank: number;
  delta: number; // positive = moved up
  tid: number;
  name: string;
  abbrev: string;
  color: string;
  secondaryColor: string;
  icon?: TeamIconId;
  wins: number;
  losses: number;
  teamOvr: number;
  last5: ('W' | 'L')[];
  avgGd15: number;
  powerScore: number;
  playoffPct: number; // 0..100
  titlePct: number; // 0..100
  blurb: string;
}

/**
 * Rank every team by roster, results and early leads, with its playoff and title odds.
 */
export function computePowerRankings(state: LeagueState, trials = 1000): PowerRankingRow[] {
  const seasonGames = state.games.filter((g) => g.season === state.season && !g.playoffs);

  const teamBase = state.teams.map((t) => {
    const teamOvr = calcTeamOvr(state.players, t.tid);
    const tGames = seasonGames.filter((g) => g.blue.tid === t.tid || g.red.tid === t.tid);
    const last5: ('W' | 'L')[] = tGames
      .slice(-5)
      .map((g) => (g.winnerTid === t.tid ? 'W' : 'L'));

    let gd15Sum = 0;
    let objScoreSum = 0;
    for (const g of tGames) {
      const myBox = g.blue.tid === t.tid ? g.blue : g.red;
      const oppBox = g.blue.tid === t.tid ? g.red : g.blue;
      const teamGd15 = myBox.players.reduce((s, p) => s + p.goldDiff15, 0);
      gd15Sum += teamGd15;
      objScoreSum +=
        (myBox.towers - oppBox.towers) * 1.2 +
        (myBox.dragons - oppBox.dragons) * 2.0 +
        (myBox.barons - oppBox.barons) * 4.0;
    }

    const gp = tGames.length;
    const avgGd15 = gp > 0 ? Math.round(gd15Sum / gp) : 0;
    const avgObj = gp > 0 ? objScoreSum / gp : 0;
    const winPct = gp > 0 ? t.wins / gp : 0.5;
    const last5WinPct =
      last5.length > 0 ? last5.filter((r) => r === 'W').length / last5.length : winPct;

    // 40% Team OVR + 35% Record & Recent Form + 25% Early Lane/Objective Dominance
    const powerScore =
      Math.round(
        (teamOvr * 0.4 +
          (winPct * 60 + last5WinPct * 40) * 0.35 +
          Math.max(10, Math.min(95, 50 + avgGd15 / 120 + avgObj * 1.4)) * 0.25) *
          10
      ) / 10;

    return {
      team: t,
      teamOvr,
      last5,
      avgGd15,
      powerScore,
    };
  });

  const forecast = forecastSeason(
    state,
    new Map(teamBase.map((x) => [x.team.tid, x.teamOvr])),
    trials
  );

  const bracket = [...state.playoffs].sort((a, b) => a.round - b.round);
  const qualified = new Set<number>();
  const eliminated = new Set<number>();
  for (const s of bracket) {
    for (const tid of [s.highSeedTid, s.lowSeedTid]) {
      if (tid < 0) continue;
      qualified.add(tid);
      if (s.winnerTid !== undefined && s.winnerTid !== tid) eliminated.add(tid);
    }
  }
  const championTid = bracket.find((s) => s.nextSeriesId === undefined)?.winnerTid;

  // Sort by Power Score descending
  const sorted = [...teamBase].sort((a, b) => b.powerScore - a.powerScore);
  const prevRanks = state.prevPowerRanks ?? {};

  return sorted.map((entry, idx) => {
    const rank = idx + 1;
    const prevRank = prevRanks[entry.team.tid] ?? rank;
    const delta = prevRank - rank;
    const odds = forecast.get(entry.team.tid);
    const playoffPct = Math.round((odds?.playoffs ?? 0) * 1000) / 10;
    const titlePct = Math.round((odds?.title ?? 0) * 1000) / 10;

    // Pick star player for 1-line blurb
    const star = state.players
      .filter((p) => p.tid === entry.team.tid && p.rosterSlot < 5)
      .sort((a, b) => b.ratings.ovr - a.ratings.ovr)[0];

    const l5Wins = entry.last5.filter((r) => r === 'W').length;
    let blurb = '';
    if (entry.team.tid === championTid) {
      blurb = `Season ${state.season} champions${star ? `, led by ${star.ign} (${star.ratings.ovr} OVR)` : ''}.`;
    } else if (bracket.length > 0 && !qualified.has(entry.team.tid)) {
      blurb = 'Missed the playoffs; planning for next season.';
    } else if (eliminated.has(entry.team.tid)) {
      blurb = 'Knocked out of the playoffs.';
    } else if (bracket.length > 0) {
      blurb = `Still alive in the playoffs (${titlePct < 1 ? 'under 1' : titlePct}% title odds).`;
    } else if (entry.last5.length >= 4 && l5Wins >= 4) {
      blurb = `Red-hot ${l5Wins}-${entry.last5.length - l5Wins} surge${star ? ` behind ${star.ign} (${star.ratings.ovr} OVR)` : ''}.`;
    } else if (entry.last5.length >= 4 && l5Wins <= 1) {
      blurb = `Slumping (${l5Wins}-${entry.last5.length - l5Wins} last ${entry.last5.length}); needs a spark to stabilize.`;
    } else if (entry.avgGd15 >= 1200) {
      blurb = `Dominant early game (+${entry.avgGd15} GD@15) choking out opponents before Baron.`;
    } else if (rank <= 2) {
      blurb = `Championship frontrunner led by ${star?.ign ?? 'a deep roster'} (${entry.teamOvr} Team OVR).`;
    } else if (rank <= 6) {
      blurb = `Firmly in the playoff hunt (${playoffPct}% playoff odds).`;
    } else {
      blurb = `Chasing the Top-6 cutoff; primed to develop youth or deal veterans.`;
    }

    return {
      rank,
      prevRank,
      delta,
      tid: entry.team.tid,
      name: entry.team.name,
      abbrev: entry.team.abbrev,
      color: entry.team.color,
      secondaryColor: entry.team.secondaryColor,
      icon: entry.team.icon,
      wins: entry.team.wins,
      losses: entry.team.losses,
      teamOvr: entry.teamOvr,
      last5: entry.last5,
      avgGd15: entry.avgGd15,
      powerScore: entry.powerScore,
      playoffPct,
      titlePct,
      blurb,
    };
  });
}
