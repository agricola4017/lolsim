import {
  Player,
  PlayerArchetype,
  RatingKey,
  SkillBadge,
  Team,
} from '../types';
import { effectiveRating } from './ratings';

export interface ArchetypeProfile {
  id: PlayerArchetype;
  label: string;
  tagline: string;
  peakStart: number;
  peakEnd: number;
  breakthroughBonus: number; // additive probability bonus
  mentalDeclineFactor: number; // 0..1 (lower = resists mental aging better)
  mechDeclineFactor: number; // 0..1 (lower = resists mechanical aging better)
  signatureRatings: RatingKey[];
}

export const ARCHETYPE_PROFILES: Record<PlayerArchetype, ArchetypeProfile> = {
  exciting_newbie: {
    id: 'exciting_newbie',
    label: 'Exciting Newbie',
    tagline: 'Explosive early upside & flashy mechanics; raw macro that blossoms with playing time and mentors.',
    peakStart: 19,
    peakEnd: 23,
    breakthroughBonus: 0.06,
    mentalDeclineFactor: 0.35,
    mechDeclineFactor: 1.0,
    signatureRatings: ['skillShots', 'riskTaking', 'laning'],
  },
  high_iq_vet: {
    id: 'high_iq_vet',
    label: 'High-IQ Old Head',
    tagline: 'Elite macro, composure, and leadership that ages gracefully into the late 20s and makes an S-tier mentor.',
    peakStart: 23,
    peakEnd: 30,
    breakthroughBonus: 0.01,
    mentalDeclineFactor: 0.1,
    mechDeclineFactor: 0.72,
    signatureRatings: ['awareness', 'leadership', 'fortitude', 'consistency'],
  },
  late_bloomer: {
    id: 'late_bloomer',
    label: 'Late-Career Peak',
    tagline: 'Steady grinder who frequently shatters POT caps between ages 23–27 when given real stage reps.',
    peakStart: 24,
    peakEnd: 28,
    breakthroughBonus: 0.09,
    mentalDeclineFactor: 0.2,
    mechDeclineFactor: 0.65,
    signatureRatings: ['adaptability', 'consistency', 'fortitude', 'stamina'],
  },
  lane_bully: {
    id: 'lane_bully',
    label: 'Lane Bully',
    tagline: 'Relentless early-game aggressor who punishes lane opponents for CS@15 and GD@15 leads.',
    peakStart: 20,
    peakEnd: 25,
    breakthroughBonus: 0.03,
    mentalDeclineFactor: 0.35,
    mechDeclineFactor: 0.95,
    signatureRatings: ['laning', 'lastHitting', 'riskTaking'],
  },
  teamfight_carry: {
    id: 'teamfight_carry',
    label: 'Teamfight Carry',
    tagline: 'Ice-cold late-game DPS engine who takes over 5v5 Baron and Dragon fights.',
    peakStart: 21,
    peakEnd: 27,
    breakthroughBonus: 0.04,
    mentalDeclineFactor: 0.25,
    mechDeclineFactor: 0.85,
    signatureRatings: ['teamFighting', 'positioning', 'fortitude'],
  },
  mechanical_prodigy: {
    id: 'mechanical_prodigy',
    label: 'Mechanical Prodigy',
    tagline: 'Generational hands and highlight outplays; rapid early growth curve with sky-high ceiling.',
    peakStart: 18,
    peakEnd: 23,
    breakthroughBonus: 0.07,
    mentalDeclineFactor: 0.35,
    mechDeclineFactor: 1.05,
    signatureRatings: ['skillShots', 'positioning', 'summonerSpells', 'lastHitting'],
  },
  shotcaller: {
    id: 'shotcaller',
    label: 'Master Shotcaller',
    tagline: 'In-game general who elevates team macro, neutral setups, and mentee mental development.',
    peakStart: 22,
    peakEnd: 30,
    breakthroughBonus: 0.02,
    mentalDeclineFactor: 0.08,
    mechDeclineFactor: 0.75,
    signatureRatings: ['leadership', 'awareness', 'teamPlayer', 'adaptability'],
  },
  mercenary: {
    id: 'mercenary',
    label: 'Hired Mercenary',
    tagline: 'Plug-and-play veteran ringer ready to deliver immediate playoff impact on short-term deals.',
    peakStart: 22,
    peakEnd: 27,
    breakthroughBonus: 0.02,
    mentalDeclineFactor: 0.3,
    mechDeclineFactor: 0.88,
    signatureRatings: ['consistency', 'laning', 'teamFighting'],
  },
};

