import { LeagueState, Player, ROLES } from '../types';
import { cloneState } from './cloneState';
import { calcTeamOvr, getTeamStarters } from './ratings';
import { FRESH_SHARE, regularGames, restRuleOn, seasonLength, wearFor } from './workload';

/**
 * When a club rests its starters. Coaches look at who is left to play, keep starters under the
 * playoff workload line by sitting them for the easiest matches, and manage tiredness around the
 * big ones. The user can overrule them match by match.
 */

export type Level = 'strong' | 'even' | 'weak';

/** How far an opponent has to be above or below a club to count as strong or weak. */
export const LEVEL_GAP = 3;
/** Fatigue at which coaches rest a starter for an even match. */
export const TIRED_LINE = 56;
/** For a weak opponent, or with a strong one coming up, they rest sooner. */
export const REST_EARLY_LINE = 42;
/** A strong opponent: they ask for more before resting anyone. */
export const STRONG_LINE = 70;
/** A strong opponent with an easier match coming: play through it and rest then. */
export const PLAY_THROUGH_LINE = 80;

export interface Fixture {
  day: number;
  opponent: number;
  /** Opponent's strength less the club's own, in rating points. */
  gap: number;
  level: Level;
}

/** Rating of the first-choice five, moved a little by results once there are a few. */
export function clubStrength(state: LeagueState, tid: number): number {
  const team = state.teams.find((t) => t.tid === tid);
  const played = team ? team.wins + team.losses : 0;
  const form = team && played >= 5 ? (team.wins / played - 0.5) * 6 : 0;
  return calcTeamOvr(state.players, tid) + form;
}

export const levelOf = (gap: number): Level => (gap >= LEVEL_GAP ? 'strong' : gap <= -LEVEL_GAP ? 'weak' : 'even');

/** The club's unplayed regular-season matches, next first. */
export function upcomingFixtures(state: LeagueState, tid: number): Fixture[] {
  const games = state.schedule
    .filter((g) => !g.played && !g.playoffs && (g.blueTid === tid || g.redTid === tid))
    .sort((a, b) => a.day - b.day);
  if (games.length === 0) return [];
  const known = new Map<number, number>();
  const strength = (t: number) => {
    let value = known.get(t);
    if (value === undefined) known.set(t, (value = clubStrength(state, t)));
    return value;
  };
  return games.map((g) => {
    const opponent = g.blueTid === tid ? g.redTid : g.blueTid;
    const gap = strength(opponent) - strength(tid);
    return { day: g.day, opponent, gap, level: levelOf(gap) };
  });
}

/** Is this player ill or held up for that match day? They can't come on. */
export const isAway = (state: LeagueState, pid: number, day: number): boolean =>
  state.seasonEvents?.season === state.season && state.seasonEvents.out.some((a) => a.pid === pid && a.day === day);

export const coachesOff = (state: LeagueState, tid: number): boolean =>
  tid === state.userTid &&
  !state.settings.spectatorMode &&
  Boolean(state.teams.find((t) => t.tid === tid)?.manualBench);

/** What the user has said about this player for a match: rest, play, or nothing. */
export function restCall(player: Player, day: number, isNext: boolean): boolean | undefined {
  const call = player.restCalls?.[day];
  if (call !== undefined) return call;
  return isNext && player.restNextGame ? true : undefined;
}

/** Will this player sit the next match on the user's say-so? */
export function restingNext(state: LeagueState, player: Player): boolean {
  const day = upcomingFixtures(state, player.tid)[0]?.day;
  return day === undefined ? Boolean(player.restNextGame) : restCall(player, day, true) === true;
}

/** Fatigue at which coaches rest someone for the next match, given what comes after it. */
export function tiredLine(fixtures: Fixture[]): number {
  const [next, ...later] = fixtures;
  if (!next) return TIRED_LINE;
  const soon = later.slice(0, 2);
  if (next.level === 'strong') return soon.some((f) => f.level !== 'strong') ? PLAY_THROUGH_LINE : STRONG_LINE;
  if (next.level === 'weak') return REST_EARLY_LINE;
  return soon.some((f) => f.level === 'strong') ? REST_EARLY_LINE : TIRED_LINE;
}

export interface RestPlan {
  fixtures: Fixture[];
  /** Who sits each match day, and the substitute pencilled in for them, if one is free. */
  rests: Map<number, Map<number, number | undefined>>;
  /** Starters on course to finish over the workload line, and by how many matches. */
  over: Map<number, number>;
}

/**
 * The rest of the season for a club's first-choice five: the user's calls first, then enough sits
 * in the easiest matches to keep each starter fresh for the playoffs. A substitute covers one
 * starter a match.
 */
