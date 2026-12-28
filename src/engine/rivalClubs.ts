import { LeagueState, Player, ROLES, Team } from '../types';
import { cloneState } from './cloneState';
import { chargeIfSeasonPaid, hasBudget, spendable } from './budget';
import {
  autoSortTeamRosterInPlace,
  dropDepartedDevSlots,
  firstContractSeason,
  getStandings,
  getTeamPayroll,
  NEW_ARRIVAL_SLOT,
} from './league';
import { applyImportRamp, canAiSignImport, importCap } from './imports';
import { clearPoachedPromise, promiseHoldChance } from './freeAgency';
import { isDraftOpen } from './draft';
import { calcContractDemand, calcPlayerValue, getRoleFitMultiplier, getTeamStarters } from './ratings';

/**
 * Competitive rules: clubs know what their players are worth, sign free agents when the user does,
 * and can't save up money forever. They apply to every club, and nobody's ratings are changed.
 * Classic leagues keep the older, gentler rules.
 */

/** A rival replaces a starter when a free agent is at least this much better. */
const UPGRADE = 2;
/** Rebuilding clubs only sign players this young. */
const REBUILD_AGE = 24;
/** Free agents below this are filler; 44+ lets clubs sign cheap prospects & depth fills. */
const SIGNABLE_OVR = 44;
/** Cash a rival keeps back. */
const RESERVE = 100;
/** Share of a contract still owed after letting a player go. */
const RELEASE_SHARE = 0.25;
/** Rivals don't carry more players than this. */
const MAX_ROSTER = 9;
/** Rounds of signings once the user is done. */
const CLOSING_ROUNDS = 3;

export const isCompetitive = (state: LeagueState): boolean => Boolean(state.settings.toughRivals);

interface Plan {
  gain: number;
  amount: number;
  /** The starter who has to go to pay for it. */
  out?: Player;
}

/** What a club would do about one free agent, or undefined if it doesn't want or can't pay him. */
function planFor(state: LeagueState, team: Team, p: Player): Plan | undefined {
  if (p.refusesTid === team.tid) return undefined;
  if (team.strategy === 'rebuild_5y' && p.age > REBUILD_AGE) return undefined;
  const starter = getTeamStarters(state.players, team.tid)[ROLES.indexOf(p.role)];
  if (!canAiSignImport(state, team, p, starter)) return undefined;
  const now = starter ? starter.ratings.ovr * getRoleFitMultiplier(starter, p.role) : 0;
  const rawGain = p.ratings.ovr - now;
  const roster = state.players.filter((x) => x.tid === team.tid);

  const { minContract, maxContract, salaryCap, capType } = state.settings;
  const { amount } = calcContractDemand(p, minContract, maxContract);
  if (hasBudget(state) && team.cash < amount) return undefined;

  let gain: number | undefined;
  if (rawGain >= UPGRADE || ((!starter || starter.role !== p.role) && rawGain >= 0)) {
    gain = Math.max(UPGRADE, rawGain);
  } else if (
    (team.strategy === 'rebuild_5y' || team.strategy === 'retool_2_3y') &&
    p.age <= 21 &&
    p.ratings.pot >= 64 &&
    roster.length < 8 &&
    rawGain >= -4
  ) {
    gain = Math.max(2, (p.ratings.pot - 56) * 0.4);
  } else if (roster.length < 6 && p.ratings.ovr >= 46 && amount <= minContract * 2) {
    gain = 1.5;
  }
  if (gain === undefined) return undefined;

  // Outside a real budget, a club lets nobody go: there is no cash to free up
  const room = hasBudget(state) ? spendable(state, team.tid) - RESERVE : Infinity;
  let out: Player | undefined;
  if (room < amount) {
    const starterCut =
      starter &&
      starter.role === p.role &&
      starter.age >= 22 &&
      !starter.locked &&
      !starter.cornerstone &&
      rawGain >= 2
        ? starter
        : undefined;
    if (starterCut && room + starterCut.contract.amount * (1 - RELEASE_SHARE) >= amount) {
      out = starterCut;
    } else if (rawGain >= 3) {
      out = roster
        .filter((x) => x.rosterSlot >= 5 && !x.locked && !x.cornerstone)
        .filter((x) => room + x.contract.amount * (1 - RELEASE_SHARE) >= amount)
        .sort((a, b) => b.contract.amount - a.contract.amount)[0];
    }
    if (!out) return undefined;
  }
  const payroll = getTeamPayroll(state, team.tid) - (out?.contract.amount ?? 0);
  if (capType === 'hard' && payroll + amount > salaryCap) return undefined;
  return { gain, amount, out };
}

function openFreeAgents(state: LeagueState): Player[] {
  const inDraft = new Set(isDraftOpen(state) ? state.draft!.pool : []);
  return state.players.filter((p) => p.tid === -1 && p.ratings.ovr >= SIGNABLE_OVR && !inDraft.has(p.pid));
}

function letGo(state: LeagueState, player: Player): void {
  const { tid } = player;
  player.tid = -1;
  player.rosterSlot = 5;
  player.yearsWithTeam = 0;
  player.yearsStarted = 0;
  dropDepartedDevSlots(state, tid);
}

