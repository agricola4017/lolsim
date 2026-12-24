import { DEFAULT_CHAMPIONS } from '../data/champions';
import {
  FIRST_NAMES,
  GAMER_TAGS,
  LAST_NAMES,
  REGION_COUNTRIES,
  TEAM_PRESETS,
} from '../data/names';
import { generateAvatarSpec } from '../components/PlayerAvatar';
import {
  Champion,
  GamePlayerBox,
  GameRecord,
  GodModeSettings,
  LeagueState,
  Player,
  PlayerArchetype,
  PlayerRatings,
  PlayerStatsLine,
  PlayoffSeries,
  RatingKey,
  Region,
  Role,
  ROLES,
  ScheduleGame,
  ScrimFocus,
  Team,
  TimelineEvent,
} from '../types';
import { computeSeasonAwards, detectGameFeats, evaluateHallOfFame } from './awards';
import { simulateGame } from './gameSim';
import { runOffseasonProgression } from './progression';
import {
  ARCHETYPE_BIASES,
  calcContractDemand,
  calcOvr,
  calcPlayerValue,
  calcSkills,
  calcTeamOvr,
  getTeamStarters,
  limitRating,
  RATING_KEYS,
} from './ratings';

export const DEFAULT_GOD_MODE_SETTINGS: GodModeSettings = {
  enabled: false,
  godModeInPast: false,
  salaryCap: 2400, // $2.4M
  capType: 'soft',
  minContract: 50, // $50K
  maxContract: 1200, // $1.2M
  disableFiring: false,
  forceTrades: false,
  noReleasePenalty: false,
  progressionMultiplier: 1.0,
  regressionCushionMultiplier: 1.0,
  breakthroughRate: 1.0,
  spectatorMode: false,
};

const ALL_ARCHETYPES: PlayerArchetype[] = [
  'exciting_newbie',
  'high_iq_vet',
  'late_bloomer',
  'lane_bully',
  'teamfight_carry',
  'mechanical_prodigy',
  'shotcaller',
  'mercenary',
];

const REGIONS_WEIGHTED: Region[] = [
  'NA', 'NA', 'NA', 'NA',
  'EU', 'EU', 'EU',
  'KR', 'KR', 'KR',
  'CN', 'CN',
  'TW', 'VN', 'BR', 'OCE', 'TR', 'LATAM', 'JP',
];

function randItem<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function pickUniqueIgn(used: Set<string>, pid: number): string {
  for (let i = 0; i < 20; i++) {
    const candidate = randItem(GAMER_TAGS);
    if (!used.has(candidate.toLowerCase())) {
      used.add(candidate.toLowerCase());
      return candidate;
    }
  }
  const base = randItem(GAMER_TAGS);
  const tag = `${base}${pid}`;
  used.add(tag.toLowerCase());
  return tag;
}

function chooseArchetypeForAge(age: number): PlayerArchetype {
  if (age <= 19) {
    return randItem([
      'exciting_newbie',
      'exciting_newbie',
      'mechanical_prodigy',
      'lane_bully',
      'late_bloomer',
      'teamfight_carry',
    ]);
  }
  if (age >= 25) {
    return randItem([
      'high_iq_vet',
      'high_iq_vet',
      'shotcaller',
      'mercenary',
      'late_bloomer',
      'teamfight_carry',
    ]);
  }
  return randItem(ALL_ARCHETYPES);
}

export function generatePlayer(params: {
  pid: number;
  season: number;
  role?: Role;
  region?: Region;
  age?: number;
  targetOvr?: number;
  targetPot?: number;
  archetype?: PlayerArchetype;
  tid?: number;
  rosterSlot?: number;
  champions: Champion[];
  settings: GodModeSettings;
  usedIgns?: Set<string>;
  allowUncapped?: boolean;
}): Player {
  const {
    pid,
    season,
    champions,
    settings,
    allowUncapped = false,
  } = params;

  const role = params.role ?? randItem(ROLES);
  const region = params.region ?? randItem(REGIONS_WEIGHTED);
  const age = params.age ?? randInt(17, 27);
  const archetype = params.archetype ?? chooseArchetypeForAge(age);
  const tid = params.tid ?? -1;
  const rosterSlot = params.rosterSlot ?? 5;

  const firstList = FIRST_NAMES[region] ?? FIRST_NAMES.NA;
  const lastList = LAST_NAMES[region] ?? LAST_NAMES.NA;
  const countryList = REGION_COUNTRIES[region] ?? ['United States'];

  const firstName = randItem(firstList);
  const lastName = randItem(lastList);
  const country = randItem(countryList);
  const used = params.usedIgns ?? new Set<string>();
  const ign = pickUniqueIgn(used, pid);

  const baseOvr = params.targetOvr ?? clamp(Math.round(54 + (Math.random() - 0.35) * 26), 36, 86);
  const biases = ARCHETYPE_BIASES[archetype] ?? {};

  const rawAttrs = {} as Record<RatingKey, number>;
  for (const key of RATING_KEYS) {
    const bias = biases[key] ?? 0;
    const jitter = (Math.random() - 0.5) * 18;
    rawAttrs[key] = limitRating(baseOvr + bias + jitter, allowUncapped);
  }

  const ovr = calcOvr(rawAttrs, role);
  let pot = params.targetPot;
  if (pot === undefined) {
    const youthUpside =
      age <= 18
        ? randInt(8, 24)
        : age <= 20
          ? randInt(5, 18)
          : age <= 22
            ? randInt(2, 12)
            : archetype === 'late_bloomer' && age <= 25
              ? randInt(6, 15)
              : randInt(0, 4);
    pot = limitRating(Math.max(ovr, ovr + youthUpside), allowUncapped);
  } else {
    pot = limitRating(Math.max(ovr, pot), allowUncapped);
  }

  const ratings: PlayerRatings = {
    season,
    ...rawAttrs,
    ovr,
    pot,
  };

  // Secondary role (25% chance of flex)
  let secondaryRole: Role | undefined;
  if (Math.random() < 0.28) {
    const flexMap: Record<Role, Role> = {
      TOP: 'MID',
      JGL: 'SUP',
      MID: 'TOP',
      ADC: 'MID',
      SUP: 'JGL',
    };
    secondaryRole = flexMap[role];
  }

  // Champion mastery (favor primary role champions)
  const champMastery: Record<string, number> = {};
  for (const c of champions) {
    const inRole = c.primaryRole === role || c.roles.includes(role);
    if (inRole) {
      champMastery[c.id] = clamp(Math.round(Math.min(95, ovr) + randInt(-14, 16)), 35, 99);
    } else if (secondaryRole && c.roles.includes(secondaryRole)) {
      champMastery[c.id] = clamp(Math.round(Math.min(90, ovr) + randInt(-20, 6)), 30, 92);
    }
  }

  const player: Player = {
    pid,
    firstName,
    lastName,
    ign,
    role,
    secondaryRole,
    age,
    bornYear: season - age,
    region,
    country,
    archetype,
    avatar: generateAvatarSpec(pid * 997 + firstName.charCodeAt(0) * 31),
    tid,
    rosterSlot,
    contract: { amount: settings.minContract, exp: season },
    ratings,
    ratingsHistory: [{ ...ratings }],
    skills: calcSkills(ratings),
    champMastery,
    stats: [],
    awards: [],
    storyline: [
      {
        id: `debut-${season}-${pid}`,
        season,
        day: 0,
        type: 'debut',
        text: `${ign} (${firstName} ${lastName}, ${region}) enters the pro scene at age ${age}.`,
        pids: [pid],
        tids: tid >= 0 ? [tid] : undefined,
      },
    ],
    yearsWithTeam: tid >= 0 ? randInt(0, 2) : 0,
    peakOvr: ovr,
  };

  const demand = calcContractDemand(player, settings.minContract, settings.maxContract);
  player.contract = {
    amount: demand.amount,
    exp: season + demand.years - 1,
  };

  return player;
}