export function restPlan(state: LeagueState, tid: number, starters: Player[]): RestPlan {
  const fixtures = upcomingFixtures(state, tid);
  const rests: RestPlan['rests'] = new Map(fixtures.map((f) => [f.day, new Map()]));
  const over = new Map<number, number>();
  const starting = new Set(starters.map((p) => p.pid));
  const subs = state.players.filter((p) => p.tid === tid && !starting.has(p.pid));
  const free = new Map(
    fixtures.map((f) => [f.day, new Set(subs.filter((p) => !isAway(state, p.pid, f.day)).map((p) => p.pid))])
  );

  const sit = (starter: Player, day: number): boolean => {
    const open = free.get(day)!;
    const role = ROLES[starters.indexOf(starter)];
    const can = subs.filter((p) => open.has(p.pid));
    const rank = (p: Player) => (p.role === role ? 2 : p.secondaryRole === role ? 1 : 0);
    const sub = can.sort((a, b) => rank(b) - rank(a) || b.ratings.ovr - a.ratings.ovr)[0];
    if (sub) open.delete(sub.pid);
    rests.get(day)!.set(starter.pid, sub?.pid);
    return Boolean(sub);
  };

  fixtures.forEach((f, i) => {
    for (const p of starters) if (restCall(p, f.day, i === 0) === true) sit(p, f.day);
  });

  if (!restRuleOn(state) || fixtures.length === 0) return { fixtures, rests, over };

  const limit = Math.floor(seasonLength(state, tid) * FRESH_SHARE);
  const owed = starters
    .map((p) => {
      const played = regularGames(p, state.season);
      const booked = fixtures.filter((f) => rests.get(f.day)!.get(p.pid) !== undefined).length;
      const need = Math.max(0, fixtures.length - Math.max(0, limit - played) - booked);
      return { p, played, need };
    })
    .sort((a, b) => b.played - a.played || a.p.ratings.stamina - b.p.ratings.stamina);

  if (!coachesOff(state, tid)) {
    const easiest = [...fixtures].sort((a, b) => a.gap - b.gap || a.day - b.day);
    // One sit each in turn, so the easiest matches are shared out
    let placed = true;
    while (placed) {
      placed = false;
      for (const o of owed) {
        if (o.need <= 0) continue;
        const day = easiest.find(
          (f) =>
            free.get(f.day)!.size > 0 &&
            !rests.get(f.day)!.has(o.p.pid) &&
            restCall(o.p, f.day, f.day === fixtures[0].day) !== false
        )?.day;
        if (day === undefined) continue;
        sit(o.p, day);
        o.need--;
        placed = true;
      }
    }
  }
  for (const o of owed) {
    const sat = fixtures.filter((f) => rests.get(f.day)!.get(o.p.pid) !== undefined).length;
    const end = o.played + fixtures.length - sat;
    if (end > limit) over.set(o.p.pid, end - limit);
  }
  return { fixtures, rests, over };
}

export interface Course {
  player: Player;
  /** Regular-season matches they will have played if the plan holds. */
  end: number;
  total: number;
  /** Fraction of skill that would cost them in the playoffs. */
  wear: number;
}

/** The starters who are on course to go into the playoffs worn, worst first. */
export function onCourseToWear(state: LeagueState, tid: number): Course[] {
  if (!restRuleOn(state)) return [];
  const starters = getTeamStarters(state.players, tid);
  const { over } = restPlan(state, tid, starters);
  const total = seasonLength(state, tid);
  const limit = Math.floor(total * FRESH_SHARE);
  return starters
    .filter((p) => over.has(p.pid))
    .map((player) => {
      const end = limit + over.get(player.pid)!;
      return { player, end, total, wear: wearFor(end / total, player.ratings.stamina) };
    })
    .filter((c) => c.wear > 0)
    .sort((a, b) => b.wear - a.wear);
}

/** Rest or play one of the user's players in one match. Undefined leaves it to the coaches. */
export function setRestCall(state: LeagueState, pid: number, day: number, rest: boolean | undefined): LeagueState {
  const next = cloneState(state);
  const player = next.players.find((p) => p.pid === pid && p.tid === next.userTid);
  if (!player) return state;
  const calls = { ...player.restCalls };
  if (rest === undefined) delete calls[day];
  else calls[day] = rest;
  if (Object.keys(calls).length > 0) player.restCalls = calls;
  else delete player.restCalls;
  if (upcomingFixtures(next, next.userTid)[0]?.day === day) delete player.restNextGame;
  return next;
}
