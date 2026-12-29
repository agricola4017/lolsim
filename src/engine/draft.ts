import { splitWorld } from './otherWorldSplit';
import { DraftPick, LeagueState, Player, ROLES, Team } from '../types';
import { calcStrategyAdjustedValue } from './aiStrategy';
import { cloneState } from './cloneState';
import { firstContractSeason, fitsCap, tidyRoster } from './league';
import { academyProblem, draftKid, getProspects, readKid } from './academy';
import { getTeamStarters } from './ratings';
import { remember } from './memories';

export const DRAFT_ROUNDS = 2;
/** AI teams pass rather than carry more players than this. */
const DRAFT_ROSTER_LIMIT = 9;
/** Rookies this promising get offers from several teams. */
export const CONTESTED_POT = 60;

/** The second round is for 15 and 16 year olds, who go to the academy. */
export const isYouthRound = (pick: DraftPick | undefined) => pick?.round === 2;

export const rookieSalary = (state: LeagueState) => state.settings.minContract * 2;

const isUsers = (state: LeagueState, tid: number) =>
  tid === state.userTid && !state.settings.spectatorMode;

/** Teams that missed the playoffs draw for the first picks; the rest pick by how far they went. */
function draftOrder(state: LeagueState): number[] {
  const lastSeason = (t: Team) => t.history.find((h) => h.season === state.season);
  const worstFirst = [...state.teams].sort((a, b) => {
    const x = lastSeason(a);
    const y = lastSeason(b);
    return (x?.wins ?? 0) - (y?.wins ?? 0);
  });
  const missed = worstFirst.filter((t) => (lastSeason(t)?.playoffResult ?? '').startsWith('Missed'));
  const rest = worstFirst.filter((t) => !missed.includes(t));
  const depth: Record<string, number> = { Champion: 4, Finals: 3, Semifinals: 2 };
  rest.sort((a, b) => (depth[lastSeason(a)?.playoffResult ?? ''] ?? 1) - (depth[lastSeason(b)?.playoffResult ?? ''] ?? 1));

  // Weighted draw: the worst record has the most tickets, but nothing is certain
  const drum = missed.map((t, i) => ({ tid: t.tid, tickets: missed.length - i }));
  const drawn: number[] = [];
  while (drum.length > 0) {
    let roll = Math.random() * drum.reduce((sum, e) => sum + e.tickets, 0);
    const i = drum.findIndex((e) => (roll -= e.tickets) <= 0);
    drawn.push(drum.splice(Math.max(0, i), 1)[0].tid);
  }
  return [...drawn, ...rest.map((t) => t.tid)];
}

/** Chance a drafted rookie refuses to sign: stars in waiting don't like to sit on a bench. */
export function holdoutChance(state: LeagueState, tid: number, player: Player): number {
  const starter = getTeamStarters(state.players, tid)[ROLES.indexOf(player.role)];
  const blocked = starter !== undefined && starter.ratings.ovr >= player.ratings.ovr + 10;
  if (player.ratings.pot >= 70) return blocked ? 0.4 : 0.08;
  return blocked ? 0.12 : 0.02;
}

function joinTeam(state: LeagueState, player: Player, tid: number, amount: number, how: string): void {
  const team = state.teams.find((t) => t.tid === tid)!;
  player.tid = tid;
  // A raw draftee joins the bench, so they never take an open slot on their own
  player.rosterSlot = 5;
  player.yearsWithTeam = 0;
  player.yearsStarted = 0;
  player.contract = { amount, exp: firstContractSeason(state) + 1 };
  const event = {
    id: `draft-${state.season}-${player.pid}`,
    season: state.season,
    day: state.day,
    type: 'signing' as const,
    text: `${team.name} ${how} ${player.ign} (${player.role}, age ${player.age}).`,
    pids: [player.pid],
    tids: [tid],
  };
  player.storyline.push(event);
  state.events.push(event);
  if (tid === state.userTid) {
    remember(state, player, {
      id: `first-${state.season}-${player.pid}`,
      good: true,
      weight: 1,
      text: `You gave me my first contract (${state.season}).`,
    });
  }
  tidyRoster(state, tid);
}

function makePick(state: LeagueState, pick: DraftPick, player: Player): void {
  pick.pid = player.pid;
  if (Math.random() < holdoutChance(state, pick.tid, player)) {
    pick.heldOut = true;
    const team = state.teams.find((t) => t.tid === pick.tid)!;
    state.events.push({
      id: `holdout-${state.season}-${player.pid}`,
      season: state.season,
      day: state.day,
      type: 'signing',
      text: `${player.ign} turned down ${team.name} and will take other offers.`,
      pids: [player.pid],
      tids: [pick.tid],
    });
    return;
  }
  joinTeam(state, player, pick.tid, rookieSalary(state), 'drafted');
}

/** Rookies of this class that nobody has picked yet. */
export function availableRookies(state: LeagueState): Player[] {
  const draft = state.draft;
  if (!draft) return [];
  const taken = new Set(draft.picks.map((p) => p.pid));
  const pool = new Set(draft.pool);
  return state.players.filter((p) => pool.has(p.pid) && p.tid === -1 && !taken.has(p.pid));
}

function takeKid(state: LeagueState, pick: DraftPick, kid: Player): void {
  pick.pid = kid.pid;
  draftKid(state, pick.tid, kid);
}