/**
 * Generate double round-robin schedule for all teams (18 games each for 10 teams).
 */
export function generateRegularSeasonSchedule(teams: Team[], season: number): ScheduleGame[] {
  const tids = teams.map((t) => t.tid);
  if (tids.length % 2 !== 0) tids.push(-1);
  const n = tids.length;
  const rounds = n - 1;
  const schedule: ScheduleGame[] = [];
  const arr = [...tids];

  // First half (days 1..9) + Second half with swapped sides (days 10..18)
  for (let half = 0; half < 2; half++) {
    const work = [...arr];
    for (let r = 0; r < rounds; r++) {
      const day = half * rounds + r + 1;
      for (let i = 0; i < n / 2; i++) {
        const a = work[i];
        const b = work[n - 1 - i];
        if (a === -1 || b === -1) continue;
        const flip = (half + r + i) % 2 === 1;
        schedule.push({
          id: `s${season}-d${day}-${i}`,
          day,
          blueTid: flip ? b : a,
          redTid: flip ? a : b,
          playoffs: false,
          played: false,
        });
      }
      // Circle rotation keeping work[0] fixed
      const last = work.pop()!;
      work.splice(1, 0, last);
    }
  }
  return schedule;
}

export function createNewLeague(options?: { name?: string; userTid?: number }): LeagueState {
  const season = 2026;
  const settings: GodModeSettings = { ...DEFAULT_GOD_MODE_SETTINGS };
  const champions = DEFAULT_CHAMPIONS.map((c) => ({ ...c }));
  const userTid = options?.userTid ?? 0;

  const teams: Team[] = TEAM_PRESETS.map((preset, idx) => ({
    tid: idx,
    name: preset.name,
    abbrev: preset.abbrev,
    region: preset.region,
    color: preset.color,
    secondaryColor: preset.secondaryColor,
    cash: 1500,
    hype: preset.hype,
    scrimFocus: 'balanced',
    mentorPairs: [],
    focusPids: [],
    wins: 0,
    losses: 0,
    history: [],
  }));

  const players: Player[] = [];
  const usedIgns = new Set<string>();
  let nextPid = 1;

  // Give the user's team an intentionally "average with intriguing pieces" tier (~60 OVR)
  // while other teams vary from rebuilding (54) to title contenders (72)
  const teamTargetOvrs = teams.map((_, idx) => {
    if (idx === userTid) return 61;
    const spread = [72, 69, 67, 65, 63, 60, 58, 56, 54, 53];
    return spread[idx % spread.length];
  });

  for (const team of teams) {
    const baseTeamOvr = teamTargetOvrs[team.tid];
    // 5 starters (one per role)
    ROLES.forEach((role, slot) => {
      const age = slot === 4 ? randInt(19, 27) : randInt(18, 26);
      const ovrJitter = randInt(-6, 8);
      const p = generatePlayer({
        pid: nextPid++,
        season,
        role,
        age,
        targetOvr: clamp(baseTeamOvr + ovrJitter, 46, 84),
        tid: team.tid,
        rosterSlot: slot,
        champions,
        settings,
        usedIgns,
      });
      players.push(p);
    });

    // 2 bench players (young prospect + veteran/flex backup)
    for (let b = 0; b < 2; b++) {
      const isProspect = b === 0;
      const p = generatePlayer({
        pid: nextPid++,
        season,
        role: randItem(ROLES),
        age: isProspect ? randInt(17, 19) : randInt(22, 27),
        targetOvr: isProspect ? randInt(46, 56) : randInt(52, 61),
        targetPot: isProspect ? randInt(68, 86) : undefined,
        archetype: isProspect ? randItem(['exciting_newbie', 'mechanical_prodigy', 'late_bloomer']) : undefined,
        tid: team.tid,
        rosterSlot: 5 + b,
        champions,
        settings,
        usedIgns,
      });
      players.push(p);
    }
  }

  // Generate 35 Free Agents (mix of exciting rookies, late bloomers, high-IQ vets & mercenaries)
  for (let i = 0; i < 35; i++) {
    const role = ROLES[i % 5];
    const roll = Math.random();
    const isMercenary = roll < 0.2;
    const isRookie = roll >= 0.2 && roll < 0.6;
    const p = generatePlayer({
      pid: nextPid++,
      season,
      role,
      age: isRookie ? randInt(17, 19) : isMercenary ? randInt(23, 28) : randInt(20, 27),
      targetOvr: isMercenary ? randInt(62, 73) : isRookie ? randInt(45, 58) : randInt(50, 65),
      targetPot: isRookie ? randInt(66, 88) : undefined,
      archetype: isMercenary
        ? 'mercenary'
        : isRookie
          ? randItem(['exciting_newbie', 'mechanical_prodigy', 'late_bloomer'])
          : undefined,
      tid: -1,
      rosterSlot: 5,
      champions,
      settings,
      usedIgns,
    });
    players.push(p);
  }

  const schedule = generateRegularSeasonSchedule(teams, season);

  return {
    version: 1,
    name: options?.name ?? 'Premier Rift League',
    season,
    day: 0,
    phase: 'REGULAR_SEASON',
    userTid,
    teams,
    players,
    champions,
    schedule,
    games: [],
    playoffs: [],
    awards: [],
    events: [
      {
        id: `init-${season}`,
        season,
        day: 0,
        type: 'league',
        text: `Welcome to Season ${season} of the Premier Rift League! Lead ${teams[userTid].name} from mid-table hopefuls to a championship dynasty.`,
        tids: [userTid],
      },
    ],
    nextPid,
    nextGid: 1,
    settings,
    lastProgressionReport: [],
    progressionHistory: {},
  };
}

export function getTeamPayroll(state: LeagueState, tid: number): number {
  return state.players
    .filter((p) => p.tid === tid)
    .reduce((sum, p) => sum + p.contract.amount, 0);
}

export function getStandings(state: LeagueState): (Team & {
  winPct: number;
  teamOvr: number;
  payroll: number;
  streak: string;
})[] {
  return [...state.teams]
    .map((t) => {
      const gp = t.wins + t.losses;
      const winPct = gp > 0 ? t.wins / gp : 0;
      const teamGames = state.games
        .filter((g) => g.season === state.season && !g.playoffs && (g.blue.tid === t.tid || g.red.tid === t.tid))
        .slice(-6);
      let streakLen = 0;
      let streakType: 'W' | 'L' | '' = '';
      for (let i = teamGames.length - 1; i >= 0; i--) {
        const won = teamGames[i].winnerTid === t.tid;
        const ch = won ? 'W' : 'L';
        if (!streakType) {
          streakType = ch;
          streakLen = 1;
        } else if (streakType === ch) {
          streakLen++;
        } else {
          break;
        }
      }
      return {
        ...t,
        winPct,
        teamOvr: calcTeamOvr(state.players, t.tid),
        payroll: getTeamPayroll(state, t.tid),
        streak: streakType ? `${streakType}${streakLen}` : '-',
      };
    })
    .sort((a, b) => {
      if (b.wins !== a.wins) return b.wins - a.wins;
      if (a.losses !== b.losses) return a.losses - b.losses;
      return b.teamOvr - a.teamOvr;
    });
}

