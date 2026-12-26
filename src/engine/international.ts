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
import { INTERNATIONAL_PRESETS, RivalPreset, WILDCARDS } from '../data/rivals';
import { academySeasonEnd } from './academy';
import { cloneState } from './cloneState';
import { styleOf, teamEdge, visitorEdge } from './meta';
import { extraEdge } from './round2/hooks';
import { calledPlay, playEffects, spendPlay } from './round2/playbook';
import { whyLines } from './why';
import { simulateGame } from './gameSim';
import { ensureTeamStarters, eventTools, generatePlayer } from './league';
import { worldsEdge } from './seasonEvents';
import { avgOvr, calcOvr, calcSkills, calcTeamOvr, getTeamStarters, limitRating, RATING_KEYS } from './ratings';
import { addWorldsBlurbs } from './worldsBlurbs';
import { isStar, nameStars, nextRivalPid } from './rivalStars';
import { worldsHonours } from './worldsStory';
import { giveWorldsAwards } from './worldsAwards';
import { payWorlds } from './worldsFinish';
import { advanceSwiss, currentRound, getWorldsFinal, isSwiss, keptGames } from './worldsFormat';

export { INTERNATIONAL_PRESETS };
export { getWorldsFinal } from './worldsFormat';

/** A visiting club's five, around one rating. */
function makeFive(state: LeagueState, preset: RivalPreset, season: number, strength: number, firstPid: number, usedIgns: Set<string>): Player[] {
  return ROLES.map((role, slot) =>
    generatePlayer({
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
    })
  );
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
const ERA_YEARS: Record<RivalPhase, [number, number]> = { rise: [1, 2], peak: [2, 3], fade: [1, 2], rebuild: [1, 2] };
/** Rating points a club is above or below its own standing in each. */
const ERA_LIFT: Record<RivalPhase, number> = { rise: 0.5, peak: 3, fade: -0.5, rebuild: -3.5 };
const FEWEST_AT_PEAK = 2;
/** Seasons of the league's strength that visitors are measured against. */
const LEVEL_YEARS = 5;
/**
 * Rating points added to every visitor. At 1.5 a league with nobody in charge wins about half of its
 * Worlds. Raise it to make Worlds harder.
 */
const VISITOR_LIFT = 2;

const eraYears = (phase: RivalPhase) => {
  const [low, high] = ERA_YEARS[phase];
  return low + Math.floor(Math.random() * (high - low + 1));
};

/** Clubs start spread over the cycle, with the first and third at their peak. */
const firstEra = (index: number) => ({
  phase: (['peak', 'fade', 'peak', 'rise', 'rebuild', 'rise', 'rebuild', 'fade', 'rise', 'rebuild', 'peak', 'fade'] as const)[index % 12],
  left: 1 + (index % 2),
});

/** Every club a year further on, never with fewer than two at their peak. */
function turnEras(rivals: InternationalTeam[]): void {
  for (const rival of rivals) {
    const era = rival.era!;
    if (era.left > 1) {
      era.left -= 1;
      continue;
    }
    const phase = ERA_ORDER[(ERA_ORDER.indexOf(era.phase) + 1) % ERA_ORDER.length];
    rival.era = { phase, left: eraYears(phase) };
  }
  const waiting = rivals
    .filter((r) => r.era!.phase !== 'peak')
    .sort((a, b) => Number(b.era!.phase === 'rise') - Number(a.era!.phase === 'rise') || avgOvr(b.starters) - avgOvr(a.starters));
  for (let n = rivals.length - waiting.length; n < FEWEST_AT_PEAK; n++) waiting.shift()!.era = { phase: 'peak', left: eraYears('peak') };
}

/** The league's three best clubs, without the user's: winning everything shouldn't make Worlds harder. */
function leagueLevel(state: LeagueState): number {
  const best = state.teams
    .filter((t) => state.settings.spectatorMode || t.tid !== state.userTid)
    .map((t) => calcTeamOvr(state.players, t.tid))
    .sort((a, b) => b - a)
    .slice(0, 3);
  return best.reduce((sum, v) => sum + v, 0) / Math.max(1, best.length);
}

/** The rating a middling visitor plays at, from the last few seasons so one great year barely moves it. */
function worldsLevel(state: LeagueState): number {
  const levels = state.leagueLevels?.length ? state.leagueLevels : [leagueLevel(state)];
  return levels.reduce((sum, v) => sum + v, 0) / levels.length + VISITOR_LIFT;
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
 * Offseason for the visiting clubs: everyone ages a year, older players retire, a few leave, and
 * prospects replace them. Each club then trains toward a strength set by the league's best clubs and
 * its own era. Call before `season` advances.
 */
export function evolveInternationalRivals(state: LeagueState): void {
  const rivals = ensureInternationalRivals(state);
  const nextSeason = state.season + 1;
  state.leagueLevels = [...(state.leagueLevels ?? []), leagueLevel(state)].slice(-LEVEL_YEARS);
  turnEras(rivals);
  const level = worldsLevel(state);
  const usedIgns = ignsInUse(state, rivals);
  let nextPid = nextRivalPid(rivals);

  for (const rival of rivals) {
    const standing = INTERNATIONAL_PRESETS.find((p) => p.id === rival.id)?.standing ?? 0;
    const targetOvr = Math.max(50, Math.min(92, level + standing + ERA_LIFT[rival.era!.phase]));
    // A rebuilding club lets more of its team go
    const turnover = rival.era!.phase === 'rebuild' ? 0.3 : 0.08;

    rival.starters = rival.starters.map((p, slot) => {
      const age = p.age + 1;
      // A star stays until the end
      const leaves = age >= 30 || (!isStar(rival, p) && Math.random() < (age >= 27 ? 0.35 : turnover));
      if (leaves) {
        if (isStar(rival, p)) sayFarewell(state, rival, p);
        return generatePlayer({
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
      }
      p.age = age;
      p.ratings = { ...p.ratings, season: nextSeason };
      return p;
    });

    const delta = targetOvr - avgOvr(rival.starters);
    for (const p of rival.starters) {
      shiftRatings(p, delta + (Math.random() - 0.5) * 5);
      const last = p.ratingsHistory[p.ratingsHistory.length - 1];
      if (last?.season === nextSeason) p.ratingsHistory.pop();
      p.ratingsHistory.push({ ...p.ratings });
    }
  }
  nameStars(rivals, nextSeason);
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

/** The club that comes through the last qualifier this year. */
function makeWildcard(state: LeagueState, rivals: InternationalTeam[]): InternationalTeam {
  const preset = WILDCARDS[Math.floor(Math.random() * WILDCARDS.length)];
  const strength = worldsLevel(state) + preset.standing + (Math.random() - 0.5) * 6;
  const pid = nextRivalPid(rivals);
  const titles = (state.worldsHistory ?? []).filter((w) => w.championId === preset.id).length;
  return { ...makeRival(preset, makeFive(state, preset, state.season, strength, pid, ignsInUse(state, rivals))), worldsTitles: titles };
}

/**
 * Worlds with sixteen clubs: three from the league, twelve permanent visitors and a wildcard, who is
 * seated last. The first Swiss round is drawn here and each later one as the round before it ends.
 */
export function buildWorldsTournament(
  state: LeagueState,
  championTid: number,
  secondTid: number,
  thirdTid: number
): WorldsTournament {
  const rivals = ensureInternationalRivals(state).map((r) => structuredClone(r));
  for (const league of new Set(INTERNATIONAL_PRESETS.map((p) => p.league))) {
    const ids = INTERNATIONAL_PRESETS.filter((p) => p.league === league).map((p) => p.id);
    rivals
      .filter((r) => ids.includes(r.id))
      .sort((a, b) => avgOvr(b.starters) - avgOvr(a.starters))
      .forEach((r, i) => (r.seedLabel = `${league} #${i + 1}`));
  }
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
    ...[championTid, secondTid, thirdTid].map((tid, i) => makeRegional(tid, `PRL #${i + 1}`)),
    ...rivals,
    makeWildcard(state, rivals),
  ];
  addWorldsBlurbs(state, participants);
  const worlds: WorldsTournament = { season: state.season, format: 'swiss', participants, series: [], completed: false, games: [] };
  advanceSwiss(worlds);
  return worlds;
}

function toTempTeam(p: InternationalTeam, syntheticTid: number): Team {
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
    scrimFocus: 'balanced',
    mentorPairs: [],
    focusPids: [],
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

/** Each club's style and edge. Visitors are as well prepared as the average league club that qualified. */
function worldsEdges(state: LeagueState, clubs: [InternationalTeam, InternationalTeam]) {
  const league = state.worlds!.participants.filter((p) => p.tid !== undefined && p.tid !== state.userTid);
  const prepared =
    league.reduce((sum, p) => {
      const e = teamEdge(state, p.tid!);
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
  const [blueSide, redSide] = worldsEdges(next, [blueP, redP]);
  const hired = (club: InternationalTeam) => next.teams.find((t) => t.tid === club.tid)?.specialist;
  const lessons = extraEdge(next, blueTid, redTid);
  const play = playEffects(next, ser.id, blueTid, gameNum);
  const travel = worldsEdge(next, ser.id, [blueP.tid, redP.tid], eventTools);
  const game = simulateGame({
    gid: next.nextGid++,
    season: next.season,
    day: next.day,
    blueTeam: { ...toTempTeam(blueP, blueTid), style: blueSide.style, specialist: hired(blueP) },
    redTeam: { ...toTempTeam(redP, redTid), style: redSide.style, specialist: hired(redP) },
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
        blueSide.edge + lessons[0] + (play?.edge[0] ?? 0) + travel[0],
        redSide.edge + lessons[1] + (play?.edge[1] ?? 0) + travel[1],
      ],
    },
  });
  const own = [blueP, redP].findIndex((p) => p.tid === next.userTid);
  if (own >= 0 && !next.settings.spectatorMode) {
    const [us, foe] = own === 0 ? [blueP, redP] : [redP, blueP];
    game.why = whyLines(next, {
      foeTid: own === 0 ? redTid : blueTid,
      foe: foe.abbrev,
      ours: us.starters.slice(0, 5),
      theirs: foe.starters.slice(0, 5),
      playoffs: true,
      seriesId: ser.id,
      play: calledPlay(next, ser.id, blueTid, gameNum),
      visitor: foe.tid === undefined ? (own === 0 ? redSide : blueSide) : undefined,
    });
  }
  spendPlay(next, ser.id);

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
  }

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
