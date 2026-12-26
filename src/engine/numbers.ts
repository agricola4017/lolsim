import { LeagueState, Player, RetiredNumber, TraitId } from '../types';
import { cloneState } from './cloneState';
import { userActive } from './memories';
import { TRAITS } from './traits';

/**
 * Jersey numbers. A great player's number is retired with the club, and its ghost stays: a young
 * player who dares to wear it gets the legend's gift and the legend's flaw.
 */

/** A player this young can take on a retired number. */
export const GHOST_AGE = 20;
/** Chance a young arrival at an AI club takes a free ghost number. */
const AI_DARE = 0.25;

const POPULAR = [7, 1, 9, 10, 11, 8, 3, 17, 21, 23, 5, 13, 99, 4, 2, 6, 22, 77, 24, 12];

function freeNumber(p: Player, taken: Set<number>): number {
  const start = Math.imul(p.pid + 3, 2654435761) >>> 3;
  // Mostly the numbers players like, then any that is left
  for (let i = 0; i < POPULAR.length; i++) {
    const n = POPULAR[(start + i) % POPULAR.length];
    if (!taken.has(n)) return n;
  }
  for (let i = 0; i < 99; i++) {
    const n = ((start + i) % 99) + 1;
    if (!taken.has(n)) return n;
  }
  return 0;
}

/** Give everyone on a club a number of their own. Mutates the state. */
export function assignNumbers(state: LeagueState, tid: number): void {
  const team = state.teams.find((t) => t.tid === tid);
  if (!team) return;
  const roster = state.players.filter((p) => p.tid === tid);
  const retired = team.retiredNumbers ?? [];
  const taken = new Set(retired.map((r) => r.number));
  // Ghost numbers first, then those who have been here longest keep theirs
  for (const p of [...roster].sort((a, b) => Number(Boolean(b.ghost)) - Number(Boolean(a.ghost)) || b.yearsWithTeam - a.yearsWithTeam)) {
    const ghost = p.ghost && retired.find((r) => r.number === p.ghost!.number && r.ign === p.ghost!.ign);
    if (ghost) {
      p.number = ghost.number;
      if (tid === state.userTid && state.r2?.peaceNumbers?.includes(ghost.number)) p.ghost!.atPeace = true;
      continue;
    }
    // The gift and the flaw stay with the club
    delete p.ghost;
    if (p.number === undefined || taken.has(p.number)) p.number = freeNumber(p, taken);
    taken.add(p.number);
  }
}

/** The free retired numbers of a club: those nobody is wearing. */
export function openGhosts(state: LeagueState, tid: number): RetiredNumber[] {
  const worn = new Set(state.players.filter((p) => p.tid === tid && p.ghost).map((p) => p.ghost!.number));
  return (state.teams.find((t) => t.tid === tid)?.retiredNumbers ?? []).filter((r) => !worn.has(r.number));
}

/** Your players young enough to wear a retired number. */
export const daringAge = (state: LeagueState): Player[] =>
  state.players.filter((p) => p.tid === state.userTid && p.age <= GHOST_AGE && !p.ghost);

/** Whether a retired number can be handed out now. */
export const canDare = (state: LeagueState): boolean =>
  state.phase === 'PRESEASON' &&
  !state.settings.spectatorMode &&
  openGhosts(state, state.userTid).length > 0 &&
  daringAge(state).length > 0;

function wear(p: Player, r: RetiredNumber): void {
  p.ghost = { number: r.number, ign: r.ign, gift: r.gift, flaw: r.flaw };
  p.number = r.number;
}

/** Hand a retired number to one of the user's young players. */
export function wearRetired(state: LeagueState, pid: number, number: number): LeagueState {
  const next = cloneState(state);
  const p = next.players.find((x) => x.pid === pid && x.tid === next.userTid);
  const r = openGhosts(next, next.userTid).find((x) => x.number === number);
  if (!p || !r || p.age > GHOST_AGE || p.ghost) return state;
  wear(p, r);
  assignNumbers(next, next.userTid);
  return next;
}

/** AI clubs' youngsters sometimes dare. Mutates the state. */
export function dareGhosts(state: LeagueState): void {
  for (const team of state.teams) {
    if (team.tid === state.userTid && userActive(state)) continue;
    for (const r of openGhosts(state, team.tid)) {
      const p = state.players.find((x) => x.tid === team.tid && x.age <= GHOST_AGE && !x.ghost && x.yearsWithTeam === 0);
      if (p && Math.random() < AI_DARE) wear(p, r);
    }
  }
}

/** A club retires the number of a great who spent years there. Call as the player retires. */
export function retireNumber(state: LeagueState, p: Player, tid: number): void {
  const team = state.teams.find((t) => t.tid === tid);
  if (!team || p.number === undefined) return;
  const seasons = new Set(p.stats.filter((s) => s.tid === tid).map((s) => s.season)).size;
  if (seasons < 3 || !(p.hof || p.peakOvr >= 72)) return;
  if (team.retiredNumbers?.some((r) => r.number === p.number)) return;

  const known = (p.traits ?? []).map((t) => t.id);
  const gift: TraitId = known.find((id) => TRAITS[id].good) ?? 'gamer';
  const bad = (Object.keys(TRAITS) as TraitId[]).filter((id) => !TRAITS[id].good && TRAITS[id].situation !== TRAITS[gift].situation && TRAITS[id].situation !== 'streak' && TRAITS[id].situation !== 'always');
  const flaw = known.find((id) => !TRAITS[id].good) ?? bad[p.pid % bad.length];
  team.retiredNumbers = [...(team.retiredNumbers ?? []), { number: p.number, pid: p.pid, ign: p.ign, season: state.season, gift, flaw }];
  state.events.push({
    id: `number-${state.season}-${p.pid}`,
    season: state.season,
    day: state.day,
    type: 'retirement',
    text: `${team.name} retired number ${p.number} for ${p.ign}.`,
    pids: [p.pid],
    tids: [tid],
  });
}
