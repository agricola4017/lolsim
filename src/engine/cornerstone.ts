import { LeagueState, Player } from '../types';
import { cornerstoneOf } from './decisions';
import { signFreeAgent } from './league';
import { askingPrice } from './storyline';

/**
 * One player a club builds around: a long deal at a lower price, in return for a promise not to
 * trade or release them for two seasons. A club has one at a time.
 */

export const CORNERSTONE_YEARS = 4;
export const CORNERSTONE_DISCOUNT = 0.15;
export const CORNERSTONE_LOCK = 2;
export const CORNERSTONE_MIN_AGE = 23;
/** Other clubs offer it only to a player worth building around. */
const AI_MIN_OVR = 62;
const AI_MAX_AGE = 26;

export const cornerstonePrice = (amount: number, minContract: number) =>
  Math.max(minContract, Math.round((amount * (1 - CORNERSTONE_DISCOUNT)) / 5) * 5);

/** Why the user can't make this player their cornerstone now, or undefined if they can. */
export function cornerstoneProblem(state: LeagueState, p: Player): string | undefined {
  if (state.phase !== 'RESIGNING' || p.tid !== state.userTid || p.contract.exp > state.season) {
    return 'Only a player whose contract is ending can become your cornerstone.';
  }
  if (p.age < CORNERSTONE_MIN_AGE) return `They have to be ${CORNERSTONE_MIN_AGE} or older.`;
  const current = cornerstoneOf(state, p.tid);
  if (current) return `${current.ign} is your cornerstone until the end of season ${current.cornerstone!.until}.`;
  if (p.tradeRequested) return `${p.ign} wants to leave.`;
  return undefined;
}

export function signCornerstone(state: LeagueState, pid: number): { ok: boolean; error?: string; state: LeagueState } {
  const player = state.players.find((p) => p.pid === pid);
  const problem = player ? cornerstoneProblem(state, player) : 'Not one of your players.';
  if (!player || problem) return { ok: false, error: problem, state };
  const amount = cornerstonePrice(askingPrice(state, player).amount, state.settings.minContract);
  const res = signFreeAgent(state, state.userTid, pid, amount, CORNERSTONE_YEARS);
  if (!res.ok) return res;
  makeCornerstone(res.state, res.state.players.find((p) => p.pid === pid)!);
  return res;
}

/** Mark a player who has just signed. Mutates the state. */
export function makeCornerstone(state: LeagueState, p: Player): void {
  p.cornerstone = { tid: p.tid, until: state.season + CORNERSTONE_LOCK };
  const club = state.teams.find((t) => t.tid === p.tid)!;
  const event = {
    id: `corner-${state.season}-${p.pid}`,
    season: state.season,
    day: state.day,
    type: 'signing' as const,
    text: `${club.name} made ${p.ign} their cornerstone: ${CORNERSTONE_YEARS} years at $${p.contract.amount}K, with no trade or release before season ${p.cornerstone.until + 1}.`,
    pids: [p.pid],
    tids: [p.tid],
  };
  p.storyline.push(event);
  state.events.push(event);
}

/** Whether another club would build around this player, when it has nobody already. */
export const aiCornerstone = (state: LeagueState, p: Player): boolean =>
  p.ratings.ovr >= AI_MIN_OVR &&
  p.age >= CORNERSTONE_MIN_AGE &&
  p.age <= AI_MAX_AGE &&
  !p.tradeRequested &&
  !cornerstoneOf(state, p.tid);