function recordGameStatsIntoState(state: LeagueState, game: GameRecord): void {
  const playerMap = new Map(state.players.map((p) => [p.pid, p]));

  const applyTeamBox = (box: GameRecord['blue'], won: boolean) => {
    for (const pb of box.players) {
      const player = playerMap.get(pb.pid);
      if (!player) continue;
      let line = player.stats.find(
        (s) => s.season === game.season && s.tid === box.tid && s.playoffs === game.playoffs
      );
      if (!line) {
        line = createEmptyStatsLine(game.season, box.tid, game.playoffs);
        player.stats.push(line);
      }
      accumulateBox(line, pb, game.durationMin, won, box);
    }
  };

  applyTeamBox(game.blue, game.blue.won);
  applyTeamBox(game.red, game.red.won);

  if (!game.playoffs) {
    const winTeam = state.teams.find((t) => t.tid === game.winnerTid);
    const loseTid = game.blue.tid === game.winnerTid ? game.red.tid : game.blue.tid;
    const loseTeam = state.teams.find((t) => t.tid === loseTid);
    if (winTeam) winTeam.wins += 1;
    if (loseTeam) loseTeam.losses += 1;
  }

  // Detect memorable feats for storylines
  const feats = detectGameFeats(game, state);
  for (const feat of feats) {
    state.events.push(feat);
    if (feat.pids) {
      for (const pid of feat.pids) {
        const pl = playerMap.get(pid);
        if (pl) pl.storyline.push(feat);
      }
    }
  }
}

function createEmptyStatsLine(season: number, tid: number, playoffs: boolean): PlayerStatsLine {
  return {
    season,
    tid,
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
  };
}

function accumulateBox(
  line: PlayerStatsLine,
  pb: GamePlayerBox,
  durationMin: number,
  won: boolean,
  teamBox: GameRecord['blue']
): void {
  line.gp += 1;
  if (won) line.wins += 1;
  else line.losses += 1;
  line.minutes += durationMin;
  line.kills += pb.kills;
  line.deaths += pb.deaths;
  line.assists += pb.assists;
  line.cs += pb.cs;
  line.csAt15 += pb.csAt15;
  line.csDiff15 += pb.csDiff15;
  line.gold += pb.gold;
  line.goldDiff15 += pb.goldDiff15;
  line.damage += pb.damage;
  line.damageShareSum += pb.damageShare;
  line.kpSum += pb.kp;
  line.visionScore += pb.visionScore;
  line.wardsPlaced += pb.wardsPlaced;
  line.wardsCleared += pb.wardsCleared;
  if (pb.firstBlood) line.firstBloods += 1;
  line.soloKills += pb.soloKills;
  line.towers += teamBox.towers / 5;
  line.dragons += teamBox.dragons / 5;
  line.heralds += teamBox.heralds / 5;
  line.barons += teamBox.barons / 5;
  line.mvpScoreSum += pb.mvpScore;
  line.champsPlayed[pb.champName] = (line.champsPlayed[pb.champName] ?? 0) + 1;
}

/**
 * Ensure a team always has 5 playable starters (auto-fills from FA if somehow short).
 */
function ensureTeamStarters(state: LeagueState, tid: number): Player[] {
  let starters = getTeamStarters(state.players, tid);
  while (starters.length < 5) {
    const neededRole = ROLES[starters.length];
    const fa = state.players
      .filter((p) => p.tid === -1)
      .sort((a, b) => (a.role === neededRole ? 10 : 0) + a.ratings.ovr - ((b.role === neededRole ? 10 : 0) + b.ratings.ovr))
      .pop();
    if (fa) {
      fa.tid = tid;
      fa.rosterSlot = starters.length;
      fa.contract = { amount: state.settings.minContract, exp: state.season };
    } else {
      const emerg = generatePlayer({
        pid: state.nextPid++,
        season: state.season,
        role: neededRole,
        age: 19,
        targetOvr: 48,
        tid,
        rosterSlot: starters.length,
        champions: state.champions,
        settings: state.settings,
      });
      state.players.push(emerg);
    }
    starters = getTeamStarters(state.players, tid);
  }
  return starters;
}

function buildPlayoffBracket(state: LeagueState): PlayoffSeries[] {
  const standings = getStandings(state);
  const s = standings.slice(0, 6);
  // Classic 6-team LCS-style bracket:
  // QF1: #3 vs #6 -> winner plays #2 in SF2
  // QF2: #4 vs #5 -> winner plays #1 in SF1
  // Finals: SF1 winner vs SF2 winner
  return [
    {
      id: `po-${state.season}-qf1`,
      round: 0,
      roundName: 'Quarterfinals',
      bestOf: 5,
      highSeedTid: s[2].tid,
      lowSeedTid: s[5].tid,
      highSeed: 3,
      lowSeed: 6,
      highWins: 0,
      lowWins: 0,
      gids: [],
      nextSeriesId: `po-${state.season}-sf2`,
      nextSlot: 'low',
    },
    {
      id: `po-${state.season}-qf2`,
      round: 0,
      roundName: 'Quarterfinals',
      bestOf: 5,
      highSeedTid: s[3].tid,
      lowSeedTid: s[4].tid,
      highSeed: 4,
      lowSeed: 5,
      highWins: 0,
      lowWins: 0,
      gids: [],
      nextSeriesId: `po-${state.season}-sf1`,
      nextSlot: 'low',
    },
    {
      id: `po-${state.season}-sf1`,
      round: 1,
      roundName: 'Semifinals',
      bestOf: 5,
      highSeedTid: s[0].tid,
      lowSeedTid: -1,
      highSeed: 1,
      lowSeed: 4,
      highWins: 0,
      lowWins: 0,
      gids: [],
      nextSeriesId: `po-${state.season}-fin`,
      nextSlot: 'high',
    },
    {
      id: `po-${state.season}-sf2`,
      round: 1,
      roundName: 'Semifinals',
      bestOf: 5,
      highSeedTid: s[1].tid,
      lowSeedTid: -1,
      highSeed: 2,
      lowSeed: 3,
      highWins: 0,
      lowWins: 0,
      gids: [],
      nextSeriesId: `po-${state.season}-fin`,
      nextSlot: 'low',
    },
    {
      id: `po-${state.season}-fin`,
      round: 2,
      roundName: 'Finals',
      bestOf: 5,
      highSeedTid: -1,
      lowSeedTid: -1,
      highSeed: 1,
      lowSeed: 2,
      highWins: 0,
      lowWins: 0,
      gids: [],
    },
  ];
}

