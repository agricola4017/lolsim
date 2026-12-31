import { ACADEMY_LEVELS, ACADEMY_MOLD_INFO, academyLevel } from './academy';
import { loanLeagueStats } from './academyLoans';
import { decisionsOf, GROW_SHIFT, growthLifts, liftOdds, rollWithLifts, spendRivalToken } from './decisions';
import { grantResidencyIfReady } from './imports';
import {
  processOffseasonRoleAdaptation,
  ROLE_ADAPT_KEYS,
  ROLE_SWAP_SEASONS,
} from './roleAdaptation';
import { ABROAD_TID } from './transfers';
import {
  ARCHETYPE_LABELS,
  GamePlan,
  GrowthChoice,
  LeagueState,
  Player,
  PlayerRatings,
  ProgressionReportEntry,
  RatingKey,
  ROLES,
  SkillBadge,
  Team,
  TimelineEvent,
} from '../types';
import {
  ARCHETYPE_PROFILES,
  checkArchetypeEvolution,
  evaluateMentorCompatibility,
  gainSizeFactor,
  getYearOdds,
  rollYearKind,
  YEAR_CHANGE,
  YearKind,
  YearOdds,
  YearOddsInput,
} from './archetypes';
import { seasonPerformance } from './impact';
import { fixedOvr, progressLegend, setOvr } from './storyline';
import { momentum } from './cycles';
import { inSchool, noteLesson } from './round2/upgrades';
import { applyLesson, LessonResult, rollLesson } from './mentoring';
import { hasTrait } from './traits';
import { styleOf } from './meta';
import { getWorldsFinal } from './international';
import { undoCamp } from './worldsPrep';
import {
  calcOvr,
  calcSkills,
  effectiveRating,
  limitRating,
  RATING_GROUPS,
  RATING_KEYS,
} from './ratings';
import { regularGames } from './workload';

const MENTAL_KEYS: RatingKey[] = [
  'adaptability',
  'fortitude',
  'consistency',
  'teamPlayer',
  'leadership',
];

const MECH_KEYS: RatingKey[] = [
  'positioning',
  'skillShots',
  'lastHitting',
  'summonerSpells',
];

/** What a year of practising a style teaches. It shapes growth and adds none. */
const STYLE_LESSONS: Record<GamePlan, RatingKey[]> = {
  lane: ['laning', 'lastHitting', 'riskTaking'],
  fight: ['teamFighting', 'positioning', 'teamPlayer'],
  objectives: ['awareness', 'leadership', 'adaptability'],
};

const SKILL_TO_RATINGS: Record<SkillBadge, RatingKey[]> = {
  SC: ['awareness', 'leadership'],
  TP: ['teamPlayer', 'fortitude'],
  JC: ['awareness', 'summonerSpells'],
  Tw: ['laning', 'lastHitting'],
  CK: ['skillShots', 'riskTaking'],
  CS: ['lastHitting', 'consistency'],
  Ag: ['riskTaking', 'laning'],
  Ln: ['laning', 'skillShots'],
  TF: ['teamFighting', 'positioning'],
};

const RATING_SHORT_LABEL: Record<RatingKey, string> = RATING_GROUPS.flatMap((g) => g.keys).reduce(
  (acc, item) => {
    acc[item.key] = item.short;
    return acc;
  },
  {} as Record<RatingKey, string>
);

/**
 * Diminishing-returns playing time bonus:
 * - Modest swing (~[-0.6, +1.4]) so games played meaningfully nudge growth
 *   without dominating RNG/archetypes or stranding bench prospects.
 */
export function calcPlayingTimeDelta(gp: number): number {
  if (gp <= 0) return -0.6;
  return -0.6 + 2.0 * (1 - Math.exp(-gp / 9));
}

/** A year of academy training takes the first half of the season there, so nobody is sent down just before it counts. */
const trainedInAcademy = (state: LeagueState, p: Player, gp: number) => p.academySeason === state.season && gp < 10;

const thisYear = (state: LeagueState, p: Player) => (p.growthYear?.season === state.season ? p.growthYear : undefined);

/** OVR this season's checkpoints have already added (or taken). */
export const paidThisSeason = (state: LeagueState, p: Player): number =>
  thisYear(state, p)?.beats.reduce((sum, b) => sum + b.delta, 0) ?? 0;

