import { LeagueState, Player, Role, ROLES, RosterPicks, RosterSeason, WhatIfRoster } from '../types';
import { cloneState } from './cloneState';
import { importCap, isResident, UNLIMITED_IMPORTS } from './imports';
import { autoSortTeamRosterInPlace } from './league';
import { lifeLine, playOtherYear, slim, writeYear } from './otherWorld';
import { MAX_ROSTERS } from './rosterLock';

/** Seasons of results each roster keeps. */
const KEPT = 10;

/* ---------- Choosing ---------- */

/** Who can be picked for a role: anyone playing it for a club or waiting for one. */
export const canPick = (p: Player, role: Role): boolean => p.role === role && (p.tid >= 0 || p.tid === -1);

export interface RosterSlotPlan {
  role: Role;
  /** The user's own starter today. */
  own?: Player;
  /** Who plays this role there. */
  player?: Player;
  /** The club a borrowed player leaves, which gets the user's player in this role. */
  from?: number;
  /** Why a pick is not being used. */
  blocked?: 'gone' | 'import';
}

/** What a set of picks would do to the league as it stands, without changing it. */
export function planRoster(state: LeagueState, picks: RosterPicks): RosterSlotPlan[] {
  const team = state.teams.find((t) => t.tid === state.userTid)!;
  const own = ROLES.map((_, slot) => state.players.find((p) => p.tid === state.userTid && p.rosterSlot === slot));
  const plan: RosterSlotPlan[] = ROLES.map((role, slot) => ({ role, own: own[slot], player: own[slot] }));
  const cap = importCap(state);
  const imports = (players: (Player | undefined)[]) =>
    players.filter((p) => {
      if (!p) return false;
      // Someone brought in has no years at the club yet
      const there = p.tid === team.tid ? p : { ...p, tid: team.tid, yearsWithTeam: 0 };
      return !isResident(there, team);
    }).length;

  const wanted = ROLES.flatMap((role, slot) => {
    const pid = picks[role];
    if (pid === undefined) return [];
    const p = state.players.find((x) => x.pid === pid);
    if (!p || !canPick(p, role)) {
      plan[slot].blocked = 'gone';
      return [];
    }
    return [{ slot, p }];
  });
  // Locals first, so an import can take a place that one of them frees up
  wanted.sort((a, b) => imports([a.p]) - imports([b.p]) || a.slot - b.slot);

  for (const { slot, p } of wanted) {
    const five = plan.map((s) => s.player);
    if (five[slot]?.pid === p.pid) continue;
    const next = [...five];
    const elsewhere = next.findIndex((x) => x?.pid === p.pid);
    if (elsewhere >= 0) next[elsewhere] = next[slot];
    next[slot] = p;
    if (cap < UNLIMITED_IMPORTS && imports(next) > cap && imports(next) > imports(five)) {
      plan[slot].blocked = 'import';
      continue;
    }
    next.forEach((x, i) => (plan[i].player = x));
  }
  for (const s of plan) if (s.player && s.player.tid >= 0 && s.player.tid !== state.userTid) s.from = s.player.tid;
  return plan;
}

function move(p: Player, tid: number, slot: number): void {
  p.tid = tid;
  p.rosterSlot = slot;
  p.yearsWithTeam = 0;
  p.yearsStarted = 0;
  p.tradeRequested = false;
  delete p.refusesTid;
  delete p.cornerstone;
}

/** Make the picks in a copy of the league. A borrowed player's club gets the user's player for that role. Mutates. */
export function applyRoster(state: LeagueState, picks: RosterPicks): void {
  const plan = planRoster(state, picks);
  const at = (slot: number) => state.players.find((p) => p.tid === state.userTid && p.rosterSlot === slot);
  plan.forEach(({ player }, slot) => {
    const mine = at(slot);
    if (!player || mine?.pid === player.pid) return;
    if (player.tid === state.userTid) {
      if (mine) mine.rosterSlot = player.rosterSlot;
      player.rosterSlot = slot;
      return;
    }
    const club = player.tid;
    const place = player.rosterSlot;
    if (mine && club >= 0) move(mine, club, place);
    else if (mine) {
      const last = Math.max(4, ...state.players.filter((p) => p.tid === state.userTid).map((p) => p.rosterSlot));
      mine.rosterSlot = last + 1;
    }
    move(player, state.userTid, slot);
    // A club that lost a substitute, or had nobody to take in return, sorts its five again
    if (club >= 0 && (!mine || place >= 5)) autoSortTeamRosterInPlace(state.players, club);
  });
}