function finalizeSeriesIfDone(state: LeagueState, series: PlayoffSeries): void {
  const needed = Math.ceil(series.bestOf / 2);
  if (series.highWins < needed && series.lowWins < needed) return;
  if (series.winnerTid !== undefined) return;

  const winnerTid = series.highWins >= needed ? series.highSeedTid : series.lowSeedTid;
  const loserTid = winnerTid === series.highSeedTid ? series.lowSeedTid : series.highSeedTid;
  series.winnerTid = winnerTid;

  // Compute Series MVP on winning team
  const seriesGames = state.games.filter((g) => series.gids.includes(g.gid));
  const scores = new Map<number, number>();
  for (const g of seriesGames) {
    const box = g.blue.tid === winnerTid ? g.blue : g.red;
    for (const pb of box.players) {
      scores.set(pb.pid, (scores.get(pb.pid) ?? 0) + pb.mvpScore);
    }
  }
  let bestPid: number | undefined;
  let bestScore = -1;
  for (const [pid, sc] of scores.entries()) {
    if (sc > bestScore) {
      bestScore = sc;
      bestPid = pid;
    }
  }
  series.mvpPid = bestPid;

  const winTeam = state.teams.find((t) => t.tid === winnerTid)!;
  const loseTeam = state.teams.find((t) => t.tid === loserTid)!;
  const mvp = state.players.find((p) => p.pid === bestPid);

  const scoreStr = `${Math.max(series.highWins, series.lowWins)}-${Math.min(series.highWins, series.lowWins)}`;
  const ev: TimelineEvent = {
    id: `po-done-${series.id}`,
    season: state.season,
    day: state.day,
    type: series.round === 2 ? 'championship' : 'playoffs',
    text:
      series.round === 2
        ? `CHAMPIONS! ${winTeam.name} defeats ${loseTeam.name} (${scoreStr}) to win the Season ${state.season} Championship!${mvp ? ` Finals MVP: ${mvp.ign}.` : ''}`
        : `${winTeam.name} eliminates ${loseTeam.name} (${scoreStr}) in the ${series.roundName}!${mvp ? ` Series MVP: ${mvp.ign}.` : ''}`,
    pids: mvp ? [mvp.pid] : undefined,
    tids: [winnerTid, loserTid],
  };
  state.events.push(ev);

  if (series.round === 2) {
    // Record championship on winning roster storylines
    for (const p of state.players.filter((pl) => pl.tid === winnerTid)) {
      p.storyline.push({
        id: `champ-${state.season}-${p.pid}`,
        season: state.season,
        day: state.day,
        type: 'championship',
        text: `Won the Season ${state.season} Championship with ${winTeam.name}!`,
        pids: [p.pid],
        tids: [winnerTid],
      });
    }
  }

  // Advance winner to next round series
  if (series.nextSeriesId) {
    const next = state.playoffs.find((s) => s.id === series.nextSeriesId);
    if (next) {
      const winnerSeed = winnerTid === series.highSeedTid ? series.highSeed : series.lowSeed;
      if (series.nextSlot === 'high') {
        next.highSeedTid = winnerTid;
        next.highSeed = winnerSeed;
      } else {
        next.lowSeedTid = winnerTid;
        next.lowSeed = winnerSeed;
      }
    }
  }
}

function cloneState(state: LeagueState): LeagueState {
  return structuredClone(state);
}

/**
 * Play a single game in a specific playoff series (supports spectator mode & post-elimination watching!).
 */
export function simPlayoffGame(
  state: LeagueState,
  seriesId: string
): { nextState: LeagueState; game?: GameRecord } {
  const next = cloneState(state);
  const series = next.playoffs.find((s) => s.id === seriesId);
  if (!series || series.winnerTid !== undefined || series.highSeedTid < 0 || series.lowSeedTid < 0) {
    return { nextState: state };
  }

  const gameNum = series.highWins + series.lowWins + 1;
  const highIsBlue = gameNum % 2 === 1;
  const blueTid = highIsBlue ? series.highSeedTid : series.lowSeedTid;
  const redTid = highIsBlue ? series.lowSeedTid : series.highSeedTid;

  const blueTeam = next.teams.find((t) => t.tid === blueTid)!;
  const redTeam = next.teams.find((t) => t.tid === redTid)!;
  const blueStarters = ensureTeamStarters(next, blueTid);
  const redStarters = ensureTeamStarters(next, redTid);

  next.day += 1;
  const game = simulateGame({
    gid: next.nextGid++,
    season: next.season,
    day: next.day,
    blueTeam,
    redTeam,
    blueStarters,
    redStarters,
    champions: next.champions,
    playoffs: true,
    seriesId: series.id,
    roundName: series.roundName,
    gameNumber: gameNum,
  });

  next.games.push(game);
  recordGameStatsIntoState(next, game);
  series.gids.push(game.gid);

  if (game.winnerTid === series.highSeedTid) series.highWins += 1;
  else series.lowWins += 1;

  finalizeSeriesIfDone(next, series);

  // If Finals finished, transition to Re-signing and compute official season awards!
  const finals = next.playoffs.find((s) => s.round === 2);
  if (finals && finals.winnerTid !== undefined) {
    concludePlayoffsAndAwards(next, finals);
  }

  return { nextState: next, game };
}

function concludePlayoffsAndAwards(state: LeagueState, finals: PlayoffSeries): void {
  const championTid = finals.winnerTid!;
  const runnerUpTid =
    championTid === finals.highSeedTid ? finals.lowSeedTid : finals.highSeedTid;

  // Compute and persist official Season Awards
  const seasonAwards = computeSeasonAwards(state, championTid, runnerUpTid);
  state.awards.push(seasonAwards);

  const playerMap = new Map(state.players.map((p) => [p.pid, p]));
  const addAward = (pid: number | undefined, label: string, tid?: number) => {
    if (!pid) return;
    const p = playerMap.get(pid);
    if (!p) return;
    p.awards.push({ season: state.season, type: label, tid });
    p.storyline.push({
      id: `awd-${state.season}-${pid}-${label.replace(/\s+/g, '')}`,
      season: state.season,
      day: state.day,
      type: 'award',
      text: `Named Season ${state.season} ${label}!`,
      pids: [pid],
      tids: tid !== undefined ? [tid] : undefined,
    });
  };

  addAward(seasonAwards.mvp?.pid, 'Regular Season MVP', seasonAwards.mvp?.tid);
  addAward(seasonAwards.finalsMvp?.pid, 'Finals MVP', seasonAwards.finalsMvp?.tid);
  for (const sm of seasonAwards.semifinalsMvps) {
    addAward(sm.pid, 'Semifinals MVP', sm.tid);
  }
  addAward(seasonAwards.roy?.pid, 'Rookie of the Year', seasonAwards.roy?.tid);
  addAward(seasonAwards.mip?.pid, 'Most Improved Player', seasonAwards.mip?.tid);
  for (const r of seasonAwards.allLeagueFirst) addAward(r.pid, '1st Team All-League', r.tid);
  for (const r of seasonAwards.allLeagueSecond) addAward(r.pid, '2nd Team All-League', r.tid);
  for (const r of seasonAwards.allLeagueThird) addAward(r.pid, '3rd Team All-League', r.tid);
  for (const r of [...seasonAwards.allStarBlue, ...seasonAwards.allStarRed]) {
    const p = playerMap.get(r.pid);
    if (p) p.awards.push({ season: state.season, type: 'All-Star', tid: r.tid });
  }
  for (const p of state.players.filter((pl) => pl.tid === championTid)) {
    p.awards.push({ season: state.season, type: 'Champion', tid: championTid });
  }

  // Record Team Season History
  const standings = getStandings(state);
  for (const t of state.teams) {
    let playoffResult = 'Missed Playoffs';
    if (t.tid === championTid) playoffResult = 'Champion';
    else if (t.tid === runnerUpTid) playoffResult = 'Finals';
    else if (state.playoffs.some((s) => s.round === 1 && (s.highSeedTid === t.tid || s.lowSeedTid === t.tid))) {
      playoffResult = 'Semifinals';
    } else if (state.playoffs.some((s) => s.round === 0 && (s.highSeedTid === t.tid || s.lowSeedTid === t.tid))) {
      playoffResult = 'Quarterfinals';
    }

    const stRow = standings.find((x) => x.tid === t.tid);
    t.history.push({
      season: state.season,
      wins: t.wins,
      losses: t.losses,
      playoffResult,
      teamOvr: stRow?.teamOvr ?? calcTeamOvr(state.players, t.tid),
      payroll: getTeamPayroll(state, t.tid),
      rosterPids: state.players.filter((p) => p.tid === t.tid).map((p) => p.pid),
    });
  }

  state.phase = 'RESIGNING';
}