/** A mentor must be at least this many years older than the player they teach. */
export const MENTOR_AGE_GAP = 5;

/** Focus prospects a team can have at once. */
export const MAX_FOCUS_PROSPECTS = 1;

export interface MentorCompatibility {
  score: number; // 0..100
  grade: 'S' | 'A' | 'B' | 'C';
  /** Added to the mentee's chance of a gain, as a share (0.1 = ten points). */
  gainLift: number;
  transferableSkills: SkillBadge[];
  reasons: string[];
}

function mentorGainLift(score: number): number {
  return 0.05 + (score / 100) * 0.09;
}

/**
 * Evaluate how effective a mentor->mentee pairing will be.
 */
export function evaluateMentorCompatibility(
  mentor: Player,
  mentee: Player
): MentorCompatibility {
  const reasons: string[] = [];
  let score = 35;

  const mentorIq =
    (effectiveRating(mentor.ratings.awareness) +
      effectiveRating(mentor.ratings.leadership) +
      effectiveRating(mentor.ratings.teamPlayer)) /
    3;

  // Mentor IQ/Leadership quality (up to +32)
  const iqPts = Math.min(32, Math.max(0, (mentorIq - 45) * 0.72));
  score += iqPts;
  if (mentorIq >= 72) reasons.push('Elite Mentor IQ & Leadership');

  // Role alignment (+18 same role, +10 secondary/duo-lane synergy)
  const botDuo =
    (mentor.role === 'ADC' && mentee.role === 'SUP') ||
    (mentor.role === 'SUP' && mentee.role === 'ADC');
  const midJgl =
    (mentor.role === 'MID' && mentee.role === 'JGL') ||
    (mentor.role === 'JGL' && mentee.role === 'MID');
  if (mentor.role === mentee.role) {
    score += 18;
    reasons.push(`Same Role (${mentor.role})`);
  } else if (botDuo) {
    score += 12;
    reasons.push('Bot-Lane Duo Synergy');
  } else if (midJgl) {
    score += 10;
    reasons.push('Mid-Jungle Synergy');
  }

  // Pairs need a 5-year gap; a wider one helps a little more. Older saves may still hold closer pairs.
  const ageGap = mentor.age - mentee.age;
  if (ageGap >= MENTOR_AGE_GAP + 2) {
    score += 10;
    reasons.push('Strong Vet/Youth Gap');
  } else if (ageGap >= MENTOR_AGE_GAP) {
    score += 7;
  }

  // Archetype bonuses
  if (mentor.archetype === 'high_iq_vet' || mentor.archetype === 'shotcaller') {
    score += 10;
    reasons.push('Natural Mentor Archetype');
  }
  if (mentee.archetype === 'exciting_newbie' || mentee.archetype === 'late_bloomer') {
    score += 6;
    reasons.push('High-Receptivity Mentee');
  }

  // Shared region/language bonus
  if (mentor.region === mentee.region) {
    score += 5;
    reasons.push(`Shared Region (${mentor.region})`);
  }

  const finalScore = Math.max(15, Math.min(100, Math.round(score)));
  const grade: MentorCompatibility['grade'] =
    finalScore >= 82 ? 'S' : finalScore >= 68 ? 'A' : finalScore >= 52 ? 'B' : 'C';


  // Transferable skills the mentor holds that the mentee doesn't yet have
  const menteeSkills = new Set(mentee.skills);
  const transferableSkills = mentor.skills.filter((sk) => !menteeSkills.has(sk));

  return {
    score: finalScore,
    grade,
    gainLift: mentorGainLift(finalScore),
    transferableSkills,
    reasons,
  };
}

