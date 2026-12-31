import { evaluateHallOfFame } from './awards';
import { summarizeImpact } from './impact';
import { legendDone } from './storyline';
import { ABROAD_TID } from './transfers';
import { LeagueState, Player, Role, Team } from '../types';
import { aggregateStats, formatKda } from '../utils/format';

export interface RetirementEntry {
  player: Player;
  pid: number;
  ign: string;
  role: Role;
  age: number;
  peakOvr: number;
  hof: boolean;
  hofScore: number;
  notable: boolean;
  blurb: string;
  gp: number;
  wins: number;
  losses: number;
  seasons: number;
  impact: number;
  kdaStr: string;
  dpm: number;
  titles: number;
  worldsTitles: number;
  mvps: number;
  finalsMvps: number;
  allLeague: number;
  mainTid?: number;
  topChamps: string[];
}

export interface SeasonRetirements {
  season: number;
  hofClass: RetirementEntry[];
  notable: RetirementEntry[];
  others: RetirementEntry[];
  total: number;
}

const MAJOR_AWARD_TOKENS = [
  'mvp',
  'outstanding player',
  'champion',
  'championship',
  'title',
  'worlds',
  'all-worlds',
  'all_league',
  'all-league',
  'allleague',
  'roy',
  'rookie of the year',
  'rookie_of_the_year',
  'mip',
  'most improved',
  'most_improved',
];

function hasMajorAward(p: Player): boolean {
  return (p.awards ?? []).some((aw) => {
    const t = aw.type.toLowerCase().trim();
    return MAJOR_AWARD_TOKENS.some((tok) => t.includes(tok));
  });
}

function countHonors(p: Player): {
  titles: number;
  worldsTitles: number;
  worldsMvps: number;
  worldsFinalsMvps: number;
  allWorlds: number;
  mvps: number;
  finalsMvps: number;
  allLeague: number;
  allLeague1: number;
  roys: number;
  mips: number;
  outstanding: number;
} {
  let titles = 0;
  let worldsTitles = 0;
  let worldsMvps = 0;
  let worldsFinalsMvps = 0;
  let allWorlds = 0;
  let mvps = 0;
  let finalsMvps = 0;
  let allLeague = 0;
  let allLeague1 = 0;
  let roys = 0;
  let mips = 0;
  let outstanding = 0;
  for (const aw of p.awards ?? []) {
    const t = aw.type.toLowerCase().trim();
    if (t === 'worlds champion') {
      worldsTitles += 1;
    } else if (t === 'worlds finals mvp') {
      worldsFinalsMvps += 1;
    } else if (t === 'worlds mvp') {
      worldsMvps += 1;
    } else if (t === 'all-worlds') {
      allWorlds += 1;
    } else if (t === 'champion' || t === 'championship' || t === 'title' || t === 'worlds') {
      titles += 1;
    } else if (t === 'finals_mvp' || t === 'finalsmvp' || t === 'finals mvp') {
      finalsMvps += 1;
    } else if (
      t === 'mvp' ||
      t === 'season_mvp' ||
      t === 'regular_season_mvp' ||
      t === 'regular season mvp'
    ) {
      mvps += 1;
    } else if (t === 'outstanding player') {
      outstanding += 1;
    } else if (
      t === 'all_league_1' ||
      t === 'allleaguefirst' ||
      t === 'all_league_first' ||
      t === 'all-league 1st' ||
      t === '1st team all-league'
    ) {
      allLeague += 1;
      allLeague1 += 1;
    } else if (
      t === 'all_league_2' ||
      t === 'allleaguesecond' ||
      t === 'all_league_second' ||
      t === 'all-league 2nd' ||
      t === '2nd team all-league' ||
      t === 'all_league_3' ||
      t === 'allleaguethird' ||
      t === 'all_league_third' ||
      t === 'all-league 3rd' ||
      t === '3rd team all-league'
    ) {
      allLeague += 1;
    } else if (t === 'roy' || t === 'rookie_of_the_year' || t === 'rookie of the year') {
      roys += 1;
    } else if (t === 'mip' || t === 'most_improved' || t === 'most improved player') {
      mips += 1;
    }
  }
  return {
    titles,
    worldsTitles,
    worldsMvps,
    worldsFinalsMvps,
    allWorlds,
    mvps,
    finalsMvps,
    allLeague,
    allLeague1,
    roys,
    mips,
    outstanding,
  };
}

