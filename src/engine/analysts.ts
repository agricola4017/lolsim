import {
  GameRecord,
  InternationalTeam,
  LeagueState,
  Player,
  PlayoffSeries,
  ROLES,
  SeasonPreview,
  SeriesCall,
  Team,
} from '../types';
import { computeAdvancedMetrics } from './analytics';
import { expectedFive } from './expectedFive';
import { forecastSeason, TeamForecast } from './forecast';
import { seasonPerformance } from './impact';
import { teamEdge } from './meta';
import { estimateWinChance } from './odds';
import { getTeamStarters } from './ratings';

export type AnalystId = 'loyalist' | 'star' | 'historian' | 'form' | 'numbers';

export interface Analyst {
  id: AnalystId;
  name: string;
  type: string;
  voice: string;
  trusts: string;
  mistake: string;
  /** What they say when their pick is near the top, in the playoff places, or below them. */
  says: [string, string, string];
}

/** In a fixed order: each match stores their numbers by position. */
export const ANALYSTS: Analyst[] = [
  {
    id: 'loyalist',
    name: 'Marlow Reyes',
    type: 'Club loyalist',
    voice: 'Trophies don’t win themselves. Clubs do.',
    trusts: 'club trophies, playoff pedigree and settled rosters',
    mistake: 'overrates fading champions',
    says: ['Class tells.', 'Big clubs wake up late.', 'A great club is having a poor year.'],
  },
  {
    id: 'star',
    name: 'Jules Tanaka',
    type: 'Star watcher',
    voice: 'Show me your MVPs and 1st Team stars and I’ll show you your season.',
    trusts: 'MVPs, 1st Team All-League stars, who is on form among them and who wins the star duel',
    mistake: 'ignores a weak lane or a thin bench',
    says: ['Stars deliver.', 'One big game from the stars changes this.', 'Even stars need help, it turns out.'],
  },
  {
    id: 'historian',
    name: 'Edda Quill',
    type: 'Historian',
    voice: 'I’ve seen this story before, and I know how it ends.',
    trusts: 'careers, awards and playoff experience',
    mistake: 'is slow to notice rookies',
    says: ['History holds.', 'I have seen slower starts end in trophies.', 'Some stories end differently.'],
  },
  {
    id: 'form',
    name: 'Rook Adeyemi',
    type: 'Form reader',
    voice: 'Forget the name on the shirt. Who won last week?',
    trusts: 'streaks, who was beaten and how, and who is improving',
    mistake: 'overreacts to a hot streak',
    says: ['Ride the streak.', 'One good week and they’re back.', 'They’ve gone cold.'],
  },
  {
    id: 'numbers',
    name: 'Priya Sand',
    type: 'Numbers analyst',
    voice: 'The table lies early. The numbers don’t.',
    trusts: 'advanced stats (Impact, VORP, gold leads at 15, efficiency), lane numbers and the meta',
    mistake: 'misses rivalries and momentum',
    says: ['The numbers check out.', 'The sample is still small.', 'My model missed something.'],
  },
];

const average = (values: number[]) =>
  values.reduce((sum, v) => sum + v, 0) / Math.max(1, values.length);

const spreadOf = (values: number[]) => {
  const mean = average(values);
  return Math.sqrt(average(values.map((v) => (v - mean) ** 2)));
};

