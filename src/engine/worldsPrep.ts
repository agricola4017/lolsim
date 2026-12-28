import { CampPick, GamePlan, LeagueState, Player, RatingKey, Role, ROLES, Team, WorldsPrep } from '../types';
import { MAX_AI_ROSTER } from './aiStrategy';
import { hasBudget, owedNextSeason } from './budget';
import { cloneState } from './cloneState';
import { recordPromise } from './frontOffice';
import { getTeamPayroll, NEW_ARRIVAL_SLOT, tidyRoster } from './league';
import { wontTakeCall } from './memories';
import { nextStyles, STYLE_NAMES, STYLES, styleOf, styleTable, teamEdge } from './meta';
import { finishingOrder, QUALIFIER_PLACES } from './qualifier';
import { calcContractDemand, calcOvr, calcSkills, getRoleFitMultiplier, getTeamStarters, RATING_KEYS } from './ratings';
import { askingPrice, setOvr } from './storyline';

/**
 * The window between the playoffs and the Worlds qualifier. A patch moves the strong style, and each
 * club still in the running may sign one free agent, send two players to camp and change its style.
 */

export const CAMP_PLACES = 2;
/** Players this young gain more at camp. */
const CAMP_YOUNG = 23;
/** How much better than the current starter a signing must be for another club to bother. */
const AI_SIGNING_GAIN = 2;
/** Cash another club keeps back when it signs someone. */
const AI_RESERVE = 250;
/** Win chance points another club needs to gain before it gives up its practice. */
const AI_SWITCH_GAIN = 0.5;

/** Whether a club is run by the user rather than the game. */
const isUsers = (state: LeagueState, tid: number) => tid === state.userTid && !state.settings.spectatorMode;

export const windowOpen = (state: LeagueState): boolean =>
  state.phase === 'WORLDS_PREP' && state.prep?.season === state.season && !state.prep.closed;

/** The user's place in the window, or undefined when their season is over. */
export function userPlace(state: LeagueState): number | undefined {
  if (state.settings.spectatorMode) return undefined;
  const place = finishingOrder(state).indexOf(state.userTid) + 1;
  return place > 0 && place <= QUALIFIER_PLACES ? place : undefined;
}

/** Why rosters can't change now, if they can't. God Mode is never held back. */
export function rosterLock(state: LeagueState): string | undefined {
  if (state.settings.enabled) return undefined;
  if (state.phase === 'WORLDS_PREP') return 'Until Worlds is over, clubs can only make the one signing in the roster window.';
  if (state.phase === 'WORLDS_QUALIFIER' || state.phase === 'WORLDS') return 'Rosters are locked until Worlds is over.';
  return undefined;
}

// Signing

/** Half a season's salary, paid now for a few weeks' work. */
export const signingFee = (state: LeagueState, amount: number) => (hasBudget(state) ? Math.round(amount / 2) : 0);

const priceOf = (state: LeagueState, tid: number, p: Player): number =>
  isUsers(state, tid)
    ? askingPrice(state, p).amount
    : calcContractDemand(p, state.settings.minContract, state.settings.maxContract).amount;

/** Why a club can't sign this free agent now, or undefined if it can. */
/** What a club can spend in the window once next season’s contracts are covered. */
export const windowCash = (state: LeagueState, tid: number) =>
  state.teams.find((t) => t.tid === tid)!.cash - owedNextSeason(state, tid);

