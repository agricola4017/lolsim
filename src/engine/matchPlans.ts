import { GamePlan, LeagueState, Team } from '../types';
import { chanceOfUsual } from './elimination';
import { STYLES, styleOf } from './meta';
import { rollText } from './round2/state';

/**
 * How each side plays a regular-season match. Every plan beats one other, so the right one depends on
 * what the rival brings. Rivals mostly play their usual way, but they notice a club that keeps calling
 * the same plan and prepare the one that beats it.
 */

/** Win chance points for the side whose plan beats the other's. */
export const COUNTER_EDGE = 8;
/** Added to the chance a rival prepares for your plan, for each match running you have called it. */
const READ_PER_REPEAT = 0.12;
const MAX_REPEATS = 3;
/** However well they have read you, no plan is likelier than this, so calling against it stays a bet. */
const MOST_SURE = 0.55;

export const BEATS: Record<GamePlan, GamePlan> = { lane: 'objectives', objectives: 'fight', fight: 'lane' };
export const beatenBy = (plan: GamePlan): GamePlan => STYLES.find((s) => BEATS[s] === plan)!;

/** The plan a club has called in its latest matches, and how many times running. */
export function habitOf(state: LeagueState, team: Team | undefined): { plan: GamePlan; times: number } | undefined {
  const log = team?.planLog;
  return log && log.season === state.season && log.times > 0 ? { plan: log.plan, times: log.times } : undefined;
}

/** Chance that a rival prepares the plan that beats the one this club keeps calling. */
export const readChance = (times: number) => Math.min(MAX_REPEATS, times) * READ_PER_REPEAT;

/** What a rival is likely to bring against a club, for each plan. Adds up to 1. */
export function planOdds(state: LeagueState, team: Team, against: Team): Record<GamePlan, number> {
  const usual = styleOf(team);
  const stick = chanceOfUsual(state, team.abbrev);
  const habit = habitOf(state, against);
  const read = habit ? readChance(habit.times) : 0;
  const odds = {} as Record<GamePlan, number>;
  for (const plan of STYLES) {
    odds[plan] = (1 - read) * (plan === usual ? stick : (1 - stick) / 2);
    if (habit && plan === beatenBy(habit.plan)) odds[plan] += read;
  }
  const top = STYLES.find((plan) => odds[plan] > MOST_SURE);
  if (top) {
    const spare = (odds[top] - MOST_SURE) / 2;
    for (const plan of STYLES) odds[plan] = plan === top ? MOST_SURE : odds[plan] + spare;
  }
  return odds;
}

/** The plan a club brings to a match. Fixed for the day, so saving and reloading can't change it. */
export function planFor(state: LeagueState, team: Team, against: Team, day: number): GamePlan {
  // The user's club does what the user said, or plays its own way
  if (team.tid === state.userTid && !state.settings.spectatorMode) return styleOf(team);
  const odds = planOdds(state, team, against);
  let roll = rollText(`${state.season}-${day}-${team.abbrev}-${against.abbrev}`);
  return STYLES.find((plan) => (roll -= odds[plan]) < 0) ?? styleOf(team);
}

/** What one plan is worth against another. */
export const counterEdge = (plan: GamePlan, other: GamePlan): number => (BEATS[plan] === other ? COUNTER_EDGE : 0);

/** Remember what the user called, so rivals can notice. A coach left to choose gives nothing away. Mutates the club. */
export function notePlan(state: LeagueState, team: Team): void {
  if (team.tid !== state.userTid) return;
  const plan = team.gamePlan;
  if (!plan) {
    delete team.planLog;
    return;
  }
  const habit = habitOf(state, team);
  team.planLog = { season: state.season, plan, times: habit?.plan === plan ? habit.times + 1 : 1 };
}

/** Plans are called match by match in the regular season, so the club goes back to its own style after it. Mutates the state. */
export function clearMatchPlan(state: LeagueState): void {
  for (const team of state.teams) {
    delete team.gamePlan;
    delete team.planLog;
  }
}
