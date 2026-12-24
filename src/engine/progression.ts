import {
  LeagueState,
  Player,
  PlayerRatings,
  ProgressionReportEntry,
  RatingKey,
  ScrimFocus,
  Team,
  TimelineEvent,
} from '../types';
import {
  calcOvr,
  calcSkills,
  effectiveRating,
  limitRating,
  RATING_KEYS,
} from './ratings';

const MENTAL_KEYS: RatingKey[] = [
  'adaptability',
  'fortitude',
  'consistency',
  'teamPlayer',
  'leadership',
];

const SCRIM_BONUSES: Record<ScrimFocus, RatingKey[]> = {
  balanced: [],
  laning: ['laning', 'lastHitting', 'riskTaking'],
  teamfighting: ['teamFighting', 'positioning', 'teamPlayer'],
  macro: ['awareness', 'leadership', 'adaptability'],
  mechanics: ['skillShots', 'summonerSpells', 'positioning'],
  champion_pool: ['adaptability', 'consistency', 'awareness'],
};

function gaussian(mean = 0, std = 1): number {
  let u = 0;
  let v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return mean + std * Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

/**
 * Compute how well a player performed in the just-completed season (0..1.5+ scale).
 * Used to cushion regression and fuel breakthroughs!
 */
function calcSeasonPerformanceFactor(player: Player, season: number, team?: Team): {
  perfScore: number;
  gp: number;
  teamSuccess: number;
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

  if (gp === 0) {
    return { perfScore: 0, gp: 0, teamSuccess: 0 };
  }

  const kda = Math.min(12, (kills + assists) / Math.max(1, deaths));
  const avgMvp = Math.min(120, mvpSum / gp);
  const winRate = wins / gp;
  const teamWinPct = team ? team.wins / Math.max(1, team.wins + team.losses) : winRate;

  // Normalized ~0..1.4 where ~0.65 is solid starter and >0.95 is All-League level
  const perfScore = Math.min(
    1.5,
    (kda / 5.5) * 0.45 + (avgMvp / 85) * 0.35 + winRate * 0.2
  );
  return { perfScore, gp, teamSuccess: teamWinPct };
}

/**
 * Age-based baseline change tailored to player archetype!
 */
function getArchetypeAgeBaseline(player: Player): number {
  const age = player.age;
  switch (player.archetype) {
    case 'late_bloomer':
      if (age <= 20) return 2.2;
      if (age <= 24) return 3.2; // peaks in mid-20s!
      if (age <= 27) return 0.5;
      if (age <= 30) return -1.5;
      return -3.0;
    case 'high_iq_vet':
    case 'shotcaller':
      if (age <= 20) return 2.5;
      if (age <= 23) return 1.5;
      if (age <= 27) return 0.4; // ages gracefully
      if (age <= 31) return -0.8;
      return -2.2;
    case 'mechanical_prodigy':
    case 'exciting_newbie':
      if (age <= 19) return 4.5;
      if (age <= 21) return 2.2;
      if (age <= 24) return 0.2;
      if (age <= 26) return -1.8;
      return -3.2;
    default:
      if (age <= 19) return 3.6;
      if (age <= 21) return 1.8;
      if (age <= 23) return 0.3;
      if (age <= 25) return -1.0;
      if (age <= 28) return -2.2;
      return -3.4;
  }
}

/**
 * Run offseason player progression, mentorship, scrim focus, playing-time XP,
 * POT-cap breakthroughs, performance-cushioned regression, and retirements.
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
    if (p.tid === -2) continue; // already retired

    const oldOvr = p.ratings.ovr;
    const oldPot = p.ratings.pot;
    const team = p.tid >= 0 ? teamMap.get(p.tid) : undefined;
    const mentor = menteeToMentor.get(p.pid);

    // Increment age
    p.age += 1;
    if (p.tid >= 0) {
      p.yearsWithTeam += 1;
    } else {
      p.yearsWithTeam = 0;
    }

    // If locked in God Mode, record snapshot and skip changes
    if (p.locked) {
      const snap: PlayerRatings = { ...p.ratings, season: nextSeason };
      p.ratings = snap;
      p.ratingsHistory.push(snap);
      continue;
    }

    const { perfScore, gp, teamSuccess } = calcSeasonPerformanceFactor(p, state.season, team);
    const hasUncappedRatings = RATING_KEYS.some((k) => p.ratings[k] > 100);
    const allowUncapped = hasUncappedRatings; // preserve God Mode superhuman builds without clamping them down to 100

    let baseChange = getArchetypeAgeBaseline(p);
    const potGap = Math.max(0, effectiveRating(p.ratings.pot) - effectiveRating(p.ratings.ovr));

    // Potential pull (stronger for youth and late bloomers)
    if (potGap > 0) {
      const youngFactor =
        p.age <= 20
          ? 0.45
          : p.age <= 22 || (p.archetype === 'late_bloomer' && p.age <= 25)
            ? 0.3
            : 0.12;
      baseChange += potGap * youngFactor * (0.4 + Math.random() * 0.8);
    }

    // Playing time XP bonus: regular season starts accelerate development!
    const playingTimeBonus = gp >= 14 ? 1.8 : gp >= 8 ? 1.0 : gp >= 3 ? 0.3 : -0.6;
    if (p.age <= 24 || p.archetype === 'late_bloomer') {
      baseChange += playingTimeBonus;
    }

    // Performance & team success boost / regression cushion!
    let performanceCushion = false;
    if (gp >= 6) {
      const perfDelta = (perfScore - 0.6) * 3.8 + (teamSuccess - 0.5) * 2.2;
      if (perfDelta > 0) {
        if (baseChange < 0) {
          // Cushion negative aging regression!
          baseChange = Math.min(1.5, baseChange + perfDelta * cushionMult);
          performanceCushion = true;
        } else {
          baseChange += perfDelta * 0.65;
        }
      }
    }

    // Veteran Mentorship boost!
    let mentorBoost = false;
    let mentorMentalBonus = 0;
    if (mentor) {
      const mentorIq =
        (effectiveRating(mentor.ratings.awareness) +
          effectiveRating(mentor.ratings.leadership) +
          effectiveRating(mentor.ratings.teamPlayer)) /
        3;
      mentorMentalBonus = Math.max(1.5, ((mentorIq - 45) / 15) * 1.4);
      baseChange += mentorMentalBonus * 0.45;
      mentorBoost = true;
    }

    // Random variance (slightly wider for younger players)
    const noise = gaussian(0, p.age <= 22 ? 2.8 : 2.0);
    baseChange = (baseChange + noise) * (baseChange >= 0 ? progMult : 1 / Math.max(0.5, progMult));

    // Check for POT-cap breakthrough!
    const breakthroughChance =
      (0.05 +
        (perfScore > 0.85 ? 0.08 : 0) +
        (mentorBoost ? 0.05 : 0) +
        (p.archetype === 'late_bloomer' && p.age >= 22 && p.age <= 26 ? 0.09 : 0) +
        (gp >= 14 ? 0.04 : 0)) *
      breakthroughMult;

    let breakthrough = false;
    let newPot = p.ratings.pot;
    if (p.age <= 27 && Math.random() < breakthroughChance) {
      const jump = Math.round(4 + Math.random() * 10);
      newPot = limitRating(Math.max(p.ratings.pot, p.ratings.ovr) + jump, allowUncapped);
      baseChange += 3 + Math.random() * 4;
      breakthrough = true;
    }

    const scrimKeys = team ? SCRIM_BONUSES[team.scrimFocus] : [];

    // Apply per-attribute updates
    const nextRatings: PlayerRatings = {
      ...p.ratings,
      season: nextSeason,
    };

    for (const key of RATING_KEYS) {
      let delta = baseChange * (0.65 + Math.random() * 0.7);

      // Scrim focus boost
      if (scrimKeys.includes(key)) {
        delta += 1.4 + Math.random() * 1.6;
      }

      // Mental stats resist aging decline and benefit extra from mentors
      if (MENTAL_KEYS.includes(key)) {
        if (delta < 0) {
          delta *= p.archetype === 'high_iq_vet' || p.archetype === 'shotcaller' ? 0.15 : 0.35;
        }
        if (mentorBoost) {
          delta += mentorMentalBonus * (0.6 + Math.random() * 0.5);
        }
        // High-IQ vets keep gaining macro wisdom into their late 20s
        if (p.age >= 24 && p.age <= 30 && Math.random() < 0.45) {
          delta += 1;
        }
      }

      // Durability / Stamina change more slowly
      if (key === 'injuryResistance' || key === 'stamina') {
        delta *= 0.4;
      }

      // Preserve uncapped God Mode attributes if > 100, else cap at 100
      const updated = p.ratings[key] + delta;
      nextRatings[key] = limitRating(
        updated,
        allowUncapped && p.ratings[key] > 100
      );
    }

    nextRatings.ovr = calcOvr(nextRatings, p.role);

    // POT evolves realistically, and players can break past old POT!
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

    // Champion pool growth (extra if scrimFocus === 'champion_pool')
    const masteryDelta = team?.scrimFocus === 'champion_pool' ? 4 : 1;
    for (const cid of Object.keys(p.champMastery)) {
      const target = Math.min(99, effectiveRating(nextRatings.ovr) + 8);
      const cur = p.champMastery[cid];
      if (cur < target) {
        p.champMastery[cid] = Math.min(99, Math.round(cur + masteryDelta + Math.random() * 2));
      }
    }

    const deltaOvr = nextRatings.ovr - oldOvr;
    const notes: string[] = [];
    if (breakthrough) notes.push('POT Breakthrough!');
    if (mentorBoost && mentor) notes.push(`Mentored by ${mentor.ign}`);
    if (performanceCushion) notes.push('Play cushioned aging');
    if (team && team.scrimFocus !== 'balanced' && deltaOvr >= 2) {
      notes.push(`Scrim: ${team.scrimFocus}`);
    }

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
        performanceCushion,
        note: notes.join(' · ') || (deltaOvr >= 3 ? 'Strong offseason' : deltaOvr <= -3 ? 'Decline' : 'Steady'),
      });
    }

    // Storyline event for major breakthroughs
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
    }
  }

  // Sort progression report by biggest OVR gain descending
  report.sort((a, b) => (b.newOvr - b.oldOvr) - (a.newOvr - a.oldOvr));
  return { report, events };
}