/**
 * Simulate 1 match day (Regular Season or 1 game in every active Playoff series).
 */
export function simNextDay(state: LeagueState): LeagueState {
  if (state.phase === 'PRESEASON') {
    return advancePhase(state);
  }

  if (state.phase === 'REGULAR_SEASON') {
    const next = cloneState(state);
    const nextUnplayed = next.schedule.find((g) => !g.played);
    if (!nextUnplayed) {
      next.playoffs = buildPlayoffBracket(next);
      next.phase = 'PLAYOFFS';
      next.events.push({
        id: `po-start-${next.season}`,
        season: next.season,
        day: next.day,
        type: 'playoffs',
        text: `Season ${next.season} Playoffs have begun! Top 6 teams battle in Best-of-5 series.`,
      });
      return next;
    }

    const targetDay = nextUnplayed.day;
    next.day = targetDay;
    const todaysGames = next.schedule.filter((g) => g.day === targetDay && !g.played);

    for (const sg of todaysGames) {
      const blueTeam = next.teams.find((t) => t.tid === sg.blueTid)!;
      const redTeam = next.teams.find((t) => t.tid === sg.redTid)!;
      const blueStarters = ensureTeamStarters(next, sg.blueTid);
      const redStarters = ensureTeamStarters(next, sg.redTid);

      const game = simulateGame({
        gid: next.nextGid++,
        season: next.season,
        day: targetDay,
        blueTeam,
        redTeam,
        blueStarters,
        redStarters,
        champions: next.champions,
        playoffs: false,
      });

      sg.played = true;
      sg.gid = game.gid;
      next.games.push(game);
      recordGameStatsIntoState(next, game);
    }

    // Auto-transition to playoffs once regular season schedule finishes
    if (next.schedule.every((g) => g.played)) {
      next.playoffs = buildPlayoffBracket(next);
      next.phase = 'PLAYOFFS';
      next.events.push({
        id: `po-start-${next.season}`,
        season: next.season,
        day: next.day,
        type: 'playoffs',
        text: `Regular season complete! Season ${next.season} Playoffs bracket is set.`,
      });
    }

    return next;
  }

  if (state.phase === 'PLAYOFFS') {
    let cur = state;
    const activeSeries = cur.playoffs.filter(
      (s) => s.winnerTid === undefined && s.highSeedTid >= 0 && s.lowSeedTid >= 0
    );
    if (activeSeries.length === 0) {
      return advancePhase(cur);
    }
    for (const ser of activeSeries) {
      const res = simPlayoffGame(cur, ser.id);
      cur = res.nextState;
      if (cur.phase !== 'PLAYOFFS') break;
    }
    return cur;
  }

  return advancePhase(state);
}

export function simDays(state: LeagueState, count: number): LeagueState {
  let cur = state;
  const startPhase = state.phase;
  for (let i = 0; i < count; i++) {
    cur = simNextDay(cur);
    if (cur.phase !== startPhase) break;
  }
  return cur;
}

export function simToPhaseEnd(state: LeagueState): LeagueState {
  let cur = state;
  const startPhase = state.phase;
  let guard = 0;
  while (cur.phase === startPhase && guard < 40) {
    cur = simNextDay(cur);
    guard++;
  }
  return cur;
}

function runAiOffseasonSignings(state: LeagueState): void {
  const skipUser = !state.settings.spectatorMode;

  for (const team of state.teams) {
    if (skipUser && team.tid === state.userTid) continue;

    // Ensure at least 5 starters covering each role + 1 bench
    for (let slot = 0; slot < 5; slot++) {
      const role = ROLES[slot];
      const existing = state.players.find((p) => p.tid === team.tid && p.role === role);
      if (existing) continue;

      const candidates = state.players
        .filter((p) => p.tid === -1)
        .sort((a, b) => {
          const scoreA = calcPlayerValue(a) + (a.role === role ? 18 : 0);
          const scoreB = calcPlayerValue(b) + (b.role === role ? 18 : 0);
          return scoreB - scoreA;
        });

      const pick = candidates[0];
      if (!pick) continue;
      const demand = calcContractDemand(pick, state.settings.minContract, state.settings.maxContract);
      pick.tid = team.tid;
      pick.rosterSlot = slot;
      pick.yearsWithTeam = 0;
      pick.contract = {
        amount: demand.amount,
        exp: state.season + demand.years - 1,
      };
      pick.storyline.push({
        id: `sign-${state.season}-${pick.pid}-${team.tid}`,
        season: state.season,
        day: state.day,
        type: 'signing',
        text: `Signed a ${demand.years}yr / $${demand.amount}K deal with ${team.name}.`,
        pids: [pick.pid],
        tids: [team.tid],
      });
    }

    // Re-order slots cleanly by role
    const roster = state.players.filter((p) => p.tid === team.tid);
    const assigned = new Set<number>();
    ROLES.forEach((role, slot) => {
      const best = roster
        .filter((p) => !assigned.has(p.pid))
        .sort((a, b) => {
          const sa = a.ratings.ovr * (a.role === role ? 1 : 0.72);
          const sb = b.ratings.ovr * (b.role === role ? 1 : 0.72);
          return sb - sa;
        })[0];
      if (best) {
        best.rosterSlot = slot;
        assigned.add(best.pid);
      }
    });
    let benchIdx = 5;
    for (const p of roster) {
      if (!assigned.has(p.pid)) p.rosterSlot = benchIdx++;
    }
  }
}

/**
 * Advance cleanly through offseason phases -> next season!
 */
