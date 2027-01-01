import { announceRookieEra, announceWear, rookieEra, titleRaise } from './cycles';
import { DEFAULT_CHAMPIONS } from '../data/champions';
import {
  FIRST_NAMES,
  GAMER_TAGS,
  LAST_NAMES,
  REGION_COUNTRIES,
  TEAM_PRESETS,
} from '../data/names';
import { generateAvatarSpec } from '../components/PlayerAvatar';
import { updateHomeHighlights } from './homeHighlights';
import {
  Champion,
  GamePlan,
  GamePlayerBox,
  GameRecord,
  GameTeamBox,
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
  Team,
  TeamIconId,
  TimelineEvent,
  WorldKind,
} from '../types';
import {
  calcTradeContextAdjustment,
  calcTradeValue,
  computeTeamStrategy,
  evaluateStarAmbition,
  getTeamTradeProfile,
  isTradeCapOk,
  isTradeRosterOk,
  MAX_AI_ROSTER,
  refreshAllTeamStrategies,
  reviewPlansMidseason,
  planLean,
  TeamTradeProfile,
  wantsToKeep,
  pricedByMarket,
  tradeAcceptRatio,
} from './aiStrategy';
import { CLASH_DAY, clashOn, openClash, playClashDay } from './clash';
import { cloneState, reuse } from './cloneState';
import {
  academyGrowth,
  academyMidseason,
  aiCallUps,
  dealFirstKids,
  graduateAcademies,
  homegrownPrice,
  payAcademies,
  refreshProspects,
  settleKids,
  stockAiAcademies,
} from './academy';
import { holdAcademyWorlds } from './academyWorlds';
import { aiAcademyLoans, concludeSeasonLoans } from './academyLoans';
import {
  applyImportRamp,
  canAiSignImport,
  importCap,
  ImportSortOpts,
  openSlotImportProblem,
  importsUnlimited,
  isResident,
  pickBlocRegion,
  starterImportCount,
  swapImportProblem,
  tickImportRamp,
  UNLIMITED_IMPORTS,
} from './imports';
import { ABROAD_TID, openWinterMarket, runAiCrossRegionBuyouts, settleIntlBid } from './transfers';
import { benchAfterDay, benchCallLineup, benchEdge, spendBenchCall } from './benchLife';
import { academyAfterDay, debutLineup, settleHeirs } from './academyLife';
import { applyRegularFatigue, recoverLeagueFatigue, regularLineup, seriesLineup } from './benchCalls';
import { noteWear, SUBS_NEEDED } from './workload';
import {
  canAfford,
  chargeIfSeasonPaid,
  hasBudget,
  payBudgetIncome,
  paySalaries,
  spendable,
  STARTING_CASH,
} from './budget';
import { runAiBuyouts } from './buyouts';
import { clearListings, openListings, runAiListedBuyouts } from './listings';
import { honourChampion, openChapter } from './dynasty';
import { withSeed } from '../utils/seededRandom';
import {
  askingPrice,
  chargePremium,
  storyFarewell,
  storyFinals,
  storyRetrospective,
  storyTurn,
} from './storyline';
import { clearMatchPlan, counterEdge, notePlan, planFor } from './matchPlans';
import { bestStyle, openMeta, patchMeta, teamEdge } from './meta';
import { extraPlaceLeague, HOME_LEAGUE, openAbroad, playAbroad } from './worldLeagues';
import { playEffects, spendPlay } from './round2/playbook';
import { evaluatePressAfterGame, lapsePress, pressEdge, spendPressEdges } from './pressQuotes';
import { whyLines } from './why';
import { extraEdge, onConclude, onNewSeason, onRetire, onRookies, onSeriesDone, onWorlds } from './round2/hooks';
import { gmComesCalling, gmRefuses, namePatch, noteTrade } from './round2/upgrades';
import { fadeSignatures } from './signatures';
import { openOwnerMeeting, settleAimMoney, settleBeforeFreeAgency, settleIntoClub, writeReport } from './owner';
import {
  canSignFreeAgentToday,
  faSigningChance,
  honorFaPromiseOnSign,
  isMultiDayFaActive,
  openFreeAgencyWindow,
  settleFreeAgencyPromises,
} from './freeAgency';
import { bonusTerms, likesBonus, payBonuses } from './contracts';
import { aiCornerstone, CORNERSTONE_YEARS, cornerstonePrice, makeCornerstone } from './cornerstone';
import { isCornerstone, settleSeasonPlans, settleSquads, writeSeasonReview } from './decisions';
import { judgePromises, paySeasonIncome, recordPromise } from './frontOffice';
import { runTradeWindow, TRADE_DAYS, tradeInterest } from './tradeOffers';
import { contestRookie, isDraftOpen, runDraft, startDraft } from './draft';
import { applyAwardEffects, holdMidseason, computeRegularAwards, computeSeasonAwards, detectGameFeats, evaluateHallOfFame } from './awards';
import { simulateGame } from './gameSim';
import {
  buildWorldsTournament,
  ensureInternationalRivals,
  evolveInternationalRivals,
  simRemainingWorlds,
  simWorldsGame,
} from './international';
import { buildCareerBlurb, calcRetirementChance, isNotableRetiree } from './retirements';
import { runGrowthCheckpoint, runOffseasonProgression } from './progression';
import { chapterFacts } from './story/chapterFacts';
import { recordOffRoleGames } from './roleAdaptation';
import { advanceQualifier, buildQualifier, QUALIFIER_PLACES, qualifierDone, qualifierStatus, worldsEntrants } from './qualifier';
import { closeWindow, openWindow, rosterLock, userPlace, windowOpen } from './worldsPrep';
import { recordForm } from './form';
import { GOOD_GAME } from './impact';
import { ensureTraits } from './traits';
import {
  createEmptyRivalryTracker,
  offerProveWrong,
  recordPlayoffEliminationQuest,
  refreshFranchiseQuests,
  settleAnalystQuest,
  updateRivalriesAndQuestsAfterGame,
} from './quests';
import {
  coolRivalriesForOffseason,
  updateDeepRivalriesAfterGame,
  updateDeepRivalriesAfterSeries,
} from './rivalries';
import { computePowerRankings } from './powerRankings';
import { saveSeasonSummary } from './seasonSummary';
import {
  addSeasonPreview,
  getAnalystOdds,
  gradeSeasonPreview,
  openAnalystDesk,
  syncSeriesCalls,
} from './analysts';
import {
  ARCHETYPE_BIASES,
  calcContractDemand,
  calcOvr,
  calcPlayerValue,
  calcSkills,
  calcTeamOvr,
  fillLineup,
  getRoleFitMultiplier,
  getTeamStarters,
  limitRating,
  lineupSlots,
  RATING_KEYS,
} from './ratings';
import { recordBonds, settleDuos } from './duos';
import { awardEpithets } from './story/nicknames';
import { writeChronicle } from './story/seasonStory';
import { remember, rememberDeparture, rememberMatch, rememberTitle, wontTakeCall } from './memories';
import { openEvening } from './evenings';
import { findHeirlooms, learnFromHeirlooms, settleHeirlooms } from './heirlooms';
import { addChild, legacyClub, offerComeback } from './legacy';
import { openLetters, writeLetters } from './letters';
import { openMystery } from './mystery';
import { LeagueTools } from './events/common';
import { applyTiebreaker } from './events/tiebreaker';
import {
  afterMatchDay,
  afterSeries,
  beforeMatchDay,
  beforePlayoffGame,
  eventEdge,
  eventLineup,
  eventsFreeAgencyClose,
  eventsFreeAgencyOpen,
  eventsNewSeason,
  eventsRegularEnd,
  eventsResigning,
  eventsSeasonStart,
  eventsWorldsStart,
  holdSemifinals,
  markBracket,
} from './seasonEvents';
import { assignNumbers, dareGhosts, retireNumber } from './numbers';
import { applyOrigin, grantWishes } from './origin';
import { isCompetitive, rivalsAnswer, rivalsFinish, rivalsGoFirst } from './rivalClubs';
import { playOtherTimelines, startTimeline } from './timeline';
import { choiceSplit, splitWorld } from './otherWorldSplit';
import { lockRosters } from './rosterLock';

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
  importLimit: 2,
  languageRamp: true,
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

const IGN_PREFIXES = [
  'Kuro', 'Vex', 'Sol', 'Nox', 'Zeph', 'Arc', 'Kael', 'Ryn', 'Drav', 'Jyn',
  'Vyn', 'Lyra', 'Syr', 'Thal', 'Cael', 'Orin', 'Fael', 'Pyro', 'Kyr', 'Valk',
  'Taro', 'Sora', 'Ren', 'Jin', 'Kai', 'Haru', 'Yuki', 'Miro', 'Dax', 'Riven',
  'Talon', 'Brim', 'Gale', 'Ash', 'Frost', 'Onyx', 'Apex', 'Echo', 'Nova', 'Pulse',
  'Blitz', 'Viper', 'Shade', 'Volt', 'Aegis', 'Mori', 'Kova', 'Sable', 'Cinder', 'Rift',
];

const IGN_SUFFIXES = [
  'is', 'en', 'on', 'ix', 'ar', 'os', 'yn', 'ek', 'or', 'us',
  'a', 'o', 'ax', 'ex', 'in', 'ir', 'al', 'el', 'an', 'uk',
  'z', 'x', 'ai', 'io', 'eo', 'ox', 'yx', 'er', 'ic', 'ov',
];

function pickUniqueIgn(used: Set<string>, pid: number): string {
  // 1. Try curated GAMER_TAGS first
  for (let i = 0; i < 18; i++) {
    const candidate = randItem(GAMER_TAGS);
    if (!used.has(candidate.toLowerCase())) {
      used.add(candidate.toLowerCase());
      return candidate;
    }
  }
  // 2. Synthesize fresh, authentic esports handles (thousands of unique combos!)
  for (let i = 0; i < 60; i++) {
    const pre = randItem(IGN_PREFIXES);
    const suf = randItem(IGN_SUFFIXES);
    const candidate = pre.endsWith(suf[0]) ? `${pre}${suf.slice(1)}` : `${pre}${suf}`;
    if (candidate.length >= 3 && candidate.length <= 11 && !used.has(candidate.toLowerCase())) {
      used.add(candidate.toLowerCase());
      return candidate;
    }
  }
  // 3. Guaranteed fallback with unique suffix
  const base = randItem(IGN_PREFIXES);
  const tag = `${base}${pid}`;
  used.add(tag.toLowerCase());
  return tag;
}

/**
 * Soft-compress extreme natural single-stat spikes so:
 * - 30..75 spikes are common and create rich player shapes (e.g. 50 OVR with 72 Laning / 30 Teamfight)
 * - 80-84 is very rare (elite specialist / star)
 * - 85-89 is ultra-rare
 * - 90-95 is generational
 * - 96-100 is league-breaking once-in-an-era
 */
function compressNaturalSpike(val: number, allowUncapped: boolean): number {
  if (allowUncapped) return limitRating(val, true);
  if (val <= 74) return limitRating(val, false);
  // Diminishing compression above 74: 80->78, 90->83, 100->87, 115->92
  const excess = val - 74;
  const compressed = 74 + Math.round(excess * 0.52);
  // Tiny generational spark (<1.5%) can push elite spikes into 88-95
  const spark = val >= 84 && Math.random() < 0.015 ? randInt(4, 10) : 0;
  return limitRating(compressed + spark, false);
}

/**
 * Distinct stat distribution shapes layered on top of archetypes so players with the
 * exact same OVR play completely differently!
 */
