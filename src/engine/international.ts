import {
  GameRecord,
  InternationalTeam,
  LeagueState,
  Player,
  RivalPhase,
  ROLES,
  Team,
  WorldsTournament,
} from '../types';
import { getAnalystOdds, openWorldsDesk, syncSeriesCalls } from './analysts';
import { INTERNATIONAL_PRESETS, RivalPreset, WILDCARDS } from '../data/rivals';
import { academySeasonEnd } from './academy';
import { evaluateHallOfFame } from './awards';
import { cloneState } from './cloneState';
import { isDraftOpen } from './draft';
import { ABROAD_TID, tryRecruitPrlFreeAgentAbroad } from './transfers';
import { styleOf, teamEdge, visitorEdge } from './meta';
import { extraEdge } from './round2/hooks';
import { playEffects, spendPlay } from './round2/playbook';
import { evaluatePressAfterGame, lapsePress, pressEdge, spendPressEdges } from './pressQuotes';
import { recordOffRoleGames } from './roleAdaptation';
import { whyLines } from './why';
import { simulateGame } from './gameSim';
import { ensureTeamStarters, eventTools, generatePlayer } from './league';
import { worldsEdge } from './seasonEvents';
import { clashEffects, thisClash } from './clash';
import { avgOvr, calcOvr, calcSkills, calcTeamOvr, getTeamStarters, limitRating, RATING_KEYS } from './ratings';
import { addWorldsBlurbs } from './worldsBlurbs';
import { isStar, nameStars, nextRivalPid } from './rivalStars';
import { nemesisOf, worldsHonours } from './worldsStory';
import { giveWorldsAwards } from './worldsAwards';
import { payWorlds } from './worldsFinish';
import { advanceSwiss, currentRound, getWorldsFinal, isSwiss, keptGames } from './worldsFormat';

import { ABROAD, abroadTable, extraPlaceLeague, placesFor, playAbroad, seasonDays } from './worldLeagues';

export { INTERNATIONAL_PRESETS };
export { getWorldsFinal } from './worldsFormat';

/** A visiting club's five, around one rating. */
function makeFive(state: LeagueState, preset: RivalPreset, season: number, strength: number, firstPid: number, usedIgns: Set<string>): Player[] {
  return ROLES.map((role, slot) => ({
    ...generatePlayer({
      pid: firstPid + slot,
      season,
      role,
      region: preset.region,
      age: 19 + ((firstPid + slot) % 7),
      // The carries are the stars
      targetOvr: Math.round(strength + (slot === 2 || slot === 3 ? 4 : slot === 4 ? -3 : -1)),
      tid: -1,
      rosterSlot: slot,
      champions: state.champions,
      settings: state.settings,
      usedIgns,
    }),
    yearsWithTeam: (firstPid + slot) % 4,
  }));
}

const makeRival = (preset: RivalPreset, starters: Player[]): InternationalTeam => ({
  id: preset.id,
  city: preset.city,
  mascot: preset.mascot,
  name: preset.name,
  abbrev: preset.abbrev,
  region: preset.region,
  color: preset.color,
  secondaryColor: preset.secondaryColor,
  icon: preset.icon,
  seedLabel: preset.league,
  starters,
  worldsTitles: 0,
});

const ignsInUse = (state: LeagueState, rivals: InternationalTeam[]) =>
  new Set([...state.players, ...rivals.flatMap((r) => r.starters)].map((p) => p.ign.toLowerCase()));

/** The permanent clubs of other leagues, adding any this save doesn't have yet. Mutates the state. */
export function ensureInternationalRivals(state: LeagueState): InternationalTeam[] {
  const rivals = (state.internationalRivals ??= []);
  const usedIgns = ignsInUse(state, rivals);
  INTERNATIONAL_PRESETS.forEach((preset, i) => {
    let rival = rivals.find((r) => r.id === preset.id);
    if (!rival) {
      const era = firstEra(i);
      const strength = worldsLevel(state) + preset.standing + ERA_LIFT[era.phase];
      rival = { ...makeRival(preset, makeFive(state, preset, state.season, strength, nextRivalPid(rivals), usedIgns)), era };
      rivals.push(rival);
    }
    rival.era ??= firstEra(i);
  });
  if (!rivals.some((r) => r.star)) nameStars(rivals, state.season);
  return rivals;
}