export function advancePhase(state: LeagueState): LeagueState {
  const next = cloneState(state);

  if (next.phase === 'PRESEASON') {
    // Make sure user and AI teams have valid 5-man rosters
    runAiOffseasonSignings(next);
    for (const t of next.teams) {
      ensureTeamStarters(next, t.tid);
    }
    next.phase = 'REGULAR_SEASON';
    return next;
  }

  if (next.phase === 'REGULAR_SEASON') {
    return simToPhaseEnd(next);
  }

  if (next.phase === 'PLAYOFFS') {
    return simToPhaseEnd(next);
  }

  if (next.phase === 'RESIGNING') {
    // AI teams auto-re-sign key expiring players; remaining expiring contracts become Free Agents
    const skipUser = !next.settings.spectatorMode;
    for (const p of next.players) {
      if (p.tid < 0) continue;
      if (p.contract.exp > next.season) continue;

      if (skipUser && p.tid === next.userTid) {
        // Un-resigned user players hit Free Agency
        p.tid = -1;
        p.rosterSlot = 5;
        p.yearsWithTeam = 0;
        continue;
      }

      // AI keeps solid starters (OVR >= 58 or high POT youth)
      const keep = p.ratings.ovr >= 58 || (p.age <= 21 && p.ratings.pot >= 70);
      if (keep) {
        const demand = calcContractDemand(p, next.settings.minContract, next.settings.maxContract);
        p.contract = {
          amount: demand.amount,
          exp: next.season + demand.years,
        };
      } else {
        p.tid = -1;
        p.rosterSlot = 5;
        p.yearsWithTeam = 0;
      }
    }

    // Inject fresh rookie class into Free Agency (18 new 17-20yo prospects)
    const usedIgns = new Set(next.players.map((p) => p.ign.toLowerCase()));
    for (let i = 0; i < 18; i++) {
      const p = generatePlayer({
        pid: next.nextPid++,
        season: next.season + 1,
        role: ROLES[i % 5],
        age: randInt(17, 20),
        targetOvr: randInt(46, 62),
        targetPot: randInt(64, 90),
        archetype: randItem(['exciting_newbie', 'mechanical_prodigy', 'late_bloomer', 'lane_bully', 'teamfight_carry']),
        tid: -1,
        rosterSlot: 5,
        champions: next.champions,
        settings: next.settings,
        usedIgns,
      });
      next.players.push(p);
    }

    next.phase = 'FREE_AGENCY';
    return next;
  }

  if (next.phase === 'FREE_AGENCY') {
    // AI completes rosters
    runAiOffseasonSignings(next);

    // Run interactive offseason progression (Scrims, Mentors, Playing Time, Breakthroughs, Regression Cushion)
    const { report, events } = runOffseasonProgression(next);
    next.lastProgressionReport = report;
    next.progressionHistory = {
      ...(next.progressionHistory ?? {}),
      [next.season + 1]: report,
    };
    next.events.push(...events);

    // Process Retirements & Hall of Fame
    for (const p of next.players) {
      if (p.tid === -2 || p.locked) continue;
      const retireProb =
        p.age >= 33
          ? 0.75
          : p.age >= 30
            ? 0.35
            : p.age >= 28 && p.ratings.ovr < 56
              ? 0.45
              : p.tid === -1 && p.age >= 25 && p.ratings.ovr < 50
                ? 0.65
                : 0;

      if (retireProb > 0 && Math.random() < retireProb) {
        const prevTid = p.tid;
        p.tid = -2;
        p.retiredYear = next.season;
        const hofEval = evaluateHallOfFame(p);
        p.hof = hofEval.eligible;
        const ev: TimelineEvent = {
          id: `ret-${next.season}-${p.pid}`,
          season: next.season + 1,
          day: 0,
          type: 'retirement',
          text: `${p.ign} retired at age ${p.age} (Peak ${p.peakOvr} OVR)${p.hof ? ' — Inducted into the Hall of Fame!' : '.'}`,
          pids: [p.pid],
          tids: prevTid >= 0 ? [prevTid] : undefined,
        };
        p.storyline.push(ev);
        if (p.hof || p.peakOvr >= 72 || prevTid === next.userTid) {
          next.events.push(ev);
        }
      }
    }

    // Clean invalid mentor pairs & focus prospects
    const activeMap = new Map(next.players.map((p) => [p.pid, p]));
    for (const t of next.teams) {
      t.mentorPairs = t.mentorPairs.filter((pair) => {
        const m = activeMap.get(pair.mentorPid);
        const y = activeMap.get(pair.menteePid);
        return m && y && m.tid === t.tid && y.tid === t.tid;
      });
      t.focusPids = (t.focusPids ?? []).filter((pid) => {
        const pl = activeMap.get(pid);
        return pl && pl.tid === t.tid;
      });
    }

    // Advance to next season!
    next.season += 1;
    next.day = 0;
    for (const t of next.teams) {
      t.wins = 0;
      t.losses = 0;
    }
    next.playoffs = [];
    next.schedule = generateRegularSeasonSchedule(next.teams, next.season);
    next.phase = 'PRESEASON';
    next.events.push({
      id: `newseason-${next.season}`,
      season: next.season,
      day: 0,
      type: 'league',
      text: `Season ${next.season} Preseason has arrived! Review offseason progression, set mentors & scrim focus, then tip off the regular season.`,
    });
    return next;
  }

  return next;
}

export function swapRosterSlots(
  state: LeagueState,
  tid: number,
  pidA: number,
  pidB: number
): LeagueState {
  const next = cloneState(state);
  const a = next.players.find((p) => p.pid === pidA && p.tid === tid);
  const b = next.players.find((p) => p.pid === pidB && p.tid === tid);
  if (!a || !b) return state;
  const tmp = a.rosterSlot;
  a.rosterSlot = b.rosterSlot;
  b.rosterSlot = tmp;
  return next;
}

export function setTeamScrimFocus(
  state: LeagueState,
  tid: number,
  focus: ScrimFocus
): LeagueState {
  const next = cloneState(state);
  const t = next.teams.find((x) => x.tid === tid);
  if (!t) return state;
  t.scrimFocus = focus;
  return next;
}

export function setMentorPair(
  state: LeagueState,
  tid: number,
  mentorPid: number,
  menteePid: number
): LeagueState {
  if (mentorPid === menteePid) return state;
  const next = cloneState(state);
  const team = next.teams.find((t) => t.tid === tid);
  const mentor = next.players.find((p) => p.pid === mentorPid && p.tid === tid);
  const mentee = next.players.find((p) => p.pid === menteePid && p.tid === tid);
  if (!team || !mentor || !mentee) return state;

  // Replace existing pairing for this mentee or mentor
  team.mentorPairs = team.mentorPairs.filter(
    (pair) => pair.menteePid !== menteePid && pair.mentorPid !== mentorPid
  );
  team.mentorPairs.push({ mentorPid, menteePid });

  const ev: TimelineEvent = {
    id: `mnt-${next.season}-${mentorPid}-${menteePid}`,
    season: next.season,
    day: next.day,
    type: 'mentor',
    text: `${mentor.ign} began mentoring ${mentee.ign} on ${team.name}.`,
    pids: [mentorPid, menteePid],
    tids: [tid],
  };
  mentee.storyline.push(ev);
  return next;
}

export function removeMentorPair(
  state: LeagueState,
  tid: number,
  menteePid: number
): LeagueState {
  const next = cloneState(state);
  const team = next.teams.find((t) => t.tid === tid);
  if (!team) return state;
  team.mentorPairs = team.mentorPairs.filter((pair) => pair.menteePid !== menteePid);
  return next;
}

/**
 * Toggle a Focus Prospect (up to 2 per team) for extra scrim reps & breakout odds.
 */
export function toggleFocusProspect(
  state: LeagueState,
  tid: number,
  pid: number
): LeagueState {
  const next = cloneState(state);
  const team = next.teams.find((t) => t.tid === tid);
  const player = next.players.find((p) => p.pid === pid && p.tid === tid);
  if (!team || !player) return state;

  const current = team.focusPids ?? [];
  if (current.includes(pid)) {
    team.focusPids = current.filter((id) => id !== pid);
  } else {
    // Keep at most 2 focus prospects (oldest drops if adding a 3rd)
    team.focusPids = [...current, pid].slice(-2);
  }
  return next;
}

