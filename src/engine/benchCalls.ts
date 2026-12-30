import { LeagueState, Player, PlayoffSeries, Role, ROLES } from '../types';
import { cloneState } from './cloneState';
import { isResident } from './imports';
import { getRoleFitMultiplier, RATING_KEYS } from './ratings';
import { coachesOff, isAway, restCall, restingNext, restPlan, upcomingFixtures, TIRED_LINE } from './restPlan';
import { overWorked, playoffWear, workload } from './workload';

/** Skill lost per match after the second in a series, for a player with no stamina at all. */
const FATIGUE_PER_MATCH = 0.05;

/** A substitute this tired or more doesn't come on for a planned rest day. */
export const AUTO_REST_FATIGUE = 56;
export const SUB_READY_FATIGUE = 42;

/** Effective role multiplier for a bench substitute filling a given role. */
export function subRoleFit(sub: Player, role: Role): number {
  if (sub.role === role) return 1.0;
  if (sub.secondaryRole === role) return 0.93;
  if (sub.academyMold === 'flex_sub' || sub.secondaryRole) return 0.84;
  return 0.78;
}

/** How much of their skill a player has in a regular-season match given fatigue (0..100). */
export function regularFreshness(player: Player): number {
  const f = Math.max(0, Math.min(100, player.fatigue ?? 0));
  if (f <= 35) return 1;
  return Math.max(0.84, 1 - ((f - 35) / 65) * 0.14);
}

/** Fatigue added to a player after playing a regular-season match. */
export function fatigueGain(player: Player): number {
  const stamina = Math.max(0, Math.min(100, player.ratings.stamina));
  // Low enough that a starter who sits one match in four stays fresh
  return Math.round(5.6 + ((100 - stamina) / 100) * 5.6);
}

export function matchesInSeries(state: LeagueState, series: PlayoffSeries, pid: number): number {
  const gids = new Set(series.gids);
  return state.games.filter(
    (g) => gids.has(g.gid) && [...g.blue.players, ...g.red.players].some((p) => p.pid === pid)
  ).length;
}

/** How much of their skill a player has going into the next match of a series. 1 is fresh. */
export function freshness(player: Player, played: number): number {
  const tiring = Math.max(0, played - 1);
  const stamina = Math.min(100, player.ratings.stamina);
  return 1 - tiring * ((100 - stamina) / 100) * FATIGUE_PER_MATCH;
}

function tire(player: Player, factor: number): Player {
  if (factor >= 1) return player;
  const ratings = { ...player.ratings };
  for (const key of RATING_KEYS) {
    if (key !== 'stamina') ratings[key] = ratings[key] * factor;
  }
  return { ...player, ratings };
}

/**
 * Who plays the next match of a series. In the playoffs, unless the user has taken over, coaches
 * bring on a substitute when a rested one is better than the tired starter (supporting secondary
 * roles). A Worlds qualifier is win or go home, so the first five play it out.
 */
export function seriesLineup(
  state: LeagueState,
  tid: number,
  series: PlayoffSeries,
  starters: Player[]
): Player[] {
  const team = state.teams.find((t) => t.tid === tid);
  const manual = tid === state.userTid && !state.settings.spectatorMode && team?.manualBench;
  const holdBench = manual || state.phase === 'WORLDS_QUALIFIER';
  const starting = new Set(starters.map((p) => p.pid));
  const used = new Set<number>();
  // Tiredness within the series, on top of what a heavy regular season left behind
  const now = (p: Player) => freshness(p, matchesInSeries(state, series, p.pid)) * (1 - playoffWear(state, p));
  return starters.map((starter, slot) => {
    const role = ROLES[slot];
    let pick = starter;
    let pickScore = starter.ratings.ovr * now(starter) * getRoleFitMultiplier(starter, role);
    if (!holdBench) {
      for (const sub of state.players) {
        if (sub.tid !== tid || starting.has(sub.pid) || used.has(sub.pid)) continue;
        if (sub.role !== role && sub.secondaryRole !== role) continue;
        const score = sub.ratings.ovr * now(sub) * getRoleFitMultiplier(sub, role);
        if (score > pickScore) {
          pick = sub;
          pickScore = score;
        }
      }
    }
    used.add(pick.pid);
    return tire(pick, now(pick));
  });
}

/**
 * Who plays the next regular-season match. The user's calls come first, even when `manualBench` is
 * on. Otherwise coaches rest the starters their season plan sits for this match, and anyone worn
 * out (`TIRED_LINE`), when a substitute is ready and within the import cap. The most worked
 * starters get the subs first.
 */