/**
 * Age-based baseline yearly OVR tendency tailored to player archetype.
 */
export function getArchetypeAgeBaseline(archetype: PlayerArchetype, age: number): number {
  switch (archetype) {
    case 'late_bloomer':
      if (age <= 20) return 2.2;
      if (age <= 25) return 3.4; // peaks in mid-20s!
      if (age <= 28) return 0.6;
      if (age <= 31) return -1.4;
      return -2.8;
    case 'high_iq_vet':
    case 'shotcaller':
      if (age <= 20) return 2.5;
      if (age <= 23) return 1.6;
      if (age <= 28) return 0.5;
      if (age <= 31) return -0.7;
      return -2.1;
    case 'mechanical_prodigy':
    case 'exciting_newbie':
      if (age <= 19) return 4.8;
      if (age <= 21) return 2.6;
      if (age <= 24) return 0.3;
      if (age <= 26) return -1.6;
      return -3.1;
    default:
      if (age <= 19) return 3.6;
      if (age <= 21) return 1.9;
      if (age <= 23) return 0.4;
      if (age <= 25) return -0.9;
      if (age <= 28) return -2.1;
      return -3.3;
  }
}

/** The kind of offseason a player has. It is picked first, and only then turned into ratings. */
export type YearKind = 'leap' | 'growth' | 'stall' | 'regress';

/**
 * Odds of a gain (2+ OVR) and a loss (2+ OVR) by the age a player reaches; the rest are stalls.
 * `leap` is the share of gains that are leaps. Tuned together with GAIN_SIZE by simulating long
 * leagues, so change them together: the average starter should stay at 53 to 57 OVR.
 */
export const YEAR_ODDS_BY_AGE = [
  { maxAge: 20, gain: 0.52, lose: 0.19, leap: 0.2 },
  { maxAge: 22, gain: 0.44, lose: 0.2, leap: 0.16 },
  { maxAge: 25, gain: 0.37, lose: 0.24, leap: 0.1 },
  { maxAge: 28, gain: 0.28, lose: 0.4, leap: 0.03 },
  { maxAge: Infinity, gain: 0.04, lose: 0.54, leap: 0 },
];

/** OVR change for each kind of year, as [smallest, largest]. */
export const YEAR_CHANGE: Record<YearKind, [number, number]> = {
  leap: [7, 12],
  growth: [2, 5],
  stall: [-1, 1],
  regress: [-5, -2],
};

/** Gains are bigger for players with a high ceiling and smaller for those with a low one. */
export function gainSizeFactor(pot: number): number {
  return 1 + Math.max(-0.2, Math.min(0.35, (pot - 67) * 0.016));
}

export interface YearOddsInput {
  age: number; // the age the player reaches this offseason
  archetype: PlayerArchetype;
  ovr: number;
  pot: number;
  /** Games played this season. Leave out for an average year. */
  gp?: number;
  /** 0 = average season, 1 = outstanding. Never negative. */
  form?: number;
  /** Mentor compatibility, 0..100, when the player is being mentored. */
  mentorScore?: number;
  /** True when the player spent the year mentoring someone. */
  mentoring?: boolean;
  focus?: boolean;
  token?: boolean;
  /** God Mode dial for how much a good season protects an ageing player. */
  cushionMult?: number;
}

export interface YearOdds {
  gain: number;
  lose: number;
  leapShare: number;
}

/**
 * Work out the odds of each kind of year. Playing time, form, mentors, focus and tokens only move
 * these odds; none of them adds OVR directly, so no boost guarantees a good year.
 */