const changeRoster = (state: LeagueState, id: number, change: (r: WhatIfRoster) => WhatIfRoster): LeagueState => {
  if (id < 1 || id > MAX_ROSTERS) return state;
  const all = state.whatIfRosters ?? [];
  const roster = all.find((r) => r.id === id) ?? { id, picks: {}, seasons: [] };
  return { ...state, whatIfRosters: [...all.filter((r) => r.id !== id), change(roster)].sort((a, b) => a.id - b.id) };
};

/** Pick someone for a role, or pass undefined to use the user's own starter. */
export const setRosterPick = (state: LeagueState, id: number, role: Role, pid: number | undefined): LeagueState =>
  changeRoster(state, id, (r) => {
    const picks = { ...r.picks };
    if (pid === undefined) delete picks[role];
    else picks[role] = pid;
    return { ...r, picks };
  });

export const clearRoster = (state: LeagueState, id: number): LeagueState => changeRoster(state, id, (r) => ({ ...r, picks: {} }));

/* ---------- Playing ---------- */

/** Play one season of a picked roster, from the league as that season started. */
export function playRosterSeason(start: LeagueState, locked: NonNullable<WhatIfRoster['locked']>): RosterSeason {
  const copy = slim(cloneState(start));
  copy.userTid = locked.tid;
  applyRoster(copy, locked.picks);
  const five = ROLES.map((_, slot) => copy.players.find((p) => p.tid === locked.tid && p.rosterSlot === slot));
  const was = new Map(start.players.map((p) => [p.pid, p.tid]));
  const world = {
    id: locked.key,
    kind: 'trade' as const,
    season: locked.season,
    first: locked.season,
    tid: locked.tid,
    out: [],
    in: [],
    nextPid: start.nextPid,
    label: '',
    did: '',
    years: [],
  };
  const { state: end } = playOtherYear(copy, world, locked.season);
  const year = writeYear(end, world, locked.season);
  const lineup = five.flatMap((p, slot) => {
    if (!p) return [];
    const after = end.players.find((x) => x.pid === p.pid) ?? p;
    const line = lifeLine(after, locked.season);
    const from = was.get(p.pid);
    return [
      {
        pid: p.pid,
        ign: p.ign,
        role: ROLES[slot],
        from: from !== undefined && from >= 0 && from !== locked.tid ? from : undefined,
        ovr: line.ovr,
        gp: line.gp,
        kda: line.kda,
      },
    ];
  });
  const { squad: _squad, lives: _lives, ...result } = year;
  return { ...result, tid: locked.tid, lineup };
}

/** Rosters whose locked season still has to be played. */
export const pendingRosters = (state: LeagueState): WhatIfRoster[] =>
  (state.whatIfRosters ?? []).filter((r) => r.locked && !r.seasons.some((s) => s.season === r.locked!.season));

export const addRosterSeason = (state: LeagueState, id: number, key: string, season: RosterSeason): LeagueState => {
  const roster = state.whatIfRosters?.find((r) => r.id === id);
  if (roster?.locked?.key !== key || roster.seasons.some((s) => s.season === season.season)) return state;
  return changeRoster(state, id, (r) => ({ ...r, seasons: [...r.seasons, season].slice(-KEPT) }));
};

/** The saved copy is gone, for example after the league was moved to another device. */
export const dropRosterLocks = (state: LeagueState, key: string): LeagueState => ({
  ...state,
  whatIfRosters: state.whatIfRosters?.map((r) => (r.locked?.key === key ? { ...r, locked: undefined } : r)),
});