/** Move every rating by the same amount, keeping the player's shape. */
function shiftRatings(p: Player, delta: number): void {
  for (const key of RATING_KEYS) {
    p.ratings[key] = limitRating(p.ratings[key] + delta + (Math.random() - 0.5) * 4, false);
  }
  p.ratings.ovr = calcOvr(p.ratings, p.role);
  p.ratings.pot = Math.max(p.ratings.ovr, p.ratings.pot);
  p.skills = [...new Set([...calcSkills(p.ratings, p.role), ...(p.learnedSkills ?? [])])];
  p.peakOvr = Math.max(p.peakOvr, p.ratings.ovr);
}

// Eras

const ERA_ORDER: RivalPhase[] = ['rise', 'peak', 'fade', 'rebuild'];
/** Shortest and longest stay in each, in seasons. */
const ERA_YEARS: Record<RivalPhase, [number, number]> = { rise: [1, 2], peak: [1, 3], fade: [1, 1], rebuild: [1, 2] };
/** Rating points a club is above or below the best of the user's league in each, before its own standing. */
const ERA_LIFT: Record<RivalPhase, number> = { rise: -3, peak: 2, fade: -4.5, rebuild: -7 };
/** How far one good or bad year can move a club either way. */
const YEAR_SWING = 1.5;
/** A club that fails at a rebuild or falls apart early skips a step. */
const SURPRISE = 0.12;
const FEWEST_AT_PEAK = 3;
/** Seasons of the league's strength that visitors are measured against. */
const LEVEL_YEARS = 3;
/** The best visitor the user met in the last knockout spends the winter getting ready for them. */
const NEMESIS_LIFT = 1;

const eraYears = (phase: RivalPhase) => {
  const [low, high] = ERA_YEARS[phase];
  return low + Math.floor(Math.random() * (high - low + 1));
};

/** Clubs start spread over the cycle, with the first and third at their peak and no small club near it. */
const FIRST_ERAS: RivalPhase[] = ['peak', 'fade', 'peak', 'rise', 'rebuild', 'rise', 'rebuild', 'fade', 'rise', 'rebuild', 'peak', 'fade'];
const firstEra = (index: number) => ({
  phase: FIRST_ERAS[index] ?? (['rise', 'rebuild', 'fade'] as const)[index % 3],
  left: 1 + (index % 2),
});

/** Every club a year further on, never with fewer than three at their peak. The nemesis stays there. */
function turnEras(rivals: InternationalTeam[], nemesis?: string): void {
  for (const rival of rivals) {
    const era = rival.era!;
    if (rival.id === nemesis) {
      rival.era = { phase: 'peak', left: Math.max(1, era.phase === 'peak' ? era.left - 1 : 1) };
      continue;
    }
    if (era.left > 1 && Math.random() >= SURPRISE) {
      era.left -= 1;
      continue;
    }
    const steps = Math.random() < SURPRISE ? 2 : 1;
    const phase = ERA_ORDER[(ERA_ORDER.indexOf(era.phase) + steps) % ERA_ORDER.length];
    rival.era = { phase, left: eraYears(phase) };
  }
  const waiting = rivals
    .filter((r) => r.era!.phase !== 'peak')
    .sort((a, b) => Number(b.era!.phase === 'rise') - Number(a.era!.phase === 'rise') || avgOvr(b.starters) - avgOvr(a.starters));
  for (let n = rivals.length - waiting.length; n < FEWEST_AT_PEAK; n++) waiting.shift()!.era = { phase: 'peak', left: eraYears('peak') };
}

/** The league's best club other than the user's, so that winning everything doesn't make Worlds harder. */
const leagueBest = (state: LeagueState): number =>
  Math.max(
    0,
    ...state.teams
      .filter((t) => state.settings.spectatorMode || t.tid !== state.userTid)
      .map((t) => calcTeamOvr(state.players, t.tid))
  );

/** The rating visitors are measured from, over the last few seasons so one great year barely moves it. */
function worldsLevel(state: LeagueState): number {
  const levels = state.leagueBests?.length ? state.leagueBests : [leagueBest(state)];
  return levels.reduce((sum, v) => sum + v, 0) / levels.length;
}

/** News that a star abroad has retired, with what they won at Worlds. */
function sayFarewell(state: LeagueState, club: InternationalTeam, star: Player): void {
  const honours = worldsHonours(state, star.pid);
  state.events.push({
    id: `rival-star-${state.season}-${star.pid}`,
    season: state.season,
    day: state.day,
    type: 'league',
    text: `${star.ign} of ${club.name} has retired at ${star.age + 1}${honours && `: ${honours}`}.`,
  });
}