export function signingProblem(state: LeagueState, tid: number, p: Player): string | undefined {
  const prep = state.prep;
  if (!windowOpen(state) || !prep) return 'The roster window is closed.';
  if (prep.places.indexOf(tid) >= QUALIFIER_PLACES) return 'Your season is over, so you can’t sign anyone until free agency.';
  if (prep.signed.some((s) => s.tid === tid)) return 'You have already made your one signing.';
  if (p.tid !== -1) return `${p.ign} is not a free agent.`;
  const amount = priceOf(state, tid, p);
  const { capType, salaryCap } = state.settings;
  if (capType === 'hard' && getTeamPayroll(state, tid) + amount > salaryCap) return 'Their salary doesn’t fit under the hard cap.';
  if (hasBudget(state)) {
    const need = signingFee(state, amount) + amount;
    if (windowCash(state, tid) < need) return `You can’t cover the $${need}K it takes.`;
  }
  if (p.refusesTid === tid) return `${p.ign} won’t sign with you again after the broken promise.`;
  const grudge = isUsers(state, tid) ? wontTakeCall(p, tid) : undefined;
  return grudge ? `${p.ign} won’t take your call. “${grudge.text}”` : undefined;
}

const strengthAt = (p: Player | undefined, role: Role) => (p ? p.ratings.ovr * getRoleFitMultiplier(p, role) : 0);

/** Where a free agent would help a club most, and by how much over whoever plays there now. */
export function signingGain(state: LeagueState, tid: number, p: Player): { slot: number; gain: number } {
  const five = getTeamStarters(state.players, tid);
  return ROLES.map((role, slot) => ({
    slot,
    gain: Math.round(strengthAt(p, role) - strengthAt(five.find((x) => x.rosterSlot === slot), role)),
  })).sort((a, b) => b.gain - a.gain || Number(ROLES[b.slot] === p.role) - Number(ROLES[a.slot] === p.role))[0];
}

/** Sign through next season. The newcomer goes straight into the lineup if they are better. Mutates. */
function sign(state: LeagueState, tid: number, p: Player): void {
  const team = state.teams.find((t) => t.tid === tid)!;
  const amount = priceOf(state, tid, p);
  const fee = signingFee(state, amount);
  const { slot, gain } = signingGain(state, tid, p);
  p.tid = tid;
  p.rosterSlot = NEW_ARRIVAL_SLOT;
  p.yearsWithTeam = 0;
  p.yearsStarted = 0;
  p.contract = { amount, exp: state.season + 1 };
  team.cash -= fee;
  tidyRoster(state, tid);
  const done: WorldsPrep['signed'][number] = { pid: p.pid, tid, fee };
  if (isUsers(state, tid)) {
    const out = state.players.find((x) => x.tid === tid && x.rosterSlot === slot);
    if (gain > 0 && out && out !== p) {
      [out.rosterSlot, p.rosterSlot] = [p.rosterSlot, slot];
      Object.assign(done, { started: ROLES[slot], benched: out.ign });
    }
    recordPromise(state, p, tid);
  }
  state.prep!.signed.push(done);
  const ev = {
    id: `window-${state.season}-${p.pid}`,
    season: state.season,
    day: state.day,
    type: 'signing' as const,
    text: `${team.name} signed ${p.ign} in the roster window before Worlds, through Season ${state.season + 1} at $${amount}K${fee ? `, plus a $${fee}K fee` : ''}.`,
    pids: [p.pid],
    tids: [tid],
  };
  p.storyline.push(ev);
  state.events.push(ev);
}

export function signForWorlds(state: LeagueState, pid: number): { ok: boolean; error?: string; state: LeagueState } {
  const next = cloneState(state);
  const p = next.players.find((x) => x.pid === pid);
  const error = p ? signingProblem(next, next.userTid, p) : 'Player not found.';
  if (error || !p) return { ok: false, error, state };
  sign(next, next.userTid, p);
  return { ok: true, state: next };
}

/** The free agents who would help the user most, best first, with those out of reach after them. */
export function windowTargets(state: LeagueState, count = 6): { player: Player; slot: number; gain: number; amount: number; fee: number; blocked: boolean }[] {
  const tid = state.userTid;
  return state.players
    .filter((p) => p.tid === -1)
    .map((player) => {
      const amount = priceOf(state, tid, player);
      return { player, ...signingGain(state, tid, player), amount, fee: signingFee(state, amount), blocked: Boolean(signingProblem(state, tid, player)) };
    })
    // The ones you can sign come first, so the short list is never all dead ends
    .sort((a, b) => Number(a.blocked) - Number(b.blocked) || b.gain - a.gain || b.player.ratings.pot - a.player.ratings.pot)
    .slice(0, count);
}

