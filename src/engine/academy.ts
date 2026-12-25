import { LeagueState, Player, ROLES } from '../types';
import { cloneState } from './cloneState';
import { fitsCap, generatePlayer, NEW_ARRIVAL_SLOT, tidyRoster } from './league';
import { getTeamStarters } from './ratings';

/**
 * `tid` of a player outside the match rosters and free agency. With `academyTid` they are in that
 * team's academy; without it they are a prospect nobody has signed yet.
 */
export const ACADEMY_TID = -3;
export const ACADEMY_SIZE = 2;
/** Oldest a new prospect can be signed. */
export const PROSPECT_MAX_AGE = 16;
/** Oldest a roster player can be sent back down. */
export const SEND_DOWN_MAX_AGE = 19;
export const CALL_UP_AGE = 17;
const ACADEMY_LEAVE_AGE = 20;
const PROSPECTS_PER_YEAR = 12;

export const academySalary = (state: LeagueState) => Math.round(state.settings.minContract / 2);

export function getAcademy(state: LeagueState, tid: number): Player[] {
  return state.players
    .filter((p) => p.tid === ACADEMY_TID && p.academyTid === tid)
    .sort((a, b) => b.ratings.pot - a.ratings.pot);
}

export function getProspects(state: LeagueState): Player[] {
  return state.players
    .filter((p) => p.tid === ACADEMY_TID && p.academyTid === undefined)
    .sort((a, b) => b.ratings.pot - a.ratings.pot);
}

/** Replace last year's unsigned prospects with a new group of weak 14 to 16 year olds. */
export function refreshProspects(state: LeagueState, season: number): void {
  state.players = state.players.filter((p) => p.tid !== ACADEMY_TID || p.academyTid !== undefined);
  const usedIgns = new Set(state.players.map((p) => p.ign.toLowerCase()));
  const archetypes = ['exciting_newbie', 'mechanical_prodigy', 'late_bloomer', 'lane_bully', 'teamfight_carry'] as const;
  for (let i = 0; i < PROSPECTS_PER_YEAR; i++) {
    // Most never amount to much; a few have a real ceiling
    const roll = Math.random();
    const targetPot = Math.round(
      roll < 0.1 ? 75 + Math.random() * 13 : roll < 0.4 ? 63 + Math.random() * 11 : 45 + Math.random() * 17
    );
    const player = generatePlayer({
      pid: state.nextPid++,
      season,
      role: ROLES[i % 5],
      age: 14 + Math.floor(Math.random() * 3),
      targetOvr: 18 + Math.floor(Math.random() * 13),
      exactOvr: true,
      targetPot,
      archetype: archetypes[Math.floor(Math.random() * archetypes.length)],
      tid: ACADEMY_TID,
      rosterSlot: 5,
      champions: state.champions,
      settings: state.settings,
      usedIgns,
    });
    player.contract = { amount: academySalary(state), exp: season };
    state.players.push(player);
  }
  state.prospectSeason = season;
}

/** Why a player can't join a team's academy, or undefined if they can. */
export function academyProblem(state: LeagueState, tid: number, player: Player): string | undefined {
  const prospect = player.tid === ACADEMY_TID && player.academyTid === undefined;
  if (!prospect && player.tid !== tid) return 'Player is not available.';
  if (prospect && player.age > PROSPECT_MAX_AGE) {
    return `Only players ${PROSPECT_MAX_AGE} or younger can be signed to the academy.`;
  }
  if (!prospect && player.age > SEND_DOWN_MAX_AGE) {
    return `Only players ${SEND_DOWN_MAX_AGE} or younger can be sent down.`;
  }
  if (getAcademy(state, tid).length >= ACADEMY_SIZE) return 'The academy is full.';
  if (!prospect && state.players.filter((p) => p.tid === tid).length <= 5) {
    return 'The roster needs at least 5 players.';
  }
  if (prospect && !fitsCap(state, tid, academySalary(state))) return 'There isn’t the cash or cap room for their salary.';
  return undefined;
}

