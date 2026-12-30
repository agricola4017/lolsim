import { LeagueState, Player, ROLES } from '../types';
import { cloneState } from './cloneState';
import { calcTeamOvr, getTeamStarters } from './ratings';
import { freshMatches, regularGames, restRuleOn, seasonLength, wearFor } from './workload';

/**
 * When a club rests its starters. Coaches keep the side close to full strength: they rest people on
 * a few rest days, never more than two at once, so that the first five play most matches as a five.
 * Rest days go to the most one-sided matches, where the result is least in doubt. The user can
 * overrule them match by match.
 */

export type Level = 'strong' | 'even' | 'weak';

/** How far an opponent has to be above or below a club to count as strong or weak. */
export const LEVEL_GAP = 3;
/** Share of the regular season coaches would have a starter of average stamina play. */
export const PLAY_SHARE = 0.75;
/** Most of the matches left that can be rest days. */
export const REST_DAY_SHARE = 0.3;
/** Most starters coaches sit for one match. */
export const MAX_RESTING = 2;
/** Fatigue at which coaches rest a starter whatever day it is. */
export const TIRED_LINE = 80;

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

export interface RestPlan {
  fixtures: Fixture[];
  /** Who sits each match day, and the substitute pencilled in for them, if one is free. */
  rests: Map<number, Map<number, number | undefined>>;
  /** Starters on course to finish over the workload line, and by how many matches. */
  over: Map<number, number>;
}

/**
 * The rest of the season for a club's first-choice five: the user's calls first, then rest days in
 * the most one-sided matches, with everyone who is due sitting at once. A substitute covers one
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

  const season = seasonLength(state, tid);
  // Low stamina is rested sooner: the plan moves with the matches a player's stamina carries
  const spare = freshMatches(season, 50) - Math.floor(season * PLAY_SHARE);
  const owed = starters
    .map((p) => {
      const played = regularGames(p, state.season);
      const booked = fixtures.filter((f) => rests.get(f.day)!.get(p.pid) !== undefined).length;
      const planned = freshMatches(season, p.ratings.stamina) - spare;
      const need = Math.max(0, fixtures.length - Math.max(0, planned - played) - booked);
      return { p, played, need };
    })
    .sort((a, b) => b.played - a.played || a.p.ratings.stamina - b.p.ratings.stamina);

  const bench = Math.min(MAX_RESTING, subs.length);
  if (!coachesOff(state, tid) && bench > 0) {
    const sits = owed.reduce((n, o) => n + o.need, 0);
    const wanted = Math.max(Math.ceil(sits / bench), ...owed.map((o) => o.need));
    const days = Math.min(Math.round(fixtures.length * REST_DAY_SHARE), wanted);
    const oneSided = [...fixtures].sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap) || a.day - b.day);
    for (const f of oneSided.slice(0, days)) {
      for (const o of [...owed].sort((a, b) => b.need - a.need || b.played - a.played)) {
        if (o.need <= 0 || free.get(f.day)!.size === 0 || rests.get(f.day)!.size >= MAX_RESTING) continue;
        if (rests.get(f.day)!.has(o.p.pid) || restCall(o.p, f.day, f.day === fixtures[0].day) === false) continue;
        sit(o.p, f.day);
        o.need--;
      }
    }
  }
  for (const o of owed) {
    const sat = fixtures.filter((f) => rests.get(f.day)!.get(o.p.pid) !== undefined).length;
    const end = o.played + fixtures.length - sat;
    const limit = freshMatches(season, o.p.ratings.stamina);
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
  return starters
    .filter((p) => over.has(p.pid))
    .map((player) => {
      const end = freshMatches(total, player.ratings.stamina) + over.get(player.pid)!;
      return { player, end, total, wear: wearFor(end, total, player.ratings.stamina) };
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
