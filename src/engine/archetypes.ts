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

export interface MentorCompatibility {
  score: number; // 0..100
  grade: 'S' | 'A' | 'B' | 'C';
  expectedMentalBoost: number;
  expectedOvrBonus: number;
  transferableSkills: SkillBadge[];
  reasons: string[];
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

  // Age gap bonus (ideally mentor is 3+ years older and mentee is <= 23)
  const ageGap = mentor.age - mentee.age;
  if (ageGap >= 4) {
    score += 10;
    reasons.push('Strong Vet/Youth Gap');
  } else if (ageGap >= 2) {
    score += 5;
  } else if (ageGap <= 0) {
    score -= 10;
    reasons.push('Peer Age (Lower Impact)');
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

  const expectedMentalBoost = Math.round((1.0 + (finalScore / 100) * 3.8) * 10) / 10;
  const expectedOvrBonus = Math.round((0.5 + (finalScore / 100) * 2.4) * 10) / 10;

  // Transferable skills the mentor holds that the mentee doesn't yet have
  const menteeSkills = new Set(mentee.skills);
  const transferableSkills = mentor.skills.filter((sk) => !menteeSkills.has(sk));

  return {
    score: finalScore,
    grade,
    expectedMentalBoost,
    expectedOvrBonus,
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

/**
 * Growth tuning by age: yearly drag, how much of a net gain or loss is kept, and the average
 * yearly change of a regular starter from form, playing time and luck (used by the projection).
 * Tuned together by simulating 25-season leagues, so change them together.
 */
export const GROWTH_BY_AGE = [
  { maxAge: 20, drag: 3, gain: 0.65, loss: 1.3, typical: 1.6 },
  { maxAge: 22, drag: 3.6, gain: 0.6, loss: 0.72, typical: 2.45 },
  { maxAge: 25, drag: 2.9, gain: 0.7, loss: 0.46, typical: 2.2 },
  { maxAge: 28, drag: 1.8, gain: 0.9, loss: 0.5, typical: 1 },
  { maxAge: Infinity, drag: 1.8, gain: 1, loss: 0.55, typical: 1.1 },
];

function growthForAge(age: number) {
  return GROWTH_BY_AGE.find((g) => age <= g.maxAge) ?? GROWTH_BY_AGE[GROWTH_BY_AGE.length - 1];
}

/**
 * Yearly growth taken off every player so the league keeps its scale as seasons pass
 * (50s average starter, 70s star, 80s superstar). Tuned by simulating many 25-season leagues:
 * without it the average starter climbs from 55 to 75. Elite players find it harder still.
 */
export function getGrowthDrag(age: number, ovr: number): number {
  return growthForAge(age).drag + Math.max(0, ovr - 60) * 0.05;
}

/**
 * Scale a year's change by age. From 21 to 25 a bad year is mostly a stall, and gains are smaller
 * to match, so the league keeps its scale. Real decline comes after that.
 */
export function shapeSeasonChange(age: number, change: number): number {
  const { gain, loss } = growthForAge(age);
  return change * (change >= 0 ? gain : loss);
}

export interface TrajectoryPoint {
  age: number;
  seasonOffset: number;
  expectedOvr: number;
  upsideOvr: number;
}

/**
 * Project a player's expected & upside OVR trajectory over the next 5 seasons
 * (useful in Development Hub & Player Profile scouting).
 */
export function projectPlayerTrajectory(
  player: Player,
  hasMentor = false,
  isFocus = false
): TrajectoryPoint[] {
  const points: TrajectoryPoint[] = [];
  let curExp = player.ratings.ovr;
  let curUp = player.ratings.ovr;
  const pot = player.ratings.pot;
  const allowUncapped = curExp > 100 || pot > 100;
  const cap = allowUncapped ? Math.max(curExp, pot) + 30 : 99;

  points.push({
    age: player.age,
    seasonOffset: 0,
    expectedOvr: Math.round(curExp),
    upsideOvr: Math.round(curUp),
  });

  for (let yr = 1; yr <= 5; yr++) {
    const nextAge = player.age + yr;
    const lateBloomer = player.archetype === 'late_bloomer';
    // Same ingredients as runOffseasonProgression, using average luck
    const base =
      getArchetypeAgeBaseline(player.archetype, nextAge) * 0.35 +
      (allowUncapped
        ? 0
        : growthForAge(nextAge).typical - getGrowthDrag(nextAge, curExp));
    const potPull =
      Math.max(0, pot - curExp) *
      (nextAge <= 21 ? 0.14 : nextAge <= 24 || lateBloomer ? 0.09 : 0.03);
    const devBoost = (hasMentor ? 1.1 : 0) + (isFocus ? 0.9 : 0);

    const expDelta = base + potPull + (nextAge <= 25 ? devBoost * 0.65 : devBoost * 0.25);
    const upDelta =
      Math.max(expDelta + 2.2, base + potPull + devBoost + (ARCHETYPE_PROFILES[player.archetype].breakthroughBonus * 35));

    curExp = Math.max(30, Math.min(cap, curExp + expDelta));
    curUp = Math.max(curExp, Math.min(cap, curUp + upDelta));

    points.push({
      age: nextAge,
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
