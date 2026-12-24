import {
  ARCHETYPE_LABELS,
  LeagueState,
  Player,
  PlayerRatings,
  ProgressionReportEntry,
  RatingKey,
  ScrimFocus,
  SkillBadge,
  Team,
  TimelineEvent,
} from '../types';
import {
  ARCHETYPE_PROFILES,
  checkArchetypeEvolution,
  evaluateMentorCompatibility,
  getArchetypeAgeBaseline,
  getGrowthDrag,
  shapeSeasonChange,
} from './archetypes';
import {
  calcOvr,
  calcSkills,
  effectiveRating,
  limitRating,
  RATING_GROUPS,
  RATING_KEYS,
} from './ratings';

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

const SCRIM_BONUSES: Record<ScrimFocus, RatingKey[]> = {
  balanced: [],
  laning: ['laning', 'lastHitting', 'riskTaking'],
  teamfighting: ['teamFighting', 'positioning', 'teamPlayer'],
  macro: ['awareness', 'leadership', 'adaptability'],
  mechanics: ['skillShots', 'summonerSpells', 'positioning'],
  champion_pool: ['adaptability', 'consistency', 'awareness'],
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

/**
 * Non-flat, heavy-tailed BBGM-style RNG progression roll!
 * Most years are modest/flat, while uncommon big jumps (+6..+18) let even low-OVR
 * prospects leap into the 50–60+ OVR tier (or good players leap into 70+ stardom).
 */
export function rollHeavyTailedJump(params: {
  age: number;
  archetype: Player['archetype'];
  ovr: number;
  potGap: number;
  bonusJumpProb: number; // from mentor, focus, performance, momentum token
}): { delta: number; tier: 'mega_leap' | 'big_jump' | 'rise' | 'flat' | 'dip' } {
  const { age, archetype, ovr, potGap, bonusJumpProb } = params;
  const isYouth = age <= 22 || (archetype === 'late_bloomer' && age <= 26);
  const isPrime = !isYouth && age <= 25;

  // Low-OVR young prospects get a slight boost to jump toward the 50–60 OVR floor
  const lowOvrUpside = isYouth && ovr < 50 ? 0.04 : 0;
  const potUpside = potGap >= 14 ? 0.04 : potGap >= 7 ? 0.02 : 0;
  const r = Math.random();

  if (isYouth) {
    const megaProb = Math.min(0.12, 0.025 + bonusJumpProb * 0.4 + lowOvrUpside * 0.5 + potUpside * 0.5);
    const bigProb = Math.min(0.24, 0.09 + bonusJumpProb * 0.6 + lowOvrUpside + potUpside);
    const riseProb = 0.15;
    const flatProb = 0.46;

    if (r < megaProb) {
      // Electric leap! (+10 to +17 OVR — can launch a 40 OVR straight to 52-57 OVR!)
      return { delta: 10 + Math.random() * 7, tier: 'mega_leap' };
    }
    if (r < megaProb + bigProb) {
      // Notable jump (+5.5 to +9.5 OVR)
      return { delta: 5.5 + Math.random() * 4, tier: 'big_jump' };
    }
    if (r < megaProb + bigProb + riseProb) {
      return { delta: 2.5 + Math.random() * 2.8, tier: 'rise' };
    }
    if (r < megaProb + bigProb + riseProb + flatProb) {
      // Flat / modest year (-1.8 to +2.2)
      return { delta: -1.8 + Math.random() * 4.0, tier: 'flat' };
    }
    // Stagnation / bust dip (-2.5 to -6.0)
    return { delta: -(2.5 + Math.random() * 3.5), tier: 'dip' };
  }

  if (isPrime) {
    const surgeProb = Math.min(0.14, 0.035 + bonusJumpProb * 0.45 + potUpside * 0.5);
    if (r < surgeProb) {
      return { delta: 4.5 + Math.random() * 5.0, tier: 'big_jump' };
    }
    if (r < surgeProb + 0.15) {
      return { delta: 1.5 + Math.random() * 2.5, tier: 'rise' };
    }
    if (r < surgeProb + 0.60) {
      return { delta: -2.0 + Math.random() * 3.6, tier: 'flat' };
    }
    return { delta: -(2.2 + Math.random() * 3.8), tier: 'dip' };
  }

  // Veterans (26+): occasional renaissance, mostly flat or steady decline
  const renaisProb = Math.min(0.08, 0.02 + bonusJumpProb * 0.25);
  if (r < renaisProb) {
    return { delta: 2.0 + Math.random() * 3.0, tier: 'rise' };
  }
  if (r < renaisProb + 0.34) {
    return { delta: -2.2 + Math.random() * 2.8, tier: 'flat' };
  }
  return { delta: -(2.2 + Math.random() * 4.2), tier: 'dip' };
}

function calcSeasonPerformanceFactor(player: Player, season: number, team?: Team): {
  perfScore: number;
  gp: number;
  teamSuccess: number;
  playoffGp: number;
} {
  const lines = player.stats.filter((s) => s.season === season);
  let gp = 0;
  let playoffGp = 0;
  let kills = 0;
  let deaths = 0;
  let assists = 0;
  let mvpSum = 0;
  let wins = 0;

  for (const s of lines) {
    gp += s.gp;
    if (s.playoffs) playoffGp += s.gp;
    kills += s.kills;
    deaths += s.deaths;
    assists += s.assists;
    mvpSum += s.mvpScoreSum;
    wins += s.wins;
  }

  if (gp === 0) {
    return { perfScore: 0, gp: 0, teamSuccess: 0, playoffGp: 0 };
  }

  const kda = Math.min(12, (kills + assists) / Math.max(1, deaths));
  const avgMvp = Math.min(120, mvpSum / gp);
  const winRate = wins / gp;
  const teamWinPct = team ? team.wins / Math.max(1, team.wins + team.losses) : winRate;

  const perfScore = Math.min(
    1.5,
    (kda / 5.5) * 0.45 + (avgMvp / 85) * 0.35 + winRate * 0.2
  );
  return { perfScore, gp, teamSuccess: teamWinPct, playoffGp };
}

/**
 * Run interactive offseason progression with:
 * - Rebalanced BBGM OVR/POT tiers (50s avg, 60s great, 70s star, 80s superstar, 90-100 generational)
 * - Non-flat heavy-tailed jumps (flat baseline + uncommon +6..+17 leaps from low OVRs)
 * - Diminishing-returns playing time impact (~[-0.4, +2.2])
 * - Archetype DNA, Scrim Focus, Focus Prospects, Veteran Mentors & Quest Momentum Tokens
 * - Performance-cushioned aging regression
 * - Safe preservation of uncapped God Mode (>100) stats
 */
export function runOffseasonProgression(state: LeagueState): {
  report: ProgressionReportEntry[];
  events: TimelineEvent[];
} {
  const report: ProgressionReportEntry[] = [];
  const events: TimelineEvent[] = [];
  const nextSeason = state.season + 1;
  const teamMap = new Map<number, Team>(state.teams.map((t) => [t.tid, t]));
  const playerMap = new Map<number, Player>(state.players.map((p) => [p.pid, p]));
  const boostedSet = new Set<number>(state.boostedPids ?? []);

  const menteeToMentor = new Map<number, Player>();
  for (const team of state.teams) {
    for (const pair of team.mentorPairs) {
      const mentor = playerMap.get(pair.mentorPid);
      const mentee = playerMap.get(pair.menteePid);
      if (mentor && mentee && mentor.tid === team.tid && mentee.tid === team.tid) {
        menteeToMentor.set(mentee.pid, mentor);
      }
    }
  }

  const progMult = state.settings.progressionMultiplier;
  const cushionMult = state.settings.regressionCushionMultiplier;
  const breakthroughMult = state.settings.breakthroughRate;

  for (const p of state.players) {
    if (p.tid === -2) continue;
    // Next season's rookies are created at their debut age and rating
    if (p.ratings.season === nextSeason) continue;

    const oldOvr = p.ratings.ovr;
    const oldPot = p.ratings.pot;
    const oldSkills = new Set(p.skills);
    const team = p.tid >= 0 ? teamMap.get(p.tid) : undefined;
    const mentor = menteeToMentor.get(p.pid);
    const profile = ARCHETYPE_PROFILES[p.archetype];
    const isFocus = Boolean(team?.focusPids?.includes(p.pid));
    const hasMomentumToken = boostedSet.has(p.pid);

    p.age += 1;
    if (p.tid >= 0) {
      p.yearsWithTeam += 1;
    } else {
      p.yearsWithTeam = 0;
    }

    if (p.locked) {
      const snap: PlayerRatings = { ...p.ratings, season: nextSeason };
      p.ratings = snap;
      p.ratingsHistory.push(snap);
      continue;
    }

    const { perfScore, gp, teamSuccess, playoffGp } = calcSeasonPerformanceFactor(
      p,
      state.season,
      team
    );
    const hasUncappedRatings = RATING_KEYS.some((k) => p.ratings[k] > 100);
    const allowUncapped = hasUncappedRatings;

    // Gentle archetype age trend (scaled modestly so heavy-tailed RNG drives real drama)
    let ageTrend = getArchetypeAgeBaseline(p.archetype, p.age) * 0.35;
    // Soft ceiling drag at 80+ so 90-100 generational peaks remain rare & magical
    if (!allowUncapped && oldOvr >= 78 && ageTrend > 0) {
      ageTrend *= 0.4;
    }

    const potGap = Math.max(0, effectiveRating(p.ratings.pot) - effectiveRating(p.ratings.ovr));
    const potPull =
      potGap > 0
        ? potGap * (p.age <= 21 ? 0.14 : p.age <= 24 || p.archetype === 'late_bloomer' ? 0.09 : 0.03)
        : 0;

    // Diminishing-returns playing time swing (~[-0.4, +2.2])
    const playingTimeBonus =
      p.age <= 25 || p.archetype === 'late_bloomer'
        ? calcPlayingTimeDelta(gp)
        : Math.max(0, calcPlayingTimeDelta(gp) * 0.4);

    // Mentor compatibility
    let mentorBoost = false;
    let mentorMentalBonus = 0;
    let mentorOvrBonus = 0;
    let transferredSkill: SkillBadge | undefined;
    if (mentor) {
      const compat = evaluateMentorCompatibility(mentor, p);
      mentorMentalBonus = compat.expectedMentalBoost * 0.7;
      mentorOvrBonus = compat.expectedOvrBonus * 0.5;
      mentorBoost = true;
      if (
        compat.transferableSkills.length > 0 &&
        Math.random() < 0.2 + (compat.score / 100) * 0.3
      ) {
        transferredSkill =
          compat.transferableSkills[Math.floor(Math.random() * compat.transferableSkills.length)];
      }
    }

    // Bonus jump probability from coaching, mentorship, performance & quest tokens
    const bonusJumpProb =
      profile.breakthroughBonus * 0.5 +
      (mentorBoost ? 0.03 : 0) +
      (isFocus ? 0.035 : 0) +
      (hasMomentumToken ? 0.09 : 0) +
      (gp >= 8 && perfScore > 0.8 ? 0.035 : 0);

    // Heavy-tailed RNG roll!
    const jumpRoll = rollHeavyTailedJump({
      age: p.age,
      archetype: p.archetype,
      ovr: oldOvr,
      potGap,
      bonusJumpProb,
    });

    let baseChange =
      ageTrend +
      potPull +
      playingTimeBonus +
      mentorOvrBonus +
      (isFocus ? 1.1 : 0) +
      (hasMomentumToken ? 2.4 : 0) +
      jumpRoll.delta -
      (allowUncapped ? 0 : getGrowthDrag(p.age, oldOvr));

    // Soft dampening above 76 OVR so 80s superstars & 90s generational gods stay truly rare
    if (!allowUncapped && oldOvr >= 76 && baseChange > 0) {
      const damp = oldOvr >= 88 ? 0.35 : oldOvr >= 82 ? 0.52 : 0.72;
      baseChange *= damp;
    }

    // Performance & team success cushion against negative aging regression
    let performanceCushion = false;
    if (gp >= 6) {
      const playoffFactor = playoffGp >= 6 ? 0.8 : playoffGp >= 3 ? 0.4 : 0;
      const perfDelta = (perfScore - 0.58) * 3.4 + (teamSuccess - 0.5) * 1.8 + playoffFactor;
      if (perfDelta > 0) {
        if (baseChange < 0) {
          baseChange = Math.min(1.2, baseChange + perfDelta * cushionMult);
          performanceCushion = true;
        } else {
          baseChange += perfDelta * 0.2;
        }
      }
    }

    if (!allowUncapped) baseChange = shapeSeasonChange(p.age, baseChange);

    baseChange *= baseChange >= 0 ? progMult : 1 / Math.max(0.5, progMult);

    // POT-cap breakthrough check (more likely on big jumps/mega leaps!)
    const breakthroughChance =
      (0.04 +
        profile.breakthroughBonus +
        (jumpRoll.tier === 'mega_leap' ? 0.45 : jumpRoll.tier === 'big_jump' ? 0.16 : 0) +
        (perfScore > 0.82 ? 0.06 : 0) +
        (mentorBoost ? 0.04 : 0) +
        (isFocus ? 0.05 : 0) +
        (hasMomentumToken ? 0.12 : 0)) *
      breakthroughMult;

    let breakthrough = false;
    let newPot = p.ratings.pot;
    if (p.age <= 27 && Math.random() < breakthroughChance) {
      const jump = Math.round(4 + Math.random() * 9);
      newPot = limitRating(Math.max(p.ratings.pot, p.ratings.ovr) + jump, allowUncapped);
      breakthrough = true;
    }

    const scrimKeys = team ? SCRIM_BONUSES[team.scrimFocus] : [];
    const skillTargetKeys = transferredSkill ? SKILL_TO_RATINGS[transferredSkill] : [];

    const nextRatings: PlayerRatings = {
      ...p.ratings,
      season: nextSeason,
    };
    const deltas: { key: RatingKey; label: string; delta: number }[] = [];

    for (const key of RATING_KEYS) {
      let delta = baseChange * (0.65 + Math.random() * 0.7);

      if (profile.signatureRatings.includes(key) && delta > 0) {
        delta *= 1.12;
      }
      if (scrimKeys.includes(key)) {
        delta += (isFocus ? 1.5 : 1.0) + Math.random() * 1.3;
      }
      if (skillTargetKeys.includes(key)) {
        delta += 3.5 + Math.random() * 3.0;
      }

      if (MENTAL_KEYS.includes(key)) {
        if (delta < 0) {
          delta *= profile.mentalDeclineFactor;
        }
        if (mentorBoost) {
          delta += mentorMentalBonus * (0.5 + Math.random() * 0.5);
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

      const updated = p.ratings[key] + delta;
      const clamped = limitRating(updated, allowUncapped && p.ratings[key] > 100);
      nextRatings[key] = clamped;

      const actualDelta = clamped - p.ratings[key];
      if (actualDelta !== 0) {
        deltas.push({ key, label: RATING_SHORT_LABEL[key], delta: actualDelta });
      }
    }

    nextRatings.ovr = calcOvr(nextRatings, p.role);

    if (nextRatings.ovr > newPot) {
      if (nextRatings.ovr > oldPot + 1) breakthrough = true;
      newPot = nextRatings.ovr;
    } else if (p.age > 24 && p.archetype !== 'late_bloomer') {
      newPot = Math.max(nextRatings.ovr, Math.round(newPot - (p.age - 23) * 0.8));
    } else if (p.age > 27) {
      newPot = Math.max(nextRatings.ovr, Math.round(newPot - 2));
    }
    nextRatings.pot = limitRating(newPot, allowUncapped);

    p.ratings = nextRatings;
    p.ratingsHistory.push({ ...nextRatings });
    p.skills = calcSkills(nextRatings, p.role);
    if (nextRatings.ovr > p.peakOvr) {
      p.peakOvr = nextRatings.ovr;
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

    const masteryDelta = (team?.scrimFocus === 'champion_pool' ? 4 : 1) + (isFocus ? 2 : 0);
    for (const cid of Object.keys(p.champMastery)) {
      const target = Math.min(99, effectiveRating(nextRatings.ovr) + 18);
      const cur = p.champMastery[cid];
      if (cur < target) {
        p.champMastery[cid] = Math.min(99, Math.round(cur + masteryDelta + Math.random() * 2));
      }
    }

    const deltaOvr = nextRatings.ovr - oldOvr;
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
    if (jumpRoll.tier === 'mega_leap' && deltaOvr >= 7) notes.push('Massive Breakout Leap!');
    else if (breakthrough) notes.push('POT Breakthrough!');
    if (hasMomentumToken) notes.push('Quest Momentum Boost');
    if (mentorBoost && mentor) notes.push(`Mentored by ${mentor.ign}`);
    if (isFocus) notes.push('Focus Prospect');
    if (performanceCushion) notes.push('Play cushioned aging');
    if (newSkill) notes.push(`Unlocked ${newSkill}`);
    if (evolvedArchetype) notes.push(`Evolved → ${ARCHETYPE_LABELS[evolvedArchetype]}`);

    if (p.tid >= 0 || Math.abs(deltaOvr) >= 3 || breakthrough) {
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
        focusBoost: isFocus,
        playingTimeGp: gp,
        topGains,
        topDrops,
        newSkill,
        evolvedArchetype,
        note:
          notes.join(' · ') ||
          (deltaOvr >= 5 ? 'Big Jump' : deltaOvr >= 2 ? 'Steady Growth' : deltaOvr <= -3 ? 'Decline' : 'Flat'),
      });
    }

    if ((breakthrough || jumpRoll.tier === 'mega_leap') && deltaOvr >= 5) {
      const ev: TimelineEvent = {
        id: `brk-${nextSeason}-${p.pid}`,
        season: nextSeason,
        day: 0,
        type: 'breakout',
        text: `${p.ign} exploded in the offseason (${oldOvr} → ${nextRatings.ovr} OVR, POT ${newPot})${mentor ? ` under ${mentor.ign}'s mentorship` : ''}!`,
        pids: mentor ? [p.pid, mentor.pid] : [p.pid],
        tids: p.tid >= 0 ? [p.tid] : undefined,
      };
      p.storyline.push(ev);
      events.push(ev);
    } else if (mentorBoost && mentor && newSkill) {
      const ev: TimelineEvent = {
        id: `mskill-${nextSeason}-${p.pid}-${newSkill}`,
        season: nextSeason,
        day: 0,
        type: 'mentor',
        text: `Under ${mentor.ign}'s mentorship, ${p.ign} unlocked the ${newSkill} skill badge!`,
        pids: [p.pid, mentor.pid],
        tids: p.tid >= 0 ? [p.tid] : undefined,
      };
      p.storyline.push(ev);
      if (p.tid === state.userTid) events.push(ev);
    }
  }

  // Consume spent momentum tokens after offseason runs
  state.boostedPids = [];

  report.sort((a, b) => b.newOvr - b.oldOvr - (a.newOvr - a.oldOvr));
  return { report, events };
}
