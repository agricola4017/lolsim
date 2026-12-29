import { TEAM_PRESETS } from '../data/names';
import { LeagueState, Player, ROLES, Team } from '../types';
import { refreshAllTeamStrategies } from './aiStrategy';
import { cloneState } from './cloneState';
import {
  autoSortTeamRosterInPlace,
  createTeamFromPreset,
  ensureTeamStarters,
  generateRegularSeasonSchedule,
  repairRosterSlots,
  keepsOpenSlots,
} from './league';
import { importCap } from './imports';
import { refreshFranchiseQuests } from './quests';
import { calcPlayerValue } from './ratings';

/** Players each existing club keeps safe from the expansion draft. */
export const PROTECTED_PLAYERS = 5;

/** Clubs a league from before the 16-team format doesn't have yet. */
export function getMissingClubs(state: LeagueState): typeof TEAM_PRESETS {
  const room = TEAM_PRESETS.length - state.teams.length;
  if (room <= 0) return [];
  const names = new Set(state.teams.flatMap((t) => [t.name, t.abbrev]));
  // The first presets are the original clubs, which may have been renamed since
  return TEAM_PRESETS.slice(-room).filter((p) => !names.has(p.name) && !names.has(p.abbrev));
}

/** New clubs can only join between seasons, once contracts are settled. */
export function canAddClubs(state: LeagueState): boolean {
  return (
    (state.phase === 'FREE_AGENCY' || state.phase === 'PRESEASON') &&
    getMissingClubs(state).length > 0
  );
}

/** The season an offseason leads into, so free agency and the preseason after it count as one. */
function comingSeason(state: LeagueState): number {
  return state.phase === 'PRESEASON' ? state.season : state.season + 1;
}

export function shouldOfferClubs(state: LeagueState): boolean {
  return canAddClubs(state) && state.expansionDeclinedSeason !== comingSeason(state);
}

/** Hide the offer until the next offseason. */
export function declineClubs(state: LeagueState): LeagueState {
  return { ...state, expansionDeclinedSeason: comingSeason(state) };
}

/** The players a club would keep if nobody chose for it: its most valuable ones. */
export function defaultProtected(state: LeagueState, tid: number): number[] {
  return state.players
    .filter((p) => p.tid === tid)
    .sort((a, b) => calcPlayerValue(b) - calcPlayerValue(a))
    .slice(0, PROTECTED_PLAYERS)
    .map((p) => p.pid);
}

/**
 * Add the missing clubs. They take turns picking players other clubs left unprotected, at most one
 * from each club, and then fill any empty roles from free agency.
 */
export function addMissingClubs(state: LeagueState, userProtected?: number[]): LeagueState {
  if (!canAddClubs(state)) return state;
  const next = cloneState(state);
  const oldTeams = [...next.teams];

  const safe = new Set<number>();
  for (const t of oldTeams) {
    const chosen =
      t.tid === next.userTid && userProtected
        ? userProtected.slice(0, PROTECTED_PLAYERS)
        : defaultProtected(next, t.tid);
    chosen.forEach((pid) => safe.add(pid));
  }

  let nextTid = Math.max(...next.teams.map((t) => t.tid)) + 1;
  const newTeams: Team[] = getMissingClubs(next).map((preset) =>
    createTeamFromPreset(preset, nextTid++)
  );
  next.teams.push(...newTeams);

  const pickedFrom = new Set<number>();
  const rosterOf = (tid: number) => next.players.filter((p) => p.tid === tid);
  for (let turn = 0; pickedFrom.size < oldTeams.length; turn++) {
    const club = newTeams[turn % newTeams.length];
    const filled = new Set(rosterOf(club.tid).map((p) => p.role));
    const score = (p: Player) => calcPlayerValue(p) + (filled.has(p.role) ? 0 : 12);
    const pick = next.players
      .filter(
        (p) =>
          p.tid >= 0 &&
          p.tid < newTeams[0].tid &&
          !safe.has(p.pid) &&
          !p.locked &&
          !pickedFrom.has(p.tid) &&
          rosterOf(p.tid).length > ROLES.length
      )
      .sort((a, b) => score(b) - score(a))[0];
    if (!pick) break;

    const from = oldTeams.find((t) => t.tid === pick.tid)!;
    pickedFrom.add(from.tid);
    pick.tid = club.tid;
    pick.rosterSlot = ROLES.length + rosterOf(club.tid).length;
    pick.yearsWithTeam = 0;
    pick.yearsStarted = 0;
    pick.storyline.push({
      id: `expansion-${next.season}-${pick.pid}`,
      season: next.season,
      day: next.day,
      type: 'trade',
      text: `Picked by ${club.name} from ${from.name} in the expansion draft.`,
      pids: [pick.pid],
      tids: [club.tid, from.tid],
    });
  }

  for (const t of oldTeams) {
    const onTeam = new Set(rosterOf(t.tid).map((p) => p.pid));
    t.mentorPairs = t.mentorPairs.filter((m) => onTeam.has(m.mentorPid) && onTeam.has(m.menteePid));
    if (t.tid === next.userTid) repairRosterSlots(next.players, t.tid, { team: t, importLimit: importCap(next) }, keepsOpenSlots(next));
    else autoSortTeamRosterInPlace(next.players, t.tid, { team: t, importLimit: importCap(next) });
  }
  for (const t of newTeams) {
    ensureTeamStarters(next, t.tid);
    autoSortTeamRosterInPlace(next.players, t.tid, { team: t, importLimit: importCap(next) });
  }

  const joined =
    newTeams.length <= 2
      ? newTeams.map((t) => t.name).join(' and ')
      : `${newTeams.slice(0, -1).map((t) => t.name).join(', ')}, and ${newTeams[newTeams.length - 1].name}`;
  next.events.push({
    id: `expansion-${next.season}`,
    season: next.season,
    day: next.day,
    type: 'league',
    text: `The league grows to ${next.teams.length} teams: ${joined} join.`,
    tids: newTeams.map((t) => t.tid),
  });
  refreshAllTeamStrategies(next);

  // In free agency the next schedule doesn't exist yet; in preseason it has to be rebuilt
  if (next.phase === 'PRESEASON') {
    next.schedule = generateRegularSeasonSchedule(next.teams, next.season);
    refreshFranchiseQuests(next);
  }
  return next;
}
