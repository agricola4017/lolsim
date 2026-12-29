import { LeagueState, Player, Role, ScoutBrief, Situation, ScoutTrip } from '../types';
import { canAfford, hasBudget, spendable } from './budget';
import { cloneState } from './cloneState';
import { MarketEntry, marketEntries } from './market';
import { phasesOf } from './scoutReport';
import { revealPlayer } from './scouting';
import { ensureTraits, TRAIT_SIZE, TRAITS } from './traits';

/**
 * Instead of reading down a list sorted by OVR, send the scouts after a kind of player. They watch the
 * whole market, hidden habits included, and come back with three names and a full report on each.
 */

export const TRIP_COST = 200;
export const TRIPS_PER_WINDOW = 2;
const PICKS = 3;

export const BRIEFS: { id: ScoutBrief; name: string; looksFor: string }[] = [
  { id: 'ready', name: 'Ready to start', looksFor: 'Best all-round, habits included' },
  { id: 'big_games', name: 'Big-game player', looksFor: 'Holds up in playoffs and deciders' },
  { id: 'lane', name: 'Lane winner', looksFor: 'Wins the first 15 minutes' },
  { id: 'fight', name: 'Teamfighter', looksFor: 'Wins the fights' },
  { id: 'macro', name: 'Shot caller', looksFor: 'Awareness and leadership' },
  { id: 'raw', name: 'Raw talent', looksFor: 'Age 21 or under with room to grow' },
  { id: 'bargain', name: 'Bargain', looksFor: 'Most player for the money' },
];

/** How much of a season each situation covers, roughly. */
const HOW_OFTEN: Record<Situation, number> = {
  always: 1,
  early: 0.5,
  long_game: 0.4,
  behind: 0.3,
  ahead: 0.3,
  stronger: 0.3,
  playoffs: 0.3,
  season_end: 0.25,
  decider: 0.2,
  late_series: 0.2,
  new_style: 0.2,
  streak: 0.15,
  team: 0.15,
  former: 0.1,
};

/** Rating points a player's habits are worth, each counted as often as `weight` says. */
function habitPoints(p: Player, weight: (s: Situation) => number): number {
  return (p.traits ?? []).reduce((sum, t) => {
    const { situation, good } = TRAITS[t.id];
    return sum + (good ? TRAIT_SIZE : -TRAIT_SIZE) * weight(situation);
  }, 0);
}

const only = (weights: Partial<Record<Situation, number>>) => (s: Situation) => weights[s] ?? 0;

function score(brief: ScoutBrief, entry: MarketEntry): number {
  const p = entry.player;
  const { lane, fight, macro } = phasesOf(p);
  const all = (lane + fight + macro) / 3;
  const often = habitPoints(p, (s) => HOW_OFTEN[s]);
  switch (brief) {
    case 'ready':
      return all + p.ratings.ovr + often * 2;
    case 'big_games':
      return all + p.ratings.ovr + 2 * habitPoints(p, only({ always: 1, playoffs: 1, decider: 0.8, late_series: 0.8, stronger: 0.8, behind: 0.6 }));
    case 'lane':
      return lane + habitPoints(p, only({ always: 1, early: 1 }));
    case 'fight':
      return fight + habitPoints(p, only({ always: 1, long_game: 0.6, behind: 0.4 }));
    case 'macro':
      return macro + habitPoints(p, only({ always: 1, long_game: 0.4 }));
    case 'raw':
      return p.ratings.pot + (p.ratings.pot - p.ratings.ovr) * 0.3 + often;
    case 'bargain':
      // Roughly $25K a year buys one OVR point on the open market
      return p.ratings.ovr + often - (entry.salary + entry.fee) / 25;
  }
}

/** The same window as the last trip, or a fresh one: each season has an offseason and a season. */
const windowKey = (state: LeagueState) => `${state.season}-${state.phase === 'FREE_AGENCY' || state.phase === 'RESIGNING' ? 'off' : 'on'}`;

export const tripsThisWindow = (state: LeagueState): ScoutTrip[] =>
  state.scoutTrips?.window === windowKey(state) ? state.scoutTrips.trips : [];

export const tripsLeft = (state: LeagueState) => Math.max(0, TRIPS_PER_WINDOW - tripsThisWindow(state).length);

/** Scouts only bring back players the club could actually get, fee and first year's salary included. */
function pool(state: LeagueState, role: Role | 'ANY', brief: ScoutBrief): MarketEntry[] {
  const seen = new Set(tripsThisWindow(state).flatMap((t) => t.pids));
  const money = hasBudget(state) ? spendable(state, state.userTid) - TRIP_COST : Infinity;
  return marketEntries(state).filter(
    (e) =>
      !e.problem &&
      e.salary + e.fee <= money &&
      (role === 'ANY' || e.player.role === role) &&
      !seen.has(e.player.pid) &&
      (brief !== 'raw' || e.player.age <= 21)
  );
}

export function tripProblem(state: LeagueState, role: Role | 'ANY', brief: ScoutBrief): string | undefined {
  if (tripsLeft(state) === 0) return 'Your scouts are done until the next window.';
  if (hasBudget(state) && !canAfford(state, state.userTid, TRIP_COST)) return 'Not enough cash.';
  if (pool(state, role, brief).length === 0) return 'Nobody on the market fits that.';
  return undefined;
}

export function sendScouts(state: LeagueState, role: Role | 'ANY', brief: ScoutBrief): LeagueState {
  if (tripProblem(state, role, brief)) return state;
  const next = cloneState(state);
  // Habits are fixed per player, so giving them out here changes nothing about who they are
  for (const e of pool(next, role, brief)) ensureTraits(e.player);
  const ranked = pool(next, role, brief).sort((a, b) => score(brief, b) - score(brief, a) || a.player.pid - b.player.pid);
  // Only one of each kind of buyout can be made, so no more than one of each is brought back
  const chosen: MarketEntry[] = [];
  for (const e of ranked) {
    if (chosen.length === PICKS) break;
    if (e.kind !== 'free' && chosen.some((c) => c.kind === e.kind)) continue;
    chosen.push(e);
  }
  const picks = chosen.map((e) => e.player.pid);
  const trips = [...tripsThisWindow(next), { brief, role, pids: picks }];
  next.scoutTrips = { window: windowKey(next), trips };
  if (hasBudget(next)) next.teams.find((t) => t.tid === next.userTid)!.cash -= TRIP_COST;
  for (const pid of picks) revealPlayer(next, pid);
  return next;
}