function getTopChampions(state: LeagueState, p: Player, limit = 2): string[] {
  const counts = new Map<string, number>();
  for (const s of p.stats ?? []) {
    if (!s.champsPlayed) continue;
    for (const [id, n] of Object.entries(s.champsPlayed)) {
      if (n <= 0) continue;
      counts.set(id, (counts.get(id) ?? 0) + n);
    }
  }
  if (counts.size === 0) return [];
  const champById = new Map(state.champions.map((c) => [c.id, c.name]));
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([id]) => champById.get(id) ?? id);
}

function getClubTenure(p: Player): { distinctClubs: number[]; mainTid?: number; mainGp: number; seasons: number } {
  const gpByTid = new Map<number, number>();
  const seasons = new Set<number>();
  for (const s of p.stats ?? []) {
    if (s.gp <= 0) continue;
    seasons.add(s.season);
    if (s.tid >= 0) {
      gpByTid.set(s.tid, (gpByTid.get(s.tid) ?? 0) + s.gp);
    }
  }
  let mainTid: number | undefined;
  let mainGp = 0;
  for (const [tid, gp] of gpByTid.entries()) {
    if (gp > mainGp) {
      mainGp = gp;
      mainTid = tid;
    }
  }
  return {
    distinctClubs: [...gpByTid.keys()],
    mainTid,
    mainGp,
    seasons: seasons.size,
  };
}

/**
 * Compute realistic offseason retirement probability (called right after runOffseasonProgression,
 * when `p.age` has already incremented by 1 and `state.teams` still holds the just-finished season's record).
 */
export function calcRetirementChance(state: LeagueState, p: Player): number {
  const base = formRetirementChance(state, p);
  // Careers are short: age alone moves veterans on, and only the very best put it off
  // A starter who is still very good plays on into their early thirties
  if (p.tid >= 0 && p.ratings.ovr >= 58 && p.age <= 31) return base;
  const tired = p.age < 28 ? 0 : (CALL_IT_A_CAREER[p.age] ?? 1);
  return Math.max(base, p.ratings.ovr >= 70 ? tired / 2 : tired);
}

const CALL_IT_A_CAREER: Record<number, number> = { 28: 0.08, 29: 0.14, 30: 0.24, 31: 0.36, 32: 0.5, 33: 0.64, 34: 0.78, 35: 0.9 };

/** The part of the chance that comes from how the player and their club are doing. */
function formRetirementChance(state: LeagueState, p: Player): number {
  if (p.tid === -2 || p.tid === ABROAD_TID || p.locked) return 0;
  if (p.legend) return legendDone(p, state.season) ? 1 : 0;

  const ovr = p.ratings.ovr;
  const team = p.tid >= 0 ? state.teams.find((t) => t.tid === p.tid) : undefined;
  const teamGp = team ? team.wins + team.losses : 0;
  const winPct = team && teamGp > 0 ? team.wins / teamGp : 0.5;
  const onTopTeam = Boolean(
    team &&
      (winPct >= 0.55 ||
        team.history.some(
          (h) =>
            h.season === state.season &&
            ['Champion', 'Finals', 'Semifinals'].includes(h.playoffResult)
        ))
  );
  const seasonGp = (p.stats ?? [])
    .filter((s) => s.season === state.season && !s.playoffs)
    .reduce((sum, s) => sum + s.gp, 0);
  const underContract = p.tid >= 0 && p.contract.exp >= state.season + 1;

  // Young struggling free agents cycling out of the league
  if (p.tid === -1 && p.age >= 23 && ovr < 46) return 0.65;
  if (p.tid === -1 && p.age >= 26 && ovr < 51) return 0.45;

  if (p.age < 28) return 0;

  if (p.age <= 29) {
    if (ovr < 46) return 0.45;
    if (p.tid === -1 && ovr < 52) return 0.35;
    return 0;
  }

  if (p.age <= 31) {
    if (
      p.tid >= 0 &&
      (ovr >= 58 || (ovr >= 56 && (seasonGp >= 6 || onTopTeam || underContract)))
    ) {
      return 0;
    }
    if (ovr < 52) return p.tid === -1 ? 0.6 : 0.45;
    if (p.tid === -1) return 0.35;
    return (
      (p.age === 30 ? 0.08 : 0.16) *
      (onTopTeam ? 0.5 : 1) *
      (underContract ? 0.75 : 1)
    );
  }

  if (p.age <= 33) {
    if (p.tid >= 0 && ovr >= 62) {
      return (p.age === 32 ? 0.04 : 0.1) * (onTopTeam || underContract ? 0.5 : 1);
    }
    if (p.tid >= 0 && ovr >= 56) {
      return (
        (p.age === 32 ? 0.14 : 0.28) *
        (onTopTeam ? 0.55 : 1) *
        (underContract ? 0.75 : 1)
      );
    }
    return p.tid === -1 ? 0.75 : p.age === 32 ? 0.45 : 0.65;
  }

  if (p.age <= 35) {
    if (p.tid >= 0 && ovr >= 62) {
      return (p.age === 34 ? 0.25 : 0.45) * (onTopTeam ? 0.8 : 1);
    }
    if (p.tid >= 0 && ovr >= 55) {
      return p.age === 34 ? 0.52 : 0.72;
    }
    return 0.85;
  }

  if (p.age <= 37) {
    return p.tid >= 0 && ovr >= 65 ? 0.7 : 0.92;
  }

  return 1;
}