export function regularLineup(
  state: LeagueState,
  tid: number,
  starters: Player[],
  importLimit = 5
): Player[] {
  const team = state.teams.find((t) => t.tid === tid);
  const manual = coachesOff(state, tid);
  const startingPids = new Set(starters.map((p) => p.pid));
  const usedSubs = new Set<number>();
  const out = [...starters];

  const isImp = (p: Player) => (team ? !isResident(p, team) : false);
  const countImports = (lineup: Player[]) => lineup.filter(isImp).length;

  const plan = restPlan(state, tid, starters);
  const day = plan.fixtures[0]?.day;
  const planned = day === undefined ? undefined : plan.rests.get(day);
  const calls = new Map(
    starters.map((p) => [p.pid, day === undefined ? p.restNextGame || undefined : restCall(p, day, true)])
  );

  const share = new Map(starters.map((p) => [p.pid, workload(state, p).share]));
  // The user's calls, then whoever is too tired to wait, then the season plan's rest days
  const first = (p: Player) =>
    calls.get(p.pid) ? 3 : !manual && (p.fatigue ?? 0) >= TIRED_LINE ? 2 : planned?.has(p.pid) ? 1 : 0;
  const slots = out
    .map((_, slot) => slot)
    .sort(
      (a, b) =>
        first(out[b]) - first(out[a]) ||
        share.get(out[b].pid)! - share.get(out[a].pid)! ||
        (out[b].fatigue ?? 0) - (out[a].fatigue ?? 0)
    );

  for (const slot of slots) {
    const starter = out[slot];
    const role = ROLES[slot];
    const call = calls.get(starter.pid);
    if (call === false) continue;
    const wantRest = call === true;
    const tired = !manual && (starter.fatigue ?? 0) >= TIRED_LINE;
    // With no schedule to plan against, fall back on the season's share so far
    const worked = !manual && (day === undefined ? overWorked(state, starter) : Boolean(planned?.has(starter.pid)));
    if (!wantRest && !tired && !worked) continue;

    const currentImports = countImports(out);
    let bestSub: Player | undefined;
    let bestScore = -1;

    for (const sub of state.players) {
      if (sub.tid !== tid || startingPids.has(sub.pid) || usedSubs.has(sub.pid)) continue;
      if (day !== undefined && isAway(state, sub.pid, day)) continue;
      // A sub who is only a little tired will still do to keep a starter's minutes down
      if (!wantRest && (sub.fatigue ?? 0) >= (worked ? AUTO_REST_FATIGUE : SUB_READY_FATIGUE)) continue;
      const nextImports = currentImports - (isImp(starter) ? 1 : 0) + (isImp(sub) ? 1 : 0);
      if (nextImports > importLimit) continue;
      const fit = subRoleFit(sub, role);
      const score = sub.ratings.ovr * regularFreshness(sub) * fit;
      if (score > bestScore) {
        bestSub = sub;
        bestScore = score;
      }
    }

    if (bestSub) {
      out[slot] = bestSub;
      usedSubs.add(bestSub.pid);
    }
  }

  // Tired from the last few matches, and worn from too many over the season
  return out.map((p) => tire(p, regularFreshness(p) * (1 - workload(state, p).wear)));
}

/** A match has been played: drop the calls made for it, and for any day before. */
function clearCalls(state: LeagueState, p: Player): void {
  delete p.restNextGame;
  if (!p.restCalls) return;
  const left = Object.entries(p.restCalls).filter(([day]) => Number(day) > state.day);
  if (left.length > 0) p.restCalls = Object.fromEntries(left);
  else delete p.restCalls;
}

/** Update team fatigue after a regular-season game: played players gain fatigue, rested players recover. */
export function applyRegularFatigue(state: LeagueState, tid: number, playedPids: Set<number>): void {
  for (const p of state.players) {
    if (p.tid !== tid) continue;
    if (playedPids.has(p.pid)) {
      p.fatigue = Math.min(100, (p.fatigue ?? 0) + fatigueGain(p));
      clearCalls(state, p);
    } else {
      const recovery = 26 + Math.round((Math.min(100, p.ratings.stamina) / 100) * 14);
      p.fatigue = Math.max(0, (p.fatigue ?? 0) - recovery);
      clearCalls(state, p);
    }
  }
}

/** Recover league-wide regular-season fatigue (e.g., midseason break, playoffs, new season). */
export function recoverLeagueFatigue(state: LeagueState, amount: number): void {
  for (const p of state.players) {
    if (p.fatigue !== undefined && p.fatigue > 0) {
      p.fatigue = Math.max(0, p.fatigue - amount);
    }
    if (amount >= 100) {
      delete p.restNextGame;
      delete p.restCalls;
    }
  }
}

/** Toggle a starter's manual rest-next-game flag for the user's team. */
export function toggleRestNextGame(state: LeagueState, pid: number): LeagueState {
  const next = cloneState(state);
  const player = next.players.find((p) => p.pid === pid && p.tid === next.userTid);
  if (!player) return state;
  const resting = restingNext(next, player);
  const day = upcomingFixtures(next, next.userTid)[0]?.day;
  if (day !== undefined && player.restCalls) delete player.restCalls[day];
  if (resting) delete player.restNextGame;
  else player.restNextGame = true;
  return next;
}