/**
 * Offseason for the visiting clubs: everyone ages a year, older players retire, the clubs on their way
 * up buy from those on their way down, and prospects fill the gaps. Each club then trains toward a
 * strength set by the best of the user's league and its own era. Call before `season` advances.
 */
export function evolveInternationalRivals(state: LeagueState): void {
  const rivals = ensureInternationalRivals(state);
  const nextSeason = state.season + 1;
  const nemesis = state.settings.spectatorMode ? undefined : nemesisOf(state);
  const before = new Map(rivals.map((r) => [r.id, r.era!.phase]));
  turnEras(rivals, nemesis);
  const level = worldsLevel(state);
  const usedIgns = ignsInUse(state, rivals);
  let nextPid = nextRivalPid(rivals);
  const strength = new Map(
    rivals.map((r) => {
      const standing = INTERNATIONAL_PRESETS.find((p) => p.id === r.id)?.standing ?? 0;
      const target = level + standing + ERA_LIFT[r.era!.phase] + (Math.random() * 2 - 1) * YEAR_SWING + (r.id === nemesis ? NEMESIS_LIFT : 0);
      return [r.id, Math.max(50, Math.min(92, target))];
    })
  );
  for (const rival of rivals) {
    if (rival.year?.season !== nextSeason) {
      rival.year = { season: nextSeason, was: avgOvr(rival.starters), joined: [], left: [] };
    }
  }

  const draftPool = new Set(isDraftOpen(state) ? state.draft!.pool : []);
  let recruitedAbroad = 0;

  trade(rivals, nextSeason);
  for (const rival of rivals) {
    const targetOvr = strength.get(rival.id)!;
    // A rebuilding club lets more of its team go
    const turnover = rival.era!.phase === 'rebuild' ? 0.3 : 0.08;

    rival.starters = rival.starters.map((p, slot) => {
      if (p.ratings.season === nextSeason) {
        p.yearsWithTeam = 0;
        p.yearsStarted = 0;
        return p;
      }
      const age = p.age + 1;
      const isNew = rival.year!.joined.some((m) => m.ign === p.ign);
      // A star stays until the end, unless someone buys them
      const leaves =
        age >= 32 ||
        (age >= 30 && (!isStar(rival, p) || p.ratings.ovr < 65)) ||
        (!isStar(rival, p) && !isNew && Math.random() < (age >= 27 ? 0.35 : turnover));
      if (leaves) {
        const abroadRec = state.players.find((x) => x.tid === ABROAD_TID && x.pid === p.pid);
        if (abroadRec) {
          if (age >= 30) {
            abroadRec.tid = -2;
            delete abroadRec.abroadClubId;
            abroadRec.retiredYear = state.season;
            abroadRec.hof = evaluateHallOfFame(abroadRec).eligible;
          } else {
            abroadRec.tid = -1;
            delete abroadRec.abroadClubId;
            abroadRec.rosterSlot = 5;
            abroadRec.yearsWithTeam = 0;
            abroadRec.yearsStarted = 0;
            abroadRec.storyline.push({
              id: `ret-fa-${nextSeason}-${abroadRec.pid}`,
              season: nextSeason,
              day: 0,
              type: 'release',
              text: `Left ${rival.name} and returned to free agency.`,
              pids: [abroadRec.pid],
            });
          }
        }
        if (isStar(rival, p)) sayFarewell(state, rival, p);
        if (recruitedAbroad < 2) {
          const recruit = tryRecruitPrlFreeAgentAbroad(state, rival, slot, targetOvr, draftPool);
          if (recruit) {
            recruitedAbroad += 1;
            rival.year!.left.push({ ign: p.ign });
            rival.year!.joined.push({ ign: recruit.ign, club: 'Free Agency' });
            return recruit;
          }
        }
        const rookie = generatePlayer({
          pid: nextPid++,
          season: nextSeason,
          role: ROLES[slot],
          region: rival.region,
          age: 18 + Math.floor(Math.random() * 4),
          targetOvr: Math.round(targetOvr - 2 + Math.random() * 5),
          tid: -1,
          rosterSlot: slot,
          champions: state.champions,
          settings: state.settings,
          usedIgns,
        });
        rival.year!.left.push({ ign: p.ign });
        rival.year!.joined.push({ ign: rookie.ign });
        return rookie;
      }
      p.age = age;
      p.yearsWithTeam = isNew ? 0 : p.yearsWithTeam + 1;
      p.ratings = { ...p.ratings, season: nextSeason };
      return p;
    });

    const delta = targetOvr - avgOvr(rival.starters);
    for (const p of rival.starters) {
      shiftRatings(p, delta + (Math.random() - 0.5) * 5);
      const last = p.ratingsHistory[p.ratingsHistory.length - 1];
      if (last?.season === nextSeason) p.ratingsHistory.pop();
      p.ratingsHistory.push({ ...p.ratings });
      const abroadRec = state.players.find((x) => x.tid === ABROAD_TID && x.pid === p.pid);
      if (abroadRec) {
        abroadRec.age = p.age;
        abroadRec.ratings = structuredClone(p.ratings);
        abroadRec.skills = [...p.skills];
        abroadRec.peakOvr = Math.max(abroadRec.peakOvr, p.ratings.ovr);
        const recLast = abroadRec.ratingsHistory[abroadRec.ratingsHistory.length - 1];
        if (recLast?.season === nextSeason) abroadRec.ratingsHistory.pop();
        abroadRec.ratingsHistory.push({ ...p.ratings });
      }
    }
  }
  nameStars(rivals, nextSeason);
  tellYear(state, rivals, before, nemesis);
}