function buildOddsInput(
  state: LeagueState,
  p: Player,
  reachedAge: number,
  mentor: Player | undefined,
  mentoring: boolean,
  /** Scales games played so far up to a full season. */
  pace = 1
): YearOddsInput {
  const { impact, gp } = seasonPerformance(p.stats, state.season);
  // 0 = a slightly below average season or worse, 1 = outstanding. Winning plays no part.
  const form = gp >= 6 ? Math.max(0, Math.min(1, (impact - 94) / 30)) : 0;
  // Academy players have their own matches, which count like a part season on the roster
  const loaned = p.lastLoan?.season === state.season && p.lastLoan.matchesPlayed > 0 ? p.lastLoan : undefined;
  const inAcademy = trainedInAcademy(state, p, gp);
  return {
    age: reachedAge,
    archetype: p.archetype,
    // The year is judged from where it started, not from what has been paid out so far
    ovr: p.ratings.ovr - paidThisSeason(state, p),
    pot: p.ratings.pot,
    gp: loaned ? Math.min(22, loaned.matchesPlayed) : inAcademy ? 10 : gp * pace,
    form: loaned ? loanLeagueStats(loaned.league).form : inAcademy ? 0.25 : form,
    mentorScore: mentor && evaluateMentorCompatibility(mentor, p).score,
    mentoring,
    cushionMult: state.settings.regressionCushionMultiplier,
    snubbed: p.snubbedSeason === state.season,
    momentum: momentum(state, p),
  };
}

/** Yearly chance that POT rises for a player who has reached it, or who had a named event. */
const REACHED_POT_RISE = 0.08;
const EVENT_POT_RISE = 0.15;
/** A growth token lifts a player by at least this much, raising their POT if it has to. */
const TOKEN_ROOM = 5;
const GROWTH_THANKS: Record<GrowthChoice, string> = {
  build: 'Grew because it was a Build season',
  grow: 'Grew because the staff worked on them',
  token: 'A growth token gave them a breakout year',
};

/** Chance a champion with Stage Fright loses it. */
const STAGE_FRIGHT_CURE = 0.5;

/** A player's odds for the coming offseason, from the season so far and the boosts they have now. */
export function getNextOffseasonOdds(state: LeagueState, p: Player, lifts = growthLifts(state, p)): YearOdds {
  const team = state.teams.find((t) => t.tid === p.tid);
  const mentorPid = team?.mentorPairs.find((m) => m.menteePid === p.pid)?.mentorPid;
  const mentor = state.players.find((x) => x.pid === mentorPid && x.tid === p.tid);
  const mentoring = Boolean(team?.mentorPairs.some((m) => m.mentorPid === p.pid));
  const input = buildOddsInput(state, p, p.age + 1, mentor, mentoring);
  // Before the first game, assume an average year instead of an idle one
  if (state.phase === 'PRESEASON' || !state.schedule.some((g) => g.played)) input.gp = undefined;
  const lift = lifts.reduce((sum, l) => sum + l.shift, 0);
  const odds = { ...liftOdds(getYearOdds(input), lift) };
  // Someone at their POT can only gain if the POT itself rises, which a growth token sees to
  if (lift < 1 && p.ratings.pot - (p.ratings.ovr - paidThisSeason(state, p)) <= 1) {
    const potRises =
      input.age <= 30 ? Math.min(1, REACHED_POT_RISE * state.settings.breakthroughRate) : 0;
    odds.gain = Math.min(odds.gain, potRises * (1 - odds.lose));
  }
  return odds;
}

/** A player's chance to grow without the staff's work and with it. */
export function staffDifference(state: LeagueState, p: Player): [number, number] {
  const others = growthLifts(state, p).filter((l) => l.choice === 'build');
  return [
    getNextOffseasonOdds(state, p, others).gain,
    getNextOffseasonOdds(state, p, [...others, { choice: 'grow', shift: GROW_SHIFT }]).gain,
  ];
}

/** Roll the OVR change for a kind of year. Gains lean toward the small end. */
function rollYearChange(kind: YearKind, roll: number): number {
  const [lo, hi] = YEAR_CHANGE[kind];
  const lean = kind === 'growth' || kind === 'leap' ? 1.25 : 1;
  return Math.round(lo + (hi - lo) * Math.pow(roll, lean));
}

/**
 * How much of a year's gain a player keeps. 50 is average, 60 great, 70 a star, 80 a superstar and 90
 * generational, so each step up is harder than the last. Only a rare ceiling keeps a player climbing.
 */
export function climbFactor(ovr: number, pot: number): number {
  const usual = ovr < 48 ? 1 : ovr < 53 ? 0.6 : ovr < 58 ? 0.35 : ovr < 70 ? 0.2 : 0.12;
  const gifted = pot >= 86 ? 0.8 : pot >= 80 ? 0.5 : 0;
  return ovr < 85 ? Math.max(usual, gifted) : usual;
}

