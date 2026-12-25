import { LeagueState, Player, ROLES } from '../types';
import { cloneState } from './cloneState';
import { fitsCap, NEW_ARRIVAL_SLOT, tidyRoster } from './league';
import { getTeamStarters } from './ratings';

/** `tid` of a player in an academy: not on a match roster, and not a free agent. */
export const ACADEMY_TID = -3;
export const ACADEMY_SIZE = 5;
/** Oldest a player can be to join, and the age at which they have to leave. */
export const ACADEMY_JOIN_AGE = 20;
const ACADEMY_LEAVE_AGE = 23;

export function getAcademy(state: LeagueState, tid: number): Player[] {
  return state.players
    .filter((p) => p.tid === ACADEMY_TID && p.academyTid === tid)
    .sort((a, b) => b.ratings.pot - a.ratings.pot);
}

/** Why a player can't join a team's academy, or undefined if they can. */
export function academyProblem(state: LeagueState, tid: number, player: Player): string | undefined {
  if (player.age > ACADEMY_JOIN_AGE) return `Academy players must be ${ACADEMY_JOIN_AGE} or younger.`;
  if (player.tid !== tid && player.tid !== -1) return 'Player is not available.';
  if (getAcademy(state, tid).length >= ACADEMY_SIZE) return 'The academy is full.';
  if (player.tid === tid && state.players.filter((p) => p.tid === tid).length <= 5) {
    return 'The roster needs at least 5 players.';
  }
  return undefined;
}

function place(state: LeagueState, tid: number, player: Player): void {
  if (academyProblem(state, tid, player)) return;
  const team = state.teams.find((t) => t.tid === tid)!;
  const fromRoster = player.tid === tid;
  if (!fromRoster) {
    player.contract = { amount: state.settings.minContract, exp: state.season + 1 };
  }
  player.tid = ACADEMY_TID;
  player.academyTid = tid;
  player.yearsWithTeam = 0;
  player.rosterSlot = NEW_ARRIVAL_SLOT;
  team.mentorPairs = team.mentorPairs.filter((m) => m.mentorPid !== player.pid && m.menteePid !== player.pid);
  team.focusPids = team.focusPids?.filter((pid) => pid !== player.pid);
  if (fromRoster) tidyRoster(state, tid);
}

/** Why a player can't be called up, or undefined if they can. */
export function callUpProblem(state: LeagueState, player: Player): string | undefined {
  return fitsCap(state, player.academyTid!, player.contract.amount)
    ? undefined
    : 'Their salary would break the hard cap.';
}

function promote(state: LeagueState, player: Player): void {
  if (callUpProblem(state, player)) return;
  const tid = player.academyTid!;
  player.tid = tid;
  player.academyTid = undefined;
  player.rosterSlot = NEW_ARRIVAL_SLOT;
  tidyRoster(state, tid);
}

export function joinAcademy(state: LeagueState, tid: number, pid: number): LeagueState {
  const next = cloneState(state);
  const player = next.players.find((p) => p.pid === pid);
  if (player) place(next, tid, player);
  return next;
}

export function callUp(state: LeagueState, pid: number): LeagueState {
  const next = cloneState(state);
  const player = next.players.find((p) => p.pid === pid && p.tid === ACADEMY_TID);
  if (player) promote(next, player);
  return next;
}

const isAi = (state: LeagueState, tid: number) =>
  tid !== state.userTid || state.settings.spectatorMode;

/** Players too old for an academy become free agents. */
export function graduateAcademies(state: LeagueState): void {
  for (const player of state.players) {
    if (player.tid !== ACADEMY_TID) continue;
    if (player.age < ACADEMY_LEAVE_AGE) {
      // Academy deals roll over until the player is too old for them
      if (player.contract.exp < state.season) player.contract.exp = state.season;
      continue;
    }
    player.tid = -1;
    player.academyTid = undefined;
    player.rosterSlot = 5;
  }
}

/** AI teams send spare youngsters down and sign the best free prospects. */
export function stockAiAcademies(state: LeagueState): void {
  for (const team of state.teams) {
    if (!isAi(state, team.tid)) continue;
    const starting = new Set(getTeamStarters(state.players, team.tid).map((p) => p.pid));
    for (const p of state.players.filter((x) => x.tid === team.tid && !starting.has(x.pid))) {
      place(state, team.tid, p);
    }
    const prospects = state.players
      .filter((p) => p.tid === -1 && p.age <= ACADEMY_JOIN_AGE && p.ratings.pot >= 55)
      .sort((a, b) => b.ratings.pot - a.ratings.pot);
    // Two signings a season leaves some prospects for everyone else
    for (const p of prospects.slice(0, 2)) place(state, team.tid, p);
  }
}

/** Midseason, AI teams call up anyone who is now better than their starter. */
export function aiCallUps(state: LeagueState): void {
  for (const team of state.teams) {
    if (!isAi(state, team.tid)) continue;
    for (const p of getAcademy(state, team.tid)) {
      const starter = getTeamStarters(state.players, team.tid)[ROLES.indexOf(p.role)];
      if (!starter || p.ratings.ovr >= starter.ratings.ovr + 2) promote(state, p);
    }
  }
}