/** Players a club at its peak can buy in one winter, and one on the rise. */
const BUYS: Partial<Record<RivalPhase, number>> = { peak: 2, rise: 1 };
/** Players a club on the way down can lose to others in one winter. */
const MOST_SOLD = 2;

/**
 * Clubs on the rise or at their peak take the best players of clubs on the way down, who get the
 * player they replace. Mutates the clubs and writes each move in their year.
 */
function trade(rivals: InternationalTeam[], nextSeason: number): void {
  const phase = (r: InternationalTeam) => r.era!.phase;
  const buyers = rivals.filter((r) => phase(r) === 'peak' || phase(r) === 'rise').sort((a, b) => Number(phase(b) === 'peak') - Number(phase(a) === 'peak'));
  const sellers = rivals.filter((r) => phase(r) === 'fade' || phase(r) === 'rebuild');
  const moved = new Set<number>();
  for (const buyer of buyers) {
    const wanted = Math.random() < 0.7 ? BUYS[phase(buyer)]! : BUYS[phase(buyer)]! - 1;
    for (let n = 0; n < wanted; n++) {
      const options = sellers
        .filter((s) => s.year!.left.length < MOST_SOLD)
        .flatMap((seller) =>
          seller.starters.map((p, slot) => ({ seller, slot, p, gain: p.ratings.ovr - buyer.starters[slot].ratings.ovr }))
        )
        .filter(
          (o) =>
            o.gain > 0 &&
            o.p.age < 28 &&
            o.p.ratings.season !== nextSeason &&
            buyer.starters[o.slot].ratings.season !== nextSeason &&
            !moved.has(o.p.pid) &&
            !moved.has(buyer.starters[o.slot].pid) &&
            !isStar(buyer, buyer.starters[o.slot])
        )
        .sort((a, b) => b.gain - a.gain);
      const pick = options[0];
      if (!pick) break;
      const { seller, slot, p } = pick;
      const out = buyer.starters[slot];
      if (isStar(seller, p)) {
        delete seller.star;
        buyer.star ??= { pid: p.pid, since: buyer.year!.season };
      }
      buyer.starters[slot] = p;
      seller.starters[slot] = out;
      moved.add(p.pid).add(out.pid);
      buyer.year!.joined.push({ ign: p.ign, club: seller.name });
      buyer.year!.left.push({ ign: out.ign, club: seller.name });
      seller.year!.left.push({ ign: p.ign, club: buyer.name });
      seller.year!.joined.push({ ign: out.ign, club: buyer.name });
    }
  }
}

/** The winter's three biggest stories abroad, for the news. */
function tellYear(state: LeagueState, rivals: InternationalTeam[], before: Map<string, RivalPhase>, nemesis?: string): void {
  const stories = rivals
    .map((r) => {
      const now = avgOvr(r.starters);
      const change = now - r.year!.was;
      const buys = r.year!.joined.filter((m) => m.club);
      const names = buys.map((m) => `${m.ign} from ${m.club}`).join(' and ');
      const text =
        r.id === nemesis
          ? `${r.name} have spent the winter preparing for you${names && `, and signed ${names}`}.`
          : r.era!.phase === 'peak' && before.get(r.id) !== 'peak'
            ? `${r.name} are all in${names && `: they signed ${names}`}. They look like favourites abroad.`
            : change <= -4
              ? `${r.name} are starting over: ${r.year!.left.map((m) => m.ign).join(', ') || 'their form'} ${r.year!.left.length > 1 ? 'are' : 'is'} gone.`
              : '';
      return { r, text, size: Math.abs(change) + (r.id === nemesis ? 100 : 0) };
    })
    .filter((x) => x.text)
    .sort((a, b) => b.size - a.size)
    .slice(0, 3);
  for (const { r, text } of stories) {
    state.events.push({ id: `abroad-${state.season}-${r.id}`, season: state.season, day: state.day, type: 'league', text });
  }
}