export function signFreeAgent(
  state: LeagueState,
  tid: number,
  pid: number,
  customAmount?: number,
  customYears?: number
): { ok: boolean; error?: string; state: LeagueState } {
  const next = cloneState(state);
  const player = next.players.find((p) => p.pid === pid);
  const team = next.teams.find((t) => t.tid === tid);
  if (!player || !team) return { ok: false, error: 'Invalid player or team.', state };
  if (player.tid !== -1 && !(next.phase === 'RESIGNING' && player.tid === tid)) {
    return { ok: false, error: 'Player is not available to sign.', state };
  }

  const demand = calcContractDemand(player, next.settings.minContract, next.settings.maxContract);
  const amount = customAmount ?? demand.amount;
  const years = customYears ?? demand.years;

  const payroll = getTeamPayroll(next, tid) - (player.tid === tid ? player.contract.amount : 0);
  if (next.settings.capType === 'hard' && payroll + amount > next.settings.salaryCap) {
    return {
      ok: false,
      error: `Exceeds Hard Salary Cap ($${next.settings.salaryCap}K). Current payroll: $${payroll}K.`,
      state,
    };
  }

  const rosterCount = next.players.filter((p) => p.tid === tid).length;
  const isResign = player.tid === tid;
  player.tid = tid;
  if (!isResign) {
    player.rosterSlot = rosterCount;
    player.yearsWithTeam = 0;
  }
  player.contract = {
    amount,
    exp: next.season + years - 1 + (next.phase === 'RESIGNING' ? 1 : 0),
  };

  const ev: TimelineEvent = {
    id: `fa-${next.season}-${next.day}-${pid}-${Date.now()}`,
    season: next.season,
    day: next.day,
    type: 'signing',
    text: `${team.name} ${isResign ? 're-signed' : 'signed'} ${player.ign} (${years}yr / $${amount}K).`,
    pids: [pid],
    tids: [tid],
  };
  player.storyline.push(ev);
  next.events.push(ev);

  return { ok: true, state: next };
}

export function releasePlayer(
  state: LeagueState,
  pid: number,
  noPenalty?: boolean
): LeagueState {
  const next = cloneState(state);
  const player = next.players.find((p) => p.pid === pid);
  if (!player || player.tid < 0) return state;

  const prevTid = player.tid;
  const team = next.teams.find((t) => t.tid === prevTid);
  const waivePenaltyFree = noPenalty ?? next.settings.noReleasePenalty;

  if (team && !waivePenaltyFree) {
    team.cash = Math.max(0, team.cash - Math.round(player.contract.amount * 0.25));
  }

  player.tid = -1;
  player.rosterSlot = 5;
  player.yearsWithTeam = 0;

  if (team) {
    team.mentorPairs = team.mentorPairs.filter(
      (pair) => pair.mentorPid !== pid && pair.menteePid !== pid
    );
    team.focusPids = (team.focusPids ?? []).filter((id) => id !== pid);
    // Compact remaining roster slots cleanly
    const remaining = next.players
      .filter((p) => p.tid === prevTid)
      .sort((a, b) => a.rosterSlot - b.rosterSlot);
    remaining.forEach((p, idx) => {
      p.rosterSlot = idx;
    });

    const ev: TimelineEvent = {
      id: `rel-${next.season}-${next.day}-${pid}-${Date.now()}`,
      season: next.season,
      day: next.day,
      type: 'release',
      text: `${team.name} released ${player.ign}${waivePenaltyFree ? ' (no penalty)' : ''}.`,
      pids: [pid],
      tids: [prevTid],
    };
    player.storyline.push(ev);
    next.events.push(ev);
  }

  return next;
}

export function evaluateTrade(
  state: LeagueState,
  teamATid: number,
  teamBTid: number,
  aGivesPids: number[],
  bGivesPids: number[]
): { accepted: boolean; reason: string; aValue: number; bValue: number; capOk: boolean } {
  if (aGivesPids.length === 0 && bGivesPids.length === 0) {
    return { accepted: false, reason: 'Select players on at least one side.', aValue: 0, bValue: 0, capOk: true };
  }
  const aPlayers = state.players.filter((p) => aGivesPids.includes(p.pid) && p.tid === teamATid);
  const bPlayers = state.players.filter((p) => bGivesPids.includes(p.pid) && p.tid === teamBTid);

  const aValue = Math.round(aPlayers.reduce((s, p) => s + calcPlayerValue(p), 0) * 10) / 10;
  const bValue = Math.round(bPlayers.reduce((s, p) => s + calcPlayerValue(p), 0) * 10) / 10;

  const aSalaryOut = aPlayers.reduce((s, p) => s + p.contract.amount, 0);
  const bSalaryOut = bPlayers.reduce((s, p) => s + p.contract.amount, 0);

  const aNewPayroll = getTeamPayroll(state, teamATid) - aSalaryOut + bSalaryOut;
  const bNewPayroll = getTeamPayroll(state, teamBTid) - bSalaryOut + aSalaryOut;
  const capOk =
    state.settings.capType !== 'hard' ||
    (aNewPayroll <= state.settings.salaryCap && bNewPayroll <= state.settings.salaryCap);

  if (state.settings.enabled && state.settings.forceTrades) {
    return {
      accepted: true,
      reason: 'God Mode: Force Trades enabled!',
      aValue,
      bValue,
      capOk: true,
    };
  }

  if (!capOk) {
    return {
      accepted: false,
      reason: `Trade violates Hard Salary Cap ($${state.settings.salaryCap}K).`,
      aValue,
      bValue,
      capOk: false,
    };
  }

  // AI (Team B) accepts if receiving >= 93% of outgoing value
  if (aValue >= bValue * 0.93) {
    return {
      accepted: true,
      reason: 'Both front offices like the value of this deal!',
      aValue,
      bValue,
      capOk: true,
    };
  }
  const gap = Math.round((bValue * 0.93 - aValue) * 10) / 10;
  return {
    accepted: false,
    reason: `They decline — you need roughly +${gap} more trade value.`,
    aValue,
    bValue,
    capOk: true,
  };
}

export function executeTrade(
  state: LeagueState,
  teamATid: number,
  teamBTid: number,
  aGivesPids: number[],
  bGivesPids: number[]
): { ok: boolean; error?: string; state: LeagueState } {
  const evalRes = evaluateTrade(state, teamATid, teamBTid, aGivesPids, bGivesPids);
  if (!evalRes.accepted) {
    return { ok: false, error: evalRes.reason, state };
  }
  const next = cloneState(state);
  const teamA = next.teams.find((t) => t.tid === teamATid)!;
  const teamB = next.teams.find((t) => t.tid === teamBTid)!;

  const movedA: string[] = [];
  const movedB: string[] = [];

  for (const pid of aGivesPids) {
    const p = next.players.find((x) => x.pid === pid && x.tid === teamATid);
    if (p) {
      p.tid = teamBTid;
      p.yearsWithTeam = 0;
      movedA.push(p.ign);
      p.storyline.push({
        id: `trd-${next.season}-${next.day}-${p.pid}`,
        season: next.season,
        day: next.day,
        type: 'trade',
        text: `Traded from ${teamA.name} to ${teamB.name}.`,
        pids: [p.pid],
        tids: [teamATid, teamBTid],
      });
    }
  }
  for (const pid of bGivesPids) {
    const p = next.players.find((x) => x.pid === pid && x.tid === teamBTid);
    if (p) {
      p.tid = teamATid;
      p.yearsWithTeam = 0;
      movedB.push(p.ign);
      p.storyline.push({
        id: `trd-${next.season}-${next.day}-${p.pid}`,
        season: next.season,
        day: next.day,
        type: 'trade',
        text: `Traded from ${teamB.name} to ${teamA.name}.`,
        pids: [p.pid],
        tids: [teamBTid, teamATid],
      });
    }
  }

  // Re-compact slots for both teams cleanly
  for (const tid of [teamATid, teamBTid]) {
    const roster = next.players
      .filter((p) => p.tid === tid)
      .sort((a, b) => a.rosterSlot - b.rosterSlot);
    roster.forEach((p, idx) => {
      p.rosterSlot = idx;
    });
  }

  next.events.push({
    id: `trade-${next.season}-${next.day}-${Date.now()}`,
    season: next.season,
    day: next.day,
    type: 'trade',
    text: `TRADE: ${teamA.abbrev} sends ${movedA.join(', ') || 'nothing'} to ${teamB.abbrev} for ${movedB.join(', ') || 'nothing'}.`,
    pids: [...aGivesPids, ...bGivesPids],
    tids: [teamATid, teamBTid],
  });

  return { ok: true, state: next };
}

