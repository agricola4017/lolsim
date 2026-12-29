import { LeagueState, Player, PlayoffSeries, Role, ROLES } from '../types';
import { cloneState } from './cloneState';
import { isResident } from './imports';
import { getRoleFitMultiplier, RATING_KEYS } from './ratings';
import { overWorked, playoffWear, workload } from './workload';

/** Skill lost per match after the second in a series, for a player with no stamina at all. */
const FATIGUE_PER_MATCH = 0.05;

/** Regular-season fatigue threshold where coaches rest a starter for a fresh sub. */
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
  return Math.round(14 + ((100 - stamina) / 100) * 14);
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
 * Who plays the next match of a series. Unless the user has taken over, coaches bring on a
 * substitute when a rested one is better than the tired starter (supporting secondary roles).
 */
export function seriesLineup(
  state: LeagueState,
  tid: number,
  series: PlayoffSeries,
  starters: Player[]
): Player[] {
  const team = state.teams.find((t) => t.tid === tid);
  const manual = tid === state.userTid && !state.settings.spectatorMode && team?.manualBench;
  const starting = new Set(starters.map((p) => p.pid));
  const used = new Set<number>();
  // Tiredness within the series, on top of what a heavy regular season left behind
  const now = (p: Player) => freshness(p, matchesInSeries(state, series, p.pid)) * (1 - playoffWear(state, p));
  return starters.map((starter, slot) => {
    const role = ROLES[slot];
    let pick = starter;
    let pickScore = starter.ratings.ovr * now(starter) * getRoleFitMultiplier(starter, role);
    if (!manual) {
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
 * Who plays the next regular-season match. Honors manual `restNextGame` flags even when
 * `manualBench` is on, and otherwise rests starters who are tired (fatigue >= AUTO_REST_FATIGUE)
 * or on course to be worn for the playoffs, when a rested substitute (< SUB_READY_FATIGUE) is
 * available within the import cap. The most tired starters get the subs first.
 */
export function regularLineup(
  state: LeagueState,
  tid: number,
  starters: Player[],
  importLimit = 5
): Player[] {
  const team = state.teams.find((t) => t.tid === tid);
  const manual = tid === state.userTid && !state.settings.spectatorMode && Boolean(team?.manualBench);
  const startingPids = new Set(starters.map((p) => p.pid));
  const usedSubs = new Set<number>();
  const out = [...starters];

  const isImp = (p: Player) => (team ? !isResident(p, team) : false);
  const countImports = (lineup: Player[]) => lineup.filter(isImp).length;

  const share = new Map(starters.map((p) => [p.pid, workload(state, p).share]));
  const slots = out
    .map((_, slot) => slot)
    .sort(
      (a, b) =>
        share.get(out[b].pid)! - share.get(out[a].pid)! || (out[b].fatigue ?? 0) - (out[a].fatigue ?? 0)
    );

  for (const slot of slots) {
    const starter = out[slot];
    const role = ROLES[slot];
    const wantRest = Boolean(starter.restNextGame);
    const tired = !manual && (starter.fatigue ?? 0) >= AUTO_REST_FATIGUE;
    const worked = !manual && overWorked(state, starter);
    if (!wantRest && !tired && !worked) continue;

    const currentImports = countImports(out);
    let bestSub: Player | undefined;
    let bestScore = -1;

    for (const sub of state.players) {
      if (sub.tid !== tid || startingPids.has(sub.pid) || usedSubs.has(sub.pid)) continue;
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

  return out.map((p) => tire(p, regularFreshness(p)));
}

/** Update team fatigue after a regular-season game: played players gain fatigue, rested players recover. */
export function applyRegularFatigue(state: LeagueState, tid: number, playedPids: Set<number>): void {
  for (const p of state.players) {
    if (p.tid !== tid) continue;
    if (playedPids.has(p.pid)) {
      p.fatigue = Math.min(100, (p.fatigue ?? 0) + fatigueGain(p));
      if (p.restNextGame) delete p.restNextGame;
    } else {
      const recovery = 26 + Math.round((Math.min(100, p.ratings.stamina) / 100) * 14);
      p.fatigue = Math.max(0, (p.fatigue ?? 0) - recovery);
      if (p.restNextGame) delete p.restNextGame;
    }
  }
}

/** Recover league-wide regular-season fatigue (e.g., midseason break, playoffs, new season). */
export function recoverLeagueFatigue(state: LeagueState, amount: number): void {
  for (const p of state.players) {
    if (p.fatigue !== undefined && p.fatigue > 0) {
      p.fatigue = Math.max(0, p.fatigue - amount);
    }
    if (amount >= 100 && p.restNextGame) {
      delete p.restNextGame;
    }
  }
}

/** Toggle a starter's manual rest-next-game flag for the user's team. */
export function toggleRestNextGame(state: LeagueState, pid: number): LeagueState {
  const next = cloneState(state);
  const player = next.players.find((p) => p.pid === pid && p.tid === next.userTid);
  if (!player) return state;
  if (player.restNextGame) delete player.restNextGame;
  else player.restNextGame = true;
  return next;
}