/** Past Worlds that keep their matches. Older ones keep only the final's, so saves stay small. */
const FULL_WORLDS_KEPT = 3;

/** A club at an old Worlds, without its players' careers. */
const slimClub = (club: InternationalTeam): InternationalTeam => ({
  ...club,
  starters: club.starters.map((p) => ({ ...p, stats: [], storyline: [], ratingsHistory: [], champMastery: {} })),
});

function trimOldWorlds(history: WorldsTournament[], userTid: number): WorldsTournament[] {
  return history.map((w, i) => {
    const isOld = i < history.length - FULL_WORLDS_KEPT;
    // Single-elimination saves stay as they are
    if (!isSwiss(w) && !w.series.some((s) => s.loserSeriesId)) return w;
    if (!isOld) return i === history.length - 1 ? { ...w, games: keptGames(w, userTid) } : w;
    const finalGids = new Set(getWorldsFinal(w)?.gids);
    return { ...w, participants: w.participants.map(slimClub), games: w.games.filter((g) => finalGids.has(g.gid)) };
  });
}

/** Match days in a normal season, for a league whose schedule is gone. */
const FULL_SEASON = 30;

/** The club that comes through the last qualifier this year. */
function makeWildcard(state: LeagueState, rivals: InternationalTeam[]): InternationalTeam {
  const preset = WILDCARDS[Math.floor(Math.random() * WILDCARDS.length)];
  const strength = worldsLevel(state) + preset.standing + (Math.random() - 0.5) * 6;
  const pid = nextRivalPid(rivals);
  const titles = (state.worldsHistory ?? []).filter((w) => w.championId === preset.id).length;
  return { ...makeRival(preset, makeFive(state, preset, state.season, strength, pid, ignsInUse(state, rivals))), worldsTitles: titles };
}

/**
 * Worlds with sixteen clubs: three from the league, the best twelve of the leagues abroad by their
 * tables, and a wildcard, who is seated last. A league that won the Midseason Clash sends one more in
 * the wildcard's place. The first Swiss round is drawn here and each later one as the round before it ends.
 */
export function buildWorldsTournament(
  state: LeagueState,
  championTid: number,
  secondTid: number,
  thirdTid: number,
  fourthTid?: number
): WorldsTournament {
  // A save from before the other leagues played catches up here
  playAbroad(state, seasonDays(state) || FULL_SEASON);
  const qualified = ABROAD.flatMap((league) =>
    abroadTable(state, league)
      .slice(0, placesFor(state, league))
      .map((row, i): InternationalTeam => ({
        ...structuredClone(state.internationalRivals!.find((r) => r.id === row.id)!),
        seedLabel: `${league} #${i + 1}`,
      }))
  );
  // Taken now, while every club is at full strength, and used for next year's visitors
  state.leagueBests = [...(state.leagueBests ?? []), leagueBest(state)].slice(-LEVEL_YEARS);
  const makeRegional = (tid: number, seedLabel: string): InternationalTeam => {
    const t = state.teams.find((x) => x.tid === tid)!;
    return {
      id: `reg-${tid}`,
      tid,
      city: t.city,
      mascot: t.mascot,
      name: t.name,
      abbrev: t.abbrev,
      region: t.region,
      color: t.color,
      secondaryColor: t.secondaryColor,
      icon: t.icon,
      seedLabel,
      starters: getTeamStarters(state.players, tid).map((p) => structuredClone(p)),
      rosterPids: state.players.filter((p) => p.tid === tid).map((p) => p.pid),
      worldsTitles: (state.worldsHistory ?? []).filter((w) => w.championId === `reg-${tid}`).length,
    };
  };

  const participants = [
    ...[championTid, secondTid, thirdTid, fourthTid].filter((tid) => tid !== undefined).map((tid, i) => makeRegional(tid, `PRL #${i + 1}`)),
    ...qualified,
    ...(extraPlaceLeague(state) ? [] : [makeWildcard(state, state.internationalRivals!)]),
  ];
  const winner = thisClash(state)?.championId;
  addWorldsBlurbs(state, participants);
  const worlds: WorldsTournament = { season: state.season, format: 'swiss', participants, series: [], completed: false, games: [] };
  if (participants.some((p) => p.id === winner)) worlds.topSeed = winner;
  advanceSwiss(worlds);
  return worlds;
}