/** Whether a retiree deserves a visible retirement card, news entry, and career blurb. */
export function isNotableRetiree(state: LeagueState, p: Player): boolean {
  if (p.hof) return true;
  if (p.peakOvr >= 60) return true;
  if (hasMajorAward(p)) return true;
  const gp = (p.stats ?? []).reduce((sum, s) => sum + s.gp, 0);
  if (gp >= 55) return true;
  if (gp >= 20) {
    const impact = summarizeImpact(p.stats ?? [])?.impact ?? 0;
    if (impact >= 106) return true;
  }
  if ((p.stats ?? []).some((s) => s.tid === state.userTid && s.gp > 0)) return true;
  return false;
}

function plural(n: number, word: string): string {
  return n === 1 ? `1 ${word}` : `${n} ${word}s`;
}

/**
 * Pure, grounded, zero-OVR-jargon 1–3 sentence career summary for a retiring player.
 */
export function buildCareerBlurb(state: LeagueState, p: Player): string {
  const agg = aggregateStats((p.stats ?? []).filter((s) => s.gp > 0));
  const impactSum = summarizeImpact(p.stats ?? []);
  const tenure = getClubTenure(p);
  const teamMap = new Map<number, Team>(state.teams.map((t) => [t.tid, t]));
  const mainTeam = tenure.mainTid !== undefined ? teamMap.get(tenure.mainTid) : undefined;
  const honors = countHonors(p);
  const hof = evaluateHallOfFame(p);
  const topChamps = getTopChampions(state, p, 2);

  const sentences: string[] = [];

  if (agg.gp > 0) {
    const clubName = mainTeam?.name ?? 'the league';
    if (tenure.distinctClubs.length <= 1) {
      sentences.push(
        `Spent all ${plural(tenure.seasons, 'season')} with ${clubName} (${agg.gp} GP, ${agg.wins}–${agg.losses}).`
      );
    } else {
      sentences.push(
        `A ${tenure.seasons}-season veteran across ${plural(tenure.distinctClubs.length, 'club')}, best known with ${clubName} (${agg.gp} GP, ${agg.wins}–${agg.losses}).`
      );
    }
  } else {
    sentences.push(`Hung up the mouse at age ${p.age}.`);
  }

  const hardware: string[] = [];
  if (honors.worldsTitles > 0) hardware.push(`${honors.worldsTitles}× Worlds Champion`);
  if (honors.worldsFinalsMvps > 0) hardware.push(`${honors.worldsFinalsMvps}× Worlds Finals MVP`);
  if (honors.worldsMvps > 0) hardware.push(`${honors.worldsMvps}× Worlds MVP`);
  if (honors.allWorlds > 0) hardware.push(`${honors.allWorlds}× All-Worlds`);
  if (honors.titles > 0) hardware.push(`${honors.titles}× League Champion`);
  if (honors.finalsMvps > 0) hardware.push(`${honors.finalsMvps}× Finals MVP`);
  if (honors.mvps > 0) hardware.push(`${honors.mvps}× MVP`);
  if (honors.outstanding > 0) hardware.push(`${honors.outstanding}× Outstanding Player`);
  if (honors.allLeague > 0) {
    hardware.push(
      honors.allLeague1 > 0
        ? `${honors.allLeague}× All-League (${honors.allLeague1} 1st)`
        : `${honors.allLeague}× All-League`
    );
  }
  if (honors.roys > 0) hardware.push('Rookie of the Year');
  if (honors.mips > 0) hardware.push('Most Improved Player');

  const retiredAt = state.teams.find((t) => t.retiredNumbers?.some((r) => r.pid === p.pid));
  const retiredEntry = retiredAt?.retiredNumbers?.find((r) => r.pid === p.pid);
  if (retiredAt && retiredEntry) {
    hardware.push(`#${retiredEntry.number} retired by ${retiredAt.abbrev}`);
  }
  if (hardware.length > 0) {
    sentences.push(`Honors: ${hardware.join(', ')}.`);
  }

  if (agg.gp >= 12) {
    const details: string[] = [];
    if (topChamps.length > 0) {
      details.push(`made a mark on ${topChamps.join(' and ')}`);
    }
    const avgGd15 = Math.round(agg.goldDiff15 / agg.gp);
    if (avgGd15 >= 300) {
      details.push(`averaged +${avgGd15} GD@15`);
    } else if (impactSum && impactSum.impact >= 106) {
      details.push(`posted ${impactSum.impact.toFixed(1)} career Impact`);
    } else {
      details.push(
        `posted a ${formatKda(agg.kills, agg.deaths, agg.assists)} KDA${
          p.role !== 'SUP' && agg.dpm > 0 ? ` and ${Math.round(agg.dpm)} DPM` : ''
        }`
      );
    }
    if (details.length > 0) {
      const cap = details[0].charAt(0).toUpperCase() + details[0].slice(1);
      sentences.push(`${cap}${details.length > 1 ? `, ${details.slice(1).join(' and ')}` : ''}.`);
    }
  } else if (topChamps.length > 0) {
    sentences.push(`Signature picks: ${topChamps.join(' and ')}.`);
  }

  if (p.hof) {
    sentences.push(`Inducted into the Hall of Fame (HoF ${hof.score.toFixed(1)}).`);
  } else if (hof.score >= 70) {
    sentences.push(`Finished just shy of the Hall of Fame (${hof.score.toFixed(1)}/100).`);
  }

  return sentences.join(' ');
}

