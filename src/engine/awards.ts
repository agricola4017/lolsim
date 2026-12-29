import {
  AwardRecipient,
  GamePlayerBox,
  GameRecord,
  LeagueState,
  Player,
  PlayerStatsLine,
  PlayoffSeries,
  RegularAwards,
  Role,
  ROLES,
  SeasonAwards,
  Team,
  TimelineEvent,
} from '../types';
import { AwardCandidate, BALLOT_POINTS, CLOSE_VOTE, rankByImpact, voteMvp } from './awardVotes';
import { seasonPerformance } from './impact';
import { effectiveRating } from './ratings';
import { benchPlayers } from './workload';

export type StatLeaderKey = 'kda' | 'dpm' | 'csm' | 'gd15' | 'vision' | 'kp' | 'kills';

export interface LiveAwardRaces {
  mvpRace: AwardRecipient[];
  royRace: AwardRecipient[];
  mipRace: AwardRecipient[];
  sixthManRace: AwardRecipient[];
  allLeagueByRole: Record<Role, AwardRecipient[]>;
  statLeaders: Record<StatLeaderKey, AwardRecipient[]>;
}

/** Share of the team's games a player needs for season awards: 16 of 22. */
export const AWARD_GAMES_SHARE = 16 / 22;
/** Share of the team's games a substitute needs to be up for Sixth Man. */
const SIXTH_GAMES_SHARE = 0.15;
const SIXTH_PRIOR_GAMES = 4;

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
    defenseGp: 0,
    defenseMinutes: 0,
    damageTaken: 0,
    saves: 0,
    steals: 0,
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
    agg.defenseGp! += safeNum(s.defenseGp ?? 0);
    agg.defenseMinutes! += safeNum(s.defenseMinutes ?? 0);
    agg.damageTaken! += safeNum(s.damageTaken ?? 0);
    agg.saves! += safeNum(s.saves ?? 0);
    agg.steals! += safeNum(s.steals ?? 0);
    agg.styleGp = (agg.styleGp ?? 0) + safeNum(s.styleGp ?? 0);
    agg.styleMoments = (agg.styleMoments ?? 0) + safeNum(s.styleMoments ?? 0);
    for (const [cid, count] of Object.entries(s.champsPlayed ?? {})) {
      agg.champsPlayed[cid] = (agg.champsPlayed[cid] ?? 0) + safeNum(count);
    }
  }

  return agg.gp > 0 ? agg : null;
}