export function toTempTeam(p: InternationalTeam, syntheticTid: number): Team {
  return {
    tid: syntheticTid,
    name: p.name,
    abbrev: p.abbrev,
    region: p.region,
    color: p.color,
    secondaryColor: p.secondaryColor,
    wins: 0,
    losses: 0,
    cash: 1500,
    hype: 0.85,
    mentorPairs: [],
    history: [],
  };
}

/**
 * The five a club fields now. League clubs play their current lineup, but only with players who were
 * on the roster when Worlds began, so nobody can be signed for the final.
 */
function worldsFive(state: LeagueState, club: InternationalTeam): Player[] {
  const entered = club.rosterPids;
  if (club.tid === undefined || !entered) return club.starters;
  const squad = state.players.filter((p) => p.tid === club.tid && entered.includes(p.pid));
  const five = ROLES.map((_, slot) => squad.find((p) => p.rosterSlot === slot));
  const used = new Set(five.flatMap((p) => (p ? [p.pid] : [])));
  return ROLES.map((role, slot) => {
    let pick = five[slot];
    if (!pick) {
      const free = squad.filter((p) => !used.has(p.pid)).sort((a, b) => b.ratings.ovr - a.ratings.ovr);
      // With no one left at the club, whoever last played the role sees the event out
      pick =
        free.find((p) => p.role === role) ??
        free[0] ??
        [club.starters[slot], ...club.starters].find((p) => !used.has(p.pid))!;
      used.add(pick.pid);
    }
    return structuredClone(pick);
  });
}

/** Each club's style and edge. Visitors are as well prepared as the average of the league's other clubs there. */
export function stageEdges(state: LeagueState, clubs: [InternationalTeam, InternationalTeam], league: number[]) {
  const prepared =
    league.reduce((sum, tid) => {
      const e = teamEdge(state, tid);
      return sum + e.experience + e.studied;
    }, 0) / Math.max(1, league.length);
  return clubs.map((club) =>
    club.tid === undefined
      ? visitorEdge(state, club.starters, prepared)
      : { style: styleOf(state.teams.find((t) => t.tid === club.tid)!), edge: teamEdge(state, club.tid).playoffs }
  );
}

/**
 * Simulate a single Worlds game inside a specific Worlds series!
 */