const STAT_SHAPES: {
  strengths: RatingKey[];
  weaknesses: RatingKey[];
}[] = [
  // Lane Kingdom / Weak Teamfight
  { strengths: ['laning', 'lastHitting', 'skillShots'], weaknesses: ['teamFighting', 'teamPlayer', 'awareness'] },
  // 5v5 Teamfight Carry / Weak Laning
  { strengths: ['teamFighting', 'positioning', 'fortitude'], weaknesses: ['laning', 'riskTaking', 'summonerSpells'] },
  // Brainy Macro Shotcaller / Weak Hands
  { strengths: ['awareness', 'leadership', 'teamPlayer', 'adaptability'], weaknesses: ['skillShots', 'lastHitting', 'laning'] },
  // Coin-Flip Mechanical Assassin / Low Consistency
  { strengths: ['skillShots', 'riskTaking', 'summonerSpells'], weaknesses: ['consistency', 'fortitude', 'teamPlayer'] },
  // Rock-Solid Weakside Tank / Low Risk
  { strengths: ['fortitude', 'consistency', 'teamPlayer', 'stamina'], weaknesses: ['riskTaking', 'skillShots', 'lastHitting'] },
  // Objective / Smite Specialist
  { strengths: ['awareness', 'summonerSpells', 'adaptability'], weaknesses: ['lastHitting', 'laning', 'positioning'] },
  // Late-Game Scaling Farmer
  { strengths: ['lastHitting', 'positioning', 'consistency'], weaknesses: ['riskTaking', 'leadership', 'laning'] },
  // Balanced All-Rounder (subtle variance)
  { strengths: ['adaptability', 'consistency'], weaknesses: ['riskTaking'] },
];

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
  /** Hit targetOvr exactly instead of drifting toward it (God Mode asks for a set range). */
  exactOvr?: boolean;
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

  // Rebalanced BBGM scale: 50s average starter, 60s great, 70s star, 80s superstar, 90-100 generational
  const baseOvr =
    params.targetOvr ??
    clamp(Math.round(46 + (Math.random() - 0.38) * 24), 30, 78);
  const biases = ARCHETYPE_BIASES[archetype] ?? {};
  // Pick a distinct stat distribution shape (and random intensity 0.65..1.45) so
  // e.g. a 50 OVR player can have 72 Laning and 30 Team Fighting!
  const shape = randItem(STAT_SHAPES);
  const shapeIntensity = 0.7 + Math.random() * 0.85;
  const spikeStrength = Math.round(13 * shapeIntensity);
  const spikeWeakness = Math.round(13 * shapeIntensity);

  const rawAttrs = {} as Record<RatingKey, number>;
  for (const key of RATING_KEYS) {
    const bias = biases[key] ?? 0;
    const shapeOffset = shape.strengths.includes(key)
      ? spikeStrength + randInt(0, 7)
      : shape.weaknesses.includes(key)
        ? -(spikeWeakness + randInt(0, 6))
        : 0;
    const jitter = (Math.random() - 0.5) * 14;
    const raw = baseOvr + bias * 0.75 + shapeOffset + jitter;
    rawAttrs[key] = compressNaturalSpike(raw, allowUncapped);
  }

  // Re-center gently toward targetOvr ONLY if caller requested a specific targetOvr (preserves spikes!)
  if (params.targetOvr !== undefined && !allowUncapped) {
    const initialOvr = calcOvr(rawAttrs, role);
    const shift = Math.round((params.targetOvr - initialOvr) * 0.85);
    if (Math.abs(shift) >= 2) {
      for (const key of RATING_KEYS) {
        rawAttrs[key] = compressNaturalSpike(rawAttrs[key] + shift, false);
      }
    }
  }

  if (params.targetOvr !== undefined && params.exactOvr) {
    // Attributes that hit the cap absorb part of each shift, so repeat until the rating lands
    for (let i = 0; i < 100; i++) {
      const diff = params.targetOvr - calcOvr(rawAttrs, role);
      if (diff === 0) break;
      for (const key of RATING_KEYS) {
        rawAttrs[key] = limitRating(rawAttrs[key] + diff, allowUncapped);
      }
    }
  }

  const ovr = calcOvr(rawAttrs, role);
  let pot = params.targetPot;
  if (pot === undefined) {
    // Rare generational POT (82-94), solid star POT (65-78), normal starter POT (52-64)
    const generationalRoll = age <= 20 && Math.random() < 0.04 ? randInt(16, 28) : 0;
    const youthUpside =
      age <= 18
        ? randInt(6, 20) + generationalRoll
        : age <= 20
          ? randInt(4, 15) + Math.round(generationalRoll * 0.7)
          : age <= 22
            ? randInt(2, 10)
            : archetype === 'late_bloomer' && age <= 25
              ? randInt(5, 14)
              : randInt(0, 3);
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

  const yearsWithTeam = tid >= 0 ? randInt(0, 2) : 0;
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
    skills: calcSkills(ratings, role),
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
    yearsWithTeam,
    yearsStarted: tid >= 0 && rosterSlot < 5 ? yearsWithTeam : 0,
    peakOvr: ovr,
  };

  const demand = calcContractDemand(player, settings.minContract, settings.maxContract);
  player.contract = {
    amount: demand.amount,
    exp: season + demand.years - 1,
  };
  ensureTraits(player);

  return player;
}

/**
 * Generate double round-robin schedule for all teams (30 games each for 16 teams).
 */