function aiSign(state: LeagueState, tid: number): void {
  if (state.players.filter((p) => p.tid === tid).length >= MAX_AI_ROSTER) return;
  const team = state.teams.find((t) => t.tid === tid)!;
  const best = state.players
    .filter((p) => p.tid === -1)
    .map((p) => ({ p, gain: signingGain(state, tid, p).gain }))
    .filter((c) => c.gain >= AI_SIGNING_GAIN)
    .sort((a, b) => b.gain - a.gain)
    .find(({ p }) => {
      const amount = priceOf(state, tid, p);
      const left = team.cash - owedNextSeason(state, tid) - amount - signingFee(state, amount);
      return !signingProblem(state, tid, p) && (!hasBudget(state) || left >= AI_RESERVE);
    });
  if (best) sign(state, tid, best.p);
}

// Camp

/** What a player would gain at camp. Nobody passes their potential. */
export function campGain(p: Player): number {
  if (p.locked) return 0;
  return Math.max(0, Math.min(p.age <= CAMP_YOUNG ? 2 : 1, p.ratings.pot - p.ratings.ovr));
}

const refreshSkills = (p: Player) => {
  p.skills = [...new Set([...calcSkills(p.ratings, p.role), ...(p.learnedSkills ?? [])])];
};

function sendToCamp(state: LeagueState, p: Player): void {
  const gain = campGain(p);
  if (gain <= 0) return;
  const before = { ...p.ratings };
  setOvr(p.ratings, p.role, p.ratings.ovr + gain);
  const deltas: CampPick['deltas'] = {};
  for (const key of RATING_KEYS) if (p.ratings[key] !== before[key]) deltas[key] = p.ratings[key] - before[key];
  refreshSkills(p);
  state.prep!.camp.push({ pid: p.pid, tid: p.tid, gain: p.ratings.ovr - before.ovr, deltas });
}

function takeBack(state: LeagueState, pick: CampPick): void {
  const p = state.players.find((x) => x.pid === pick.pid);
  if (!p) return;
  for (const [key, delta] of Object.entries(pick.deltas) as [RatingKey, number][]) p.ratings[key] -= delta;
  p.ratings.ovr = calcOvr(p.ratings, p.role);
  refreshSkills(p);
}

/** Take back every camp's gains. Call before the offseason moves ratings. */
export function undoCamp(state: LeagueState): void {
  for (const pick of state.prep?.camp ?? []) takeBack(state, pick);
  delete state.prep;
}

/** Who would gain at camp: the lineup first, then whoever gains most. */
export function campCandidates(state: LeagueState, tid: number): Player[] {
  return state.players
    .filter((p) => p.tid === tid && campGain(p) > 0)
    .sort(
      (a, b) =>
        Number(b.rosterSlot < 5) - Number(a.rosterSlot < 5) || campGain(b) - campGain(a) || b.ratings.ovr - a.ratings.ovr
    );
}

export const campOf = (state: LeagueState, tid: number): CampPick[] => (state.prep?.camp ?? []).filter((c) => c.tid === tid);

/** Fill a club's empty camp places with the players the coach would send. Mutates. */
function coachesCamp(state: LeagueState, tid: number): void {
  const going = campOf(state, tid).map((c) => c.pid);
  const more = campCandidates(state, tid).filter((p) => !going.includes(p.pid) && p.rosterSlot < 5);
  for (const p of more.slice(0, CAMP_PLACES - going.length)) sendToCamp(state, p);
}