export function simWorldsGame(
  state: LeagueState,
  seriesId: string
): { nextState: LeagueState; game?: GameRecord } {
  if (!state.worlds || state.worlds.completed) return { nextState: state };
  const next = cloneState(state);
  const worlds = next.worlds!;
  const ser = worlds.series.find((s) => s.id === seriesId);
  if (!ser || ser.winnerId || !ser.blueId || !ser.redId) {
    return { nextState: state };
  }

  const pMap = new Map(worlds.participants.map((p) => [p.id, p]));
  const blueP = pMap.get(ser.blueId);
  const redP = pMap.get(ser.redId);
  if (!blueP || !redP) return { nextState: state };

  // Older saves can hold a team that entered Worlds with fewer than 5 players
  for (const team of [blueP, redP]) {
    if (team.starters.length < 5 && team.tid !== undefined) {
      team.starters = ensureTeamStarters(next, team.tid).map((p) => structuredClone(p));
    }
  }

  const blueTid = blueP.tid ?? 5000;
  const redTid = redP.tid ?? 6000;
  const gameNum = ser.blueWins + ser.redWins + 1;

  blueP.starters = worldsFive(next, blueP);
  redP.starters = worldsFive(next, redP);

  next.day += 1;
  lapsePress(next);
  const [blueSide, redSide] = stageEdges(next, [blueP, redP], worlds.participants.flatMap((p) => p.tid ?? []).filter((tid) => tid !== next.userTid));
  const lessons = extraEdge(next, blueTid, redTid);
  const pEdge = pressEdge(
    next,
    blueTid,
    redTid,
    blueP.starters.slice(0, 5),
    redP.starters.slice(0, 5),
    blueP.tid === undefined ? blueP.id : undefined,
    redP.tid === undefined ? redP.id : undefined
  );
  const play = playEffects(next, ser.id, blueTid, gameNum);
  const travel = worldsEdge(next, ser.id, [blueP.tid, redP.tid], eventTools);
  const own = next.settings.spectatorMode ? -1 : [blueP, redP].findIndex((p) => p.tid === next.userTid);
  const foeClub = own < 0 ? undefined : [redP, blueP][own];
  const clash = foeClub && foeClub.tid === undefined ? clashEffects(next, foeClub.id) : [];
  const learned = clash.reduce((sum, e) => sum + e.points, 0);
  const analystOdds = getAnalystOdds(openWorldsDesk(next), blueP.id, redP.id);
  const game = simulateGame({
    gid: next.nextGid++,
    season: next.season,
    day: next.day,
    blueTeam: { ...toTempTeam(blueP, blueTid), style: blueSide.style },
    redTeam: { ...toTempTeam(redP, redTid), style: redSide.style },
    blueStarters: blueP.starters.slice(0, 5),
    redStarters: redP.starters.slice(0, 5),
    champions: next.champions,
    playoffs: true,
    seriesId: ser.id,
    roundName: ser.roundName,
    gameNumber: gameNum,
    context: {
      seriesGame: gameNum,
      decider: ser.blueWins === ser.redWins && ser.blueWins === Math.ceil(ser.bestOf / 2) - 1,
      styleShift: Boolean(next.meta?.previousStrong && next.meta.previousStrong !== next.meta.strong),
      ...play,
      edge: [
        blueSide.edge + lessons[0] + pEdge[0] + (play?.edge[0] ?? 0) + travel[0] + (own === 0 ? learned : 0),
        redSide.edge + lessons[1] + pEdge[1] + (play?.edge[1] ?? 0) + travel[1] + (own === 1 ? learned : 0),
      ],
    },
  });
  if (foeClub) {
    const [us, foe] = [[blueP, redP][own], foeClub];
    game.why = whyLines(next, {
      foeTid: own === 0 ? redTid : blueTid,
      foeId: foe.tid === undefined ? foe.id : undefined,
      foe: foe.abbrev,
      ours: us.starters.slice(0, 5),
      theirs: foe.starters.slice(0, 5),
      playoffs: true,
      seriesId: ser.id,
      play: playEffects(next, ser.id, blueTid, gameNum),
      visitor: foe.tid === undefined ? (own === 0 ? redSide : blueSide) : undefined,
      extra: clash,
    });
  }
  game.analystOdds = analystOdds;
  if (play?.cards) game.cards = play.cards;
  spendPlay(next, ser.id);
  spendPressEdges(next, game, foeClub?.tid === undefined ? foeClub?.id : undefined);
  const livePlayerMap = new Map(next.players.map((p) => [p.pid, p]));
  recordOffRoleGames(next, game, livePlayerMap);

  worlds.games.push(game);
  ser.gids.push(game.gid);

  if (game.winnerTid === blueTid) ser.blueWins += 1;
  else ser.redWins += 1;

  const needed = Math.ceil(ser.bestOf / 2);
  if (ser.blueWins >= needed || ser.redWins >= needed) {
    const winId = ser.blueWins >= needed ? ser.blueId : ser.redId;
    const winP = pMap.get(winId)!;
    const winTid = winP.tid ?? (winId === ser.blueId ? blueTid : redTid);
    ser.winnerId = winId;

    // Series MVP
    const sGames = worlds.games.filter((g) => ser.gids.includes(g.gid));
    const scores = new Map<string, { pid: number; score: number }>();
    for (const g of sGames) {
      const box = g.blue.tid === winTid ? g.blue : g.red;
      for (const pb of box.players) {
        const prev = scores.get(pb.ign);
        scores.set(pb.ign, { pid: pb.pid, score: (prev?.score ?? 0) + pb.mvpScore });
      }
    }
    let mvpIgn = winP.starters[0]?.ign ?? 'MVP';
    let mvpPid: number | undefined;
    let best = -1;
    for (const [ign, entry] of scores.entries()) {
      if (entry.score > best) {
        best = entry.score;
        mvpIgn = ign;
        mvpPid = entry.pid;
      }
    }
    ser.mvpIgn = mvpIgn;

    // Advance winner
    if (ser !== getWorldsFinal(worlds)) {
      const nextSer = worlds.series.find((s) => s.id === ser.nextSeriesId);
      if (nextSer) {
        if (ser.nextSlot === 'blue') nextSer.blueId = winId;
        else nextSer.redId = winId;
      }
      const loserSer = worlds.series.find((s) => s.id === ser.loserSeriesId);
      if (loserSer) {
        const loserId = winId === ser.blueId ? ser.redId : ser.blueId;
        if (ser.loserSlot === 'blue') loserSer.blueId = loserId;
        else loserSer.redId = loserId;
      }
      advanceSwiss(worlds);
    } else {
      // WORLDS CHAMPION CROWNED!
      worlds.completed = true;
      worlds.championId = winId;
      worlds.championName = winP.name;
      worlds.finalsMvpIgn = mvpIgn;

      // Update international rival trophy count if international winner
      const intl = next.internationalRivals?.find((r) => r.id === winId);
      if (intl) intl.worldsTitles += 1;

      // Stamp Worlds Champion & Worlds Finals MVP awards onto real regional players!
      if (winP.tid !== undefined) {
        // The trophy goes to the squad that entered Worlds and anyone who played in it
        const squad = new Set(
          winP.rosterPids ?? next.players.filter((p) => p.tid === winP.tid).map((p) => p.pid)
        );
        for (const g of worlds.games) {
          for (const box of [g.blue, g.red]) {
            if (box.tid === winP.tid) box.players.forEach((pb) => squad.add(pb.pid));
          }
        }
        for (const pl of next.players.filter((p) => squad.has(p.pid))) {
          pl.awards.push({ season: next.season, type: 'Worlds Champion', tid: winP.tid });
          pl.storyline.push({
            id: `wchamp-${next.season}-${pl.pid}`,
            season: next.season,
            day: next.day,
            type: 'championship',
            text: `Lifted the Season ${next.season} WORLDS TROPHY with ${winP.name}!`,
            pids: [pl.pid],
            tids: [winP.tid],
          });
        }
        const mvpPlayer = next.players.find((p) => p.pid === mvpPid);
        if (mvpPlayer) {
          mvpPlayer.awards.push({ season: next.season, type: 'Worlds Finals MVP', tid: winP.tid });
        }
      }

      next.events.push({
        id: `worlds-champ-${next.season}`,
        season: next.season,
        day: next.day,
        type: 'championship',
        text: `WORLDS CHAMPIONS! ${winP.name} (${winP.region}) wins the Season ${next.season} Worlds Championship! Finals MVP: ${mvpIgn}.`,
        tids: winP.tid !== undefined ? [winP.tid] : undefined,
      });

      giveWorldsAwards(next, worlds);
      payWorlds(next, worlds);
      next.worldsHistory = trimOldWorlds([...(next.worldsHistory ?? []), structuredClone(worlds)], next.userTid);
      next.phase = 'RESIGNING';
      academySeasonEnd(next);
    }
    evaluatePressAfterGame(next, game, { worldsSeries: ser, worlds });
  }

  syncSeriesCalls(next);

  return { nextState: next, game };
}