export function generateRegularSeasonSchedule(teams: Team[], season: number): ScheduleGame[] {
  const tids = teams.map((t) => t.tid);
  if (tids.length % 2 !== 0) tids.push(-1);
  const n = tids.length;
  const rounds = n - 1;
  const schedule: ScheduleGame[] = [];
  const arr = [...tids];

  // First half, then second half with swapped sides (days 1..15 and 16..30 for 16 teams)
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

export function createTeamFromPreset(preset: (typeof TEAM_PRESETS)[number], tid: number): Team {
  return {
    tid,
    city: preset.city,
    mascot: preset.mascot,
    name: preset.name,
    abbrev: preset.abbrev,
    region: preset.region,
    color: preset.color,
    secondaryColor: preset.secondaryColor,
    icon: preset.icon,
    cash: STARTING_CASH,
    hype: preset.hype,
    mentorPairs: [],
    wins: 0,
    losses: 0,
    history: [],
  };
}

/** A blank player for a legend, who then takes the written name, role and ratings. */
export function makeLegendPlayer(state: LeagueState, legend: { role: Role }, age: number, ovr: number): Player {
  return generatePlayer({
    pid: state.nextPid++,
    season: state.season,
    role: legend.role,
    age,
    targetOvr: ovr,
    exactOvr: true,
    tid: -1,
    champions: state.champions,
    settings: state.settings,
    usedIgns: new Set(state.players.map((p) => p.ign.toLowerCase())),
  });
}

export interface NewLeagueOptions {
  name?: string;
  userTid?: number;
  world?: WorldKind;
  /** Rivals compete harder. On unless turned off. */
  competitive?: boolean;
}

export function createNewLeague(options?: NewLeagueOptions): LeagueState {
  // A fixed history starts from the same players every time
  if (options?.world === 'fixed') return withSeed(2026, () => buildLeague(options));
  return buildLeague(options);
}

function buildLeague(options?: NewLeagueOptions): LeagueState {
  const season = 2026;
  const settings: GodModeSettings = { ...DEFAULT_GOD_MODE_SETTINGS, realBudget: true, toughRivals: options?.competitive ?? true };
  const champions = DEFAULT_CHAMPIONS.map((c) => ({ ...c }));
  const userTid = options?.userTid ?? 0;

  const teams: Team[] = TEAM_PRESETS.map(createTeamFromPreset);

  const players: Player[] = [];
  const usedIgns = new Set<string>();
  let nextPid = 1;

  // Rebalanced BBGM tiering:
  // User's team starts right around league average (~51 OVR),
  // contenders sit around 58-63 OVR, rebuilders around 45-49 OVR, with rare 70s stars & 1-2 80s superstars!
  const teamTargetOvrs = teams.map((_, idx) => {
    if (idx === userTid) return 51;
    const spread = [62, 60, 58, 57, 55, 54, 53, 52, 51, 50, 49, 48, 47, 46, 45, 44];
    return spread[idx % spread.length];
  });

  // Seed 2 franchise superstars (78-83 OVR) and 8 stars (69-75 OVR) across non-user teams
  const starSlots = new Map<string, number>();
  let seededStars = 0;
  for (let idx = 0; idx < teams.length && seededStars < 10; idx++) {
    if (idx === userTid) continue;
    const slot = seededStars % 5;
    starSlots.set(`${idx}-${slot}`, seededStars < 2 ? randInt(78, 83) : randInt(69, 75));
    seededStars++;
  }

  for (const team of teams) {
    const baseTeamOvr = teamTargetOvrs[team.tid];
    // 5 starters (one per role)
    ROLES.forEach((role, slot) => {
      const age = slot === 4 ? randInt(19, 27) : randInt(18, 26);
      const starOverride = starSlots.get(`${team.tid}-${slot}`);
      const ovrJitter = randInt(-6, 7);
      const targetOvr = starOverride ?? clamp(baseTeamOvr + ovrJitter, 39, 68);
      const p = generatePlayer({
        pid: nextPid++,
        season,
        role,
        age,
        targetOvr,
        tid: team.tid,
        rosterSlot: slot,
        champions,
        settings,
        usedIgns,
      });
      // Keep the league's base RNG sequence identical while ensuring every team starts import-compliant.
      if ((slot + team.tid) % 5 < 3) {
        withSeed(p.pid * 7919 + team.tid * 31, () => {
          const r = pickBlocRegion(team.region);
          p.region = r;
          p.firstName = randItem(FIRST_NAMES[r] ?? FIRST_NAMES.NA);
          p.lastName = randItem(LAST_NAMES[r] ?? LAST_NAMES.NA);
          p.country = randItem(REGION_COUNTRIES[r] ?? ['United States']);
        });
        delete p.traits;
        delete p.rumor;
        ensureTraits(p);
      }
      players.push(p);
    });

    // 2 bench players (raw young prospect 36-47 OVR with real upside + backup 43-51 OVR)
    for (let b = 0; b < 2; b++) {
      const isProspect = b === 0;
      const p = generatePlayer({
        pid: nextPid++,
        season,
        role: randItem(ROLES),
        age: isProspect ? randInt(17, 19) : randInt(22, 27),
        targetOvr: isProspect ? randInt(36, 47) : randInt(43, 51),
        targetPot: isProspect ? randInt(56, 78) : undefined,
        archetype: isProspect ? randItem(['exciting_newbie', 'mechanical_prodigy', 'late_bloomer']) : undefined,
        tid: team.tid,
        rosterSlot: 5 + b,
        champions,
        settings,
        usedIgns,
      });
      if (isProspect) {
        withSeed(p.pid * 7919 + team.tid * 31, () => {
          const r = pickBlocRegion(team.region);
          p.region = r;
          p.firstName = randItem(FIRST_NAMES[r] ?? FIRST_NAMES.NA);
          p.lastName = randItem(LAST_NAMES[r] ?? LAST_NAMES.NA);
          p.country = randItem(REGION_COUNTRIES[r] ?? ['United States']);
        });
        delete p.traits;
        delete p.rumor;
        ensureTraits(p);
      }
      if (!p.secondaryRole && Math.random() < 0.4) {
        p.secondaryRole = randItem(ROLES.filter((r) => r !== p.role));
      }
      players.push(p);
    }
  }

  // Generate 60 Free Agents (raw youth 34-47, average pros 46-56, occasional 58-66 mercenaries)
  for (let i = 0; i < 60; i++) {
    const role = ROLES[i % 5];
    const roll = Math.random();
    const isMercenary = roll < 0.18;
    const isRookie = roll >= 0.18 && roll < 0.62;
    const p = generatePlayer({
      pid: nextPid++,
      season,
      role,
      age: isRookie ? randInt(17, 19) : isMercenary ? randInt(23, 28) : randInt(20, 27),
      targetOvr: isMercenary ? randInt(56, 65) : isRookie ? randInt(34, 47) : randInt(42, 54),
      targetPot: isRookie ? randInt(54, 79) : undefined,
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

  const initialState: LeagueState = {
    version: 4,
    name: options?.name ?? 'Premier Rift League',
    season,
    day: 0,
    phase: 'REGULAR_SEASON',
    restRule: true,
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
    quests: [],
    rivalryTracker: createEmptyRivalryTracker(),
    historicalSnapshots: [],
  };

  refreshProspects(initialState, initialState.season);
  dealFirstKids(initialState);
  initialState.world = options?.world ?? 'random';
  storyTurn(initialState, makeLegendPlayer, tidyRoster);
  // A new league starts past the preseason, so the first wages are paid here
  paySalaries(initialState);
  openOwnerMeeting(initialState);
  openChapter(initialState);
  openMeta(initialState);
  addSeasonPreview(initialState);
  refreshFranchiseQuests(initialState);
  refreshAllTeamStrategies(initialState);
  ensureInternationalRivals(initialState);
  openAbroad(initialState);
  for (const t of initialState.teams) assignNumbers(initialState, t.tid);
  writeLetters(initialState);
  eventsSeasonStart(initialState, eventTools);
  return initialState;
}

export function getTeamPayroll(state: LeagueState, tid: number): number {
  return state.players
    .filter((p) => p.tid === tid || (p.academyTid === tid && p.tid === -3))
    .reduce((sum, p) => sum + p.contract.amount, 0);
}

/** Order teams with the same record: wins against each other, then kill difference, then OVR. */
function breakTies<T extends { tid: number; teamOvr: number }>(tied: T[], games: GameRecord[]): T[] {
  if (tied.length < 2) return tied;
  const tids = new Set(tied.map((t) => t.tid));
  const score = new Map(tied.map((t) => [t.tid, { headToHead: 0, killDiff: 0 }]));
  for (const g of games) {
    const mutual = tids.has(g.blue.tid) && tids.has(g.red.tid);
    for (const [us, them] of [[g.blue, g.red], [g.red, g.blue]]) {
      const s = score.get(us.tid);
      if (!s) continue;
      s.killDiff += us.kills - them.kills;
      if (mutual && g.winnerTid === us.tid) s.headToHead += 1;
    }
  }
  return [...tied].sort((a, b) => {
    const sa = score.get(a.tid)!;
    const sb = score.get(b.tid)!;
    return sb.headToHead - sa.headToHead || sb.killDiff - sa.killDiff || b.teamOvr - a.teamOvr;
  });
}

export function getStandings(state: LeagueState): (Team & {
  winPct: number;
  teamOvr: number;
  payroll: number;
  streak: string;
})[] {
  const seasonGames = state.games.filter((g) => g.season === state.season && !g.playoffs);
  const rows = state.teams
    .map((t) => {
      const gp = t.wins + t.losses;
      const winPct = gp > 0 ? t.wins / gp : 0;
      const teamGames = seasonGames
        .filter((g) => g.blue.tid === t.tid || g.red.tid === t.tid)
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
    .sort((a, b) => b.wins - a.wins || a.losses - b.losses);

  const ordered: typeof rows = [];
  for (let i = 0; i < rows.length; ) {
    const tied = rows.filter((r) => r.wins === rows[i].wins && r.losses === rows[i].losses);
    ordered.push(...breakTies(tied, seasonGames));
    i += tied.length;
  }
  return applyTiebreaker(state, ordered);
}

/** What season events need from here. */
export const eventTools: LeagueTools = {
  standings: (state) => getStandings(state),
  fitsCap: (state, tid, amount) => fitsCap(state, tid, amount),
  tidyRoster: (state, tid) => tidyRoster(state, tid),
  generatePlayer: (params) => generatePlayer(params),
  tradeInterest: (state) => tradeInterest(state),
};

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

  recordForm(game, playerMap, matchFoes(state, game.blue.tid, game.red.tid));
  rememberMatch(state, game, playerMap);
  recordBonds(state, game, playerMap);
  tickImportRamp(state, game, playerMap);
  recordOffRoleGames(state, game, playerMap);

  // Update Head-to-Head Rivalries, Deep Rivalry Heat & Dynamic Quests
  updateRivalriesAndQuestsAfterGame(state, game);
  updateDeepRivalriesAfterGame(state, game);
}

/** Players in this match who are facing a team they used to play for, or a bitter rival. */
function matchFoes(state: LeagueState, blueTid: number, redTid: number): Set<number> {
  const former = state.rivalryTracker?.formerTeamMap ?? {};
  const key = `${Math.min(blueTid, redTid)}-${Math.max(blueTid, redTid)}`;
  const heat = state.rivalryTracker?.teamRivalries?.[key]?.tier;
  const feud = heat === 'bitter_feud' || heat === 'dynasty_clash';
  const foes = new Set<number>();
  for (const p of state.players) {
    if (p.tid !== blueTid && p.tid !== redTid) continue;
    const opponent = p.tid === blueTid ? redTid : blueTid;
    if (feud || former[p.pid]?.includes(opponent)) foes.add(p.pid);
  }
  return foes;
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
    impactGp: 0,
    impactSum: 0,
    laningSum: 0,
    fightingSum: 0,
    visionImpactSum: 0,
    goodGames: 0,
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
  if (pb.style) {
    line.styleGp = (line.styleGp ?? 0) + 1;
    line.styleMoments = (line.styleMoments ?? 0) + (pb.styleMoments ?? 0);
  }
  if (pb.damageTaken !== undefined) {
    line.defenseGp = (line.defenseGp ?? 0) + 1;
    line.defenseMinutes = (line.defenseMinutes ?? 0) + durationMin;
    line.damageTaken = (line.damageTaken ?? 0) + pb.damageTaken;
    line.saves = (line.saves ?? 0) + (pb.saves ?? 0);
    line.steals = (line.steals ?? 0) + (pb.steals ?? 0);
  }
  if (pb.impact === undefined) return;
  line.impactGp = (line.impactGp ?? 0) + 1;
  line.impactSum = (line.impactSum ?? 0) + pb.impact;
  line.laningSum = (line.laningSum ?? 0) + (pb.laningImpact ?? 100);
  line.fightingSum = (line.fightingSum ?? 0) + (pb.fightingImpact ?? 100);
  line.visionImpactSum = (line.visionImpactSum ?? 0) + (pb.visionImpact ?? 100);
  if (pb.impact >= GOOD_GAME) line.goodGames = (line.goodGames ?? 0) + 1;
}

/** True when the user sets this team's lineup by hand (AI teams are always auto-sorted). */
function isUserManaged(state: LeagueState, tid: number): boolean {
  return tid === state.userTid && !state.settings.spectatorMode;
}

/**
 * True while the user's open starter slots stay open for them to see and fill: from re-signing until
 * the season starts. After that the bench fills them.
 */
export const keepsOpenSlots = (state: LeagueState) =>
  state.phase === 'RESIGNING' || state.phase === 'FREE_AGENCY' || state.phase === 'PRESEASON';

/**
 * Tidy the user's roster after players leave or arrive, WITHOUT moving starters who still have a
 * slot. Slots 0-4 are roles (TOP..SUP), so shifting everyone up would put them in the wrong role.
 * With keepOpen, the bench stays where it is and only a new arrival takes an open slot, in their own
 * role. Otherwise each open slot goes to the best bench player for it (see fillLineup).
 */
export function repairRosterSlots(
  players: Player[],
  tid: number,
  importOpts?: ImportSortOpts,
  keepOpen = false
): void {
  const roster = players
    .filter((p) => p.tid === tid)
    .sort((a, b) => a.rosterSlot - b.rosterSlot);
  let lineup: (Player | undefined)[];
  if (keepOpen) {
    lineup = lineupSlots(roster);
    const enforceCap = Boolean(importOpts && importOpts.importLimit < UNLIMITED_IMPORTS);
    const arrivals = roster
      .filter((p) => p.rosterSlot === NEW_ARRIVAL_SLOT)
      .sort((a, b) => b.ratings.ovr - a.ratings.ovr);
    for (const p of arrivals) {
      const slot = ROLES.indexOf(p.role);
      if (lineup[slot]) continue;
      const overCap =
        enforceCap &&
        !isResident(p, importOpts!.team) &&
        lineup.filter((x) => x && !isResident(x, importOpts!.team)).length >= importOpts!.importLimit;
      if (!overCap) lineup[slot] = p;
    }
  } else {
    lineup = fillLineup(roster, importOpts);
  }
  const bench = roster.filter((p) => !lineup.includes(p));
  lineup.forEach((p, slot) => {
    if (p) p.rosterSlot = slot;
  });
  bench.forEach((p, idx) => {
    p.rosterSlot = 5 + idx;
  });
}

/** Whether a team can take on another salary: it needs room under a hard cap and the cash. */
export function fitsCap(state: LeagueState, tid: number, amount: number): boolean {
  const { capType, salaryCap } = state.settings;
  if (!canAfford(state, tid, amount)) return false;
  return capType !== 'hard' || getTeamPayroll(state, tid) + amount <= salaryCap;
}

/** Tidy a roster after any move: AI teams re-optimize, the user's own lineup is kept. */
export function tidyRoster(state: LeagueState, tid: number): void {
  if (tid < 0) return;
  settleDuos(state);
  settleHeirlooms(state);
  const team = state.teams.find((t) => t.tid === tid);
  const opts = team ? { team, importLimit: importCap(state) } : undefined;
  if (isUserManaged(state, tid)) repairRosterSlots(state.players, tid, opts, keepsOpenSlots(state));
  else autoSortTeamRosterInPlace(state.players, tid, opts);
  assignNumbers(state, tid);
}

/** Drop mentor pairs who are no longer on the team. */
export function dropDepartedDevSlots(state: LeagueState, tid: number): void {
  const team = state.teams.find((t) => t.tid === tid);
  if (!team) return;
  const onTeam = new Set(state.players.filter((p) => p.tid === tid || p.academyTid === tid).map((p) => p.pid));
  team.mentorPairs = team.mentorPairs.filter(
    (pair) => onTeam.has(pair.mentorPid) && onTeam.has(pair.menteePid)
  );
}

/** Note who in a box score came on for one of the first-choice five, and for whom. Mutates. */
function markSubs(box: GameTeamBox, first: Player[]): void {
  const inFirst = new Set(first.map((p) => p.pid));
  const playing = new Set(box.players.map((p) => p.pid));
  const sitting = first.filter((p) => !playing.has(p.pid));
  box.players.forEach((line, slot) => {
    if (inFirst.has(line.pid)) return;
    line.sub = true;
    const out = sitting.find((p) => p.pid === first[slot]?.pid) ?? sitting.find((p) => p.role === line.role);
    if (out) line.subFor = out.ign;
  });
}

/**
 * Ensure a team always has 5 playable starters. If short, signs free agents for the roles that are
 * missing, at their normal asking price on a 1-year deal.
 */
export function ensureTeamStarters(state: LeagueState, tid: number): Player[] {
  let roster = state.players.filter((p) => p.tid === tid);
  const team = state.teams.find((t) => t.tid === tid);
  const importOpts = team ? { team, importLimit: importCap(state) } : undefined;
  if (roster.length >= 5) {
    // Once the season is on, an open slot is filled for good
    if (isUserManaged(state, tid) && !keepsOpenSlots(state)) repairRosterSlots(state.players, tid, importOpts);
    return getTeamStarters(state.players, tid, importOpts);
  }

  const { minContract, maxContract, salaryCap, capType } = state.settings;
  while (roster.length < 5) {
    const neededRole =
      ROLES.find((role) => !roster.some((p) => p.role === role)) ??
      ROLES.find((_, slot) => !roster.some((p) => p.rosterSlot === slot)) ??
      ROLES[roster.length];
    const room = Math.min(
      capType === 'hard' ? salaryCap - getTeamPayroll(state, tid) : Infinity,
      hasBudget(state) ? spendable(state, tid) : Infinity
    );
    const needResident =
      Boolean(team) &&
      !importsUnlimited(state) &&
      starterImportCount(state.players, team!) >= importCap(state);
    const eligibleFas = state.players
      .filter((p) => p.tid === -1 && p.role === neededRole)
      .map((p) => ({ p, amount: calcContractDemand(p, minContract, maxContract).amount }))
      .filter((c) => c.amount <= room);
    const residentFas = needResident
      ? eligibleFas.filter((c) => isResident(c.p, team!))
      : eligibleFas;
    const pick = (residentFas.length > 0 ? residentFas : eligibleFas).sort(
      (a, b) => b.p.ratings.ovr - a.p.ratings.ovr
    )[0];
    if (pick) {
      pick.p.tid = tid;
      pick.p.rosterSlot = 5 + roster.length;
      pick.p.yearsWithTeam = 0;
      pick.p.contract = { amount: pick.amount, exp: state.season };
      if (team) {
        applyImportRamp(state, pick.p, team);
        chargeIfSeasonPaid(state, team, pick.amount);
      }
    } else {
      const emerg = generatePlayer({
        pid: state.nextPid++,
        season: state.season,
        role: neededRole,
        region: team ? pickBlocRegion(team.region) : undefined,
        age: 19,
        targetOvr: 44,
        tid,
        rosterSlot: 5 + roster.length,
        champions: state.champions,
        settings: state.settings,
        usedIgns: new Set(state.players.map((p) => p.ign.toLowerCase())),
      });
      emerg.contract = { amount: minContract, exp: state.season };
      emerg.yearsWithTeam = 0;
      emerg.yearsStarted = 0;
      state.players.push(emerg);
    }
    roster = state.players.filter((p) => p.tid === tid);
  }
  if (isUserManaged(state, tid)) repairRosterSlots(state.players, tid, importOpts, keepsOpenSlots(state));
  else autoSortTeamRosterInPlace(state.players, tid, importOpts);
  return getTeamStarters(state.players, tid, importOpts);
}

function buildPlayoffBracket(state: LeagueState): PlayoffSeries[] {
  const standings = getStandings(state);
  const s = standings.slice(0, 6);
  markBracket(state);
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

/** The player with the most MVP points across a finished series, from the side that won it. */
function seriesMvp(state: LeagueState, series: PlayoffSeries): number | undefined {
  const scores = new Map<number, number>();
  for (const g of state.games) {
    if (!series.gids.includes(g.gid)) continue;
    const box = g.blue.tid === series.winnerTid ? g.blue : g.red;
    for (const pb of box.players) scores.set(pb.pid, (scores.get(pb.pid) ?? 0) + pb.mvpScore);
  }
  return [...scores].sort((x, y) => y[1] - x[1])[0]?.[0];
}

/** Settle a finished qualifier series and seat the next one. */
function finishQualifierSeries(state: LeagueState, series: PlayoffSeries): void {
  const needed = Math.ceil(series.bestOf / 2);
  if (series.highWins < needed && series.lowWins < needed) return;
  const highWon = series.highWins >= needed;
  const [winnerTid, loserTid] = highWon ? [series.highSeedTid, series.lowSeedTid] : [series.lowSeedTid, series.highSeedTid];
  series.winnerTid = winnerTid;
  series.mvpPid = seriesMvp(state, series);
  updateDeepRivalriesAfterSeries(state, series);
  const qualifier = state.qualifier!;
  advanceQualifier(qualifier);

  const name = (tid: number) => state.teams.find((t) => t.tid === tid)!.name;
  const score = `${Math.max(series.highWins, series.lowWins)}-${Math.min(series.highWins, series.lowWins)}`;
  const status = qualifierStatus(qualifier, winnerTid);
  state.events.push({
    id: `wq-done-${series.id}`,
    season: state.season,
    day: state.day,
    type: 'playoffs',
    text: `${name(winnerTid)} beat ${name(loserTid)} ${score} in the ${series.roundName}${status === 'through' ? ' and are going to Worlds' : ''}.`,
    pids: series.mvpPid ? [series.mvpPid] : undefined,
    tids: [winnerTid, loserTid],
  });
}

function finalizeSeriesIfDone(state: LeagueState, series: PlayoffSeries): void {
  const needed = Math.ceil(series.bestOf / 2);
  if (series.highWins < needed && series.lowWins < needed) return;
  if (series.winnerTid !== undefined) return;

  const winnerTid = series.highWins >= needed ? series.highSeedTid : series.lowSeedTid;
  const loserTid = winnerTid === series.highSeedTid ? series.lowSeedTid : series.highSeedTid;
  series.winnerTid = winnerTid;

  const bestPid = seriesMvp(state, series);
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

  // Check if user was eliminated to spawn a Playoff Revenge quest & update Deep Rivalry Heat!
  recordPlayoffEliminationQuest(state, series);
  updateDeepRivalriesAfterSeries(state, series);
  onSeriesDone(state, series);

  // Advance winner to next round series. Semifinals wait for both quarterfinals
  if (series.nextSeriesId && !holdSemifinals(state, series, eventTools)) {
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
      // The better seed gets the home slot, which matters in the Finals
      if (next.highSeedTid >= 0 && next.lowSeedTid >= 0 && next.lowSeed < next.highSeed) {
        [next.highSeedTid, next.lowSeedTid] = [next.lowSeedTid, next.highSeedTid];
        [next.highSeed, next.lowSeed] = [next.lowSeed, next.highSeed];
      }
    }
  }
  afterSeries(state, eventTools);
}


/**
 * Play a single game in a specific playoff series (supports spectator mode & post-elimination watching!).
 */
export function simPlayoffGame(
  state: LeagueState,
  seriesId: string
): { nextState: LeagueState; game?: GameRecord } {
  const next = cloneState(state);
  const qualifying = next.phase === 'WORLDS_QUALIFIER';
  const series = (qualifying ? next.qualifier?.series : next.playoffs)?.find((s) => s.id === seriesId);
  if (!series || series.winnerTid !== undefined || series.highSeedTid < 0 || series.lowSeedTid < 0) {
    return { nextState: state };
  }

  if (!qualifying) beforePlayoffGame(next, series, eventTools);
  lapsePress(next);
  const gameNum = series.highWins + series.lowWins + 1;
  const highIsBlue = gameNum % 2 === 1;
  const blueTid = highIsBlue ? series.highSeedTid : series.lowSeedTid;
  const redTid = highIsBlue ? series.lowSeedTid : series.highSeedTid;

  const blueTeam = next.teams.find((t) => t.tid === blueTid)!;
  const redTeam = next.teams.find((t) => t.tid === redTid)!;
  const blueStarters = ensureTeamStarters(next, blueTid);
  const redStarters = ensureTeamStarters(next, redTid);

  next.day += 1;
  // The desk picks each side's five the same way, before the call is spent
  const analystOdds = getAnalystOdds(openAnalystDesk(next), blueTid, redTid);
  const blueFive = benchCallLineup(next, blueTid, series.id, gameNum, seriesLineup(next, blueTid, series, blueStarters));
  const redFive = benchCallLineup(next, redTid, series.id, gameNum, seriesLineup(next, redTid, series, redStarters));
  const call = spendBenchCall(next, series.id, gameNum);
  const extras = seriesExtras(next, series.id, blueTid, redTid, gameNum, blueFive, redFive);
  const callEdge = (tid: number) => (tid === next.userTid ? call.edge : 0);
  const game = simulateGame({
    gid: next.nextGid++,
    season: next.season,
    day: next.day,
    blueTeam,
    redTeam,
    blueStarters: blueFive,
    redStarters: redFive,
    champions: next.champions,
    playoffs: true,
    seriesId: series.id,
    roundName: series.roundName,
    gameNumber: gameNum,
    context: {
      seriesGame: gameNum,
      decider: Math.max(series.highWins, series.lowWins) === Math.ceil(series.bestOf / 2) - 1 &&
        series.highWins === series.lowWins,
      foes: matchFoes(next, blueTid, redTid),
      ...extras,
      edge: [extras.edge[0] + callEdge(blueTid), extras.edge[1] + callEdge(redTid)],
      ...(call.pocket && { pocket: call.pocket }),
    },
  });

  game.analystOdds = analystOdds;
  markSubs(game.blue, blueStarters);
  markSubs(game.red, redStarters);
  explain(next, game, blueFive, redFive);
  next.games.push(game);
  recordGameStatsIntoState(next, game);
  spendPressEdges(next, game);
  series.gids.push(game.gid);
  spendPlay(next, series.id);

  if (game.winnerTid === series.highSeedTid) series.highWins += 1;
  else series.lowWins += 1;

  if (qualifying) {
    finishQualifierSeries(next, series);
    if (series.winnerTid !== undefined) evaluatePressAfterGame(next, game, { series });
    if (qualifierDone(next.qualifier!)) startWorlds(next);
    syncSeriesCalls(next);
    return { nextState: next, game };
  }

  finalizeSeriesIfDone(next, series);

  // If Finals finished, transition to Re-signing and compute official season awards!
  const finals = next.playoffs.find((s) => s.round === 2);
  if (finals && finals.winnerTid !== undefined) {
    concludePlayoffsAndAwards(next, finals);
  }
  if (series.winnerTid !== undefined) evaluatePressAfterGame(next, game, { series });
  syncSeriesCalls(next);

  return { nextState: next, game };
}

export interface WorldsPlaces {
  /** Both teams in the final, as soon as they reach it. */
  finalists: number[];
  semifinalLosers: number[];
  /** The semifinal loser with the better regular season, once both semifinals are decided. */
  third?: number;
}

/** Who has qualified for Worlds so far in this season's playoffs, or in the given bracket. */
export function getWorldsPlaces(state: LeagueState, playoffs = state.playoffs): WorldsPlaces {
  const final = playoffs.find((s) => s.round === 2);
  const semis = playoffs.filter((s) => s.round === 1);
  const semifinalLosers = semis
    .filter((s) => s.winnerTid !== undefined)
    .map((s) => (s.winnerTid === s.highSeedTid ? s.lowSeedTid : s.highSeedTid));
  const decided = semis.length > 0 && semifinalLosers.length === semis.length;
  return {
    finalists: [final?.highSeedTid ?? -1, final?.lowSeedTid ?? -1].filter((tid) => tid >= 0),
    semifinalLosers,
    third: decided
      ? getStandings(state).find((t) => semifinalLosers.includes(t.tid))?.tid
      : undefined,
  };
}

function metaContext(
  state: LeagueState,
  blueTid: number,
  redTid: number,
  playoffs: boolean,
  seriesId?: string,
  plans?: [GamePlan, GamePlan],
  blueFive?: Player[],
  redFive?: Player[]
) {
  const edge = (tid: number) =>
    teamEdge(state, tid, plans?.[tid === blueTid ? 0 : 1])[playoffs ? 'playoffs' : 'season'] +
    eventEdge(state, tid, tid === blueTid ? redTid : blueTid, seriesId) +
    benchEdge(state, tid);
  const meta = state.meta;
  const extra = extraEdge(state, blueTid, redTid);
  const pEdge = pressEdge(state, blueTid, redTid, blueFive, redFive);
  const counter = plans ? [counterEdge(plans[0], plans[1]), counterEdge(plans[1], plans[0])] : [0, 0];
  return {
    ...(plans && { plans }),
    edge: [edge(blueTid) + extra[0] + pEdge[0] + counter[0], edge(redTid) + extra[1] + pEdge[1] + counter[1]] as [number, number],
    styleShift: Boolean(meta?.previousStrong && meta.previousStrong !== meta.strong),
  };
}

/** Say what shaped a match of the user's. Call before the match changes streaks or spends a play. */
function explain(state: LeagueState, game: GameRecord, blueFive: Player[], redFive: Player[], plans?: [GamePlan, GamePlan]): void {
  if (state.settings.spectatorMode || ![game.blue.tid, game.red.tid].includes(state.userTid)) return;
  const weBlue = game.blue.tid === state.userTid;
  const foeTid = weBlue ? game.red.tid : game.blue.tid;
  game.why = whyLines(state, {
    foeTid,
    foe: state.teams.find((t) => t.tid === foeTid)!.abbrev,
    ours: weBlue ? blueFive : redFive,
    theirs: weBlue ? redFive : blueFive,
    playoffs: game.playoffs,
    seriesId: game.seriesId,
    plans: plans && (weBlue ? plans : [plans[1], plans[0]]),
    play: game.seriesId ? playEffects(state, game.seriesId, game.blue.tid, game.gameNumber ?? 1) : undefined,
  });
}

/** A playoff match's meta edge, with whatever the user's series call adds. */
function seriesExtras(
  state: LeagueState,
  seriesId: string,
  blueTid: number,
  redTid: number,
  gameNumber: number,
  blueFive?: Player[],
  redFive?: Player[]
) {
  const meta = metaContext(state, blueTid, redTid, true, seriesId, undefined, blueFive, redFive);
  const play = playEffects(state, seriesId, blueTid, gameNumber);
  if (!play) return meta;
  return { ...meta, ...play, edge: [meta.edge[0] + play.edge[0], meta.edge[1] + play.edge[1]] as [number, number] };
}

function concludePlayoffsAndAwards(state: LeagueState, finals: PlayoffSeries): void {
  const championTid = finals.winnerTid!;
  const runnerUpTid =
    championTid === finals.highSeedTid ? finals.lowSeedTid : finals.highSeedTid;

  // Compute and persist official Season Awards
  const seasonAwards = computeSeasonAwards(state, championTid, runnerUpTid);
  state.awards.push(seasonAwards);
  gradeSeasonPreview(state);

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
  addAward(seasonAwards.outstanding?.pid, 'Outstanding Player', seasonAwards.outstanding?.tid);
  addAward(seasonAwards.finalsMvp?.pid, 'Finals MVP', seasonAwards.finalsMvp?.tid);
  for (const sm of seasonAwards.semifinalsMvps) {
    addAward(sm.pid, 'Semifinals MVP', sm.tid);
  }
  addAward(seasonAwards.roy?.pid, 'Rookie of the Year', seasonAwards.roy?.tid);
  addAward(seasonAwards.mip?.pid, 'Most Improved Player', seasonAwards.mip?.tid);
  addAward(seasonAwards.sixthMan?.pid, 'Sixth Man of the Year', seasonAwards.sixthMan?.tid);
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

  state.events.push(...applyAwardEffects(state, seasonAwards));
  payBonuses(state, seasonAwards);
  honourChampion(state, championTid);
  rememberTitle(state, championTid);
  findHeirlooms(state, championTid);
  playOtherTimelines(state);
  storyFinals(state, [championTid, runnerUpTid]);

  // Record Team Season History & Frozen Historical Roster Snapshots (for Best Teams of All Time & Dream Matchups!)
  const standings = getStandings(state);
  if (!state.historicalSnapshots) state.historicalSnapshots = [];
  for (const t of state.teams) {
    let playoffResult = 'Missed Playoffs';
    let poBonus = 0;
    if (t.tid === championTid) {
      playoffResult = 'Champion';
      poBonus = 22;
    } else if (t.tid === runnerUpTid) {
      playoffResult = 'Finals';
      poBonus = 13;
    } else if (state.playoffs.some((s) => s.round === 1 && (s.highSeedTid === t.tid || s.lowSeedTid === t.tid))) {
      playoffResult = 'Semifinals';
      poBonus = 7;
    } else if (state.playoffs.some((s) => s.round === 0 && (s.highSeedTid === t.tid || s.lowSeedTid === t.tid))) {
      playoffResult = 'Quarterfinals';
      poBonus = 3;
    }

    const stRow = standings.find((x) => x.tid === t.tid);
    const teamOvr = stRow?.teamOvr ?? calcTeamOvr(state.players, t.tid);
    const gp = Math.max(1, t.wins + t.losses);
    const winPct = t.wins / gp;
    const starters = getTeamStarters(state.players, t.tid).map((p) => structuredClone(p));

    state.historicalSnapshots.push({
      season: state.season,
      tid: t.tid,
      teamName: t.name,
      abbrev: t.abbrev,
      color: t.color,
      secondaryColor: t.secondaryColor,
      wins: t.wins,
      losses: t.losses,
      playoffResult,
      teamOvr,
      dominanceScore: Math.round((winPct * 55 + teamOvr * 0.65 + poBonus) * 10) / 10,
      starters,
    });

    t.history.push({
      season: state.season,
      wins: t.wins,
      losses: t.losses,
      playoffResult,
      teamOvr,
      payroll: getTeamPayroll(state, t.tid),
      rosterPids: state.players.filter((p) => p.tid === t.tid).map((p) => p.pid),
      ...chapterFacts(state, t.tid, starters),
    });
  }

  // Persist completed season bracket into playoffHistory so users can view any past bracket diagram!
  if (!state.playoffHistory) state.playoffHistory = {};
  state.playoffHistory[state.season] = structuredClone(state.playoffs);

  onConclude(state, championTid, runnerUpTid, standings.map((s) => s.tid));
  state.phase = 'WORLDS_PREP';

  judgePromises(state);
  if (hasBudget(state)) payBudgetIncome(state);
  else paySeasonIncome(state);
  settleAimMoney(state);
}

/** Close the roster window and draw up the qualifier. */
function startQualifier(state: LeagueState): void {
  if (state.prep?.season !== state.season) openWindow(state);
  closeWindow(state);
  const { places } = state.prep!;
  // A club may have released players since its last game
  for (const tid of places.slice(0, QUALIFIER_PLACES)) ensureTeamStarters(state, tid);
  const extraPlace = extraPlaceLeague(state) === HOME_LEAGUE;
  state.qualifier = buildQualifier(state, places, extraPlace);
  state.phase = 'WORLDS_QUALIFIER';
  const name = (tid: number) => state.teams.find((t) => t.tid === tid)!.name;
  state.events.push({
    id: `wq-start-${state.season}`,
    season: state.season,
    day: state.day,
    type: 'playoffs',
    text: `The Worlds qualifier begins. ${name(places[0])} are already through as champions, and seven clubs play for ${extraPlace ? 'three' : 'two'} more places.`,
  });
}

/** The league's clubs are known: build Worlds and move to it. */
function startWorlds(state: LeagueState): void {
  const entrants = worldsEntrants(state.qualifier!);
  for (const tid of entrants) ensureTeamStarters(state, tid);
  state.worlds = buildWorldsTournament(state, entrants[0], entrants[1], entrants[2], entrants[3]);
  state.worlds.qualifier = structuredClone(state.qualifier!);
  onWorlds(state, state.worlds, (ign, role, age) =>
    Object.assign(generatePlayer({ pid: 0, season: state.season, role, age, tid: -1, usedIgns: new Set(), champions: state.champions, settings: state.settings }), { ign })
  );
  state.phase = 'WORLDS';
  eventsWorldsStart(state, eventTools);
  state.events.push({
    id: `worlds-start-${state.season}`,
    season: state.season,
    day: state.day,
    type: 'playoffs',
    text: `WORLDS ${state.season} BEGINS! Sixteen clubs play five Swiss rounds, and the best eight go on to a knockout.`,
  });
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
    if (clashOn(next)) {
      playClashDay(next);
      return next;
    }
    const nextUnplayed = next.schedule.find((g) => !g.played);
    if (!nextUnplayed) {
      eventsRegularEnd(next, eventTools);
      holdAcademyWorlds(next);
      settleAnalystQuest(next, getStandings(next).findIndex((t) => t.tid === next.userTid) + 1);
      next.playoffs = buildPlayoffBracket(next);
      next.regularAwards = computeRegularAwards(next);
      next.phase = 'PLAYOFFS';
      recoverLeagueFatigue(next, 100);
      noteWear(next);
      clearMatchPlan(next);
      syncSeriesCalls(next);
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
    // Snapshot pre-day power ranks for live delta arrows
    if (next.day > 0 && targetDay % 2 === 1) {
      const pr = computePowerRankings(next, 60);
      next.prevPowerRanks = Object.fromEntries(pr.map((r) => [r.tid, r.rank]));
    }
    if (next.teams.some((t) => t.wins + t.losses > 0)) {
      const beforeStandings = getStandings(next);
      next.prevStandingsRanks = Object.fromEntries(beforeStandings.map((t, idx) => [t.tid, idx + 1]));
    }
    next.day = targetDay;
    const todaysGames = next.schedule.filter((g) => g.day === targetDay && !g.played);
    settleSeasonPlans(next);
    lapsePress(next);
    beforeMatchDay(next, targetDay, eventTools);
    const wasRivalryWeek = Boolean(
      next.seasonEvents?.billed &&
      next.seasonEvents.billed.day === targetDay &&
      next.seasonEvents.billed.tids.includes(next.userTid)
    );
    // Fixed before the first match of the day, so results can't change them
    const impCap = importCap(next);
    const firstFives = new Map<number, Player[]>();
    const fives = new Map<number, Player[]>();
    for (const sg of todaysGames) {
      for (const tid of [sg.blueTid, sg.redTid]) {
        const first = ensureTeamStarters(next, tid);
        firstFives.set(tid, first);
        fives.set(tid, debutLineup(next, tid, regularLineup(next, tid, eventLineup(next, tid, first), impCap)));
      }
    }
    const onBooks = new Map(next.players.map((p) => [p.pid, p]));
    const desk = openAnalystDesk(next, new Map([...fives].map(([tid, five]) => [tid, five.map((p) => onBooks.get(p.pid) ?? p)])));

    const place = () => getStandings(next).findIndex((t) => t.tid === next.userTid) + 1;
    const placeBefore = place();

    for (const sg of todaysGames) {
      const blueTeam = next.teams.find((t) => t.tid === sg.blueTid)!;
      const redTeam = next.teams.find((t) => t.tid === sg.redTid)!;
      const blueStarters = fives.get(sg.blueTid)!;
      const redStarters = fives.get(sg.redTid)!;

      const plans: [GamePlan, GamePlan] = [planFor(next, blueTeam, redTeam, targetDay), planFor(next, redTeam, blueTeam, targetDay)];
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
        context: {
          progress: targetDay / next.schedule[next.schedule.length - 1].day,
          foes: matchFoes(next, sg.blueTid, sg.redTid),
          ...metaContext(next, sg.blueTid, sg.redTid, false, undefined, plans, blueStarters, redStarters),
        },
      });
      game.analystOdds = getAnalystOdds(desk, sg.blueTid, sg.redTid);

      markSubs(game.blue, firstFives.get(sg.blueTid)!);
      markSubs(game.red, firstFives.get(sg.redTid)!);
      explain(next, game, blueStarters, redStarters, plans);
      for (const team of [blueTeam, redTeam]) notePlan(next, team);

      sg.played = true;
      sg.gid = game.gid;
      next.games.push(game);
      recordGameStatsIntoState(next, game);
      applyRegularFatigue(next, sg.blueTid, new Set(blueStarters.map((p) => p.pid)));
      applyRegularFatigue(next, sg.redTid, new Set(redStarters.map((p) => p.pid)));
      spendPressEdges(next, game);
    }

    const mine = next.games.find((g) => g.why && g.season === next.season && g.day === targetDay);
    // The table means nothing until a few matches are in
    if (mine && targetDay > 3) mine.moved = [placeBefore, place()];

    runGrowthCheckpoint(next, targetDay);

    if (targetDay === CLASH_DAY) {
      recoverLeagueFatigue(next, 25);
      next.events.push(...holdMidseason(next));
      awardEpithets(next);
      reviewPlansMidseason(next);
      academyMidseason(next);
      aiCallUps(next);
    }
    // Offers last one match day
    next.tradeOffers = [];
    delete next.buyoutBid;
    openEvening(next);
    openMystery(next);
    if (targetDay === CLASH_DAY) runAiBuyouts(next, tidyRoster);
    if (TRADE_DAYS.includes(targetDay)) {
      runTradeWindow(next);
      gmComesCalling(next);
    }

    // Refresh strategies & check star ambition / trade requests periodically during the regular season
    if (targetDay % 5 === 0 || targetDay === CLASH_DAY) {
      refreshAllTeamStrategies(next);
      const ambEvents = evaluateStarAmbition(next);
      next.events.push(...ambEvents);
    }

    afterMatchDay(next, targetDay, eventTools);
    academyAfterDay(next, targetDay);
    benchAfterDay(next);

    const userDayGame = next.games.find(
      (g) =>
        g.season === next.season &&
        g.day === targetDay &&
        !g.playoffs &&
        (g.blue.tid === next.userTid || g.red.tid === next.userTid)
    );
    if (userDayGame) evaluatePressAfterGame(next, userDayGame, { wasRivalryWeek });

    playAbroad(next, targetDay);
    if (targetDay === CLASH_DAY) openClash(next);
    updateHomeHighlights(next);

    // Auto-transition to playoffs once regular season schedule finishes
    if (next.schedule.every((g) => g.played)) settleSquads(next);
    if (next.schedule.every((g) => g.played)) {
      eventsRegularEnd(next, eventTools);
      holdAcademyWorlds(next);
      settleAnalystQuest(next, getStandings(next).findIndex((t) => t.tid === next.userTid) + 1);
      next.playoffs = buildPlayoffBracket(next);
      next.regularAwards = computeRegularAwards(next);
      next.phase = 'PLAYOFFS';
      recoverLeagueFatigue(next, 100);
      noteWear(next);
      clearMatchPlan(next);
      syncSeriesCalls(next);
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

  if (state.phase === 'WORLDS_QUALIFIER') {
    let cur = state;
    const open = cur.qualifier!.series.filter((s) => s.winnerTid === undefined && s.highSeedTid >= 0 && s.lowSeedTid >= 0);
    for (const ser of open) cur = simPlayoffGame(cur, ser.id).nextState;
    return cur;
  }

  if (state.phase === 'WORLDS') {
    let cur = state;
    const active = cur.worlds?.series.filter((s) => !s.winnerId && s.blueId && s.redId) ?? [];
    if (active.length === 0) {
      return simRemainingWorlds(cur);
    }
    for (const ser of active) {
      cur = simWorldsGame(cur, ser.id).nextState;
      if (cur.phase !== 'WORLDS') break;
    }
    return cur;
  }

  if (state.phase === 'FREE_AGENCY' && isMultiDayFaActive(state)) {
    return advanceFreeAgencyDay(state);
  }

  return advancePhase(state);
}

export function simDays(state: LeagueState, count: number): LeagueState {
  let cur = state;
  const startPhase = state.phase;
  for (let i = 0; i < count; i++) {
    cur = simNextDay(cur === state ? cur : reuse(cur));
    if (cur.phase !== startPhase) break;
  }
  return cur;
}

export function simToPhaseEnd(state: LeagueState): LeagueState {
  let cur = state;
  const startPhase = state.phase;
  let guard = 0;
  while (cur.phase === startPhase && guard < 40) {
    cur = simNextDay(cur === state ? cur : reuse(cur));
    guard++;
  }
  return cur;
}

/**
 * Optimal 5-slot roster auto-sorter:
 * Uses lossless per-slot dominance reduction and exact branch-and-bound DFS to find
 * the globally optimal starting 5 across [TOP, JGL, MID, ADC, SUP] for the entire
 * roster (respecting import limits when enforced), then sorts the bench by OVR.
 */
export function autoSortTeamRosterInPlace(
  players: Player[],
  tid: number,
  importOpts?: ImportSortOpts
): void {
  const roster = players.filter((p) => p.tid === tid);
  if (roster.length === 0) return;

  const enforceCap = Boolean(importOpts && importOpts.importLimit < UNLIMITED_IMPORTS);
  const slotsToFill = Math.min(5, roster.length);

  type SlotOption = { p: Player; score: number; isNatural: boolean; isImp: boolean };

  const scoreForSlot = (p: Player, role: Role): number =>
    p.ratings.ovr * getRoleFitMultiplier(p, role) + (p.role === role ? 1.5 : 0);

  const cmpOption = (a: SlotOption, b: SlotOption): number => {
    if (Math.abs(b.score - a.score) > 1e-9) return b.score - a.score;
    if (a.isNatural !== b.isNatural) return a.isNatural ? -1 : 1;
    if (b.p.ratings.ovr !== a.p.ratings.ovr) return b.p.ratings.ovr - a.p.ratings.ovr;
    return a.p.pid - b.p.pid;
  };

  const buildSlotOptions = (limit: number | null): SlotOption[][] => {
    const out: SlotOption[][] = [];
    for (let slot = 0; slot < slotsToFill; slot++) {
      const role = ROLES[slot];
      const all: SlotOption[] = roster
        .map((p) => ({
          p,
          score: scoreForSlot(p, role),
          isNatural: p.role === role,
          isImp: limit !== null ? !isResident(p, importOpts!.team) : false,
        }))
        .sort(cmpOption);

      if (limit === null) {
        out.push(all.slice(0, slotsToFill));
      } else {
        const res = all.filter((o) => !o.isImp).slice(0, slotsToFill);
        const maxImpKeep = limit > 0 ? Math.min(slotsToFill, limit) : 0;
        const imps = maxImpKeep > 0 ? all.filter((o) => o.isImp).slice(0, maxImpKeep) : [];
        out.push([...res, ...imps].sort(cmpOption));
      }
    }
    return out;
  };

  const solve = (limit: number | null): { score: number; assignment: Player[] } => {
    const slotOptions = buildSlotOptions(limit);
    const suffixMax = new Array<number>(slotsToFill + 1).fill(0);
    for (let s = slotsToFill - 1; s >= 0; s--) {
      suffixMax[s] = suffixMax[s + 1] + (slotOptions[s][0]?.score ?? 0);
    }

    let bestScore = -Infinity;
    let bestAssignment: Player[] = [];
    const usedPids = new Set<number>();
    const current: Player[] = [];

    const dfs = (slot: number, scoreSoFar: number, importsUsed: number) => {
      if (bestScore > -Infinity && scoreSoFar + suffixMax[slot] <= bestScore + 1e-9) return;
      if (slot === slotsToFill) {
        if (bestScore === -Infinity || scoreSoFar > bestScore + 1e-9) {
          bestScore = scoreSoFar;
          bestAssignment = [...current];
        }
        return;
      }
      const options = slotOptions[slot];
      for (let i = 0; i < options.length; i++) {
        const opt = options[i];
        if (usedPids.has(opt.p.pid)) continue;
        const nextImp = importsUsed + (opt.isImp ? 1 : 0);
        if (limit !== null && nextImp > limit) continue;
        usedPids.add(opt.p.pid);
        current.push(opt.p);
        dfs(slot + 1, scoreSoFar + opt.score, nextImp);
        current.pop();
        usedPids.delete(opt.p.pid);
      }
    };

    dfs(0, 0, 0);
    return { score: bestScore, assignment: bestAssignment };
  };

  let res = solve(enforceCap ? importOpts!.importLimit : null);
  if (res.assignment.length === 0) res = solve(null);
  const bestAssignment =
    res.assignment.length > 0
      ? res.assignment
      : [...roster].sort((a, b) => b.ratings.ovr - a.ratings.ovr).slice(0, slotsToFill);

  const assignedIds = new Set(bestAssignment.map((p) => p.pid));
  bestAssignment.forEach((p, idx) => {
    p.rosterSlot = idx;
  });

  const bench = roster
    .filter((p) => !assignedIds.has(p.pid))
    .sort((a, b) => b.ratings.ovr - a.ratings.ovr);
  bench.forEach((p, idx) => {
    p.rosterSlot = slotsToFill + idx;
  });
}

export function autoSortTeamRoster(state: LeagueState, tid: number): LeagueState {
  const next = cloneState(state);
  const team = next.teams.find((t) => t.tid === tid);
  const opts = team ? { team, importLimit: importCap(next) } : undefined;
  const roster = next.players.filter((p) => p.tid === tid);
  if (roster.length >= 5) {
    autoSortTeamRosterInPlace(next.players, tid, opts);
  } else {
    // Short of five: seat each player by role, so the right slot is the one left open
    for (const p of roster) p.rosterSlot = NEW_ARRIVAL_SLOT;
    repairRosterSlots(next.players, tid, opts);
  }
  return next;
}

/** First season a deal signed now covers. After Worlds, new deals start next season. */
export function firstContractSeason(state: LeagueState): number {
  return state.season + (state.phase === 'RESIGNING' || state.phase === 'FREE_AGENCY' ? 1 : 0);
}

function runAiOffseasonSignings(state: LeagueState): void {
  const skipUser = !state.settings.spectatorMode;

  for (const team of state.teams) {
    if (skipUser && team.tid === state.userTid) continue;

    const importOpts = { team, importLimit: importCap(state) };
    autoSortTeamRosterInPlace(state.players, team.tid, importOpts);

    const join = (pick: Player, amount: number, years: number, why: string) => {
      pick.tid = team.tid;
      pick.rosterSlot = state.players.filter((p) => p.tid === team.tid).length;
      pick.yearsWithTeam = 0;
      pick.yearsStarted = 0;
      pick.contract = {
        amount,
        exp: firstContractSeason(state) + years - 1,
      };
      applyImportRamp(state, pick, team);
      pick.storyline.push({
        id: `sign-${state.season}-${pick.pid}-${team.tid}`,
        season: state.season,
        day: state.day,
        type: 'signing',
        text: `Signed a ${years}yr / $${amount}K deal with ${team.name} ${why}.`,
        pids: [pick.pid],
        tids: [team.tid],
      });
      autoSortTeamRosterInPlace(state.players, team.tid, importOpts);
    };

    for (let pass = 0; pass < 2; pass++) {
      const starters = getTeamStarters(state.players, team.tid);
      const roleStrengths = ROLES.map((role, slot) => {
        const cur = starters[slot];
        const eff = cur ? cur.ratings.ovr * getRoleFitMultiplier(cur, role) : 0;
        return { role, slot, eff, missing: !cur || cur.role !== role };
      }).sort((a, b) => a.eff - b.eff);

      for (const need of roleStrengths) {
        const payroll = getTeamPayroll(state, team.tid);
        const rosterCount = state.players.filter((p) => p.tid === team.tid).length;
        // Hard cap: a team over the cap may still fill an empty role with a cheap player at the minimum
        const offerFor = (p: Player): number | null => {
          const { minContract, maxContract, salaryCap, capType } = state.settings;
          const { amount } = calcContractDemand(p, minContract, maxContract);
          const cash = canAfford(state, team.tid, amount + (need.missing ? 0 : AI_RESERVE));
          if (cash && (capType !== 'hard' || payroll + amount <= salaryCap)) return amount;
          return need.missing && amount <= minContract * 2 ? minContract : null;
        };
        if (pass === 0 && !need.missing && need.eff >= 45) continue;
        if (pass === 1 && (rosterCount >= 7 || need.eff >= 54)) continue;

        const roleMatches = state.players
          .filter((p) => p.tid === -1)
          .filter((p) => p.role === need.role || p.secondaryRole === need.role)
          .filter((p) => offerFor(p) !== null);
        const capMatches = roleMatches.filter((p) =>
          canAiSignImport(state, team, p, starters[need.slot])
        );
        const candidates = (capMatches.length > 0 || !need.missing ? capMatches : roleMatches).sort(
          (a, b) => {
            const fitA = getRoleFitMultiplier(a, need.role);
            const fitB = getRoleFitMultiplier(b, need.role);
            const scoreA = calcPlayerValue(a) * fitA + planLean(a, team.strategy) + (a.role === need.role ? 8 : 0);
            const scoreB = calcPlayerValue(b) * fitB + planLean(b, team.strategy) + (b.role === need.role ? 8 : 0);
            return scoreB - scoreA;
          }
        );

        const pick = candidates[0];
        if (!pick) continue;
        const pickEff = pick.ratings.ovr * getRoleFitMultiplier(pick, need.role);
        if (pass === 1 && pickEff <= need.eff + 2 && pick.ratings.pot < 62) continue;

        const demand = calcContractDemand(pick, state.settings.minContract, state.settings.maxContract);
        const amount = offerFor(pick) ?? demand.amount;
        join(pick, amount, demand.years, `to strengthen ${need.role}`);
      }
    }

    // Starters who play every match are worn by the playoffs, so keep subs to rotate in
    while (state.players.filter((p) => p.tid === team.tid).length < 5 + SUBS_NEEDED) {
      const { minContract, maxContract, salaryCap, capType } = state.settings;
      const roster = state.players.filter((p) => p.tid === team.tid);
      const covered = new Set(roster.filter((p) => p.rosterSlot >= 5).map((p) => p.role));
      const payroll = getTeamPayroll(state, team.tid);
      const pick = state.players
        .filter((p) => p.tid === -1 && canAiSignImport(state, team, p, undefined))
        .map((p) => ({ p, demand: calcContractDemand(p, minContract, maxContract) }))
        .filter(
          ({ demand }) =>
            canAfford(state, team.tid, demand.amount + AI_RESERVE) &&
            (capType !== 'hard' || payroll + demand.amount <= salaryCap)
        )
        .sort(
          (a, b) =>
            Number(covered.has(a.p.role)) - Number(covered.has(b.p.role)) ||
            calcPlayerValue(b.p) - calcPlayerValue(a.p)
        )[0];
      if (!pick) break;
      join(pick.p, pick.demand.amount, pick.demand.years, 'to add bench depth');
    }

    autoSortTeamRosterInPlace(state.players, team.tid, importOpts);
  }
}

/** Say so when the user starts a season without the subs to rest anybody. Mutates. */
function warnThinBench(state: LeagueState): void {
  if (state.settings.spectatorMode) return;
  const subs = state.players.filter((p) => p.tid === state.userTid).length - 5;
  if (subs >= SUBS_NEEDED) return;
  state.events.push({
    id: `thin-bench-${state.season}`,
    season: state.season,
    day: state.day,
    type: 'league',
    text: `Thin bench: ${subs <= 0 ? 'no substitutes' : 'one substitute'}. Starters who play more matches than their stamina allows play worse, so sign ${SUBS_NEEDED - Math.max(0, subs)} more.`,
    tids: [state.userTid],
  });
}

/** Cash an AI team tries to keep back under a real budget. */
const AI_RESERVE = 250;

/** Rookies per offseason, enough to replace retirements across 16 teams. */
export const ROOKIE_CLASS_SIZE = 24;

/**
 * Add next season's rookies to free agency. They start raw (34 to 46 OVR), with 5 to 7 at 70+ POT
 * and about 1 of those at 80+. Academies raise the rest of each generation. A ready-now rookie turns up about once every four years.
 */
export function addRookieClass(state: LeagueState): void {
  const usedIgns = new Set(state.players.map((p) => p.ign.toLowerCase()));
  const elite = randItem([0, 1, 1, 2]);
  const strong = randInt(5, 7);
  const pots = Array.from({ length: ROOKIE_CLASS_SIZE }, (_, i) =>
    i < elite ? randInt(80, 89) : i < strong ? randInt(70, 79) : randInt(48, 69)
  );
  const readyNow = Math.random() < 0.25 ? randInt(0, strong - 1) : -1;
  // Strong and weak generations take turns. A fixed history keeps its own.
  const era = state.world === 'fixed' ? 0 : rookieEra(state.season);
  if (era) pots.forEach((pot, i) => (pots[i] = Math.max(45, Math.min(95, pot + era))));
  // Roles rotate from a random start so the best prospects aren't always the same position
  const roleOffset = randInt(0, 4);
  pots.forEach((targetPot, i) => {
    state.players.push(
      generatePlayer({
        pid: state.nextPid++,
        season: state.season + 1,
        role: ROLES[(i + roleOffset) % 5],
        age: randInt(17, 20),
        targetOvr: i === readyNow ? randInt(50, 56) : randInt(34, 46),
        exactOvr: true,
        targetPot,
        archetype: randItem(['exciting_newbie', 'mechanical_prodigy', 'late_bloomer', 'lane_bully', 'teamfight_carry']),
        tid: -1,
        rosterSlot: 5,
        champions: state.champions,
        settings: state.settings,
        usedIgns,
      })
    );
  });
}

/** A new prospect for a given role, with the rating and potential already rolled. */
function makeRookie(state: LeagueState, role: Role, age: number, ovr: number, pot: number): Player {
  return generatePlayer({
    pid: state.nextPid,
    season: state.season + 1,
    role,
    age,
    targetOvr: ovr,
    exactOvr: true,
    targetPot: pot,
    tid: -1,
    rosterSlot: 5,
    champions: state.champions,
    settings: state.settings,
    usedIgns: new Set(state.players.map((p) => p.ign.toLowerCase())),
  });
}

/**
 * Advance cleanly through offseason phases -> next season!
 */
export function advancePhase(state: LeagueState): LeagueState {
  const next = cloneState(state);

  if (next.phase === 'PRESEASON') {
    lapsePress(next);
    // A sacked manager who never chose gets the first club on offer
    if (next.owner?.jobOffers) settleIntoClub(next, next.owner.jobOffers[0].tid);
    // Make sure user and AI teams have valid 5-man rosters
    rivalsFinish(next);
    runAiOffseasonSignings(next);
    for (const t of next.teams) {
      ensureTeamStarters(next, t.tid);
    }
    // The season starts now, so the bench fills whatever the user left open
    const mine = next.teams.find((t) => t.tid === next.userTid);
    if (mine && isUserManaged(next, mine.tid)) {
      repairRosterSlots(next.players, mine.tid, { team: mine, importLimit: importCap(next) });
    }
    stockAiAcademies(next);
    aiAcademyLoans(next);
    aiCallUps(next);
    payAcademies(next);
    paySalaries(next);
    // Coach's call follows the roster the season starts with
    const own = next.teams.find((t) => t.tid === next.userTid);
    if (own) own.style = bestStyle(next, own.tid);
    // Analysts make their picks once rosters are set
    addSeasonPreview(next);
    offerProveWrong(next);
    delete next.comebackOffer;
    settleHeirs(next);
    for (const t of next.teams) assignNumbers(next, t.tid);
    dareGhosts(next);
    writeLetters(next);
    eventsSeasonStart(next, eventTools);
    openAbroad(next);
    recoverLeagueFatigue(next, 100);
    next.restRule = true;
    warnThinBench(next);
    next.phase = 'REGULAR_SEASON';
    lockRosters(next);
    return next;
  }

  if (next.phase === 'REGULAR_SEASON') {
    return simToPhaseEnd(next);
  }

  if (next.phase === 'PLAYOFFS' || next.phase === 'WORLDS_QUALIFIER') {
    return simToPhaseEnd(next);
  }

  if (next.phase === 'WORLDS_PREP') {
    // The window opens after the playoff awards, for a club that still has something to play for
    if (!windowOpen(next) && userPlace(next) !== undefined) openWindow(next);
    else startQualifier(next);
    syncSeriesCalls(next);
    return next;
  }

  if (next.phase === 'WORLDS') {
    return simRemainingWorlds(next);
  }

  if (next.phase === 'RESIGNING') {
    lapsePress(next);
    eventsResigning(next, eventTools);
    settleBeforeFreeAgency(next);
    settleKids(next);
    patchMeta(next);
    namePatch(next);
    fadeSignatures(next);
    // AI teams auto-re-sign key expiring players (except restless stars requesting a trade!)
    const skipUser = !next.settings.spectatorMode;
    const { minContract, maxContract, salaryCap, capType } = next.settings;
    // Under a hard cap, teams re-sign their best players first until the money runs out
    const committed = new Map(
      next.teams.map((t) => [
        t.tid,
        next.players
          .filter((p) => (p.tid === t.tid && p.contract.exp > next.season) || (p.tid === -3 && p.academyTid === t.tid))
          .reduce((sum, p) => sum + p.contract.amount, 0),
      ])
    );
    const byValue = [...next.players].sort((a, b) => calcPlayerValue(b) - calcPlayerValue(a));
    const star = byValue.find((p) => p.tid === next.userTid && p.contract.exp <= next.season && p.ratings.ovr >= choiceSplit.STAR_OVR);
    if (star) {
      startTimeline(next, [star.pid], []);
      splitWorld(state, next, { kind: 'let_go', out: [star.pid], in: [] });
    }
    for (const p of byValue) {
      if (p.tid < 0) continue;
      if (p.contract.exp > next.season) continue;

      if (skipUser && p.tid === next.userTid) {
        rememberDeparture(next, p, 'let_go');
        p.tid = -1;
        p.rosterSlot = 5;
        p.yearsWithTeam = 0;
        p.yearsStarted = 0;
        continue;
      }

      if (p.tradeRequested) {
        p.tid = -1;
        p.rosterSlot = 5;
        p.yearsWithTeam = 0;
        p.yearsStarted = 0;
        p.tradeRequested = false;
        continue;
      }

      const demand = calcContractDemand(p, minContract, maxContract);
      demand.amount = Math.max(minContract, Math.round(demand.amount * homegrownPrice(p, p.tid) * (1 + titleRaise(next, p))));
      const corner = aiCornerstone(next, p);
      if (corner) Object.assign(demand, { amount: cornerstonePrice(demand.amount, minContract), years: CORNERSTONE_YEARS });
      if (p.refusesTid === p.tid) {
        p.tid = -1;
        p.rosterSlot = 5;
        p.yearsWithTeam = 0;
        p.yearsStarted = 0;
        continue;
      }
      const payroll = committed.get(p.tid) ?? 0;
      const cash = next.teams.find((t) => t.tid === p.tid)?.cash ?? 0;
      const affordable =
        (capType !== 'hard' || payroll + demand.amount <= salaryCap) &&
        (!hasBudget(next) || payroll + demand.amount + AI_RESERVE <= cash);
      const keep = wantsToKeep(p, next.teams.find((t) => t.tid === p.tid)?.strategy);
      if (keep && affordable) {
        const retool = next.teams.find((t) => t.tid === p.tid)?.strategy === 'retool_2_3y';
        const terms =
          hasBudget(next) && retool && likesBonus(next, p)
            ? bonusTerms(demand.amount, minContract)
            : { amount: demand.amount };
        committed.set(p.tid, payroll + terms.amount);
        p.contract = { ...terms, exp: next.season + demand.years };
        if (corner) makeCornerstone(next, p);
      } else {
        p.tid = -1;
        p.rosterSlot = 5;
        p.yearsWithTeam = 0;
        p.yearsStarted = 0;
      }
    }

    for (const t of next.teams) tidyRoster(next, t.tid);

    const firstRookie = next.nextPid;
    addRookieClass(next);
    announceRookieEra(next);
    const rookiePids = next.players.filter((p) => p.pid >= firstRookie).map((p) => p.pid);
    applyOrigin(next, rookiePids, makeRookie);
    addChild(next, rookiePids);
    onRookies(next, rookiePids);
    // The youth round picks from next season's kids, so they have to be here first
    refreshProspects(next, next.season + 1);
    startDraft(next, rookiePids);

    next.phase = 'FREE_AGENCY';
    openFreeAgencyWindow(next);
    rivalsGoFirst(next);
    eventsFreeAgencyOpen(next, eventTools);
    openWinterMarket(next);
    openListings(next);
    return next;
  }

  if (next.phase === 'FREE_AGENCY') {
    lapsePress(next);
    eventsFreeAgencyClose(next, eventTools);
    // Any picks the user skipped are made for them
    runDraft(next, true);
    // AI completes rosters
    settleIntlBid(next);
    rivalsFinish(next);
    runAiCrossRegionBuyouts(next);
    runAiListedBuyouts(next);
    clearListings(next);
    runAiOffseasonSignings(next);
    settleFreeAgencyPromises(next);

    // Run interactive offseason progression (mentors, playing time, the club's choices, breakthroughs)
    concludeSeasonLoans(next);
    announceWear(next);
    const { report, events } = runOffseasonProgression(next);
    next.lastProgressionReport = report;
    next.progressionHistory = {
      ...(next.progressionHistory ?? {}),
      [next.season + 1]: report,
    };
    next.events.push(...events);

    learnFromHeirlooms(next);

    // Process Retirements & Hall of Fame
    for (const p of next.players) {
      const retireProb = calcRetirementChance(next, p);

      if (retireProb > 0 && Math.random() < retireProb) {
        const prevTid = p.tid;
        p.tid = -2;
        p.retiredYear = next.season;
        const hofEval = evaluateHallOfFame(p);
        p.hof = hofEval.eligible;
        const notable = isNotableRetiree(next, p);
        const blurb = notable ? buildCareerBlurb(next, p) : '';
        const ev: TimelineEvent = {
          id: `ret-${next.season}-${p.pid}`,
          season: next.season + 1,
          day: 0,
          type: 'retirement',
          text: p.hof
            ? `${p.ign} retired at age ${p.age} — Inducted into the Hall of Fame! ${blurb}`
            : notable
              ? `${p.ign} retired at age ${p.age}. ${blurb}`
              : `${p.ign} retired at age ${p.age}.`,
          pids: [p.pid],
          tids: prevTid >= 0 ? [prevTid] : undefined,
        };
        p.storyline.push(ev);
        storyFarewell(next, p);
        const club = legacyClub(p);
        if (club !== undefined) retireNumber(next, p, club);
        onRetire(next, p, prevTid);
        if (p.hof || notable || prevTid === next.userTid) {
          next.events.push(ev);
        }
      }
    }

    // Clean invalid mentor pairs, and fill slots left by retirements
    for (const t of next.teams) {
      t.mentorPairs = []; // pairs last one season
      dropDepartedDevSlots(next, t.tid);
      tidyRoster(next, t.tid);
    }

    openLetters(next);
    grantWishes(next);
    offerComeback(next, tidyRoster);

    writeReport(next);
    writeSeasonReview(next);
    storyRetrospective(next);

    // Keep this season's stats before rosters and the calendar move on
    awardEpithets(next);
    writeChronicle(next);
    saveSeasonSummary(next);
    graduateAcademies(next);

    // International rivals age, turn over and keep pace with the league's best teams
    evolveInternationalRivals(next);
    coolRivalriesForOffseason(next);

    // Advance to next season!
    next.season += 1;
    next.day = 0;
    delete next.prevStandingsRanks;
    delete next.homeHighlights;
    for (const t of next.teams) {
      t.wins = 0;
      t.losses = 0;
    }
    next.playoffs = [];
    next.worlds = undefined;
    delete next.clash;
    next.schedule = generateRegularSeasonSchedule(next.teams, next.season);
    refreshAllTeamStrategies(next);
    eventsNewSeason(next);
    // Refresh franchise quests (check Youth Breakthrough completion & spawn new seasonal quests)
    refreshFranchiseQuests(next);

    next.phase = 'PRESEASON';
    storyTurn(next, makeLegendPlayer, tidyRoster);
    onNewSeason(next);
    academyGrowth(next);
    openOwnerMeeting(next);
    openChapter(next);
    next.events.push({
      id: `newseason-${next.season}`,
      season: next.season,
      day: 0,
      type: 'league',
      text: `Season ${next.season} Preseason has arrived! Review offseason progression, set the season’s aim and your staff’s work, then play the first match.`,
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
  if (swapImportProblem(state, tid, pidA, pidB)) return state;
  const next = cloneState(state);
  const a = next.players.find((p) => p.pid === pidA && p.tid === tid);
  const b = next.players.find((p) => p.pid === pidB && p.tid === tid);
  if (!a || !b) return state;
  numberRoster(next, tid);
  const tmp = a.rosterSlot;
  a.rosterSlot = b.rosterSlot;
  b.rosterSlot = tmp;
  return next;
}

/** Number the roster exactly as it is shown, so duplicate slots can't turn a move into a no-op. */
function numberRoster(state: LeagueState, tid: number): void {
  const roster = state.players
    .filter((p) => p.tid === tid)
    .sort((x, y) => x.rosterSlot - y.rosterSlot);
  const lineup = lineupSlots(roster);
  roster.filter((p) => !lineup.includes(p)).forEach((p, idx) => (p.rosterSlot = 5 + idx));
}

/** Put a player into an open starter slot. A starter who moves leaves their old slot open. */
export function moveToOpenSlot(state: LeagueState, tid: number, pid: number, slot: number): LeagueState {
  if (slot < 0 || slot > 4 || openSlotImportProblem(state, tid, pid)) return state;
  const next = cloneState(state);
  const player = next.players.find((p) => p.pid === pid && p.tid === tid);
  if (!player || next.players.some((p) => p.tid === tid && p.rosterSlot === slot)) return state;
  numberRoster(next, tid);
  player.rosterSlot = slot;
  numberRoster(next, tid);
  return next;
}

/** Sorts a new arrival behind the current bench until the roster is tidied. */
export const NEW_ARRIVAL_SLOT = 99;

export function signFreeAgent(
  state: LeagueState,
  tid: number,
  pid: number,
  customAmount?: number,
  customYears?: number,
  withBonus?: boolean
): { ok: boolean; error?: string; state: LeagueState } {
  const next = cloneState(state);
  const player = next.players.find((p) => p.pid === pid);
  const team = next.teams.find((t) => t.tid === tid);
  if (!player || !team) return { ok: false, error: 'Invalid player or team.', state };
  const locked = rosterLock(next);
  if (locked) return { ok: false, error: locked, state };
  if (player.tid !== -1 && !(next.phase === 'RESIGNING' && player.tid === tid)) {
    return { ok: false, error: 'Player is not available to sign.', state };
  }
  if (isDraftOpen(next) && next.phase === 'FREE_AGENCY' && next.draft!.pool.includes(pid)) {
    return { ok: false, error: `${player.ign} is in the rookie draft. Finish the draft first.`, state };
  }

  const demand =
    tid === next.userTid
      ? askingPrice(next, player)
      : calcContractDemand(player, next.settings.minContract, next.settings.maxContract);
  const years = customYears ?? demand.years;
  const terms =
    withBonus && hasBudget(next)
      ? bonusTerms(customAmount ?? demand.amount, next.settings.minContract)
      : undefined;
  if (terms && !likesBonus(next, player)) {
    return { ok: false, error: `${player.ign} wants safe money, not a bonus deal.`, state };
  }
  const amount = terms?.amount ?? customAmount ?? demand.amount;

  const payroll = getTeamPayroll(next, tid) - (player.tid === tid ? player.contract.amount : 0);
  if (next.settings.capType === 'hard' && payroll + amount > next.settings.salaryCap) {
    return {
      ok: false,
      error: `Exceeds Hard Salary Cap ($${next.settings.salaryCap}K). Current payroll: $${payroll}K.`,
      state,
    };
  }

  const isResign = player.tid === tid;
  const multiDay = !isResign && tid === next.userTid && isMultiDayFaActive(next);
  if (multiDay) {
    const dayCheck = canSignFreeAgentToday(next);
    if (!dayCheck.ok) return { ok: false, error: dayCheck.reason, state };
    if (next.freeAgency?.declinedToday?.includes(pid)) {
      return {
        ok: false,
        error: `${player.ign} already declined your offer today. Advance to the next FA day to try again.`,
        state,
      };
    }
  }
  const short = next.players.filter((p) => p.tid === tid).length < 5 && amount <= next.settings.minContract * 2;
  // An expiring contract isn't counted as owed, so the whole new salary must be free
  if (!short && !canAfford(next, tid, amount)) {
    return {
      ok: false,
      error: `Not enough cash. $${Math.max(0, spendable(next, tid))}K is free after salaries.`,
      state,
    };
  }
  const grudge = tid === next.userTid ? wontTakeCall(player, tid) : undefined;
  if (grudge) {
    return { ok: false, error: `${player.ign} won’t take your call. “${grudge.text}”`, state };
  }
  if (player.refusesTid === tid) {
    return { ok: false, error: `${player.ign} won’t sign with you again after the broken promise.`, state };
  }
  if (!isResign && tid === next.userTid && !next.settings.spectatorMode) {
    const odds = faSigningChance(next, player);
    if (odds.chance < 100 && Math.random() * 100 >= odds.chance) {
      if (multiDay && next.freeAgency) {
        next.freeAgency.declinedToday = [...(next.freeAgency.declinedToday ?? []), pid];
        next.freeAgency.dailyLog = [
          `Day ${next.freeAgency.day}: ${player.ign} turned down your offer (${odds.chance}% odds, FA Trust ${odds.trust}/100).`,
          ...(next.freeAgency.dailyLog ?? []),
        ].slice(0, 14);
      }
      return {
        ok: false,
        error: `${player.ign} turned down your offer (${odds.chance}% signing odds, FA Trust ${odds.trust}/100).`,
        state: next,
      };
    }
  }
  if (
    !isResign &&
    tid === next.userTid &&
    !next.settings.spectatorMode &&
    next.phase === 'FREE_AGENCY' &&
    next.draft?.pool.includes(pid)
  ) {
    const winner = contestRookie(next, player, amount);
    if (winner) {
      return {
        ok: false,
        error: `${player.ign} chose ${winner.team.name}’s offer of $${winner.amount}K over yours.`,
        state: next,
      };
    }
  }
  player.tid = tid;
  if (!isResign) {
    player.rosterSlot = NEW_ARRIVAL_SLOT;
    player.yearsWithTeam = 0;
    player.yearsStarted = 0;
    applyImportRamp(next, player, team);
    tidyRoster(next, tid);
  }
  player.contract = {
    amount,
    exp: firstContractSeason(next) + years - 1,
    ...(terms && { bonus: terms.bonus }),
  };
  if (isResign && tid === next.userTid) {
    remember(next, player, {
      id: `resign-${next.season}-${pid}`,
      good: true,
      weight: 1,
      text: `You wanted me back and re-signed me (${next.season}).`,
    });
  }
  chargeIfSeasonPaid(next, team, amount);

  if (tid === next.userTid && !next.settings.spectatorMode) recordPromise(next, player, tid);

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
  if (multiDay && next.freeAgency) {
    next.freeAgency.signedToday = true;
    honorFaPromiseOnSign(next, team, player);
  } else if (!isResign && tid === next.userTid && !next.settings.spectatorMode) {
    rivalsAnswer(next);
  }

  return { ok: true, state: next };
}

/** Advance one day inside the multi-day Free Agency window, letting AI rivals bid once. */
export function advanceFreeAgencyDay(state: LeagueState): LeagueState {
  if (state.phase !== 'FREE_AGENCY') return state;
  if (
    !state.freeAgency ||
    state.freeAgency.season !== state.season ||
    state.freeAgency.day >= state.freeAgency.totalDays
  ) {
    return advancePhase(state);
  }
  const next = cloneState(state);
  next.freeAgency!.day += 1;
  next.freeAgency!.signedToday = false;
  next.freeAgency!.declinedToday = [];
  rivalsAnswer(next);
  return next;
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
  if (isCornerstone(next, player) && !next.settings.enabled) return state;
  const waivePenaltyFree = noPenalty ?? next.settings.noReleasePenalty;

  if (team && !waivePenaltyFree) {
    team.cash = Math.max(0, team.cash - Math.round(player.contract.amount * 0.25));
  }

  if (prevTid === next.userTid) rememberDeparture(next, player, 'released');
  player.tid = -1;
  player.rosterSlot = 5;
  player.yearsWithTeam = 0;
  player.yearsStarted = 0;

  if (!next.rivalryTracker) next.rivalryTracker = createEmptyRivalryTracker();
  if (!next.rivalryTracker.formerTeamMap) next.rivalryTracker.formerTeamMap = {};
  const prevList = next.rivalryTracker.formerTeamMap[pid] ?? [];
  if (!prevList.includes(prevTid)) {
    next.rivalryTracker.formerTeamMap[pid] = [...prevList, prevTid];
  }

  if (team) {
    dropDepartedDevSlots(next, prevTid);
    tidyRoster(next, prevTid);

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
): {
  accepted: boolean;
  reason: string;
  aValue: number;
  bValue: number;
  capOk: boolean;
  contextDelta?: number;
  contextNotes?: string[];
  partnerProfile?: TeamTradeProfile;
} {
  if (aGivesPids.length === 0 && bGivesPids.length === 0) {
    return { accepted: false, reason: 'Select players on at least one side.', aValue: 0, bValue: 0, capOk: true };
  }
  const aPlayers = state.players.filter((p) => aGivesPids.includes(p.pid) && p.tid === teamATid);
  const bPlayers = state.players.filter((p) => bGivesPids.includes(p.pid) && p.tid === teamBTid);

  const cornerstone = [...aPlayers, ...bPlayers].find((p) => isCornerstone(state, p));
  if (cornerstone && !state.settings.enabled) {
    return {
      accepted: false,
      reason: `${cornerstone.ign} is a cornerstone and can’t be traded before season ${cornerstone.cornerstone!.until + 1}.`,
      aValue: 0,
      bValue: 0,
      capOk: true,
    };
  }

  const partnerTeam = state.teams.find((t) => t.tid === teamBTid);
  const partnerProfile = getTeamTradeProfile(state, teamBTid);
  const partnerStrategy = partnerProfile.strategy ?? computeTeamStrategy(state, teamBTid);

  const competitive = isCompetitive(state);
  // Strategy-aware valuation from AI partner's perspective!
  const aValue =
    Math.round(
      aPlayers.reduce((s, p) => s + calcTradeValue(p, partnerStrategy, false, competitive), 0) * 10
    ) / 10;
  const bValue =
    Math.round(
      bPlayers.reduce((s, p) => s + calcTradeValue(p, partnerStrategy, true, competitive), 0) * 10
    ) / 10;
  const ctx = calcTradeContextAdjustment(state, partnerProfile, aPlayers, bPlayers);
  const effectiveA = Math.round((aValue + ctx.delta) * 10) / 10;

  const ratio = tradeAcceptRatio(state);
  const capOk = isTradeCapOk(state, teamATid, teamBTid, aGivesPids, bGivesPids);

  if (state.settings.enabled && state.settings.forceTrades) {
    return {
      accepted: true,
      reason: 'God Mode: Force Trades enabled!',
      aValue,
      bValue,
      capOk: true,
      contextDelta: ctx.delta,
      contextNotes: ctx.notes,
      partnerProfile,
    };
  }

  if (!capOk) {
    return {
      accepted: false,
      reason: `Trade violates Hard Salary Cap ($${state.settings.salaryCap}K).`,
      aValue,
      bValue,
      capOk: false,
      contextDelta: ctx.delta,
      contextNotes: ctx.notes,
      partnerProfile,
    };
  }

  if (!isTradeRosterOk(state, teamBTid, aPlayers.length, bPlayers.length)) {
    return {
      accepted: false,
      reason: `${partnerTeam?.abbrev ?? 'They'} must keep between 5 and ${MAX_AI_ROSTER} players after the trade.`,
      aValue,
      bValue,
      capOk: true,
      contextDelta: ctx.delta,
      contextNotes: ctx.notes,
      partnerProfile,
    };
  }

  // AI (Team B) accepts if what it gets (+ cap/outlook/need context) meets its asking threshold
  if (effectiveA >= bValue * ratio) {
    return {
      accepted: true,
      reason:
        ctx.notes.length > 0
          ? `Both front offices like this deal (${ctx.notes[0]}).`
          : 'Both front offices like the value of this deal!',
      aValue,
      bValue,
      capOk: true,
      contextDelta: ctx.delta,
      contextNotes: ctx.notes,
      partnerProfile,
    };
  }
  const gap = Math.max(0.1, Math.round((bValue * ratio - effectiveA) * 10) / 10);
  const contested = competitive ? bPlayers.find((p) => pricedByMarket(p, partnerStrategy)) : undefined;
  return {
    accepted: false,
    reason: `They decline — you need roughly +${gap} more trade value.${contested ? ` Contenders would pay more for ${contested.ign} than this club would, so that sets the price.` : ''}`,
    aValue,
    bValue,
    capOk: true,
    contextDelta: ctx.delta,
    contextNotes: ctx.notes,
    partnerProfile,
  };
}

export function executeTrade(
  state: LeagueState,
  teamATid: number,
  teamBTid: number,
  aGivesPids: number[],
  bGivesPids: number[]
): { ok: boolean; error?: string; state: LeagueState } {
  const locked = rosterLock(state);
  if (locked) return { ok: false, error: locked, state };
  const evalRes = evaluateTrade(state, teamATid, teamBTid, aGivesPids, bGivesPids);
  if (!evalRes.accepted) {
    return { ok: false, error: evalRes.reason, state };
  }
  const next = cloneState(state);
  const teamA = next.teams.find((t) => t.tid === teamATid)!;
  const teamB = next.teams.find((t) => t.tid === teamBTid)!;
  if (teamATid === next.userTid) {
    const refusal = gmRefuses(next, teamBTid);
    if (refusal) return { ok: false, error: refusal, state: next };
  }

  const movedA: string[] = [];
  const movedB: string[] = [];

  if (teamATid === next.userTid || teamBTid === next.userTid) {
    const worth = (pids: number[]) =>
      next.players.filter((p) => pids.includes(p.pid)).reduce((n, p) => n + calcTradeValue(p, 'balanced', false, isCompetitive(next)), 0);
    const mineIsA = teamATid === next.userTid;
    noteTrade(next, mineIsA ? teamBTid : teamATid, worth(mineIsA ? bGivesPids : aGivesPids), worth(mineIsA ? aGivesPids : bGivesPids));
  }

  for (const pid of [...aGivesPids, ...bGivesPids]) {
    const p = next.players.find((x) => x.pid === pid);
    if (p && p.tid === next.userTid) {
      rememberDeparture(next, p, 'traded', p.tid === teamATid ? teamB.name : teamA.name);
    }
  }

  for (const pid of aGivesPids) {
    const p = next.players.find((x) => x.pid === pid && x.tid === teamATid);
    if (p) {
      p.tid = teamBTid;
      p.rosterSlot = NEW_ARRIVAL_SLOT;
      p.yearsWithTeam = 0;
      p.yearsStarted = 0;
      applyImportRamp(next, p, teamB);
      movedA.push(p.ign);
      if (!next.rivalryTracker) next.rivalryTracker = createEmptyRivalryTracker();
      if (!next.rivalryTracker.formerTeamMap) next.rivalryTracker.formerTeamMap = {};
      const fl = next.rivalryTracker.formerTeamMap[p.pid] ?? [];
      if (!fl.includes(teamATid)) next.rivalryTracker.formerTeamMap[p.pid] = [...fl, teamATid];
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
      p.rosterSlot = NEW_ARRIVAL_SLOT;
      p.yearsWithTeam = 0;
      p.yearsStarted = 0;
      applyImportRamp(next, p, teamA);
      movedB.push(p.ign);
      if (!next.rivalryTracker) next.rivalryTracker = createEmptyRivalryTracker();
      if (!next.rivalryTracker.formerTeamMap) next.rivalryTracker.formerTeamMap = {};
      const fl = next.rivalryTracker.formerTeamMap[p.pid] ?? [];
      if (!fl.includes(teamBTid)) next.rivalryTracker.formerTeamMap[p.pid] = [...fl, teamBTid];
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

  for (const p of next.players) {
    if (aGivesPids.includes(p.pid) || bGivesPids.includes(p.pid)) chargePremium(next, p);
  }

  for (const tid of [teamATid, teamBTid]) {
    dropDepartedDevSlots(next, tid);
    tidyRoster(next, tid);
  }
  if (teamATid === next.userTid) startTimeline(next, aGivesPids, bGivesPids);
  else if (teamBTid === next.userTid) startTimeline(next, bGivesPids, aGivesPids);
  const [gave, got] = teamATid === next.userTid ? [aGivesPids, bGivesPids] : [bGivesPids, aGivesPids];
  const big = next.players.some((p) => [...gave, ...got].includes(p.pid) && p.ratings.ovr >= choiceSplit.STAR_OVR);
  if (big && [teamATid, teamBTid].includes(next.userTid)) splitWorld(state, next, { kind: 'trade', out: gave, in: got });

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
      exactOvr: true,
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
    const prevTid = p.tid;
    p.tid = patch.tid;
    p.yearsWithTeam = 0;
    p.yearsStarted = 0;
    p.rosterSlot = patch.tid >= 0 ? NEW_ARRIVAL_SLOT : 5;
    dropDepartedDevSlots(next, prevTid);
    tidyRoster(next, prevTid);
    tidyRoster(next, patch.tid);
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

  p.skills = [...new Set([...calcSkills(p.ratings, p.role), ...(p.learnedSkills ?? [])])];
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

/**
 * Edit any franchise's name, abbreviation, colors, cash, or hype in God Mode.
 */
export function godModeEditTeam(
  state: LeagueState,
  tid: number,
  patch: {
    city?: string;
    mascot?: string;
    name?: string;
    abbrev?: string;
    color?: string;
    secondaryColor?: string;
    icon?: TeamIconId;
    cash?: number;
    hype?: number;
  }
): LeagueState {
  const next = cloneState(state);
  const team = next.teams.find((t) => t.tid === tid);
  if (!team) return state;
  if (patch.city !== undefined) team.city = patch.city.trim();
  if (patch.mascot !== undefined) team.mascot = patch.mascot.trim();
  if (patch.name !== undefined && patch.name.trim()) team.name = patch.name.trim();
  if (patch.abbrev !== undefined && patch.abbrev.trim()) {
    team.abbrev = patch.abbrev.trim().toUpperCase().slice(0, 5);
  }
  if (patch.color !== undefined) team.color = patch.color;
  if (patch.secondaryColor !== undefined) team.secondaryColor = patch.secondaryColor;
  if (patch.icon !== undefined) team.icon = patch.icon;
  if (patch.cash !== undefined && Number.isFinite(patch.cash)) {
    team.cash = Math.max(0, Math.round(patch.cash));
  }
  if (patch.hype !== undefined && Number.isFinite(patch.hype)) {
    team.hype = Math.max(0, Math.min(1, patch.hype));
  }
  team.customBranded = true;
  return next;
}

/**
 * BBGM-style Auto-Play N complete seasons hands-free (simulates Regular Season, Playoffs,
 * Worlds, Re-Signing, Free Agency & Offseason Progression cleanly).
 * The AI front office runs the user's team meanwhile. Otherwise nobody would re-sign or replace
 * its expiring players and the roster would empty out.
 */
export function godModeAutoPlaySeasons(state: LeagueState, seasonsCount: number): LeagueState {
  const count = clamp(Math.round(seasonsCount), 1, 15);
  const userSpectatorMode = state.settings.spectatorMode;
  let cur: LeagueState = cloneState(state);
  cur.settings.spectatorMode = true;
  const targetSeason = state.season + count;
  let guard = 0;

  while (cur.season < targetSeason && guard < count * 120) {
    if (cur.phase === 'PRESEASON') {
      cur = advancePhase(reuse(cur));
    } else if (cur.phase === 'REGULAR_SEASON' || cur.phase === 'PLAYOFFS' || cur.phase === 'WORLDS_QUALIFIER') {
      cur = simToPhaseEnd(reuse(cur));
    } else if (cur.phase === 'WORLDS') {
      cur = simRemainingWorlds(reuse(cur));
    } else {
      // WORLDS_PREP / RESIGNING / FREE_AGENCY
      cur = advancePhase(reuse(cur));
    }
    guard++;
  }
  return { ...cur, settings: { ...cur.settings, spectatorMode: userSpectatorMode } };
}

/**
 * Rebalance an existing saved league's players from older inflated OVRs (~62 avg)
 * to the BBGM scale (50s avg, 60s great, 70s star, 80s superstar, 90-100 generational)
 * without losing your playtest history! Preserves God Mode >100 players untouched.
 */
export function rebalanceExistingLeagueRatings(state: LeagueState): LeagueState {
  const next = cloneState(state);
  const active = next.players.filter((p) => p.tid >= 0 && !p.godModeEdited);
  if (active.length === 0) return next;
  const avgOvr = active.reduce((s, p) => s + p.ratings.ovr, 0) / active.length;
  const delta = Math.round(52 - avgOvr);
  if (Math.abs(delta) < 2) return next;

  for (const p of next.players) {
    if (p.tid === -2 || p.godModeEdited || p.ratings.ovr > 100) continue;
    for (const key of RATING_KEYS) {
      p.ratings[key] = limitRating(p.ratings[key] + delta, false);
    }
    p.ratings.ovr = calcOvr(p.ratings, p.role);
    p.ratings.pot = limitRating(Math.max(p.ratings.ovr, p.ratings.pot + delta), false);
    p.skills = [...new Set([...calcSkills(p.ratings, p.role), ...(p.learnedSkills ?? [])])];
    if (p.ratingsHistory.length > 0) {
      p.ratingsHistory[p.ratingsHistory.length - 1] = { ...p.ratings };
    }
  }

  return next;
}