/** The OVR change a year of this kind is worth to this player, before their potential caps it. */
function yearChange(state: LeagueState, p: Player, kind: YearKind, roll: number, startOvr: number, pot: number): number {
  let change = rollYearChange(kind, roll);
  if (change >= 2) change = Math.max(2, change * gainSizeFactor(pot));
  // Raw youngsters in an academy have the most to learn
  const inAcademyNow = trainedInAcademy(state, p, seasonPerformance(p.stats, state.season).gp);
  const loaned = p.lastLoan?.season === state.season ? p.lastLoan : undefined;
  if (change > 0 && (inAcademyNow || loaned)) {
    const base = ACADEMY_LEVELS[academyLevel(state, p.academyTid ?? p.tid)];
    let upTo = base.upTo;
    if (loaned && loaned.matchesPlayed >= 8) {
      const ls = loanLeagueStats(loaned.league);
      upTo = Math.min(ls.maxCap, upTo + ls.ceilingBonus);
    }
    change = Math.max(change, Math.min(change * base.growth, upTo - startOvr));
  }
  if (change > 0) change *= climbFactor(startOvr, pot);
  const progMult = state.settings.progressionMultiplier;
  return Math.round(change >= 0 ? change * progMult : change / Math.max(0.5, progMult));
}

/** Nudge every rating until the OVR lands on the target. Changes `ratings` in place. */
export function settleOvr(ratings: PlayerRatings, role: Player['role'], target: number, uncapped: (key: RatingKey) => boolean): void {
  ratings.ovr = calcOvr(ratings, role);
  for (let i = 0; i < 40 && ratings.ovr !== target; i++) {
    const step = Math.sign(target - ratings.ovr);
    const far = Math.abs(target - ratings.ovr) > 1;
    for (const key of RATING_KEYS) {
      if (!far && Math.random() < 0.5) continue;
      ratings[key] = limitRating(ratings[key] + step, uncapped(key));
    }
    ratings.ovr = calcOvr(ratings, role);
  }
}

/** Matchdays that pay part of the year early: a third and two thirds of the way through. */
export const growthDays = (lastDay: number): number[] => [Math.round(lastDay / 3), Math.round((2 * lastDay) / 3)];

/** The main reason behind a checkpoint's change, for the player card. */
function beatReason(o: {
  delta: number;
  paid: number;
  thanksTo?: GrowthChoice;
  mentorIgn?: string;
  form: number;
  share: number;
  pastPeak: boolean;
}): string {
  if (o.delta > 0) {
    if (o.thanksTo === 'token') return 'Growth token';
    if (o.thanksTo === 'grow') return 'Staff focus';
    if (o.thanksTo === 'build') return 'Build season';
    if (o.mentorIgn) return `Mentored by ${o.mentorIgn}`;
    if (o.form >= 0.5) return 'Strong form';
    if (o.share >= 0.9) return 'Playing every match';
    return 'Coming along';
  }
  if (o.pastPeak) return 'Past their peak years';
  if (o.share === 0) return 'No playing time';
  return o.paid > 0 ? 'The season has turned' : 'A rough stretch';
}

/**
 * Pay part of each rostered player's year on a checkpoint matchday: one third of the year they are
 * heading for at the first, two thirds at the second. The offseason pays the rest. Mutates the state.
 */