/** How far each value stands from the field, in standard deviations. All level gives all zeros. */
const standardise = (values: number[]) => {
  const mean = average(values);
  const spread = spreadOf(values);
  return values.map((v) => (spread > 1e-9 ? (v - mean) / spread : 0));
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const joinNames = (players: Player[]) => players.map((p) => p.ign).join(' and ');

const clampRange = (v: number, min: number, max: number) =>
  Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : min;

const MVP_AWARD_TYPES = new Set([
  'regular season mvp',
  'mvp',
  'finals mvp',
  'worlds mvp',
  'worlds finals mvp',
  'outstanding player',
]);

const FIRST_TEAM_AWARD_TYPES = new Set([
  '1st team all-league',
  'all-worlds',
]);

const isMvpAward = (type: string) => MVP_AWARD_TYPES.has(type.toLowerCase().trim());
const isFirstTeamAward = (type: string) => FIRST_TEAM_AWARD_TYPES.has(type.toLowerCase().trim());

interface StarterAdv {
  hasStats: boolean;
  impact: number;
  vorp18: number;
  ws18: number;
  laneRating: number;
  teamfightRating: number;
  macroRating: number;
  dmgPerGold: number;
  gd15: number;
}

interface StarMeta {
  mvps: number;
  firstTeams: number;
  starScore: number;
  liveStar: boolean;
}

function starterAdvancedStats(
  state: LeagueState,
  player: Player,
  sideGames: GameRecord[]
): StarterAdv {
  const curLines = player.stats.filter((s) => s.season === state.season && s.gp > 0);
  const curGp = curLines.reduce((sum, s) => sum + s.gp, 0);
  const prevLines = player.stats.filter((s) => s.season === state.season - 1 && s.gp > 0);
  const prevGp = prevLines.reduce((sum, s) => sum + s.gp, 0);

  let lines = curLines;
  let impactSeason = state.season;
  if (curGp >= 3) {
    lines = curLines;
    impactSeason = state.season;
  } else if (curGp > 0 && prevGp > 0) {
    lines = [...prevLines, ...curLines];
    impactSeason = state.season - 1;
  } else if (prevGp > 0) {
    lines = prevLines;
    impactSeason = state.season - 1;
  } else {
    const latestSeason = player.stats.reduce(
      (max, s) => (s.gp > 0 && s.season > max ? s.season : max),
      -1
    );
    if (latestSeason >= 0) {
      lines = player.stats.filter((s) => s.season === latestSeason && s.gp > 0);
      impactSeason = latestSeason;
    } else {
      lines = [];
    }
  }

  const totalGp = lines.reduce((sum, s) => sum + s.gp, 0);
  if (totalGp > 0) {
    const m = computeAdvancedMetrics(player, lines, player.stats);
    const curPerf = curGp >= 3 ? seasonPerformance(player.stats, state.season) : undefined;
    const perf = curPerf && curPerf.gp > 0 ? curPerf : seasonPerformance(lines, impactSeason);
    const gd15 = lines.reduce((sum, s) => sum + s.goldDiff15, 0) / totalGp;
    return {
      hasStats: true,
      impact: perf.gp > 0 ? perf.impact : 100,
      vorp18: (m.vorp / Math.max(1, m.gp)) * 18,
      ws18: m.wsPer18,
      laneRating: m.laneRating,
      teamfightRating: m.teamfightRating,
      macroRating: m.macroRating,
      dmgPerGold: m.dmgPerGold,
      gd15,
    };
  }

  const boxes = sideGames.flatMap((g) =>
    [...g.blue.players, ...g.red.players].filter((b) => b.pid === player.pid)
  );
  if (boxes.length > 0) {
    const impact = average(boxes.map((b) => b.impact ?? 100));
    const gd15 = average(boxes.map((b) => b.goldDiff15));
    const totalDmg = boxes.reduce((sum, b) => sum + b.damage, 0);
    const totalGold = boxes.reduce((sum, b) => sum + b.gold, 0);
    return {
      hasStats: true,
      impact,
      vorp18: ((impact - 90) / 10) * 1.8,
      ws18: Math.max(0, (impact - 70) / 20),
      laneRating: 50 + clampRange(gd15 / 38, -22, 32),
      teamfightRating: 50,
      macroRating: 50,
      dmgPerGold: totalDmg / Math.max(1, totalGold),
      gd15,
    };
  }

  return {
    hasStats: false,
    impact: 100,
    vorp18: 0,
    ws18: 1.5,
    laneRating: 50,
    teamfightRating: 50,
    macroRating: 50,
    dmgPerGold: 1.2,
    gd15: 0,
  };
}

/** A league team by tid, or a Worlds club by id. */
export type SideKey = number | string;

/** Everything the analysts look at for one side. */
interface SideView {
  key: SideKey;
  abbrev: string;
  team?: Team; // missing for visitors to Worlds
  starters: Player[];
  ovr: number;
  stars: Player[];
  starMeta: Map<number, StarMeta>;
  teamMvps: number;
  teamFirstTeams: number;
  starPedigree: number;
  starCarryGap: number;
  liveStarNames: string[];
  starterAdv: StarterAdv[];
  hasStats: boolean;
  avgImpact: number;
  teamVorp: number;
  teamWs: number;
  avgTeamfight: number;
  avgMacro: number;
  dmgPerGold: number;
  advScore: number;
  weakestByStats?: Player;
  weakestImpact: number;
  pedigree: number;
  titles: number;
  worldsTitles: number;
  seriesWon: number; // playoff series in the last four seasons
  seriesPlayed: number;
  together: number; // average seasons the starters have been at the club
  career: number; // starters' last-season level, so new players start low
  awards: number;
  playoffGames: number; // average per starter
  results: boolean[]; // this season, oldest first
  streak: number; // wins in a row, or losses below zero
  goodWins: number; // recent wins over teams with winning records
  quickWins: number; // recent wins inside 30 minutes
  recent: { wins: number; games: number };
  form: number; // -0.5 to 0.5
  starForm: number; // the two stars' match rating against everyone's average
  rising: number; // rating change gained by the starters since last season
  lead15: number;
  metaEdge: number;
  era?: 'rise' | 'peak' | 'fade' | 'rebuild';
  lastRecord?: { wins: number; losses: number };
  bench: number;
}

const TROPHY_AWARDS = /MVP|All-League|Champion|Rookie of the Year|All-Star/;

/** Every playoff series on record, this season's included. */
function pastSeries(state: LeagueState): { season: number; series: PlayoffSeries }[] {
  const seasons = Object.entries(state.playoffHistory ?? {}).map(([season, list]) => [Number(season), list] as const);
  if (!state.playoffHistory?.[state.season]) seasons.push([state.season, state.playoffs]);
  return seasons.flatMap(([season, list]) =>
    list.filter((s) => s.winnerTid !== undefined).map((series) => ({ season, series }))
  );
}

interface SideSource {
  key: SideKey;
  abbrev: string;
  team?: Team;
  roster: Player[];
  starters: Player[];
  games: GameRecord[];
  visitor?: InternationalTeam;
}

function viewSide(
  state: LeagueState,
  source: SideSource,
  allGames: GameRecord[],
  starterAdv: StarterAdv[],
  liveMvpPids: Set<number>,
  liveFirstTeamPids: Set<number>
): SideView {
  const { team, starters, games, visitor } = source;
  const tid = team?.tid;
  const starting = new Set(starters.map((p) => p.pid));
  const ovr = average(starters.map((p) => p.ratings.ovr));
  const bench = source.roster.filter((p) => !starting.has(p.pid)).map((p) => p.ratings.ovr);

  const starMeta = new Map<number, StarMeta>();
  let teamMvps = 0;
  let teamFirstTeams = 0;
  const liveStarNames: string[] = [];
  starters.forEach((p, idx) => {
    const adv = starterAdv[idx];
    const mvps = p.awards.filter((a) => isMvpAward(a.type)).length;
    const firstTeams = p.awards.filter((a) => isFirstTeamAward(a.type)).length;
    const recentMvps = p.awards.filter(
      (a) => a.season >= state.season - 2 && isMvpAward(a.type)
    ).length;
    const recentFirstTeams = p.awards.filter(
      (a) => a.season >= state.season - 2 && isFirstTeamAward(a.type)
    ).length;
    const liveMvp = liveMvpPids.has(p.pid);
    const liveFirst = liveFirstTeamPids.has(p.pid);
    const liveStar = liveMvp || liveFirst;
    if (liveStar) liveStarNames.push(p.ign);
    const starScore =
      mvps * 4.5 +
      firstTeams * 2.5 +
      recentMvps * 2 +
      recentFirstTeams * 1.2 +
      (liveMvp ? 3 : 0) +
      (liveFirst ? 2 : 0) +
      (adv.hasStats ? Math.max(0, (adv.impact - 98) * 0.15) : 0);
    starMeta.set(p.pid, { mvps, firstTeams, starScore, liveStar });
    teamMvps += mvps;
    teamFirstTeams += firstTeams;
  });

  const rankedByStar = [...starters].sort((a, b) => {
    const diff = (starMeta.get(b.pid)?.starScore ?? 0) - (starMeta.get(a.pid)?.starScore ?? 0);
    return Math.abs(diff) > 1e-6 ? diff : b.ratings.ovr - a.ratings.ovr;
  });
  const stars = rankedByStar.slice(0, 2);
  const topTwoScores = stars.map((p) => starMeta.get(p.pid)?.starScore ?? 0);
  const restScores = rankedByStar.slice(2).map((p) => starMeta.get(p.pid)?.starScore ?? 0);
  const allStarScores = rankedByStar.map((p) => starMeta.get(p.pid)?.starScore ?? 0);
  const starPedigree =
    topTwoScores.reduce((sum, s) => sum + s, 0) +
    restScores.reduce((sum, s) => sum + s, 0) * 0.35;
  const starCarryGap = average(topTwoScores) - average(allStarScores);

  const hasStats = starterAdv.some((a) => a.hasStats);
  const avgImpact = average(starterAdv.map((a) => a.impact));
  const teamVorp = starterAdv.reduce((sum, a) => sum + a.vorp18, 0);
  const teamWs = starterAdv.reduce((sum, a) => sum + a.ws18, 0);
  const avgTeamfight = average(starterAdv.map((a) => a.teamfightRating));
  const avgMacro = average(starterAdv.map((a) => a.macroRating));
  const dmgPerGold = average(starterAdv.map((a) => a.dmgPerGold));
  const advScore =
    (avgImpact - 100) +
    teamVorp * 1.6 +
    (teamWs - 7.5) * 1.2 +
    (avgTeamfight - 50) * 0.35 +
    (avgMacro - 50) * 0.35;

  let weakestIdx = 0;
  let weakestGrade = Infinity;
  starterAdv.forEach((a, idx) => {
    const grade = a.impact + a.vorp18 * 4;
    if (grade < weakestGrade) {
      weakestGrade = grade;
      weakestIdx = idx;
    }
  });
  const weakestByStats = starters[weakestIdx];
  const weakestImpact = starterAdv[weakestIdx]?.impact ?? 100;

  const past = team ? team.history.filter((h) => h.season < state.season) : [];
  const worth: Record<string, number> = { Champion: 3, Finals: 1.5, Semifinals: 0.6 };
  const worldsTitles = visitor
    ? visitor.worldsTitles
    : (state.worldsHistory ?? []).filter((w) => w.championId === `reg-${tid}`).length;
  const pedigree = past.reduce(
    (sum, h) => sum + (worth[h.playoffResult] ?? 0) * 0.85 ** (state.season - 1 - h.season),
    (team ? team.hype * 2 : 1.5) + worldsTitles * 2.5
  );
  const played = pastSeries(state).filter(
    ({ season, series }) =>
      tid !== undefined && season >= state.season - 4 && [series.highSeedTid, series.lowSeedTid].includes(tid)
  );

  const before = (p: Player) => p.ratingsHistory.filter((r) => r.season < state.season).pop();
  // With no past to go on, age stands in for it
  const lastLevel = starters.map(
    (p) => before(p)?.ovr ?? p.ratings.ovr + Math.max(-5, Math.min(2, (p.age - 22) * 0.8))
  );
  const awards = starters.reduce((sum, p) => sum + p.awards.filter((a) => TROPHY_AWARDS.test(a.type)).length, 0);

  // A league club's side is its own, even in a match none of this five played
  const sideOf = (g: GameRecord) =>
    team && (g.blue.tid === tid || g.red.tid === tid)
      ? g.blue.tid === tid ? g.blue : g.red
      : g.blue.players.some((p) => starting.has(p.pid)) ? g.blue : g.red;
  const results = games.map((g) => g.winnerTid === sideOf(g).tid);
  const last5 = games.slice(-5);
  const recentResults = results.slice(-5);
  let streak = 0;
  for (let i = results.length - 1; i >= 0 && results[i] === results[results.length - 1]; i--) {
    streak += results[i] ? 1 : -1;
  }
  const winning = new Set(state.teams.filter((t) => t.wins > t.losses).map((t) => t.tid));
  const goodWins = last5.filter(
    (g, i) => recentResults[i] && winning.has((sideOf(g) === g.blue ? g.red : g.blue).tid)
  ).length;
  const quickWins = last5.filter((g, i) => recentResults[i] && g.durationMin <= 30).length;

  const lastRecord = past.find((h) => h.season === state.season - 1);
  const lastYear = lastRecord
    ? lastRecord.wins / Math.max(1, lastRecord.wins + lastRecord.losses) - 0.5
    : 0;
  // Last season counts until there are five new results
  const now = last5.length > 0 ? recentResults.filter(Boolean).length / last5.length - 0.5 : 0;
  const share = last5.length / 5;

  const starPids = new Set(stars.map((p) => p.pid));
  const scoresOf = (list: GameRecord[], pids?: Set<number>) =>
    list.flatMap((g) => [...g.blue.players, ...g.red.players].filter((p) => !pids || pids.has(p.pid)).map((p) => p.mvpScore));
  const own = scoresOf(last5, starPids);
  const starForm = own.length >= 4 ? average(own) - average(scoresOf(allGames)) : 0;

  return {
    key: source.key,
    abbrev: source.abbrev,
    team,
    starters,
    ovr,
    stars,
    starMeta,
    teamMvps,
    teamFirstTeams,
    starPedigree,
    starCarryGap,
    liveStarNames,
    starterAdv,
    hasStats,
    avgImpact,
    teamVorp,
    teamWs,
    avgTeamfight,
    avgMacro,
    dmgPerGold,
    advScore,
    weakestByStats,
    weakestImpact,
    bench: bench.length > 0 ? Math.max(...bench) : 30,
    pedigree,
    titles: past.filter((h) => h.playoffResult === 'Champion').length,
    worldsTitles,
    seriesWon: played.filter((s) => s.series.winnerTid === tid).length,
    seriesPlayed: played.length,
    together: average(starters.map((p) => (visitor ? 1 : (p.yearsWithTeam ?? 0)))),
    career: average(lastLevel) + Math.min(3, awards * 0.25),
    awards,
    playoffGames: average(
      starters.map((p) => p.stats.filter((s) => s.playoffs).reduce((sum, s) => sum + s.gp, 0))
    ),
    results,
    streak,
    goodWins,
    quickWins,
    recent: { wins: recentResults.filter(Boolean).length, games: last5.length },
    form:
      now * share +
      lastYear * 0.5 * (1 - share) +
      (visitor?.era ? { rise: 0.15, peak: 0.05, fade: -0.15, rebuild: -0.1 }[visitor.era.phase] : 0),
    starForm,
    rising: average(starters.map((p) => p.ratings.ovr - (before(p)?.ovr ?? p.ratings.ovr))),
    lead15:
      games.length >= 3
        ? average(games.map((g) => sideOf(g).players.reduce((sum, p) => sum + p.goldDiff15, 0)))
        : hasStats
          ? starterAdv.reduce((sum, a) => sum + a.gd15, 0)
          : 0,
    metaEdge: tid !== undefined ? teamEdge(state, tid).season : 0,
    era: visitor?.era?.phase,
    lastRecord,
  };
}

/** One thing an analyst weighs about a side on its own. */
interface Trait {
  weight: number;
  value: (v: SideView) => number;
  /** How they say this side has more of it than the other, or nothing if it isn't worth saying. */
  has: (v: SideView, other?: SideView) => string | undefined;
}

/** Something that only exists between two sides, from -1 to 1 for the first. */
interface Matchup {
  weight: number;
  edge: (a: SideView, b: SideView, state: LeagueState) => number;
  has: (a: SideView, b: SideView, state: LeagueState) => string | undefined;
}

const clamp = (x: number) => Math.max(-1, Math.min(1, x));

const meetings = (a: SideView, b: SideView, state: LeagueState) => {
  if (!a.team || !b.team) return { won: 0, lost: 0 };
  const tids = [a.team.tid, b.team.tid];
  const met = pastSeries(state).filter(
    ({ series }) => tids.includes(series.highSeedTid) && tids.includes(series.lowSeedTid)
  );
  const won = met.filter((m) => m.series.winnerTid === tids[0]).length;
  return { won, lost: met.length - won };
};

const seasonMeetings = (a: SideView, b: SideView, state: LeagueState) => {
  if (!a.team || !b.team) return { won: 0, lost: 0 };
  const tids = [a.team.tid, b.team.tid];
  const met = state.games.filter(
    (g) => g.season === state.season && tids.includes(g.blue.tid) && tids.includes(g.red.tid)
  );
  const won = met.filter((g) => g.winnerTid === tids[0]).length;
  return { won, lost: met.length - won };
};

/** Lanes where each side's starter grades clearly higher by advanced stats (OVR-blind). */
function statLanes(a: SideView, b: SideView) {
  const gaps = ROLES.map((role, i) => {
    const aAdv = a.starterAdv[i];
    const bAdv = b.starterAdv[i];
    const active = Boolean(aAdv?.hasStats || bAdv?.hasStats);
    const gap = active && aAdv && bAdv
      ? (aAdv.impact - bAdv.impact) + (aAdv.laneRating - bAdv.laneRating) * 0.4
      : 0;
    return {
      role,
      mine: a.starters[i],
      theirs: b.starters[i],
      gap,
    };
  });
  return {
    won: gaps.filter((g) => g.gap >= 4),
    lost: gaps.filter((g) => g.gap <= -4),
  };
}

const THEMES: Record<AnalystId, { traits: Trait[]; matchups: Matchup[] }> = {
  loyalist: {
    traits: [
      {
        weight: 0.5,
        value: (v) => v.pedigree,
        has: (v) =>
          v.worldsTitles > 0
            ? `has ${plural(v.worldsTitles, 'Worlds title')} in the cabinet`
            : v.titles > 0
              ? `has won ${v.titles === 1 ? 'a title' : `${v.titles} titles`} before`
              : 'is the bigger club',
      },
      {
        weight: 0.3,
        value: (v) => (v.seriesWon + 1) / (v.seriesPlayed + 2),
        has: (v) =>
          v.seriesWon > 0 && v.seriesPlayed > 1 ? `has won ${v.seriesWon} of its last ${v.seriesPlayed} playoff series` : undefined,
      },
      {
        weight: 0.35,
        value: (v) => Math.min(4, v.together),
        has: (v) => (v.together >= 1 ? 'has kept its lineup together' : undefined),
      },
    ],
    matchups: [
      {
        weight: 0.5,
        edge: (a, b, s) => {
          const m = meetings(a, b, s);
          return clamp((m.won - m.lost) / 2);
        },
        has: (a, b, s) => {
          const m = meetings(a, b, s);
          return m.won > m.lost ? `leads ${b.abbrev} ${m.won}–${m.lost} in playoff series` : undefined;
        },
      },
    ],
  },
  star: {
    traits: [
      {
        weight: 0.5,
        value: (v) => v.starPedigree,
        has: (v) => {
          const top = v.stars[0];
          const meta = top ? v.starMeta.get(top.pid) : undefined;
          if (top && meta && meta.mvps > 0 && meta.firstTeams > 0) {
            return `has ${top.ign} (${plural(meta.mvps, 'MVP')}, ${plural(meta.firstTeams, '1st Team All-League')})`;
          }
          if (top && meta && meta.mvps > 0) {
            return `has ${plural(meta.mvps, 'MVP')} winner ${top.ign}`;
          }
          if (v.teamMvps > 0) {
            return `rosters ${plural(v.teamMvps, 'MVP award')} among its starters`;
          }
          if (top && meta && meta.firstTeams > 0) {
            return `has ${plural(meta.firstTeams, '1st Team All-League')} star ${top.ign}`;
          }
          if (v.teamFirstTeams > 0) {
            return `has ${plural(v.teamFirstTeams, '1st Team All-League selection')} in its lineup`;
          }
          if (v.liveStarNames.length > 0) {
            return `has ${v.liveStarNames.slice(0, 2).join(' and ')} playing at a 1st Team All-League level`;
          }
          return top ? `leans on ${top.ign} as its franchise star` : undefined;
        },
      },
      {
        weight: 0.35,
        value: (v) => v.starCarryGap,
        has: (v) => (v.stars.length === 2 ? `has ${joinNames(v.stars)}, who can carry a series on their own` : undefined),
      },
      {
        weight: 0.4,
        value: (v) => v.starForm,
        has: (v) => (v.starForm > 0.3 ? 'has its stars playing at an MVP level right now' : undefined),
      },
    ],
    matchups: [
      {
        weight: 0.5,
        // Each side's marquee star against whoever stands opposite, by MVP/1st-Team pedigree and Impact
        edge: (a, b) => {
          const scoreFor = (v: SideView, idx: number) => {
            const p = v.starters[idx];
            const adv = v.starterAdv[idx];
            const s = p ? (v.starMeta.get(p.pid)?.starScore ?? 0) : 0;
            return s * 2.2 + (adv?.hasStats ? (adv.impact - 100) * 0.25 : 0);
          };
          const duel = (x: SideView, y: SideView) => {
            const i = x.starters.indexOf(x.stars[0]);
            return i >= 0 ? scoreFor(x, i) - scoreFor(y, i) : 0;
          };
          return clamp((duel(a, b) - duel(b, a)) / 18);
        },
        has: (a, b) => {
          const star = a.stars[0];
          const slot = star ? a.starters.indexOf(star) : -1;
          const foe = slot >= 0 ? b.starters[slot] : undefined;
          if (!star || !foe) return undefined;
          const starPts =
            (a.starMeta.get(star.pid)?.starScore ?? 0) * 2.2 +
            (a.starterAdv[slot]?.hasStats ? (a.starterAdv[slot].impact - 100) * 0.25 : 0);
          const foePts =
            (b.starMeta.get(foe.pid)?.starScore ?? 0) * 2.2 +
            (b.starterAdv[slot]?.hasStats ? (b.starterAdv[slot].impact - 100) * 0.25 : 0);
          return starPts - foePts >= 2.5
            ? `has ${star.ign} owning the ${ROLES[slot]} star duel against ${foe.ign}`
            : undefined;
        },
      },
    ],
  },
  historian: {
    traits: [
      {
        weight: 0.4,
        value: (v) => v.career,
        has: () => 'has the more proven lineup',
      },
      {
        weight: 0.35,
        value: (v) => v.awards,
        has: (v) => (v.awards > 0 ? `has ${plural(v.awards, 'past award')} among its starters` : undefined),
      },
      {
        weight: 0.5,
        value: (v) => Math.sqrt(v.playoffGames),
        has: (v) =>
          v.playoffGames >= 3 ? `has starters who average ${Math.round(v.playoffGames)} playoff games each` : undefined,
      },
      {
        weight: 0.25,
        value: (v) => -average(v.starters.map((p) => Math.abs(p.age - 23))),
        has: () => 'has more players in their prime',
      },
    ],
    matchups: [],
  },
  form: {
    traits: [
      {
        weight: 0.55,
        value: (v) => v.form,
        has: (v) =>
          v.streak >= 3
            ? `has won ${v.streak} in a row`
            : v.recent.games >= 3 && v.recent.wins * 2 > v.recent.games
              ? `won ${v.recent.wins} of its last ${v.recent.games}`
              : v.recent.games < 3 && v.lastRecord
                ? `went ${v.lastRecord.wins}–${v.lastRecord.losses} last season`
                : v.era === 'rise'
                  ? 'is a club on the way up'
                  : undefined,
      },
      {
        weight: 0.3,
        value: (v) => v.goodWins + v.quickWins * 0.5,
        has: (v) =>
          v.goodWins >= 2
            ? `has beaten ${v.goodWins} winning teams lately`
            : v.quickWins >= 2
              ? `has been closing games quickly`
              : undefined,
      },
      {
        weight: 0.3,
        value: (v) => v.rising,
        has: (v) => (v.rising >= 0.5 ? 'has players who are clearly improving' : undefined),
      },
    ],
    matchups: [
      {
        weight: 0.45,
        edge: (a, b, s) => {
          const m = seasonMeetings(a, b, s);
          return clamp((m.won - m.lost) / 3);
        },
        has: (a, b, s) => {
          const m = seasonMeetings(a, b, s);
          return m.won > m.lost ? `is ${m.won}–${m.lost} against ${b.abbrev} this season` : undefined;
        },
      },
    ],
  },
  numbers: {
    traits: [
      {
        weight: 0.45,
        value: (v) => v.advScore,
        has: (v) =>
          v.hasStats && v.teamVorp >= 2
            ? `posts +${v.teamVorp.toFixed(1)} starter VORP (${Math.round(v.avgImpact)} avg Impact)`
            : v.hasStats && v.avgImpact >= 103
              ? `averages ${Math.round(v.avgImpact)} Impact across its five`
              : undefined,
      },
      {
        weight: 0.3,
        value: (v) => v.weakestImpact,
        has: (v) =>
          v.hasStats && v.weakestByStats && v.weakestImpact >= 95
            ? `has no statistical weak link (${v.weakestByStats.ign} still grades at ${Math.round(v.weakestImpact)} Impact)`
            : undefined,
      },
      {
        weight: 0.4,
        value: (v) => v.lead15 + (v.avgMacro - 50) * 40 + (v.dmgPerGold - 1.2) * 350,
        has: (v) =>
          v.lead15 >= 300
            ? `leads by ${(Math.round(v.lead15 / 100) * 100).toLocaleString('en-US')} gold at 15 minutes on average`
            : v.hasStats && v.avgMacro >= 55
              ? `grades at ${Math.round(v.avgMacro)} Macro and ${v.dmgPerGold.toFixed(2)} DMG/G`
              : undefined,
      },
      {
        weight: 0.3,
        value: (v) => v.metaEdge,
        has: (v) => (v.metaEdge > 0 ? 'plays a style that suits the meta' : undefined),
      },
    ],
    matchups: [
      {
        weight: 0.55,
        edge: (a, b) => clamp((statLanes(a, b).won.length - statLanes(a, b).lost.length) / 3),
        has: (a, b) => {
          const { won, lost } = statLanes(a, b);
          return won.length > lost.length
            ? `leads in ${won.length} of five lanes by Impact (${won.map((g) => g.role).join(', ')})`
            : undefined;
        },
      },
    ],
  },
};

/** How much an analyst goes by lineup rating, and how much by their own theme. Numbers is rating-blind. */
const OVR_WEIGHT = 0.4;
const THEME_WEIGHT = 0.8;
const NUMBERS_UNIT = 4;

export interface AnalystDesk<K extends SideKey = number> {
  state: LeagueState;
  views: Map<K, SideView>;
  /** Each analyst's team strengths on a common rating scale, in the order of ANALYSTS. */
  strengths: Map<K, number>[];
  /** Scale points that one standard deviation of the field is worth. */
  unit: number;
  /** Each analyst's standardised traits for each side. */
  marks: Map<K, number[]>[];
}

function openDesk<K extends SideKey>(state: LeagueState, sources: SideSource[], games: GameRecord[]): AnalystDesk<K> {
  const allAdv = sources.map((s) => s.starters.map((p) => starterAdvancedStats(state, p, s.games)));

  // Live MVP and 1st Team All-League pace from current-season/tournament stats
  const liveMvpPids = new Set<number>();
  const liveFirstTeamPids = new Set<number>();
  const liveCandidates = sources.flatMap((s, si) =>
    s.games.length >= 3
      ? s.starters.flatMap((p, pi) => (allAdv[si][pi].hasStats ? [{ p, adv: allAdv[si][pi] }] : []))
      : []
  );
  if (liveCandidates.length > 0) {
    [...liveCandidates]
      .sort((a, b) => b.adv.impact - a.adv.impact)
      .slice(0, 5)
      .forEach((c) => {
        if (c.adv.impact >= 106) liveMvpPids.add(c.p.pid);
      });
    for (const role of ROLES) {
      const top = liveCandidates
        .filter((c) => c.p.role === role)
        .sort((a, b) => b.adv.impact - a.adv.impact)[0];
      if (top && top.adv.impact >= 104) liveFirstTeamPids.add(top.p.pid);
    }
  }

  const views = sources.map((s, si) =>
    viewSide(state, s, games, allAdv[si], liveMvpPids, liveFirstTeamPids)
  );
  const ovrs = views.map((v) => v.ovr);
  const mean = average(ovrs);
  const unit = Math.max(2.5, spreadOf(ovrs));
  const ovrZ = standardise(ovrs);
  const hasStarHardware = views.some(
    (v) => v.teamMvps > 0 || v.teamFirstTeams > 0 || v.liveStarNames.length > 0
  );

  const marks: Map<K, number[]>[] = [];
  const strengths = ANALYSTS.map((a) => {
    const { traits } = THEMES[a.id];
    const columns = traits.map((t) => standardise(views.map(t.value)));
    const theme = standardise(views.map((_, i) => traits.reduce((sum, t, k) => sum + t.weight * columns[k][i], 0)));
    marks.push(new Map(views.map((v, i) => [v.key as K, columns.map((c) => c[i])])));
    if (a.id === 'numbers') {
      return new Map(
        views.map((v, i) => [v.key as K, 50 + NUMBERS_UNIT * (OVR_WEIGHT + THEME_WEIGHT) * theme[i]])
      );
    }
    const ovrW = a.id === 'star' && hasStarHardware ? 0.25 : OVR_WEIGHT;
    const themeW = a.id === 'star' && hasStarHardware ? 0.95 : THEME_WEIGHT;
    return new Map(
      views.map((v, i) => [v.key as K, mean + unit * (ovrW * ovrZ[i] + themeW * theme[i])])
    );
  });
  return { state, views: new Map(views.map((v) => [v.key as K, v])), strengths, unit, marks };
}

/**
 * What the analysts know about the league today. Build it once per page or match day. They judge
 * the five each club is about to field, substitutes included: `playing` gives it for clubs whose
 * lineup is already set.
 */
export function openAnalystDesk(state: LeagueState, playing?: Map<number, Player[]>): AnalystDesk {
  const games = state.games.filter((g) => g.season === state.season);
  return openDesk<number>(
    state,
    state.teams.map((team) => ({
      key: team.tid,
      abbrev: team.abbrev,
      team,
      roster: state.players.filter((p) => p.tid === team.tid),
      starters: playing?.get(team.tid) ?? expectedFive(state, team.tid),
      games: games.filter((g) => g.blue.tid === team.tid || g.red.tid === team.tid),
    })),
    games
  );
}

/** Shared analyst desk builder over any club tournament field (Worlds or Midseason Clash). */
function openClubDesk(
  state: LeagueState,
  participants: InternationalTeam[],
  extraGames: GameRecord[]
): AnalystDesk<string> {
  const league = state.games.filter((g) => g.season === state.season);
  return openDesk<string>(
    state,
    participants.map((club) => {
      const team = state.teams.find((t) => t.tid === club.tid);
      const starters = team ? getTeamStarters(state.players, team.tid) : club.starters;
      const pids = new Set(starters.map((p) => p.pid));
      // A visitor's tid in a match box is made up, so its matches are found by its players
      const played = (g: GameRecord) =>
        [...g.blue.players, ...g.red.players].some((p) => pids.has(p.pid));
      return {
        key: club.id,
        abbrev: club.abbrev,
        team,
        roster: team ? state.players.filter((p) => p.tid === team.tid) : starters,
        starters,
        games: [...(team ? league.filter(played) : []), ...extraGames.filter(played)],
        visitor: team ? undefined : club,
      };
    }),
    [...league, ...extraGames]
  );
}

/** The same five, looking over the sixteen clubs at Worlds. */
export function openWorldsDesk(state: LeagueState): AnalystDesk<string> {
  return openClubDesk(state, state.worlds!.participants, state.worlds!.games);
}

function clashParticipants(state: LeagueState): InternationalTeam[] {
  const clash = state.clash;
  if (!clash) return [];
  const out: InternationalTeam[] = [];
  for (const id of clash.clubs) {
    if (id.startsWith('reg-')) {
      const tid = Number(id.slice(4));
      const team = state.teams.find((t) => t.tid === tid);
      if (team) {
        out.push({
          id,
          tid: team.tid,
          name: team.name,
          abbrev: team.abbrev,
          region: team.region,
          color: team.color,
          secondaryColor: team.secondaryColor,
          icon: team.icon,
          seedLabel: '',
          worldsTitles: 0,
          starters: getTeamStarters(state.players, team.tid),
        });
      }
      continue;
    }
    const rival = state.internationalRivals?.find((r) => r.id === id);
    if (rival) out.push(rival);
  }
  return out;
}

/** The same five, looking over the eight clubs at the Midseason Clash. */
export function openClashDesk(state: LeagueState): AnalystDesk<string> {
  return openClubDesk(state, clashParticipants(state), state.clash!.games);
}

function matchClubId(
  participants: InternationalTeam[],
  box: GameRecord['blue']
): string | undefined {
  const byTid =
    box.tid >= 0 && box.tid < 5000
      ? participants.find((c) => c.tid === box.tid)
      : undefined;
  if (byTid) return byTid.id;
  const pids = new Set(box.players.map((p) => p.pid));
  let bestId: string | undefined;
  let bestHits = 0;
  for (const c of participants) {
    const hits = c.starters.filter((p) => pids.has(p.pid)).length;
    if (hits > bestHits) {
      bestHits = hits;
      bestId = c.id;
    }
  }
  return bestHits >= 2 ? bestId : undefined;
}

/**
 * Resolve each analyst's pre-game blue-side win chance (%) for any match.
 * Prefers the stored `game.analystOdds`, and falls back to live desk computation
 * for current-season matches saved before odds were recorded for Worlds/Clash.
 */
export function resolveGameAnalystOdds(
  state: LeagueState,
  game: GameRecord
): number[] | undefined {
  if (game.analystOdds && game.analystOdds.length === ANALYSTS.length) {
    return game.analystOdds;
  }
  if (state.worlds?.season === game.season && state.worlds.games.some((g) => g.gid === game.gid)) {
    const blueId = matchClubId(state.worlds.participants, game.blue);
    const redId = matchClubId(state.worlds.participants, game.red);
    if (blueId && redId) {
      return getAnalystOdds(openWorldsDesk(state), blueId, redId);
    }
  }
  if (state.clash?.season === game.season && state.clash.games.some((g) => g.gid === game.gid)) {
    const participants = clashParticipants(state);
    const blueId = matchClubId(participants, game.blue);
    const redId = matchClubId(participants, game.red);
    if (blueId && redId) {
      return getAnalystOdds(openClashDesk(state), blueId, redId);
    }
  }
  if (
    game.season === state.season &&
    state.teams.some((t) => t.tid === game.blue.tid) &&
    state.teams.some((t) => t.tid === game.red.tid)
  ) {
    return getAnalystOdds(openAnalystDesk(state), game.blue.tid, game.red.tid);
  }
  return undefined;
}

/** How much each analyst favours side a over side b on a common scale. */
function leanBetween<K extends SideKey>(desk: AnalystDesk<K>, i: number, a: K, b: K): number {
  const viewA = desk.views.get(a);
  const viewB = desk.views.get(b);
  const base = (desk.strengths[i].get(a) ?? 50) - (desk.strengths[i].get(b) ?? 50);
  if (!viewA || !viewB) return base;
  const extra = THEMES[ANALYSTS[i].id].matchups.reduce(
    (sum, m) => sum + m.weight * m.edge(viewA, viewB, desk.state),
    0
  );
  const unit = ANALYSTS[i].id === 'numbers' ? NUMBERS_UNIT : desk.unit;
  return base + unit * THEME_WEIGHT * extra;
}

const chanceFor = <K extends SideKey>(desk: AnalystDesk<K>, i: number, a: K, b: K) =>
  estimateWinChance(leanBetween(desk, i, a, b));

/** Each analyst's chance that blue wins, as a whole percentage. */
export function getAnalystOdds<K extends SideKey>(desk: AnalystDesk<K>, blue: K, red: K): number[] {
  return ANALYSTS.map((_, i) =>
    Math.max(2, Math.min(98, Math.round(chanceFor(desk, i, blue, red) * 100)))
  );
}

/**
 * Why an analyst favours one side over another, or over the whole field: their strongest reason, a
 * second if there is one, and what speaks for the other side.
 */
export function explainPick<K extends SideKey>(
  desk: AnalystDesk<K>,
  analyst: Analyst,
  key: K,
  otherKey?: K
): string {
  const v = desk.views.get(key);
  if (!v) return '';
  const i = ANALYSTS.findIndex((a) => a.id === analyst.id);
  const other = otherKey === undefined ? undefined : desk.views.get(otherKey);
  const { traits, matchups } = THEMES[analyst.id];
  const marks = desk.marks[i];
  const rest = [...marks.keys()].filter((k) => k !== key);
  const theirs = (k: number) =>
    otherKey === undefined ? average(rest.map((r) => marks.get(r)![k])) : marks.get(otherKey)![k];

  const reasons: { points: number; text?: string }[] = traits.map((t, k) => {
    const points = t.weight * (marks.get(key)![k] - theirs(k));
    return { points, text: points > 0 ? t.has(v, other) : undefined };
  });
  if (other) {
    for (const m of matchups) {
      const points = m.weight * m.edge(v, other, desk.state) * 2;
      reasons.push({ points, text: points > 0 ? m.has(v, other, desk.state) : undefined });
    }
  }
  const [first, ...more] = reasons
    .filter((r) => r.text && r.points > 0.1)
    .sort((a, b) => b.points - a.points)
    .map((r) => r.text!);
  // A second reason that names the same player would only repeat the first
  const named = v.starters.filter((p) => first?.includes(p.ign));
  const second = more.find((text) => !named.some((p) => text.includes(p.ign)));

  // The best thing to be said for the other side
  let against: string | undefined;
  if (other) {
    const counters = traits
      .map((t, k) => ({ points: t.weight * (theirs(k) - marks.get(key)![k]), say: () => t.has(other, v) }))
      .concat(matchups.map((m) => ({ points: -m.weight * m.edge(v, other, desk.state) * 2, say: () => m.has(other, v, desk.state) })))
      .filter((c) => c.points > 0.4)
      .sort((a, b) => b.points - a.points);
    against = counters.map((c) => c.say()).find(Boolean);
  }

  const gap = Math.round(v.ovr - (other ? other.ovr : average(rest.map((r) => desk.views.get(r)!.ovr))));
  const field = other ? other.abbrev : 'the field';
  const main = first
    ? `${v.abbrev} ${first}${second ? `, and ${second}` : ''}.`
    : analyst.id === 'numbers'
      ? `My numbers give ${v.abbrev} a narrow edge over ${field}.`
      : gap >= 1
        ? `${v.abbrev} has the stronger lineup than ${field}.`
        : `It’s close, but ${v.abbrev} edges it.`;
  return against ? `${main} ${other!.abbrev} ${against}, but I’m not swayed.` : main;
}

/** The combined number shown to the user: the average of the five. */
export function combineOdds(odds: number[]): number {
  return Math.round(average(odds));
}

/** Highest combined chance that still counts as an upset when that team wins. */
export const UPSET_CHANCE = 35;

/** What analysts gave a team before a match, if they called it. */
export function getOddsFor(game: GameRecord, tid: number): number | undefined {
  if (!game.analystOdds) return undefined;
  const blue = combineOdds(game.analystOdds);
  return tid === game.blue.tid ? blue : 100 - blue;
}

export function isUpset(game: GameRecord): boolean {
  const odds = getOddsFor(game, game.winnerTid);
  return odds !== undefined && odds <= UPSET_CHANCE;
}

/** Season forecasts from each analyst's view, in the order of ANALYSTS. */
export function forecastByAnalyst(
  state: LeagueState,
  desk: AnalystDesk,
  trials = 400
): Map<number, TeamForecast>[] {
  return desk.strengths.map((s) => forecastSeason(state, s, trials));
}

export function averageForecasts(forecasts: Map<number, TeamForecast>[]): Map<number, TeamForecast> {
  return new Map(
    [...forecasts[0].keys()].map((tid) => {
      const all = forecasts.map((f) => f.get(tid)!);
      return [
        tid,
        {
          playoffs: average(all.map((f) => f.playoffs)),
          title: average(all.map((f) => f.title)),
          finish: all[0].finish.map((_, i) => average(all.map((f) => f.finish[i]))),
        },
      ];
    })
  );
}

/** Mean regular-season place in a forecast, used to rank teams from first to last. */
const expectedPlace = (f: TeamForecast) => f.finish.reduce((sum, p, i) => sum + p * (i + 1), 0);

/** Every team, best first, with its combined chances. */
export function rankTeams(
  forecast: Map<number, TeamForecast>
): { tid: number; forecast: TeamForecast }[] {
  return [...forecast]
    .map(([tid, f]) => ({ tid, forecast: f }))
    .sort((a, b) => expectedPlace(a.forecast) - expectedPlace(b.forecast));
}

/** Correct match picks per analyst, from matches they gave numbers for. */
export function countRightPicks(games: GameRecord[]): { right: number[]; total: number } {
  const called = games.filter((g) => g.analystOdds);
  const right = ANALYSTS.map(
    (_, i) =>
      called.filter((g) => {
        const blue = g.analystOdds![i];
        return blue === 50 || blue > 50 === (g.winnerTid === g.blue.tid);
      }).length
  );
  return { right, total: called.length };
}

/** A player who hasn't played a regular season yet. In a league's first season, only teenagers. */
function isRookie(state: LeagueState, p: Player): boolean {
  const isFirstSeason = state.teams.every((t) => !t.history.some((h) => h.season < state.season));
  if (p.age > (isFirstSeason ? 19 : 22)) return false;
  return !p.stats.some((s) => !s.playoffs && s.season < state.season);
}

/** A stable number from 0 to 1 for a player, so a hidden rating is blurred the same way each time. */
function blurFor(pid: number): number {
  const x = Math.sin(pid * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

/** Write the preseason page's picks. They are saved, and never change afterwards. */
export function buildSeasonPreview(state: LeagueState): SeasonPreview {
  // Picks for a whole season judge each club's first-choice five, not who sits out the next match
  const desk = openAnalystDesk(state, new Map(state.teams.map((t) => [t.tid, getTeamStarters(state.players, t.tid)])));
  const forecasts = forecastByAnalyst(state, desk);
  const combined = averageForecasts(forecasts);
  const ranked = rankTeams(combined);
  const viewOf = (tid: number) => desk.views.get(tid)!;
  const percent = (chance: number) => Math.round(chance * 100);
  const byTitle = [...ranked].sort((a, b) => b.forecast.title - a.forecast.title);

  // Awards. Good players on good teams win them, and each analyst leans their own way
  const starters = [...desk.views.values()].flatMap((v) =>
    v.starters.map((p, slot) => ({ p, v, adv: v.starterAdv[slot] }))
  );
  const awardScore = ({ p, v }: (typeof starters)[number]) => p.ratings.ovr + v.ovr * 0.5;
  const mvpLean: Record<AnalystId, (x: (typeof starters)[number]) => number> = {
    loyalist: (x) => awardScore(x) + x.v.pedigree * 0.8,
    star: ({ p, adv }) =>
      p.awards.filter((a) => isMvpAward(a.type)).length * 12 +
      p.awards.filter((a) => isFirstTeamAward(a.type)).length * 7 +
      (adv.hasStats ? (adv.impact - 100) * 0.5 : 0) +
      p.ratings.ovr * 0.2,
    historian: (x) => awardScore(x) + Math.min(6, x.p.awards.length) - (isRookie(state, x.p) ? 6 : 0),
    form: (x) =>
      awardScore(x) +
      x.v.form * 8 +
      x.p.awards.filter((a) => a.season === state.season - 1 && TROPHY_AWARDS.test(a.type)).length * 1.5,
    numbers: ({ v, adv }) =>
      (adv.impact - 100) + adv.vorp18 * 4 + adv.ws18 * 3 + v.metaEdge * 2,
  };
  const best = <T>(items: T[], score: (x: T) => number) =>
    items.reduce((top, x) => (score(x) > score(top) ? x : top));

  const analysts = ANALYSTS.map((a, i) => {
    const champion = [...forecasts[i]].sort((x, y) => y[1].title - x[1].title)[0];
    const mvp = best(starters, mvpLean[a.id]).p;
    return {
      id: a.id,
      championTid: champion[0],
      titleChance: percent(champion[1].title),
      reason: explainPick(desk, a, champion[0]),
      mvpPid: mvp.pid,
    };
  });

  const named = (p: Player) => ({ pid: p.pid, ign: p.ign, role: p.role, tid: p.tid, ovr: p.ratings.ovr });
  const votes = (pid: number) => analysts.filter((a) => a.mvpPid === pid).length;
  const mvpFavourites = [...starters]
    .sort((a, b) => votes(b.p.pid) - votes(a.p.pid) || awardScore(b) - awardScore(a))
    .slice(0, 5)
    .map(({ p }) => ({ ...named(p), votes: votes(p.pid) }));
  const allStars = ROLES.flatMap((role) =>
    starters
      .filter(({ p }) => p.role === role)
      .sort((a, b) => awardScore(b) - awardScore(a))
      .slice(0, 2)
      .map(({ p }) => named(p))
  );

  const rookies = state.players
    .filter((p) => p.tid >= -1 && isRookie(state, p))
    .map((p) => {
      const middle = p.ratings.pot + Math.round((blurFor(p.pid) - 0.5) * 8);
      return {
        ...named(p),
        age: p.age,
        low: Math.max(p.ratings.ovr, middle - 6),
        high: Math.min(99, Math.max(p.ratings.ovr + 2, middle + 6)),
      };
    })
    .sort((a, b) => b.low + b.high + b.ovr * 0.6 - (a.low + a.high + a.ovr * 0.6))
    .slice(0, 5);

  // Teams to watch: the biggest jump on last season, or the most young talent
  const lastOvr = new Map(
    (state.historicalSnapshots ?? [])
      .filter((s) => s.season === state.season - 1)
      .map((s) => [s.tid, s.teamOvr])
  );
  const watch = [...desk.views.values()]
    .map((v) => {
      const change = Math.round(v.ovr - (lastOvr.get(v.team!.tid) ?? v.ovr));
      const young = v.starters.filter((p) => p.age <= 21 && p.ratings.pot >= p.ratings.ovr + 8);
      const talent = young.reduce((sum, p) => sum + (p.ratings.pot - p.ratings.ovr) / 10, 0);
      const parts = [
        ...(change >= 1 ? ['The starting five looks clearly stronger than last season'] : []),
        ...(young.length > 0
          ? [`${joinNames(young.sort((a, b) => b.ratings.pot - a.ratings.pot).slice(0, 2))} ${young.length === 1 ? 'is' : 'are'} still improving`]
          : []),
      ];
      return { tid: v.team!.tid, score: change + talent, reason: parts.map((s) => `${s}.`).join(' ') };
    })
    .filter((w) => w.reason && w.tid !== byTitle[0].tid)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(({ tid, reason }) => ({ tid, reason }));

  const horse = byTitle.slice(4)[0];
  const fan = best(
    ANALYSTS.map((a, i) => ({ a, title: forecasts[i].get(horse.tid)!.title })),
    (x) => x.title
  );

  // The user's team: its best and worst position next to the league
  const mine = viewOf(state.userTid);
  const rolePars = ROLES.map((_, slot) =>
    average([...desk.views.values()].map((v) => v.starters[slot]?.ratings.ovr ?? 40))
  );
  const gaps = ROLES.map((role, slot) => {
    const p = mine.starters[slot];
    return { role, p, gap: Math.round((p?.ratings.ovr ?? 40) - rolePars[slot]) };
  });
  const strong = best(gaps, (g) => g.gap);
  const weak = best(gaps, (g) => -g.gap);
  const oldest = mine.starters.length > 0 ? best(mine.starters, (p) => p.age) : undefined;
  const describeGap = (g: (typeof gaps)[number]) => {
    const name = g.p?.ign ?? 'An empty spot';
    if (g.gap >= 6) return `${name} (${g.role}) is one of the standout starters in the league at the role.`;
    if (g.gap > 0) return `${name} (${g.role}) grades well above the league average for the role.`;
    if (g.gap <= -6) return `${name} (${g.role}) looks like a clear weak spot compared to the league average for the role.`;
    return `${name} (${g.role}) trails the league average for the role.`;
  };

  return {
    season: state.season,
    analysts,
    teams: ranked.map((r) => ({
      tid: r.tid,
      title: percent(r.forecast.title),
      playoffs: percent(r.forecast.playoffs),
    })),
    mvpFavourites,
    allStars,
    rookies,
    watch,
    darkHorse: {
      tid: horse.tid,
      chance: percent(horse.forecast.title),
      reason: explainPick(desk, fan.a, horse.tid),
    },
    user: {
      tid: state.userTid,
      rank: ranked.findIndex((r) => r.tid === state.userTid) + 1,
      strength:
        strong.gap > 0
          ? describeGap(strong)
          : mine.bench >= 48
            ? 'The bench is good enough to cover an injury or a slump.'
            : 'Expectations are low, so there is little pressure.',
      worry:
        weak.gap < 0
          ? describeGap(weak)
          : oldest && oldest.age >= 27
            ? `${oldest.ign} is ${oldest.age}, an age where players start to decline.`
            : 'Every rival will be playing its best against you.',
    },
  };
}

/** Make the season's preview if it has none. Call before quests are offered. */
export function addSeasonPreview(state: LeagueState): void {
  if (state.seasonPreviews?.some((p) => p.season === state.season)) return;
  state.seasonPreviews = [...(state.seasonPreviews ?? []), buildSeasonPreview(state)];
}

/** Save how each analyst did, before the season's matches are cleared. */
export function gradeSeasonPreview(state: LeagueState): void {
  const graded = countRightPicks(state.games.filter((g) => g.season === state.season));
  state.seasonPreviews = state.seasonPreviews?.map((p) =>
    p.season === state.season ? { ...p, record: graded } : p
  );
}

/** The score an analyst expects, from the chance their winner takes any one game. */
function losersGames(chance: number, bestOf: number): number {
  const needed = Math.ceil(bestOf / 2);
  if (needed === 2) return chance < 0.63 ? 1 : 0;
  return Math.min(needed - 1, chance < 0.56 ? 2 : chance < 0.72 ? 1 : 0);
}

interface LiveSeries {
  id: string;
  stage: SeriesCall['stage'];
  roundName: string;
  bestOf: number;
  keys: [SideKey, SideKey];
  wins: [number, number];
  winner?: SideKey;
}

/** This season's series whose two sides are known. */
function liveSeries(state: LeagueState): LiveSeries[] {
  const league = (list: PlayoffSeries[], stage: SeriesCall['stage']): LiveSeries[] =>
    list
      .filter((s) => s.highSeedTid >= 0 && s.lowSeedTid >= 0)
      .map((s) => ({
        id: s.id,
        stage,
        roundName: s.roundName,
        bestOf: s.bestOf,
        keys: [s.highSeedTid, s.lowSeedTid],
        wins: [s.highWins, s.lowWins],
        winner: s.winnerTid,
      }));
  const worlds = state.worlds?.season === state.season ? state.worlds : undefined;
  return [
    ...league(state.playoffs, 'playoffs'),
    ...league(state.qualifier?.season === state.season ? state.qualifier.series : [], 'qualifier'),
    ...(worlds?.series ?? [])
      .filter((s) => s.blueId && s.redId)
      .map(
        (s): LiveSeries => ({
          id: s.id,
          stage: 'worlds',
          roundName: s.roundName,
          bestOf: s.bestOf,
          keys: [s.blueId, s.redId],
          wins: [s.blueWins, s.redWins],
          winner: s.winnerId,
        })
      ),
  ];
}

/**
 * Keep the analysts' series picks up to date. Each new series gets a winner and a score from all five
 * before its first game, and finished ones get their result. Safe to call after any change.
 */
export function syncSeriesCalls(state: LeagueState): void {
  const calls = (state.seriesCalls ?? []).filter((c) => c.season === state.season);
  let desk: AnalystDesk | undefined;
  let worldsDesk: AnalystDesk<string> | undefined;

  for (const series of liveSeries(state)) {
    let call = calls.find((c) => c.id === series.id);
    if (!call) {
      // A pick made once games are in would not be a prediction
      if (series.winner !== undefined || series.wins[0] + series.wins[1] > 0) continue;
      const open = (
        series.stage === 'worlds' ? (worldsDesk ??= openWorldsDesk(state)) : (desk ??= openAnalystDesk(state))
      ) as AnalystDesk<SideKey>;
      const [a, b] = series.keys;
      if (!open.views.has(a) || !open.views.has(b)) continue;
      call = {
        season: state.season,
        id: series.id,
        stage: series.stage,
        roundName: series.roundName,
        bestOf: series.bestOf,
        sides: series.keys.map((key) => ({ key, abbrev: open.views.get(key)!.abbrev })),
        picks: ANALYSTS.map((analyst, i) => {
          const chance = chanceFor(open, i, a, b);
          const side = chance >= 0.5 ? 0 : 1;
          return {
            side,
            lost: losersGames(Math.max(chance, 1 - chance), series.bestOf),
            why: explainPick(open, analyst, series.keys[side], series.keys[1 - side]),
          };
        }),
      };
      calls.push(call);
    }
    if (series.winner !== undefined && !call.result) {
      const side = series.winner === series.keys[0] ? 0 : 1;
      call.result = { side, lost: series.wins[1 - side] };
    }
  }
  state.seriesCalls = calls;
}

/** Series winners and exact scores each analyst has had right this season. */
export function countSeriesPicks(state: LeagueState): { right: number; exact: number; total: number }[] {
  const done = (state.seriesCalls ?? []).filter((c) => c.season === state.season && c.result);
  return ANALYSTS.map((_, i) => {
    const right = done.filter((c) => c.picks[i].side === c.result!.side);
    return { right: right.length, exact: right.filter((c) => c.picks[i].lost === c.result!.lost).length, total: done.length };
  });
}