export function simWorldsSeries(state: LeagueState, seriesId: string): LeagueState {
  let cur = state;
  for (let i = 0; i < 5; i++) {
    const ser = cur.worlds?.series.find((s) => s.id === seriesId);
    if (!ser || ser.winnerId || cur.worlds?.completed) break;
    cur = simWorldsGame(cur, seriesId).nextState;
  }
  return cur;
}

/** More than any format can take, in case a bracket can't be finished. */
const MOST_GAMES = 200;

/** Play out the round in progress, whoever is in it. */
export function simWorldsRound(state: LeagueState): LeagueState {
  let cur = state;
  if (!cur.worlds) return cur;
  const round = currentRound(cur.worlds);
  for (const { id } of cur.worlds.series.filter((s) => s.round === round)) cur = simWorldsSeries(cur, id);
  return cur;
}

export function simRemainingWorlds(state: LeagueState): LeagueState {
  let cur = state;
  let guard = 0;
  while (cur.phase === 'WORLDS' && cur.worlds && !cur.worlds.completed && guard < MOST_GAMES) {
    const active = cur.worlds.series.find((s) => !s.winnerId && s.blueId && s.redId);
    if (!active) break;
    cur = simWorldsGame(cur, active.id).nextState;
    guard++;
  }
  if (cur.phase === 'WORLDS') {
    const next = cloneState(cur);
    next.phase = 'RESIGNING';
    academySeasonEnd(next);
    return next;
  }
  return cur;
}