export function runGrowthCheckpoint(state: LeagueState, day: number): void {
  if (state.settings.midSeasonGrowth === false || state.world === 'fixed') return;
  const lastDay = Math.max(0, ...state.schedule.map((g) => g.day));
  const part = growthDays(lastDay).indexOf(day) + 1;
  if (part === 0) return;

  for (const p of state.players) {
    if (p.tid < 0 || p.legend || p.locked) continue;
    const year = thisYear(state, p) ?? {
      season: state.season,
      kind: Math.random(),
      size: Math.random(),
      beats: [],
      paid: {},
      startSkills: [...p.skills],
    };
    const paid = paidThisSeason(state, p);
    const startOvr = p.ratings.ovr - paid;
    const team = state.teams.find((t) => t.tid === p.tid);
    const mentorPid = team?.mentorPairs.find((m) => m.menteePid === p.pid)?.mentorPid;
    const mentor = mentorPid === undefined ? undefined : state.players.find((x) => x.pid === mentorPid && x.tid === p.tid);
    const mentoring = Boolean(team?.mentorPairs.some((m) => m.mentorPid === p.pid));
    const input = buildOddsInput(state, p, p.age + 1, mentor, mentoring, lastDay / day);
    const read = rollWithLifts(getYearOdds(input), growthLifts(state, p), rollYearKind, year.kind);
    const change = Math.min(
      yearChange(state, p, read.kind, year.size, startOvr, p.ratings.pot),
      Math.max(0, p.ratings.pot - startOvr)
    );
    const due = Math.round((change * part) / 3) - paid;
    p.growthYear = year;
    if (due === 0) continue;

    const next = { ...p.ratings };
    const uncapped = RATING_KEYS.some((k) => p.ratings[k] > 100);
    settleOvr(next, p.role, Math.max(1, p.ratings.ovr + due), (key) => uncapped && p.ratings[key] > 100);
    const delta = next.ovr - p.ratings.ovr;
    if (delta === 0) continue;

    const why = beatReason({
      delta,
      paid,
      thanksTo: read.thanksTo,
      mentorIgn: mentor?.ign,
      form: input.form ?? 0,
      share: (input.gp ?? 0) / lastDay,
      pastPeak: p.age + 1 > ARCHETYPE_PROFILES[p.archetype].peakEnd,
    });
    const paidKeys = { ...year.paid };
    for (const key of RATING_KEYS) {
      const moved = next[key] - p.ratings[key];
      if (moved) paidKeys[key] = (paidKeys[key] ?? 0) + moved;
    }
    p.growthYear = { ...year, paid: paidKeys, beats: [...year.beats, { day, delta, why }] };
    p.ratings = next;
    p.peakOvr = Math.max(p.peakOvr, next.ovr);
    p.skills = [...new Set([...calcSkills(next, p.role), ...(p.learnedSkills ?? [])])];

    if (p.tid === state.userTid && !state.settings.spectatorMode && Math.abs(delta) >= 2) {
      state.events.push({
        id: `growth-${state.season}-${day}-${p.pid}`,
        season: state.season,
        day,
        type: delta > 0 ? 'breakout' : 'league',
        text: `${p.ign} is ${delta > 0 ? 'up' : 'down'} ${Math.abs(delta)} OVR at matchday ${day}. ${why}.`,
        pids: [p.pid],
        tids: [p.tid],
      });
    }
  }
}

/** Plain reason for a flat or bad year, shown in the progression report. */
function explainQuietYear(o: {
  kind: YearKind;
  deltaOvr: number;
  age: number;
  gp: number;
  cappedByPot: boolean;
  pastPeak: boolean;
}): string {
  if (o.kind === 'regress') {
    if (o.pastPeak) return 'Declined past their peak years';
    if (o.gp === 0 && o.age <= 25) return 'Fell back with no playing time';
    return 'Bad year';
  }
  if (o.cappedByPot) return 'Has reached their POT';
  if (o.gp === 0 && o.age <= 25) return 'Stalled with no playing time';
  if (o.age >= 26) return 'Held steady at a veteran age';
  return 'Stalled this year';
}

/** Why a player's POT may rise this offseason even though they haven't reached it yet. */
export function findPotEvent(state: LeagueState, player: Player, kind: YearKind): string | undefined {
  const improving = kind === 'growth' || kind === 'leap';
  const awards = state.awards.find((a) => a.season === state.season);
  if (awards?.finalsMvp?.pid === player.pid) return 'Finals MVP';
  const final = state.worlds && getWorldsFinal(state.worlds);
  const worldsTeam = state.worlds?.participants.find(
    (t) => t.id === final?.blueId || t.id === final?.redId ? t.tid === player.tid : false
  );
  if (worldsTeam && player.tid >= 0 && (player.rosterSlot < 5 || regularGames(player, state.season) > 0)) return 'Worlds run';
  if (improving && player.archetype === 'late_bloomer' && player.age >= 24 && player.age <= 28) {
    return 'Late-Career Peak';
  }
  const debutSeason = player.ratingsHistory[0]?.season;
  if (improving && debutSeason === state.season && player.age <= 21) return 'Rookie season';
  return undefined;
}

/**
 * Run the offseason. For each player:
 * 1. Pick the kind of year (leap, growth, stall, regress) from age, archetype, playing time, form,
 *    mentor and the club's choices. Those only move the odds.
 * 2. Let POT rise if the player has reached it (rarely) or had a named event, then size the change.
 *    OVR never passes POT.
 * 3. Spread the change over the ratings, shaped by archetype, the club's style and mentor skills, so the
 *    new OVR lands on the chosen change.
 * God Mode ratings above 100 are preserved.
 */