function impactSummary(impact: number, player: Player, stats: PlayerStatsLine, team?: Team): string {
  const record = team ? `${team.wins}-${team.losses}` : `${stats.wins}-${stats.losses}`;
  const kda = (stats.kills + stats.assists) / Math.max(1, stats.deaths);
  const detail = player.role === 'SUP' ? `${(stats.visionScore / Math.max(1, stats.gp)).toFixed(0)} VS` : `${kda.toFixed(1)} KDA`;
  return `Impact ${Math.round(impact)} · ${detail} · ${record}`;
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
export function computeLiveAwardRaces(
  state: LeagueState
): LiveAwardRaces & Pick<SeasonAwards, 'outstanding' | 'mvpBallots' | 'controversial'> {
  const teamMap = new Map<number, Team>(state.teams.map((t) => [t.tid, t]));
  const allLeagueByRole: Record<Role, AwardRecipient[]> = {
    TOP: [],
    JGL: [],
    MID: [],
    ADC: [],
    SUP: [],
  };

  interface PlayerCandidate extends AwardCandidate {
    stats: PlayerStatsLine;
    teamGp: number;
    qualified: boolean;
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

    const winPct =
      team && team.wins + team.losses > 0
        ? team.wins / (team.wins + team.losses)
        : regStats.wins / regStats.gp;
    const { impact } = seasonPerformance(p.stats, state.season, false);

    candidates.push({
      player: p,
      stats: regStats,
      tid: activeTid,
      team,
      teamGp,
      winPct,
      impact,
      qualified: regStats.gp >= Math.floor(teamGp * AWARD_GAMES_SHARE),
      recipient: toRecipient(p, activeTid, impact, impactSummary(impact, p, regStats, team)),
    });
  }

  const eligible = candidates.filter((c) => c.qualified);
  const byImpact = [...eligible].sort(
    (a, b) => b.impact - a.impact || b.player.ratings.ovr - a.player.ratings.ovr
  );
  const recipientOf = new Map(candidates.map((c) => [c.player.pid, c.recipient]));

  // 1. MVP race: the analysts' vote as it stands
  const vote = voteMvp(state, eligible);
  const mvpRace = vote.order.slice(0, 10).map((c) => ({
    ...recipientOf.get(c.player.pid)!,
    summary: `${vote.points.get(c.player.pid) ?? 0} vote points · ${recipientOf.get(c.player.pid)!.summary}`,
  }));

  // 2. ROY Race (top 5 rookies: young players with no earlier regular-season games).
  // In a league's first season nobody has earlier games, so only the youngest count.
  const isFirstSeason = state.teams.every((t) => !t.history.some((h) => h.season < state.season));
  const maxRookieAge = isFirstSeason ? 19 : 22;
  const royRace = byImpact
    .filter(
      (c) =>
        c.player.age <= maxRookieAge &&
        c.player.stats.filter((s) => !s.playoffs && s.season < state.season).length === 0
    )
    .slice(0, 5)
    .map((c) => c.recipient);

  // 3. MIP Race (top 5 biggest rises in Impact over last season)
  const mipRace = eligible
    .map((c) => {
      const prior = seasonPerformance(c.player.stats, state.season - 1, false);
      return { c, prior, rise: c.impact - prior.impact };
    })
    .filter((e) => e.prior.gp >= 6 && e.rise > 0)
    .sort((a, b) => b.rise - a.rise)
    .slice(0, 5)
    .map(({ c, prior, rise }) =>
      toRecipient(
        c.player,
        c.tid,
        rise,
        `Impact ${Math.round(prior.impact)} to ${Math.round(c.impact)}`
      )
    );

  // 4. All-League by role (top 5 per role)
  for (const role of ROLES) {
    allLeagueByRole[role] = rankByImpact(
      state,
      eligible,
      byImpact.filter((c) => c.player.role === role)
    )
      .slice(0, 5)
      .map((c) => recipientOf.get(c.player.pid)!);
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

  // 4. Sixth Man race: the best off a bench, with a short record pulled toward an average one
  const offBench = benchPlayers(state.games.filter((g) => g.season === state.season && !g.playoffs));
  const sixthScore = (c: PlayerCandidate) => (c.impact * c.stats.gp + 100 * SIXTH_PRIOR_GAMES) / (c.stats.gp + SIXTH_PRIOR_GAMES);
  const sixthManRace = candidates
    .filter(
      (c) =>
        offBench.get(c.tid)?.has(c.player.pid) &&
        c.stats.gp >= Math.max(3, Math.ceil(c.teamGp * SIXTH_GAMES_SHARE))
    )
    .sort((a, b) => sixthScore(b) - sixthScore(a))
    .slice(0, 5)
    .map((c) => ({
      ...c.recipient,
      summary: `Impact ${Math.round(c.impact)} · ${c.stats.gp} games off the bench · ${c.stats.wins}-${c.stats.losses}`,
    }));

  return {
    mvpRace,
    royRace,
    mipRace,
    sixthManRace,
    allLeagueByRole,
    statLeaders,
    outstanding: byImpact[0]?.recipient,
    mvpBallots: vote.ballots,
    controversial: vote.controversial,
  };
}

/** The top two by Impact in each role, split so neither side gets all the best. */
function pickAllStars(byRole: Record<Role, AwardRecipient[]>) {
  const allStarBlue: AwardRecipient[] = [];
  const allStarRed: AwardRecipient[] = [];
  ROLES.forEach((role, idx) => {
    const [first, second] = [...(byRole[role] ?? [])].sort((a, b) => b.score - a.score);
    if (first) (idx % 2 === 0 ? allStarBlue : allStarRed).push(first);
    if (second) (idx % 2 === 0 ? allStarRed : allStarBlue).push(second);
  });
  return { allStarBlue, allStarRed };
}

/** Halfway through the season: name the All-Stars and tell the user if their players are in it. */
export function holdMidseason(state: LeagueState): TimelineEvent[] {
  const races = computeLiveAwardRaces(state);
  const stars = pickAllStars(races.allLeagueByRole);
  state.midseason = { season: state.season, ...stars, mvpRace: races.mvpRace.slice(0, 5) };

  const mine = (list: AwardRecipient[]) => list.filter((r) => r.tid === state.userTid);
  const lines: string[] = [];
  const chosen = mine([...stars.allStarBlue, ...stars.allStarRed]);
  if (chosen.length > 0) lines.push(`${chosen.map((r) => r.ign).join(' and ')} made the midseason All-Stars`);
  races.mvpRace.slice(0, 3).forEach((r, i) => {
    if (r.tid === state.userTid) lines.push(`${r.ign} is ${['first', 'second', 'third'][i]} in the MVP race`);
  });
  if (lines.length === 0) return [];
  return [
    {
      id: `midseason-${state.season}`,
      season: state.season,
      day: state.day,
      type: 'award',
      text: `${lines.join('. ')}.`,
      pids: chosen.map((r) => r.pid),
      tids: [state.userTid],
    },
  ];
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
      impactSum: number;
      impactGp: number;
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
        impactSum: 0,
        impactGp: 0,
      };
      cur.gp += 1;
      if (pBox.impact !== undefined) {
        cur.impactSum += pBox.impact;
        cur.impactGp += 1;
      }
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
      t.impactGp > 0
        ? t.impactSum / t.impactGp
        : softCap(avgMvp, 100, 35, 220) * 0.65 +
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

/** Narrow MVP losers, and anyone just short of the All-League teams. */
function findSnubbed(
  vote: Pick<SeasonAwards, 'mvp' | 'mvpBallots' | 'controversial'>,
  byRole: Record<Role, AwardRecipient[]>
): number[] {
  const snubbed = new Set<number>();
  if (vote.controversial) {
    const points = new Map<number, number>();
    for (const b of vote.mvpBallots ?? []) {
      b.picks.forEach((pid, i) => points.set(pid, (points.get(pid) ?? 0) + BALLOT_POINTS[i]));
    }
    const runnerUp = [...points.entries()].sort((a, b) => b[1] - a[1]).find(([pid]) => pid !== vote.mvp?.pid);
    if (runnerUp) snubbed.add(runnerUp[0]);
  }
  for (const role of ROLES) {
    const [, , third, fourth] = byRole[role];
    if (third && fourth && third.score - fourth.score <= CLOSE_VOTE) snubbed.add(fourth.pid);
  }
  return [...snubbed];
}

/** Everything decided by the regular season. Call when it ends. */
export function computeRegularAwards(state: LeagueState): RegularAwards {
  const races = computeLiveAwardRaces(state);
  const teamAt = (place: number) => ROLES.flatMap((role) => races.allLeagueByRole[role]?.[place] ?? []);
  // The All-Stars were named halfway through
  const { allStarBlue, allStarRed } =
    state.midseason?.season === state.season ? state.midseason : pickAllStars(races.allLeagueByRole);
  const vote = { mvp: races.mvpRace[0], mvpBallots: races.mvpBallots, controversial: races.controversial };
  return {
    season: state.season,
    ...vote,
    outstanding: races.outstanding,
    roy: races.royRace[0],
    mip: races.mipRace[0],
    sixthMan: races.sixthManRace[0],
    allLeagueFirst: teamAt(0),
    allLeagueSecond: teamAt(1),
    allLeagueThird: teamAt(2),
    allStarBlue,
    allStarRed,
    mvpRace: races.mvpRace,
    snubbed: findSnubbed(vote, races.allLeagueByRole),
  };
}

/** The frozen awards, or for an older save without them, worked out now. */
export function regularAwardsFor(state: LeagueState): RegularAwards {
  return state.regularAwards?.season === state.season ? state.regularAwards : computeRegularAwards(state);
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
  const {
    mvp, outstanding, mvpBallots, controversial, roy, mip, sixthMan,
    allLeagueFirst, allLeagueSecond, allLeagueThird, allStarBlue, allStarRed,
  } = regularAwardsFor(state);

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
    outstanding,
    mvpBallots,
    controversial,
    finalsMvp,
    semifinalsMvps,
    roy,
    mip,
    sixthMan,
    allLeagueFirst,
    allLeagueSecond,
    allLeagueThird,
    allStarBlue,
    allStarRed,
  };
}

const AWARD_RAISE = { top: 0.15, first: 0.1, second: 0.06, allStar: 0.03, cap: 0.25 };

/**
 * Apply what this season's awards change: contract demands, snubs, and All-League players on
 * bottom-three teams asking for help. Call once the team records are final.
 */
export function applyAwardEffects(state: LeagueState, awards: SeasonAwards): TimelineEvent[] {
  const events: TimelineEvent[] = [];
  const ids = (list: AwardRecipient[]) => new Set(list.map((r) => r.pid));
  const first = ids(awards.allLeagueFirst);
  const second = ids(awards.allLeagueSecond);
  const allStars = ids([...awards.allStarBlue, ...awards.allStarRed]);
  const top = new Set([awards.mvp?.pid, awards.outstanding?.pid]);

  const snubbed = new Set(
    state.regularAwards?.season === awards.season
      ? state.regularAwards.snubbed
      : findSnubbed(awards, computeLiveAwardRaces(state).allLeagueByRole)
  );

  const bottom = new Set(
    [...state.teams]
      .sort((a, b) => a.wins - b.wins || b.losses - a.losses)
      .slice(0, 3)
      .map((t) => t.tid)
  );
  const allLeague = ids([...awards.allLeagueFirst, ...awards.allLeagueSecond, ...awards.allLeagueThird]);

  for (const p of state.players) {
    const raise =
      (top.has(p.pid) ? AWARD_RAISE.top : 0) +
      (first.has(p.pid) ? AWARD_RAISE.first : second.has(p.pid) ? AWARD_RAISE.second : 0) +
      (allStars.has(p.pid) ? AWARD_RAISE.allStar : 0) +
      (p.pid === awards.sixthMan?.pid ? AWARD_RAISE.second : 0);
    if (raise > 0) p.awardRaise = Math.min(AWARD_RAISE.cap, raise);
    else delete p.awardRaise;

    if (snubbed.has(p.pid)) p.snubbedSeason = state.season;

    if (allLeague.has(p.pid) && bottom.has(p.tid)) {
      p.wantsHelpSeason = state.season;
      const team = state.teams.find((t) => t.tid === p.tid)!;
      const ev: TimelineEvent = {
        id: `help-${state.season}-${p.pid}`,
        season: state.season,
        day: state.day,
        type: 'league',
        text: `${p.ign} made All-League on a struggling team and wants help: a new deal with ${team.name} means promising a playoff run.`,
        pids: [p.pid],
        tids: [p.tid],
      };
      p.storyline.push(ev);
      events.push(ev);
    }
  }
  return events;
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
    } else if (t === 'outstanding player') {
      awardScore += 25;
    } else if (
      t === 'champion' ||
      t === 'championship' ||
      t === 'title' ||
      t === 'worlds' ||
      t === 'worlds champion' ||
      t === 'worlds finals mvp' ||
      t === 'worlds mvp'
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
    } else if (t === 'all-worlds') {
      awardScore += 9;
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

      if (kills >= 13 && deaths <= 1) {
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

      if (dpm >= 970 && durationMin >= 20) {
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