export function getYearOdds(input: YearOddsInput): YearOdds {
  const { age, archetype, ovr, pot, gp, form = 0, cushionMult = 1 } = input;
  const base =
    YEAR_ODDS_BY_AGE.find((b) => age <= b.maxAge) ?? YEAR_ODDS_BY_AGE[YEAR_ODDS_BY_AGE.length - 1];
  const young = age <= 25 || (archetype === 'late_bloomer' && age <= 28);

  // Early and late peaks: compare the archetype's trend with a typical player of the same age
  let shift =
    (getArchetypeAgeBaseline(archetype, age) - getArchetypeAgeBaseline('lane_bully', age)) * 0.025;
  if (young) {
    // Idle prospects stall; regular starters develop a little faster than average
    if (gp !== undefined) shift += gp <= 0 ? -0.14 : -0.1 + 0.15 * (1 - Math.exp(-gp / 7));
    const gap = pot - ovr;
    shift += gap >= 20 ? 0.07 : gap >= 12 ? 0.03 : 0;
  }
  // The very best have little left to learn
  shift -= Math.max(0, ovr - 68) * 0.007;
  shift += Math.min(1, form) * 0.05;
  if (input.focus) shift += 0.09;
  if (input.mentorScore !== undefined) shift += mentorGainLift(input.mentorScore);
  if (input.token) shift += 0.2;

  // A lift comes out of both stalls and declines
  const gain = Math.max(0.01, Math.min(0.85, base.gain + shift));
  let lose = Math.max(0.05, base.lose - shift * 0.45);
  // A good season protects a veteran from decline, but only turns it into a stall
  if (age >= 26) lose *= 1 - Math.min(0.5, Math.min(1, form) * 0.35 * cushionMult);
  if (input.mentoring) lose *= 0.75;
  return {
    gain,
    lose: Math.min(lose, 1 - gain),
    leapShare: archetype === 'late_bloomer' && age >= 23 && age <= 28 ? base.leap + 0.08 : base.leap,
  };
}

/** Roll the kind of year from its odds. */
export function rollYearKind(odds: YearOdds): YearKind {
  const r = Math.random();
  if (r < odds.gain * odds.leapShare) return 'leap';
  if (r < odds.gain) return 'growth';
  if (r < odds.gain + odds.lose) return 'regress';
  return 'stall';
}

export interface TrajectoryPoint {
  age: number;
  seasonOffset: number;
  expectedOvr: number;
  upsideOvr: number;
}

/**
 * Project a player's expected & upside OVR trajectory over the next 5 seasons
 * (useful in Development Hub & Player Profile scouting). Uses the same odds as the real offseason.
 */
export function projectPlayerTrajectory(
  player: Player,
  hasMentor = false,
  isFocus = false
): TrajectoryPoint[] {
  const pot = Math.max(player.ratings.pot, player.ratings.ovr);
  let curExp = player.ratings.ovr;
  let curUp = player.ratings.ovr;
  const mid = (k: YearKind) => (YEAR_CHANGE[k][0] + YEAR_CHANGE[k][1]) / 2;
  const points: TrajectoryPoint[] = [
    { age: player.age, seasonOffset: 0, expectedOvr: curExp, upsideOvr: curUp },
  ];

  for (let yr = 1; yr <= 5; yr++) {
    const age = player.age + yr;
    // Focus and mentor pairs are set year by year, so only the next offseason counts them
    const boosts = yr === 1 ? { focus: isFocus, mentorScore: hasMentor ? 70 : undefined } : {};
    const oddsAt = (ovr: number) =>
      getYearOdds({ age, archetype: player.archetype, ovr, pot, ...boosts });

    const e = oddsAt(curExp);
    const gainSize =
      (mid('leap') * e.leapShare + mid('growth') * (1 - e.leapShare)) * gainSizeFactor(pot);
    const grown = Math.min(Math.max(pot, curExp), curExp + gainSize);
    curExp = Math.max(1, curExp + e.gain * (grown - curExp) + e.lose * mid('regress'));

    // Upside: a player whose good years come about twice as often
    const u = oddsAt(curUp);
    const upStep = Math.min(0.9, u.gain * 1.9) * (gainSize + 0.5) - u.lose * 0.5;
    curUp = Math.max(curExp, Math.min(Math.max(pot, curUp), curUp + upStep));

    points.push({
      age,
      seasonOffset: yr,
      expectedOvr: Math.round(curExp),
      upsideOvr: Math.round(curUp),
    });
  }

  return points;
}