export function runOffseasonProgression(state: LeagueState): {
  report: ProgressionReportEntry[];
  events: TimelineEvent[];
} {
  // Growth at the Worlds camp was only on loan
  undoCamp(state);
  const report: ProgressionReportEntry[] = [];
  const events: TimelineEvent[] = [];
  const nextSeason = state.season + 1;
  const teamMap = new Map<number, Team>(state.teams.map((t) => [t.tid, t]));
  const playerMap = new Map<number, Player>(state.players.map((p) => [p.pid, p]));

  const menteeToMentor = new Map<number, Player>();
  const lessons = new Map<number, LessonResult>();
  const mentorPids = new Set<number>();
  for (const team of state.teams) {
    for (const pair of team.mentorPairs) {
      const mentor = playerMap.get(pair.mentorPid);
      const mentee = playerMap.get(pair.menteePid);
      if (mentor && mentee && mentor.tid === team.tid && mentee.tid === team.tid) {
        menteeToMentor.set(mentee.pid, mentor);
        lessons.set(mentee.pid, rollLesson(mentor, mentee, pair.lesson, inSchool(state, mentor.pid)));
        const rolled = lessons.get(mentee.pid)!;
        if (rolled.skill || rolled.fixed || rolled.gained) {
          mentee.lessonSeason = state.season;
          noteLesson(state, mentor.pid, mentee.pid);
        }
        mentorPids.add(mentor.pid);
      }
    }
  }

  const progMult = state.settings.progressionMultiplier;

  const breakthroughMult = state.settings.breakthroughRate;

  spendRivalToken(state);
  for (const p of state.players) {
    if (p.tid === -2 || p.tid === ABROAD_TID) continue;
    // Next season's rookies are created at their debut age and rating
    if (p.ratings.season === nextSeason) continue;

    // "old" is the start of the season: checkpoints may have paid part of the year already
    const drawn = thisYear(state, p);
    const paid = paidThisSeason(state, p);
    const nowOvr = p.ratings.ovr;
    const oldOvr = nowOvr - paid;
    const oldPot = p.ratings.pot;
    const oldSkills = new Set(drawn?.startSkills ?? p.skills);
    const team = p.tid >= 0 ? teamMap.get(p.tid) : undefined;
    const mentor = menteeToMentor.get(p.pid);
    const profile = ARCHETYPE_PROFILES[p.archetype];
    const lifts = growthLifts(state, p);

    p.age += 1;
    if (p.tid >= 0) {
      const regGp = p.stats
        .filter((s) => s.season === state.season && !s.playoffs && s.tid === p.tid)
        .reduce((sum, s) => sum + s.gp, 0);
      const starterMinGp = Math.max(8, state.teams.length - 1);
      p.yearsWithTeam += 1;
      if (regGp >= starterMinGp) p.yearsStarted = (p.yearsStarted ?? 0) + 1;
      const resEv = team ? grantResidencyIfReady(state, p, team) : undefined;
      if (resEv && (p.tid === state.userTid || p.ratings.ovr >= 60)) events.push(resEv);
    } else {
      p.yearsWithTeam = 0;
      p.yearsStarted = 0;
    }

    if (p.legend) {
      progressLegend(p, nextSeason);
      continue;
    }
    if (state.world === 'fixed') {
      const ratings = { ...p.ratings, season: nextSeason };
      setOvr(ratings, p.role, fixedOvr(p, p.age));
      ratings.pot = Math.max(ratings.ovr, ratings.pot);
      p.ratings = ratings;
      p.peakOvr = Math.max(p.peakOvr, ratings.ovr);
      p.ratingsHistory.push(ratings);
      continue;
    }

    if (p.locked) {
      const snap: PlayerRatings = { ...p.ratings, season: nextSeason };
      p.ratings = snap;
      p.ratingsHistory.push(snap);
      continue;
    }

    const allowUncapped = RATING_KEYS.some((k) => p.ratings[k] > 100);
    const mentoring = mentorPids.has(p.pid);
    const oddsInput = buildOddsInput(state, p, p.age, mentor, mentoring);
    delete p.growthYear;
    const { gp = 0, form = 0, mentorScore } = oddsInput;
    const mentorBoost = mentorScore !== undefined;
    const lesson = lessons.get(p.pid);
    const transferredSkill = lesson?.skill;

    const year = rollWithLifts(getYearOdds(oddsInput), lifts, rollYearKind, drawn?.kind);
    let kind = year.kind;

    const potEvent = findPotEvent(state, p, kind);
    const reachedPot = oldPot - oldOvr <= 1;
    const potChance =
      (potEvent ? EVENT_POT_RISE : reachedPot && p.age <= 30 ? REACHED_POT_RISE : 0) *
      breakthroughMult;
    const breakthrough = Math.random() < potChance;
    let newPot = oldPot;
    if (breakthrough) {
      newPot = limitRating(
        Math.max(oldPot, oldOvr) + 1 + Math.floor(Math.random() * 4),
        allowUncapped
      );
      if (reachedPot && kind === 'stall') kind = 'growth';
    }

    if (lifts.some((l) => l.choice === 'token')) newPot = Math.max(newPot, limitRating(oldOvr + TOKEN_ROOM, allowUncapped));

    const inAcademyNow = trainedInAcademy(state, p, seasonPerformance(p.stats, state.season).gp);
    const loaned = p.lastLoan?.season === state.season ? p.lastLoan : undefined;
    let change = yearChange(state, p, kind, drawn?.size ?? Math.random(), oldOvr, oldPot);
    const roomToPot = Math.max(0, newPot - oldOvr);
    const cappedByPot = change > roomToPot;
    if (cappedByPot) change = roomToPot;
    const targetOvr = Math.max(1, oldOvr + change);
    // What the checkpoints haven't paid yet
    const left = targetOvr - nowOvr;
    const roleAdaptOutcome = processOffseasonRoleAdaptation(state, p, nextSeason, gp);
    const adaptKeys = roleAdaptOutcome.adaptRole ? ROLE_ADAPT_KEYS[roleAdaptOutcome.adaptRole] : [];

    const performanceCushion = p.age >= 26 && form >= 0.25 && kind !== 'regress';

    const styleKeys = team ? STYLE_LESSONS[styleOf(team)] : [];
    const skillTargetKeys = transferredSkill ? SKILL_TO_RATINGS[transferredSkill] : [];
    const moldInfo = inAcademyNow && p.academyMold ? ACADEMY_MOLD_INFO[p.academyMold] : undefined;
    const moldKeys = moldInfo?.keys ?? [];

    const nextRatings: PlayerRatings = {
      ...p.ratings,
      season: nextSeason,
    };
    const deltas: { key: RatingKey; label: string; delta: number }[] = [];

    for (const key of RATING_KEYS) {
      let delta = left * (0.65 + Math.random() * 0.7);

      if (profile.signatureRatings.includes(key) && delta > 0) {
        delta *= 1.12;
      }
      if (styleKeys.includes(key)) {
        delta += 1 + Math.random() * 1.3;
      }
      if (adaptKeys.includes(key)) {
        delta += roleAdaptOutcome.swapped ? 2.5 : 1.5;
      }
      if (skillTargetKeys.includes(key)) {
        delta += 3.5 + Math.random() * 3.0;
      }
      if (moldKeys.includes(key)) {
        delta += 2.2 + Math.random() * 2.0;
      }

      if (MENTAL_KEYS.includes(key)) {
        if (delta < 0) {
          delta *= profile.mentalDeclineFactor;
        }
        if (mentorScore !== undefined) {
          delta += (mentorScore / 100) * (1 + Math.random() * 2);
        }
        if (p.age >= 24 && p.age <= 31 && Math.random() < 0.2) {
          delta += 1;
        }
      } else if (MECH_KEYS.includes(key) && delta < 0) {
        delta *= profile.mechDeclineFactor;
      }

      if (key === 'injuryResistance' || key === 'stamina') {
        delta *= 0.4;
      }

      nextRatings[key] = limitRating(
        p.ratings[key] + delta,
        allowUncapped && p.ratings[key] > 100
      );
    }

    // The bonuses above shape which ratings move. Nudge the whole set so OVR lands on the target.
    settleOvr(nextRatings, p.role, targetOvr, (key) => allowUncapped && p.ratings[key] > 100);
    const loanAdaptBonus =
      loaned && loaned.matchesPlayed >= 8
        ? (loaned.league === 'LCK' || loaned.league === 'LPL') && loaned.matchesPlayed >= 14
          ? 2
          : 1
        : 0;
    if (loanAdaptBonus > 0) {
      nextRatings.adaptability = limitRating(nextRatings.adaptability + loanAdaptBonus, allowUncapped);
    }
    for (const key of RATING_KEYS) {
      const delta = nextRatings[key] - (p.ratings[key] - (drawn?.paid[key] ?? 0));
      if (delta !== 0) deltas.push({ key, label: RATING_SHORT_LABEL[key], delta });
    }

    // Years without growth cost potential, faster with age
    if (!breakthrough && (kind === 'stall' || kind === 'regress')) {
      newPot -= p.age <= 20 ? 1 : p.age <= 25 ? 2 : 3;
    }
    nextRatings.pot = limitRating(Math.max(nextRatings.ovr, newPot), allowUncapped);

    p.ratings = nextRatings;
    p.ratingsHistory.push({ ...nextRatings });
    p.skills = [...new Set([...calcSkills(nextRatings, p.role), ...(p.learnedSkills ?? [])])];
    if (nextRatings.ovr > p.peakOvr) {
      p.peakOvr = nextRatings.ovr;
    }

    const lessonLines = lesson ? applyLesson(p, lesson) : [];
    if (inAcademyNow && p.academyMold && moldInfo) {
      p.academyMoldYears = (p.academyMoldYears ?? 0) + 1;
      if (p.academyMold === 'flex_sub') {
        const targetSec =
          p.academySecondaryRole && p.academySecondaryRole !== p.role
            ? p.academySecondaryRole
            : ROLES[(ROLES.indexOf(p.role) + 1) % ROLES.length];
        if (!p.secondaryRole) {
          p.secondaryRole = targetSec;
        }
      } else if (
        p.academyMoldYears >= 2 &&
        moldInfo.targetArchetype &&
        (p.archetype === 'exciting_newbie' || p.archetype === 'late_bloomer')
      ) {
        p.archetype = moldInfo.targetArchetype;
        p.storyline.push({
          id: `mold-${nextSeason}-${p.pid}`,
          season: nextSeason,
          day: 0,
          type: 'breakout',
          text: `${p.ign} finished academy molding into a ${ARCHETYPE_LABELS[moldInfo.targetArchetype]}.`,
          pids: [p.pid],
        });
      }
    }
    const newSkill = p.skills.find((sk) => !oldSkills.has(sk));
    const evolvedArchetype = checkArchetypeEvolution(p);
    if (evolvedArchetype) {
      const oldArchLabel = ARCHETYPE_LABELS[p.archetype];
      p.archetype = evolvedArchetype;
      const evoEv: TimelineEvent = {
        id: `evo-${nextSeason}-${p.pid}`,
        season: nextSeason,
        day: 0,
        type: 'breakout',
        text: `${p.ign} matured from ${oldArchLabel} into a ${ARCHETYPE_LABELS[evolvedArchetype]} at age ${p.age}.`,
        pids: [p.pid],
        tids: p.tid >= 0 ? [p.tid] : undefined,
      };
      p.storyline.push(evoEv);
      if (p.tid === state.userTid || nextRatings.ovr >= 62) {
        events.push(evoEv);
      }
    }

    for (const cid of Object.keys(p.champMastery)) {
      const target = Math.min(99, effectiveRating(nextRatings.ovr) + 18);
      const cur = p.champMastery[cid];
      if (cur < target) {
        p.champMastery[cid] = Math.min(99, Math.round(cur + 1 + Math.random() * 2));
      }
    }

    const deltaOvr = nextRatings.ovr - oldOvr;
    const thanksTo = deltaOvr > 0 && (kind === 'growth' || kind === 'leap') ? year.thanksTo : undefined;
    if (thanksTo && (p.tid === state.userTid || p.academyTid === state.userTid)) {
      decisionsOf(state).growth.push({ pid: p.pid, ign: p.ign, choice: thanksTo });
    }
    const topGains = [...deltas]
      .filter((d) => d.delta > 0)
      .sort((a, b) => b.delta - a.delta)
      .slice(0, 3)
      .map((d) => ({ label: d.label, delta: d.delta }));
    const topDrops = [...deltas]
      .filter((d) => d.delta < 0)
      .sort((a, b) => a.delta - b.delta)
      .slice(0, 2)
      .map((d) => ({ label: d.label, delta: d.delta }));

    const notes: string[] = [];
    if (kind === 'leap' && deltaOvr >= 7) notes.push('Massive Breakout Leap!');
    if (breakthrough) notes.push(potEvent ? `POT up: ${potEvent}` : 'POT up: had reached it');
    if (deltaOvr < 2) {
      notes.push(
        explainQuietYear({
          kind,
          deltaOvr,
          age: p.age,
          gp,
          cappedByPot,
          pastPeak: p.age > profile.peakEnd,
        })
      );
    }
    if (mentorBoost && mentor) notes.push(`Mentored by ${mentor.ign}`, ...lessonLines);
    if (loaned) notes.push(`Loan at ${loaned.clubName} (${loaned.league}, ${loaned.matchesPlayed} GP)`);
    if (mentoring && kind !== 'regress') notes.push('Stayed sharp by mentoring');
    if (thanksTo) notes.push(GROWTH_THANKS[thanksTo]);
    if (performanceCushion) notes.push('Good season held off decline');
    if (newSkill) notes.push(`Unlocked ${newSkill}`);
    if (evolvedArchetype) notes.push(`Evolved into ${ARCHETYPE_LABELS[evolvedArchetype]}`);
    if (roleAdaptOutcome.swapped) {
      notes.push(`Switched role: ${roleAdaptOutcome.swapped.from} → ${roleAdaptOutcome.swapped.to}`);
    } else if (roleAdaptOutcome.learnedSecondary) {
      notes.push(`Learned ${roleAdaptOutcome.learnedSecondary} as secondary role (1/${ROLE_SWAP_SEASONS} yr)`);
    } else if (roleAdaptOutcome.progressedRole) {
      notes.push(`Adapting to ${roleAdaptOutcome.progressedRole} (1/${ROLE_SWAP_SEASONS} yr toward role swap)`);
    }

    if (
      p.tid >= 0 ||
      p.academyTid !== undefined ||
      Math.abs(deltaOvr) >= 3 ||
      breakthrough ||
      roleAdaptOutcome.swapped ||
      roleAdaptOutcome.learnedSecondary
    ) {
      report.push({
        pid: p.pid,
        ign: p.ign,
        tid: p.tid,
        role: p.role,
        age: p.age,
        archetype: p.archetype,
        oldOvr,
        newOvr: nextRatings.ovr,
        oldPot,
        newPot: nextRatings.pot,
        breakthrough,
        mentorBoost,
        mentorIgn: mentor?.ign,
        performanceCushion,
        yearKind: kind,
        potEvent: breakthrough ? potEvent : undefined,
        playingTimeGp: gp,
        topGains,
        topDrops,
        newSkill,
        evolvedArchetype,
        note: notes.join(' · ') || (deltaOvr >= 5 ? 'Big Jump' : 'Steady Growth'),
      });
    }

    if (kind === 'leap' && deltaOvr >= 5) {
      const ev: TimelineEvent = {
        id: `brk-${nextSeason}-${p.pid}`,
        season: nextSeason,
        day: 0,
        type: 'breakout',
        text: `${p.ign} exploded in the offseason (${oldOvr} → ${nextRatings.ovr} OVR, POT ${nextRatings.pot})${mentor ? ` under ${mentor.ign}'s mentorship` : ''}!`,
        pids: mentor ? [p.pid, mentor.pid] : [p.pid],
        tids: p.tid >= 0 ? [p.tid] : undefined,
      };
      p.storyline.push(ev);
      events.push(ev);
    }
    if (mentor && lessonLines.length > 0) {
      const ev: TimelineEvent = {
        id: `lesson-${nextSeason}-${p.pid}`,
        season: nextSeason,
        day: 0,
        type: 'mentor',
        text: `${mentor.ign}'s season with ${p.ign}: ${lessonLines.join('. ')}.`,
        pids: [p.pid, mentor.pid],
        tids: p.tid >= 0 ? [p.tid] : undefined,
      };
      p.storyline.push(ev);
      if (p.tid === state.userTid) events.push(ev);
    }
    if (roleAdaptOutcome.swapped) {
      const { from, to } = roleAdaptOutcome.swapped;
      const ev: TimelineEvent = {
        id: `roleswap-${nextSeason}-${p.pid}`,
        season: nextSeason,
        day: 0,
        type: 'breakout',
        text: `${p.ign} officially switched from ${from} to ${to} after ${ROLE_SWAP_SEASONS} seasons in the role (keeping ${from} as secondary).`,
        pids: [p.pid],
        tids: p.tid >= 0 ? [p.tid] : undefined,
      };
      p.storyline.push(ev);
      if (p.tid === state.userTid || nextRatings.ovr >= 58) events.push(ev);
    } else if (roleAdaptOutcome.learnedSecondary) {
      const role = roleAdaptOutcome.learnedSecondary;
      const ev: TimelineEvent = {
        id: `roleflex-${nextSeason}-${p.pid}`,
        season: nextSeason,
        day: 0,
        type: 'feat',
        text: `After a season filling in at ${role}, ${p.ign} added ${role} as a secondary role.`,
        pids: [p.pid],
        tids: p.tid >= 0 ? [p.tid] : undefined,
      };
      p.storyline.push(ev);
      if (p.tid === state.userTid) events.push(ev);
    }
  }

  // Winning a title can cure Stage Fright
  const champion = state.awards.find((a) => a.season === state.season)?.championTid;
  for (const p of state.players) {
    if (p.tid !== champion || p.tid < 0 || p.rosterSlot >= 5 || !hasTrait(p, 'stage_fright')) continue;
    if (Math.random() >= STAGE_FRIGHT_CURE) continue;
    p.traits = p.traits!.filter((t) => t.id !== 'stage_fright');
    const ev: TimelineEvent = {
      id: `cure-${nextSeason}-${p.pid}`,
      season: nextSeason,
      day: 0,
      type: 'breakout',
      text: `With a title won, ${p.ign} no longer has Stage Fright.`,
      pids: [p.pid],
      tids: [p.tid],
    };
    p.storyline.push(ev);
    events.push(ev);
  }

  report.sort((a, b) => b.newOvr - b.oldOvr - (a.newOvr - a.oldOvr));
  return { report, events };
}
