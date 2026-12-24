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

function gaussian(mean = 0, std = 1): number {
  let u = 0;
  let v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return mean + std * Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

/**
 * Compute how well a player performed in the just-completed season (0..1.5 scale).
 */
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
 * Run interactive offseason progression:
 * - Archetype-driven aging & peak windows
 * - Regular-season & playoff Playing Time XP
 * - Team Scrim Focus & Focus Prospects (up to 2 per team)
 * - Veteran Mentorship with live compatibility & Skill Badge transfer
 * - Dynamic POT-cap breakthroughs
 * - Performance- and team-success-cushioned regression
 * - Safe preservation of uncapped God Mode stats (>100)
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

  // Build mentee -> mentor map from team mentorPairs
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
    if (p.tid === -2) continue; // retired

    const oldOvr = p.ratings.ovr;
    const oldPot = p.ratings.pot;
    const oldSkills = new Set(p.skills);
    const team = p.tid >= 0 ? teamMap.get(p.tid) : undefined;
    const mentor = menteeToMentor.get(p.pid);
    const profile = ARCHETYPE_PROFILES[p.archetype];
    const isFocus = Boolean(team?.focusPids?.includes(p.pid));

    // Increment age & tenure
    p.age += 1;
    if (p.tid >= 0) {
      p.yearsWithTeam += 1;
    } else {
      p.yearsWithTeam = 0;
    }

    // If locked in God Mode, preserve snapshot without altering ratings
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

    let baseChange = getArchetypeAgeBaseline(p.archetype, p.age);
    const potGap = Math.max(0, effectiveRating(p.ratings.pot) - effectiveRating(p.ratings.ovr));

    // Potential pull (stronger for youth and late bloomers)
    if (potGap > 0) {
      const youngFactor =
        p.age <= 20
          ? 0.48
          : p.age <= 22 || (p.archetype === 'late_bloomer' && p.age <= 26)
            ? 0.34
            : 0.14;
      baseChange += potGap * youngFactor * (0.45 + Math.random() * 0.85);
    }

    // Regular season & playoff Playing Time XP
    const playoffXp = playoffGp >= 6 ? 1.1 : playoffGp >= 3 ? 0.6 : 0;
    const playingTimeBonus =
      (gp >= 15 ? 2.1 : gp >= 10 ? 1.3 : gp >= 4 ? 0.5 : -0.6) + playoffXp;
    if (p.age <= 24 || p.archetype === 'late_bloomer') {
      baseChange += playingTimeBonus;
    } else if (playoffXp > 0) {
      baseChange += playoffXp * 0.6;
    }

    // Focus Prospect scrim reps boost
    if (isFocus) {
      baseChange += p.age <= 24 ? 1.9 : 1.0;
    }

    // Performance & team success boost / regression cushion
    let performanceCushion = false;
    if (gp >= 6) {
      const perfDelta = (perfScore - 0.58) * 4.2 + (teamSuccess - 0.5) * 2.5 + playoffXp * 0.5;
      if (perfDelta > 0) {
        if (baseChange < 0) {
          // Cushion negative aging regression!
          baseChange = Math.min(1.8, baseChange + perfDelta * cushionMult);
          performanceCushion = true;
        } else {
          baseChange += perfDelta * 0.7;
        }
      }
    }

    // Veteran Mentorship compatibility boost & potential Skill Badge transfer
    let mentorBoost = false;
    let mentorMentalBonus = 0;
    let transferredSkill: SkillBadge | undefined;
    if (mentor) {
      const compat = evaluateMentorCompatibility(mentor, p);
      mentorMentalBonus = compat.expectedMentalBoost;
      baseChange += compat.expectedOvrBonus * 0.65;
      mentorBoost = true;

      // Chance to transfer one of mentor's signature skills directly to mentee!
      if (
        compat.transferableSkills.length > 0 &&
        Math.random() < 0.22 + (compat.score / 100) * 0.35
      ) {
        transferredSkill =
          compat.transferableSkills[Math.floor(Math.random() * compat.transferableSkills.length)];
      }
    }

    // Random variance (slightly wider for youth so exciting jumps happen!)
    const noise = gaussian(0, p.age <= 22 ? 3.1 : 2.1);
    baseChange =
      (baseChange + noise) * (baseChange >= 0 ? progMult : 1 / Math.max(0.5, progMult));

    // Check for POT-cap breakthrough!
    const breakthroughChance =
      (0.05 +
        profile.breakthroughBonus +
        (perfScore > 0.82 ? 0.08 : 0) +
        (mentorBoost ? 0.06 : 0) +
        (isFocus ? 0.07 : 0) +
        (gp >= 14 ? 0.04 : 0)) *
      breakthroughMult;

    let breakthrough = false;
    let newPot = p.ratings.pot;
    if (p.age <= 27 && Math.random() < breakthroughChance) {
      const jump = Math.round(5 + Math.random() * 11);
      newPot = limitRating(Math.max(p.ratings.pot, p.ratings.ovr) + jump, allowUncapped);
      baseChange += 3.2 + Math.random() * 4.5;
      breakthrough = true;
    }

    const scrimKeys = team ? SCRIM_BONUSES[team.scrimFocus] : [];
    const skillTargetKeys = transferredSkill ? SKILL_TO_RATINGS[transferredSkill] : [];

    // Apply per-attribute updates and track deltas
    const nextRatings: PlayerRatings = {
      ...p.ratings,
      season: nextSeason,
    };
    const deltas: { key: RatingKey; label: string; delta: number }[] = [];

    for (const key of RATING_KEYS) {
      let delta = baseChange * (0.65 + Math.random() * 0.7);

      // Archetype signature rating affinity
      if (profile.signatureRatings.includes(key) && delta > 0) {
        delta *= 1.15;
      }

      // Scrim focus boost
      if (scrimKeys.includes(key)) {
        delta += (isFocus ? 2.2 : 1.5) + Math.random() * 1.8;
      }

      // Mentor skill transfer targeted boost
      if (skillTargetKeys.includes(key)) {
        delta += 4.5 + Math.random() * 3.5;
      }

      // Mental stats resist aging decline and benefit extra from mentors
      if (MENTAL_KEYS.includes(key)) {
        if (delta < 0) {
          delta *= profile.mentalDeclineFactor;
        }
        if (mentorBoost) {
          delta += mentorMentalBonus * (0.55 + Math.random() * 0.55);
        }
        if (p.age >= 24 && p.age <= 31 && Math.random() < 0.45) {
          delta += 1;
        }
      } else if (MECH_KEYS.includes(key) && delta < 0) {
        delta *= profile.mechDeclineFactor;
      }

      // Durability / Stamina shift more slowly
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

    // POT evolves realistically, and players can break past their old POT!
    if (nextRatings.ovr > newPot) {
      if (nextRatings.ovr > oldPot + 1) breakthrough = true;
      newPot = nextRatings.ovr;
    } else if (p.age > 24 && p.archetype !== 'late_bloomer') {
      newPot = Math.max(nextRatings.ovr, Math.round(newPot - (p.age - 23) * 0.9));
    } else if (p.age > 27) {
      newPot = Math.max(nextRatings.ovr, Math.round(newPot - 2));
    }
    nextRatings.pot = limitRating(newPot, allowUncapped);

    p.ratings = nextRatings;
    p.ratingsHistory.push({ ...nextRatings });
    p.skills = calcSkills(nextRatings);
    if (nextRatings.ovr > p.peakOvr) {
      p.peakOvr = nextRatings.ovr;
    }

    // Detect newly unlocked skill badge
    const newSkill = p.skills.find((sk) => !oldSkills.has(sk));

    // Check archetype evolution (e.g. Exciting Newbie -> High-IQ Vet / Shotcaller)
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
      if (p.tid === state.userTid || nextRatings.ovr >= 70) {
        events.push(evoEv);
      }
    }

    // Champion pool growth (extra if scrimFocus === 'champion_pool' or focus prospect)
    const masteryDelta = (team?.scrimFocus === 'champion_pool' ? 4 : 1) + (isFocus ? 2 : 0);
    for (const cid of Object.keys(p.champMastery)) {
      const target = Math.min(99, effectiveRating(nextRatings.ovr) + 8);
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
    if (breakthrough) notes.push('POT Breakthrough!');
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
          (deltaOvr >= 3 ? 'Strong offseason' : deltaOvr <= -3 ? 'Decline' : 'Steady'),
      });
    }

    // Storyline event for major breakthroughs or mentor skill unlocks
    if (breakthrough && deltaOvr >= 3) {
      const ev: TimelineEvent = {
        id: `brk-${nextSeason}-${p.pid}`,
        season: nextSeason,
        day: 0,
        type: 'breakout',
        text: `${p.ign} shattered expectations with a breakout offseason (${oldOvr} → ${nextRatings.ovr} OVR, POT ${newPot})${mentor ? ` under ${mentor.ign}'s mentorship` : ''}!`,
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

  report.sort((a, b) => b.newOvr - b.oldOvr - (a.newOvr - a.oldOvr));
  return { report, events };
}