/**
 * Evaluate current season performance & playing-time XP readiness for a player
 * (displayed live in Development Hub & Player Profile before the offseason hits!).
 */
export function getPlayerDevStatus(
  player: Player,
  season: number,
  team?: Team
): {
  gp: number;
  playingTimeTier: 'Heavy Reps' | 'Active Starter' | 'Rotation' | 'Benched';
  perfScore: number;
  cushionStatus: 'Protected' | 'Boosted' | 'Neutral' | 'At Risk';
  inPeakWindow: boolean;
  isFocus: boolean;
} {
  const lines = player.stats.filter((s) => s.season === season);
  let gp = 0;
  let kills = 0;
  let deaths = 0;
  let assists = 0;
  let mvpSum = 0;
  let wins = 0;

  for (const s of lines) {
    gp += s.gp;
    kills += s.kills;
    deaths += s.deaths;
    assists += s.assists;
    mvpSum += s.mvpScoreSum;
    wins += s.wins;
  }

  const playingTimeTier: 'Heavy Reps' | 'Active Starter' | 'Rotation' | 'Benched' =
    gp >= 14
      ? 'Heavy Reps'
      : gp >= 8
        ? 'Active Starter'
        : gp >= 3
          ? 'Rotation'
          : player.rosterSlot < 5 && player.tid >= 0
            ? 'Active Starter'
            : 'Benched';

  const kda = gp > 0 ? Math.min(12, (kills + assists) / Math.max(1, deaths)) : 0;
  const avgMvp = gp > 0 ? Math.min(120, mvpSum / gp) : 0;
  const winRate = gp > 0 ? wins / gp : 0;
  const perfScore =
    gp > 0 ? Math.min(1.5, (kda / 5.5) * 0.45 + (avgMvp / 85) * 0.35 + winRate * 0.2) : 0;

  const profile = ARCHETYPE_PROFILES[player.archetype];
  const inPeakWindow = player.age >= profile.peakStart && player.age <= profile.peakEnd;
  const teamWinPct = team ? team.wins / Math.max(1, team.wins + team.losses) : 0.5;
  const combined = perfScore + (teamWinPct - 0.5) * 0.35;

  let cushionStatus: 'Protected' | 'Boosted' | 'Neutral' | 'At Risk' = 'Neutral';
  if (gp >= 6 && combined >= 0.78) {
    cushionStatus = player.age >= 25 ? 'Protected' : 'Boosted';
  } else if (player.age >= 26 && (gp < 4 || combined < 0.5)) {
    cushionStatus = 'At Risk';
  }

  const isFocus = Boolean(team?.focusPids?.includes(player.pid));

  return {
    gp,
    playingTimeTier,
    perfScore: Math.round(perfScore * 100) / 100,
    cushionStatus,
    inPeakWindow,
    isFocus,
  };
}

/**
 * Check if a player naturally evolves into a seasoned archetype later in their career.
 */
export function checkArchetypeEvolution(player: Player): PlayerArchetype | undefined {
  if (player.age < 24) return undefined;
  if (player.archetype === 'exciting_newbie' || player.archetype === 'mechanical_prodigy') {
    if (player.ratings.leadership >= 72 && player.ratings.awareness >= 72) {
      return 'shotcaller';
    }
    if (player.age >= 26 && (player.ratings.awareness >= 68 || player.ratings.fortitude >= 70)) {
      return 'high_iq_vet';
    }
    if (player.ratings.teamFighting >= 75 && player.ratings.positioning >= 72) {
      return 'teamfight_carry';
    }
  }
  return undefined;
}