/** Send one of the user's players to camp, or bring them back. */
export function toggleCamp(state: LeagueState, pid: number): LeagueState {
  if (!windowOpen(state)) return state;
  const next = cloneState(state);
  const prep = next.prep!;
  const pick = prep.camp.find((c) => c.pid === pid);
  if (pick) {
    takeBack(next, pick);
    prep.camp = prep.camp.filter((c) => c !== pick);
    return next;
  }
  const p = next.players.find((x) => x.pid === pid && x.tid === next.userTid);
  if (!p || campOf(next, next.userTid).length >= CAMP_PLACES || campGain(p) <= 0) return state;
  sendToCamp(next, p);
  return next;
}

// Style

/** What each style would be worth to a club at Worlds, practice included. */
export function styleChoices(state: LeagueState, tid: number): { style: GamePlan; edge: number }[] {
  const team = state.teams.find((t) => t.tid === tid)!;
  return STYLES.map((style) => {
    const trial = { ...team, gamePlan: style };
    return { style, edge: teamEdge({ ...state, teams: state.teams.map((t) => (t.tid === tid ? trial : t)) }, tid).playoffs };
  });
}

export function setWorldsStyle(state: LeagueState, style: GamePlan): LeagueState {
  if (!windowOpen(state)) return state;
  const next = cloneState(state);
  const team = next.teams.find((t) => t.tid === next.userTid);
  if (team) team.gamePlan = style;
  return next;
}

function aiStyle(state: LeagueState, team: Team): void {
  const choices = styleChoices(state, team.tid).sort((a, b) => b.edge - a.edge);
  const now = choices.find((c) => c.style === styleOf(team))!;
  if (choices[0].edge < now.edge + AI_SWITCH_GAIN) return;
  team.style = choices[0].style;
  delete team.gamePlan;
}

/** Everything the coach would do: the camp and the best style. Signing stays the user's own call. */
export function coachesPicks(state: LeagueState): LeagueState {
  if (!windowOpen(state)) return state;
  const best = styleChoices(state, state.userTid).sort((a, b) => b.edge - a.edge)[0];
  const next = setWorldsStyle(state, best.style);
  coachesCamp(next, next.userTid);
  return next;
}

// Opening and closing

/** Next season's strong and weak styles arrive now, so Worlds is the first event played with them. */
function worldsPatch(state: LeagueState): void {
  const meta = state.meta;
  if (!meta || meta.season > state.season) return;
  const { strong, weak } = nextStyles(meta, state.prep!.styles);
  state.prep!.meta = { strong: meta.strong, weak: meta.weak };
  state.meta = { ...meta, strong, weak, previousStrong: meta.strong };
  state.events.push({
    id: `worlds-patch-${state.season}`,
    season: state.season,
    day: state.day,
    type: 'league',
    text: `Worlds patch: ${STYLE_NAMES[strong]} is now strong and ${STYLE_NAMES[weak]} is weak, at Worlds and all next season.`,
  });
}

/** Clubs sign from the lowest place up, so the champion picks last. */
const signingOrder = (state: LeagueState) => state.prep!.places.slice(0, QUALIFIER_PLACES).reverse();

/** Open the window: the patch lands, and clubs placed below the user sign. Mutates. */
export function openWindow(state: LeagueState): void {
  state.prep = { season: state.season, places: finishingOrder(state), signed: [], camp: [], styles: styleTable(state) };
  worldsPatch(state);
  const order = signingOrder(state);
  const mine = order.findIndex((tid) => isUsers(state, tid));
  for (const tid of mine < 0 ? order : order.slice(0, mine)) aiSign(state, tid);
  for (const tid of order) if (!isUsers(state, tid)) aiStyle(state, state.teams.find((t) => t.tid === tid)!);
}

/** Close it: clubs placed above the user sign, and every club's camp is held. Mutates. */
export function closeWindow(state: LeagueState): void {
  const order = signingOrder(state);
  const mine = order.findIndex((tid) => isUsers(state, tid));
  if (mine >= 0) for (const tid of order.slice(mine + 1)) aiSign(state, tid);
  for (const tid of order) coachesCamp(state, tid);
  state.prep!.closed = true;
}