export function getSeasonRetirements(state: LeagueState, season: number): SeasonRetirements {
  const entries: RetirementEntry[] = state.players
    .filter((p) => p.tid === -2 && p.retiredYear === season)
    .map((p) => {
      const hofEval = evaluateHallOfFame(p);
      const agg = aggregateStats((p.stats ?? []).filter((s) => s.gp > 0));
      const impact = Math.round(summarizeImpact(p.stats ?? [])?.impact ?? 100);
      const tenure = getClubTenure(p);
      const honors = countHonors(p);
      const notable = isNotableRetiree(state, p);
      return {
        player: p,
        pid: p.pid,
        ign: p.ign,
        role: p.role,
        age: p.age,
        peakOvr: p.peakOvr,
        hof: Boolean(p.hof),
        hofScore: hofEval.score,
        notable,
        blurb: notable ? buildCareerBlurb(state, p) : '',
        gp: agg.gp,
        wins: agg.wins,
        losses: agg.losses,
        seasons: tenure.seasons,
        impact,
        kdaStr: agg.gp > 0 ? formatKda(agg.kills, agg.deaths, agg.assists) : '—',
        dpm: agg.gp > 0 ? Math.round(agg.dpm) : 0,
        titles: honors.titles,
        worldsTitles: honors.worldsTitles,
        mvps: honors.mvps,
        finalsMvps: honors.finalsMvps,
        allLeague: honors.allLeague,
        mainTid: tenure.mainTid,
        topChamps: getTopChampions(state, p, 2),
      };
    })
    .sort((a, b) => b.hofScore - a.hofScore || b.peakOvr - a.peakOvr || b.gp - a.gp);

  const hofClass = entries.filter((e) => e.hof);
  const notable = entries.filter((e) => !e.hof && e.notable);
  const others = entries.filter((e) => !e.hof && !e.notable);
  return {
    season,
    hofClass,
    notable,
    others,
    total: entries.length,
  };
}