function sign(state: LeagueState, team: Team, p: Player, plan: Plan): void {
  if (plan.out) {
    team.cash = Math.max(0, team.cash - Math.round(plan.out.contract.amount * RELEASE_SHARE));
    letGo(state, plan.out);
  }
  const { years } = calcContractDemand(p, state.settings.minContract, state.settings.maxContract);
  p.tid = team.tid;
  p.rosterSlot = NEW_ARRIVAL_SLOT;
  p.yearsWithTeam = 0;
  p.yearsStarted = 0;
  p.contract = { amount: plan.amount, exp: firstContractSeason(state) + years - 1 };
  applyImportRamp(state, p, team);
  chargeIfSeasonPaid(state, team, plan.amount);
  const event = {
    id: `rival-${state.season}-${state.phase}-${p.pid}`,
    season: state.season,
    day: state.day,
    type: 'signing' as const,
    text: `${team.name} signed ${p.ign} (${p.role}, ${p.ratings.ovr} OVR) for $${plan.amount}K a year${plan.out ? ` and let ${plan.out.ign} go` : ''}.`,
    pids: [p.pid],
    tids: [team.tid],
  };
  p.storyline.push(event);
  state.events.push(event);
  const roster = state.players.filter((x) => x.tid === team.tid && x.pid !== p.pid && !x.locked);
  if (roster.length >= MAX_ROSTER) {
    letGo(state, roster.sort((a, b) => calcPlayerValue(a) - calcPlayerValue(b))[0]);
  }
  autoSortTeamRosterInPlace(state.players, team.tid, { team, importLimit: importCap(state) });
}

/** Each club in turn signs the biggest upgrade it can pay for. Returns how many did. Mutates the state. */
function signingRound(state: LeagueState, tids: number[]): number {
  let signed = 0;
  const heldToday = new Set<number>();
  for (const tid of tids) {
    const team = state.teams.find((t) => t.tid === tid)!;
    const candidates = openFreeAgents(state)
      .map((p) => ({ p, plan: planFor(state, team, p) }))
      .filter((x): x is { p: Player; plan: Plan } => x.plan !== undefined)
      .sort((a, b) => b.plan.gain - a.plan.gain);

    for (const best of candidates) {
      const hasPromise =
        state.freeAgency?.season === state.season &&
        state.freeAgency.promises.some((pr) => pr.pid === best.p.pid);
      if (hasPromise) {
        if (heldToday.has(best.p.pid)) continue;
        if (Math.random() < promiseHoldChance(state, best.p, best.plan.gain)) {
          heldToday.add(best.p.pid);
          const fa = state.freeAgency!;
          fa.dailyLog = [
            `Day ${fa.day}: ${best.p.ign} turned down ${team.name} to wait on your verbal promise (for now).`,
            ...(fa.dailyLog ?? []),
          ].slice(0, 14);
          continue;
        }
        sign(state, team, best.p, best.plan);
        clearPoachedPromise(state, best.p.pid, team.name);
        signed++;
        break;
      }
      sign(state, team, best.p, best.plan);
      signed++;
      break;
    }
  }
  return signed;
}

/** Clubs run by the game, worst record first. */
function rivals(state: LeagueState): number[] {
  return getStandings(state)
    .map((t) => t.tid)
    .reverse()
    .filter((tid) => state.settings.spectatorMode || tid !== state.userTid);
}

/** Free agency opens: clubs that finished below the user choose first. Mutates the state. */
export function rivalsGoFirst(state: LeagueState): void {
  if (!isCompetitive(state) || state.settings.spectatorMode) return;
  const order = getStandings(state).map((t) => t.tid);
  const mine = order.indexOf(state.userTid);
  signingRound(state, rivals(state).filter((tid) => order.indexOf(tid) > mine));
}

/** The user signed someone, so every rival may sign one player too. Mutates the state. */
export function rivalsAnswer(state: LeagueState): void {
  if (isCompetitive(state) && state.phase === 'FREE_AGENCY') signingRound(state, rivals(state));
}

/** Daily competitive rival signing pass during multi-day Free Agency. Mutates the state. */
export function runDailyRivalSignings(state: LeagueState): number {
  if (!isCompetitive(state) || state.phase !== 'FREE_AGENCY') return 0;
  return signingRound(state, rivals(state));
}

/** The user is done: rivals take what they still want. Mutates the state. */
export function rivalsFinish(state: LeagueState): void {
  if (!isCompetitive(state)) return;
  for (let i = 0; i < CLOSING_ROUNDS && signingRound(state, rivals(state)) > 0; i++);
}

/** How many rivals would sign each free agent if it were their turn. */
export function rivalInterest(state: LeagueState): Map<number, number> {
  const out = new Map<number, number>();
  if (!isCompetitive(state) || state.phase !== 'FREE_AGENCY') return out;
  const teams = state.teams.filter((t) => t.tid !== state.userTid);
  for (const p of openFreeAgents(state)) {
    const n = teams.filter((t) => planFor(state, t, p)).length;
    if (n > 0) out.set(p.pid, n);
  }
  return out;
}

/** This offseason's signings by rivals, newest first. */
export const rivalSignings = (state: LeagueState) =>
  state.events.filter((e) => e.season === state.season && e.id.startsWith(`rival-${state.season}-FREE_AGENCY-`)).reverse();

/** Whether an older league is being offered the Competitive rules now. */
export const offersCompetitive = (state: LeagueState): boolean =>
  Boolean(state.rivalsOffer) && !isCompetitive(state) && state.phase === 'PRESEASON';

/** Answer the one-time offer of the Competitive rules. */
export function answerCompetitiveOffer(state: LeagueState, accept: boolean): LeagueState {
  const next = cloneState(state);
  next.rivalsOffer = false;
  next.settings.toughRivals = accept;
  return next;
}