/* ==================== GOD MODE ACTIONS ==================== */

export function updateGodModeSettings(
  state: LeagueState,
  patch: Partial<GodModeSettings>
): LeagueState {
  const next = cloneState(state);
  next.settings = {
    ...next.settings,
    ...patch,
  };
  if (patch.enabled) {
    next.settings.godModeInPast = true;
  }
  return next;
}

export function godModeBulkAddFreeAgents(
  state: LeagueState,
  opts: {
    count: number;
    role: Role | 'ANY';
    minAge: number;
    maxAge: number;
    minOvr: number;
    maxOvr: number;
    minPot: number;
    maxPot: number;
    region: Region | 'ANY';
    archetype: PlayerArchetype | 'ANY';
  }
): LeagueState {
  const next = cloneState(state);
  const count = clamp(Math.round(opts.count), 1, 200);
  const usedIgns = new Set(next.players.map((p) => p.ign.toLowerCase()));
  const allowUncapped = opts.maxOvr > 100 || opts.maxPot > 100;

  for (let i = 0; i < count; i++) {
    const role = opts.role === 'ANY' ? ROLES[i % 5] : opts.role;
    const age = randInt(Math.min(opts.minAge, opts.maxAge), Math.max(opts.minAge, opts.maxAge));
    const targetOvr = randInt(Math.min(opts.minOvr, opts.maxOvr), Math.max(opts.minOvr, opts.maxOvr));
    const targetPot = Math.max(
      targetOvr,
      randInt(Math.min(opts.minPot, opts.maxPot), Math.max(opts.minPot, opts.maxPot))
    );

    const p = generatePlayer({
      pid: next.nextPid++,
      season: next.season,
      role,
      region: opts.region === 'ANY' ? undefined : opts.region,
      age,
      targetOvr,
      targetPot,
      archetype: opts.archetype === 'ANY' ? undefined : opts.archetype,
      tid: -1,
      rosterSlot: 5,
      champions: next.champions,
      settings: next.settings,
      usedIgns,
      allowUncapped,
    });
    if (allowUncapped) p.godModeEdited = true;
    next.players.push(p);
  }

  next.events.push({
    id: `gm-bulk-fa-${Date.now()}`,
    season: next.season,
    day: next.day,
    type: 'league',
    text: `God Mode: Generated ${count} new free agents (${opts.minOvr}–${opts.maxOvr} OVR).`,
  });

  return next;
}

export function godModeBulkRelease(
  state: LeagueState,
  filter: {
    tid: number | 'ALL';
    role: Role | 'ANY';
    maxOvr?: number;
    minAge?: number;
    minSalary?: number;
    noPenalty: boolean;
  }
): { state: LeagueState; releasedCount: number } {
  let cur = state;
  const targets = cur.players.filter((p) => {
    if (p.tid < 0) return false;
    if (filter.tid !== 'ALL' && p.tid !== filter.tid) return false;
    if (filter.role !== 'ANY' && p.role !== filter.role) return false;
    if (filter.maxOvr !== undefined && p.ratings.ovr > filter.maxOvr) return false;
    if (filter.minAge !== undefined && p.age < filter.minAge) return false;
    if (filter.minSalary !== undefined && p.contract.amount < filter.minSalary) return false;
    return true;
  });

  for (const t of targets) {
    cur = releasePlayer(cur, t.pid, filter.noPenalty);
  }

  return { state: cur, releasedCount: targets.length };
}

/**
 * Edit any player in God Mode — supports arbitrarily high uncapped ratings (>100)!
 */
export function godModeEditPlayer(
  state: LeagueState,
  pid: number,
  patch: {
    ign?: string;
    age?: number;
    role?: Role;
    archetype?: PlayerArchetype;
    tid?: number;
    contractAmount?: number;
    contractExp?: number;
    ratings?: Partial<Record<RatingKey, number>>;
    pot?: number;
    locked?: boolean;
  }
): LeagueState {
  const next = cloneState(state);
  const p = next.players.find((x) => x.pid === pid);
  if (!p) return state;

  if (patch.ign !== undefined && patch.ign.trim()) p.ign = patch.ign.trim();
  if (patch.age !== undefined && Number.isFinite(patch.age)) {
    p.age = clamp(Math.round(patch.age), 15, 60);
    p.bornYear = next.season - p.age;
  }
  if (patch.role !== undefined) p.role = patch.role;
  if (patch.archetype !== undefined) p.archetype = patch.archetype;
  if (patch.tid !== undefined && patch.tid !== p.tid) {
    p.tid = patch.tid;
    p.yearsWithTeam = 0;
    if (patch.tid >= 0) {
      p.rosterSlot = next.players.filter((x) => x.tid === patch.tid && x.pid !== p.pid).length;
    } else {
      p.rosterSlot = 5;
    }
  }
  if (patch.contractAmount !== undefined && Number.isFinite(patch.contractAmount)) {
    p.contract.amount = Math.max(0, Math.round(patch.contractAmount));
  }
  if (patch.contractExp !== undefined && Number.isFinite(patch.contractExp)) {
    p.contract.exp = Math.max(next.season, Math.round(patch.contractExp));
  }
  if (patch.locked !== undefined) p.locked = patch.locked;

  if (patch.ratings) {
    for (const key of RATING_KEYS) {
      const val = patch.ratings[key];
      if (val !== undefined) {
        // Arbitrarily high stats allowed in God Mode!
        p.ratings[key] = limitRating(val, true);
      }
    }
  }

  p.ratings.ovr = calcOvr(p.ratings, p.role);
  if (patch.pot !== undefined) {
    p.ratings.pot = limitRating(Math.max(p.ratings.ovr, patch.pot), true);
  } else if (p.ratings.ovr > p.ratings.pot) {
    p.ratings.pot = p.ratings.ovr;
  }

  p.skills = calcSkills(p.ratings);
  if (p.ratings.ovr > p.peakOvr) p.peakOvr = p.ratings.ovr;
  p.godModeEdited = true;

  // Update latest ratingsHistory snapshot
  if (p.ratingsHistory.length > 0) {
    p.ratingsHistory[p.ratingsHistory.length - 1] = { ...p.ratings };
  }

  return next;
}

export function godModeSwitchTeam(state: LeagueState, tid: number): LeagueState {
  const next = cloneState(state);
  if (!next.teams.some((t) => t.tid === tid)) return state;
  next.userTid = tid;
  return next;
}