function aiChoice(state: LeagueState, tid: number): Player | undefined {
  if (state.players.filter((p) => p.tid === tid).length >= DRAFT_ROSTER_LIMIT) return undefined;
  if (!fitsCap(state, tid, rookieSalary(state))) return undefined;
  const strategy = state.teams.find((t) => t.tid === tid)!.strategy ?? 'balanced';
  const starters = getTeamStarters(state.players, tid);
  const score = (p: Player) => {
    const starter = starters[ROLES.indexOf(p.role)];
    const need = Math.max(0, 50 - (starter?.ratings.ovr ?? 30)) * 0.5;
    return calcStrategyAdjustedValue(p, strategy) + p.ratings.pot * 0.4 + need;
  };
  return availableRookies(state).sort((a, b) => score(b) - score(a))[0];
}

export function isDraftOpen(state: LeagueState): boolean {
  return Boolean(state.draft && state.draft.next < state.draft.picks.length);
}

/** The pick waiting on the user, if it is their turn. */
export function userPick(state: LeagueState): DraftPick | undefined {
  const pick = state.draft?.picks[state.draft.next];
  return pick && isUsers(state, pick.tid) ? pick : undefined;
}

/** Let the other teams pick until it is the user's turn. With `all`, the user's picks are made too. */
export function runDraft(state: LeagueState, all = false): void {
  const draft = state.draft;
  if (!draft) return;
  while (draft.next < draft.picks.length) {
    const pick = draft.picks[draft.next];
    if (!all && isUsers(state, pick.tid)) return;
    if (isYouthRound(pick)) {
      const [kid] = getProspects(state)
        .filter((p) => !academyProblem(state, pick.tid, p))
        .sort((a, b) => readKid(state, pick.tid, b) - readKid(state, pick.tid, a));
      if (kid) takeKid(state, pick, kid);
      draft.next++;
      continue;
    }
    const choice = aiChoice(state, pick.tid);
    if (choice) makePick(state, pick, choice);
    draft.next++;
  }
}

export function startDraft(state: LeagueState, rookiePids: number[]): void {
  const order = draftOrder(state);
  if (state.draft) state.draftLog = [...(state.draftLog ?? []).filter((d) => d.season !== state.draft!.season), state.draft];
  state.draft = {
    season: state.season,
    pool: rookiePids,
    picks: Array.from({ length: DRAFT_ROUNDS }, (_, r) =>
      order.map((tid) => ({ tid, round: r + 1 }))
    ).flat(),
    next: 0,
  };
  runDraft(state);
}

/** The user's turn: take a player, or pass with no player. */
export function draftPlayer(state: LeagueState, pid?: number): LeagueState {
  if (!userPick(state)) return state;
  const next = cloneState(state);
  const draft = next.draft!;
  const pick = draft.picks[draft.next];
  if (pid !== undefined && isYouthRound(pick)) {
    const kid = getProspects(next).find((p) => p.pid === pid);
    if (!kid || academyProblem(next, pick.tid, kid)) return state;
    takeKid(next, pick, kid);
  } else if (pid !== undefined) {
    if (!fitsCap(next, pick.tid, rookieSalary(next))) return state;
    const player = availableRookies(next).find((p) => p.pid === pid);
    if (!player) return state;
    makePick(next, pick, player);
  }
  const at = draft.next++;
  runDraft(next);
  // The rookie the next club took is the one you could have had
  const passed = draft.picks[at + 1];
  if (pick.pid !== undefined && !pick.heldOut && !isYouthRound(pick) && passed?.pid !== undefined && !isYouthRound(passed)) {
    splitWorld(state, next, { kind: 'draft', out: [passed.pid], in: [pick.pid] });
  }
  return next;
}

/**
 * Other teams bid for a promising rookie the user is trying to sign, and the player chooses.
 * Returns the team that beat the user's offer, after signing the player there.
 */
export function contestRookie(state: LeagueState, player: Player, userAmount: number): { team: Team; amount: number } | undefined {
  if (player.ratings.pot < CONTESTED_POT) return undefined;
  const role = ROLES.indexOf(player.role);
  const appeal = (tid: number, amount: number) => {
    const starter = getTeamStarters(state.players, tid)[role];
    const playingTime = !starter || starter.ratings.ovr < player.ratings.ovr + 5 ? 1.2 : 1;
    return amount * playingTime * (0.85 + Math.random() * 0.3);
  };
  const base = rookieSalary(state);
  const bids = state.teams
    .filter((t) => t.tid !== state.userTid)
    .filter((t) => state.players.filter((p) => p.tid === t.tid).length < 8)
    .filter((t) => fitsCap(state, t.tid, base * 1.6))
    .sort(() => Math.random() - 0.5)
    .slice(0, player.ratings.pot >= 70 ? 3 : 2)
    .map((team) => ({ team, amount: Math.round((base * (0.8 + Math.random() * 0.8)) / 5) * 5 }));
  const mine = appeal(state.userTid, userAmount);
  const best = bids
    .map((bid) => ({ ...bid, appeal: appeal(bid.team.tid, bid.amount) }))
    .sort((a, b) => b.appeal - a.appeal)[0];
  if (!best || best.appeal <= mine) return undefined;
  joinTeam(state, player, best.team.tid, best.amount, 'won the bidding for');
  return { team: best.team, amount: best.amount };
}