function place(state: LeagueState, tid: number, player: Player): void {
  if (academyProblem(state, tid, player)) return;
  const team = state.teams.find((t) => t.tid === tid)!;
  // A player sent down keeps the contract they had
  const fromRoster = player.tid === tid;
  if (!fromRoster) player.contract = { amount: academySalary(state), exp: state.season + 1 };
  player.tid = ACADEMY_TID;
  player.academyTid = tid;
  player.yearsWithTeam = 0;
  player.rosterSlot = NEW_ARRIVAL_SLOT;
  team.mentorPairs = team.mentorPairs.filter((m) => m.mentorPid !== player.pid && m.menteePid !== player.pid);
  team.focusPids = team.focusPids?.filter((pid) => pid !== player.pid);
  if (fromRoster) tidyRoster(state, tid);
}

/** A called up player earns at least the league minimum. */
const calledUpSalary = (state: LeagueState, player: Player) =>
  Math.max(player.contract.amount, state.settings.minContract);

/** Why a player can't be called up, or undefined if they can. */
export function callUpProblem(state: LeagueState, player: Player): string | undefined {
  if (player.age < CALL_UP_AGE) return `Too young to play matches until ${CALL_UP_AGE}.`;
  const raise = calledUpSalary(state, player) - player.contract.amount;
  return fitsCap(state, player.academyTid!, raise) ? undefined : 'There isn’t the cash or cap room for their salary.';
}

function promote(state: LeagueState, player: Player): void {
  if (callUpProblem(state, player)) return;
  const tid = player.academyTid!;
  player.contract = { amount: calledUpSalary(state, player), exp: Math.max(player.contract.exp, state.season) };
  player.tid = tid;
  player.academyTid = undefined;
  player.rosterSlot = NEW_ARRIVAL_SLOT;
  tidyRoster(state, tid);
}

/** Out of the academy: back among the prospects if still young enough, otherwise a free agent. */
function cut(player: Player): void {
  player.tid = player.age <= PROSPECT_MAX_AGE ? ACADEMY_TID : -1;
  player.academyTid = undefined;
  player.rosterSlot = 5;
}

export function joinAcademy(state: LeagueState, tid: number, pid: number): LeagueState {
  const next = cloneState(state);
  const player = next.players.find((p) => p.pid === pid);
  if (player) place(next, tid, player);
  return next;
}

export function callUp(state: LeagueState, pid: number): LeagueState {
  const next = cloneState(state);
  const player = next.players.find((p) => p.pid === pid && p.tid === ACADEMY_TID && p.academyTid !== undefined);
  if (player) promote(next, player);
  return next;
}

export function releaseFromAcademy(state: LeagueState, pid: number): LeagueState {
  const next = cloneState(state);
  const player = next.players.find((p) => p.pid === pid && p.tid === ACADEMY_TID && p.academyTid !== undefined);
  if (player) cut(player);
  return next;
}

const isAi = (state: LeagueState, tid: number) =>
  tid !== state.userTid || state.settings.spectatorMode;

/** Players too old for an academy, or beyond the spots it has, leave it. */
export function graduateAcademies(state: LeagueState): void {
  for (const team of state.teams) {
    getAcademy(state, team.tid).forEach((player, i) => {
      if (player.age >= ACADEMY_LEAVE_AGE || i >= ACADEMY_SIZE) cut(player);
      // Academy deals roll over until the player is too old for them
      else if (player.contract.exp < state.season) player.contract.exp = state.season;
    });
  }
}

/** AI teams send weak bench youngsters down and sign a promising prospect. */
export function stockAiAcademies(state: LeagueState): void {
  for (const team of state.teams) {
    if (!isAi(state, team.tid)) continue;
    const starting = new Set(getTeamStarters(state.players, team.tid).map((p) => p.pid));
    for (const p of state.players.filter((x) => x.tid === team.tid && !starting.has(x.pid))) {
      if (p.ratings.ovr < 40) place(state, team.tid, p);
    }
    // One a season leaves some prospects for everyone else
    const prospect = getProspects(state).find((p) => p.ratings.pot >= 60);
    if (prospect) place(state, team.tid, prospect);
  }
}

/** AI teams call up anyone who is now better than their starter. */
export function aiCallUps(state: LeagueState): void {
  for (const team of state.teams) {
    if (!isAi(state, team.tid)) continue;
    for (const p of getAcademy(state, team.tid)) {
      const starter = getTeamStarters(state.players, team.tid)[ROLES.indexOf(p.role)];
      if (!starter || p.ratings.ovr >= starter.ratings.ovr + 2) promote(state, p);
    }
  }
}
