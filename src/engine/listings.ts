import { LeagueState, Player, ROLES, Team, TimelineEvent } from '../types';
import { hasBudget, spendable } from './budget';
import { buyoutFee } from './buyouts';
import { cloneState } from './cloneState';
import { isCornerstone } from './decisions';
import { isDraftOpen } from './draft';
import { applyImportRamp, canAiSignImport } from './imports';
import { NEW_ARRIVAL_SLOT, tidyRoster } from './league';
import { rivalsAnswer } from './rivalClubs';
import { chargePremium } from './storyline';
import { rosterLock } from './worldsPrep';

/**
 * Buyout listings: during free agency a domestic club can put a contracted player up for buyout. The
 * buyer pays the usual buyout fee and takes over the contract as it stands.
 */

/** Listings the AI clubs put up between them in one offseason. */
const MAX_AI_LISTINGS = 8;
/** Listed players AI clubs buy between them when free agency closes. */
const MAX_AI_PURCHASES = 2;
const AI_RESERVE = 200;
/** A club needs this much of an upgrade before it pays a fee. */
const AI_UPGRADE = 3;

const userManaged = (state: LeagueState, tid: number) => tid === state.userTid && !state.settings.spectatorMode;

const payrollOf = (state: LeagueState, tid: number) =>
  state.players.filter((p) => p.tid === tid).reduce((sum, p) => sum + p.contract.amount, 0);

export function isListed(state: LeagueState, p: Player): boolean {
  return state.phase === 'FREE_AGENCY' && p.tid >= 0 && p.listedSeason === state.season;
}

/** Players other clubs have up for buyout. */
export function domesticListings(state: LeagueState): Player[] {
  return state.players.filter((p) => isListed(state, p) && !userManaged(state, p.tid));
}

export const listFee = (state: LeagueState, p: Player): number => buyoutFee(state, p);

/** Why a club would put this player up, or undefined if it wouldn't. */
function listingReason(state: LeagueState, team: Team, p: Player, roster: Player[]): string | undefined {
  if (p.contract.exp <= state.season || p.locked || isCornerstone(state, p)) return undefined;
  // Rookies who only just arrived are not for sale
  if (p.stats.length === 0) return undefined;
  if (p.tradeRequested || (p.happiness ?? 65) < 45) return 'wants out';
  if (p.rosterSlot >= 5 && p.ratings.ovr >= 50) return 'stuck on the bench';
  if (team.strategy === 'rebuild_5y' && p.age >= 25) {
    const veteran = roster
      .filter((x) => x.age >= 25)
      .sort((a, b) => b.contract.amount - a.contract.amount)[0];
    if (veteran?.pid === p.pid) return 'rebuilding';
  }
  if (hasBudget(state) && spendable(state, team.tid) < 0) {
    const dearest = [...roster].sort((a, b) => b.contract.amount - a.contract.amount)[0];
    if (dearest?.pid === p.pid) return 'needs the money';
  }
  return undefined;
}

/** At the start of free agency, each AI club puts up at most one player. Mutates the state. */
export function openListings(state: LeagueState): void {
  clearListings(state);
  const offers: Player[] = [];
  for (const team of state.teams) {
    if (userManaged(state, team.tid)) continue;
    const roster = state.players.filter((p) => p.tid === team.tid);
    const pick = roster
      .filter((p) => listingReason(state, team, p, roster))
      .sort((a, b) => b.ratings.ovr - a.ratings.ovr)[0];
    if (pick) offers.push(pick);
  }
  offers.sort((a, b) => b.ratings.ovr - a.ratings.ovr);
  for (const p of offers.slice(0, MAX_AI_LISTINGS)) p.listedSeason = state.season;
}

export function clearListings(state: LeagueState): void {
  for (const p of state.players) delete p.listedSeason;
}

/** Why this club can't buy a listed player now, or undefined if it can. */
export function listedProblem(state: LeagueState, tid: number, pid: number): string | undefined {
  const buyer = state.teams.find((t) => t.tid === tid);
  const player = state.players.find((p) => p.pid === pid);
  if (state.phase !== 'FREE_AGENCY') return 'Listed players can only be bought during free agency.';
  if (!buyer || !player || !isListed(state, player) || player.tid === tid) return 'Not up for buyout.';
  const locked = rosterLock(state);
  if (locked) return locked;
  if (isDraftOpen(state)) return 'Finish the rookie draft first.';
  if (buyer.listBuyoutSeason === state.season) return 'You already bought a listed player this offseason.';
  const fee = listFee(state, player);
  const salary = player.contract.amount;
  if (hasBudget(state) && spendable(state, tid) < fee + salary) {
    return `Not enough cash for the $${fee}K fee plus $${salary}K salary.`;
  }
  const { capType, salaryCap } = state.settings;
  if (capType === 'hard' && payrollOf(state, tid) + salary > salaryCap) return 'Over the hard salary cap.';
  return undefined;
}

/** Move a player and the fee between two domestic clubs. Mutates the state. */
function transfer(state: LeagueState, buyer: Team, player: Player, fee: number): void {
  const seller = state.teams.find((t) => t.tid === player.tid)!;
  buyer.cash -= fee;
  seller.cash += fee;
  player.tid = buyer.tid;
  player.rosterSlot = NEW_ARRIVAL_SLOT;
  player.yearsWithTeam = 0;
  player.yearsStarted = 0;
  player.tradeRequested = false;
  delete player.listedSeason;
  applyImportRamp(state, player, buyer);
  chargePremium(state, player);
  seller.mentorPairs = seller.mentorPairs.filter((m) => m.mentorPid !== player.pid && m.menteePid !== player.pid);
  const tracker = state.rivalryTracker;
  if (tracker) {
    const former = (tracker.formerTeamMap ??= {});
    former[player.pid] = [...new Set([...(former[player.pid] ?? []), seller.tid])];
  }
  const ev: TimelineEvent = {
    id: `list-${state.season}-${player.pid}`,
    season: state.season,
    day: state.day,
    type: 'trade',
    text: `${buyer.name} bought ${player.ign} from ${seller.name}'s buyout list for $${fee}K.`,
    pids: [player.pid],
    tids: [buyer.tid, seller.tid],
  };
  player.storyline.push(ev);
  state.events.push(ev);
  tidyRoster(state, seller.tid);
  tidyRoster(state, buyer.tid);
}

export function buyListed(
  state: LeagueState,
  tid: number,
  pid: number
): { ok: boolean; error?: string; state: LeagueState } {
  const problem = listedProblem(state, tid, pid);
  if (problem) return { ok: false, error: problem, state };
  const next = cloneState(state);
  const buyer = next.teams.find((t) => t.tid === tid)!;
  const player = next.players.find((p) => p.pid === pid)!;
  buyer.listBuyoutSeason = next.season;
  transfer(next, buyer, player, listFee(next, player));
  if (tid === next.userTid && !next.settings.spectatorMode) rivalsAnswer(next);
  return { ok: true, state: next };
}

export interface DomesticBid {
  team: Team;
  fee: number;
  upgrade: number;
}

/** What domestic clubs would pay for one of your players if you put them up. */
export function domesticBids(state: LeagueState, pid: number): DomesticBid[] {
  if (state.phase !== 'FREE_AGENCY' || state.settings.spectatorMode) return [];
  const roster = state.players.filter((p) => p.tid === state.userTid);
  if (roster.length <= 5) return [];
  const player = roster.find((p) => p.pid === pid);
  if (!player || player.locked || isCornerstone(state, player)) return [];
  const slot = ROLES.indexOf(player.role);
  const fee = listFee(state, player);
  const bids: DomesticBid[] = [];
  for (const team of state.teams) {
    if (team.tid === state.userTid || team.listBuyoutSeason === state.season) continue;
    const current = state.players.find((p) => p.tid === team.tid && p.rosterSlot === slot);
    const upgrade = player.ratings.ovr - (current?.ratings.ovr ?? 0);
    if (current && upgrade < 1) continue;
    if (!canAiSignImport(state, team, player, current)) continue;
    if (hasBudget(state) && spendable(state, team.tid) < fee + player.contract.amount + AI_RESERVE) continue;
    bids.push({ team, fee, upgrade });
  }
  return bids.sort((a, b) => b.upgrade - a.upgrade || a.team.tid - b.team.tid).slice(0, 3);
}

export function sellToClub(
  state: LeagueState,
  pid: number,
  tid: number
): { ok: boolean; error?: string; state: LeagueState; fee?: number; clubName?: string } {
  const bid = domesticBids(state, pid).find((b) => b.team.tid === tid);
  if (!bid) return { ok: false, error: 'That offer is no longer available.', state };
  const locked = rosterLock(state);
  if (locked) return { ok: false, error: locked, state };
  const next = cloneState(state);
  const buyer = next.teams.find((t) => t.tid === tid)!;
  const player = next.players.find((p) => p.pid === pid)!;
  buyer.listBuyoutSeason = next.season;
  transfer(next, buyer, player, bid.fee);
  if (next.intlBid?.pid === pid) delete next.intlBid;
  return { ok: true, state: next, fee: bid.fee, clubName: buyer.name };
}

/** When free agency closes, win-now and retooling clubs buy upgrades off the list. Mutates the state. */
export function runAiListedBuyouts(state: LeagueState): void {
  let bought = 0;
  const listed = state.players
    .filter((p) => p.tid >= 0 && p.listedSeason === state.season && !userManaged(state, p.tid))
    .sort((a, b) => b.ratings.ovr - a.ratings.ovr);
  for (const player of listed) {
    if (bought >= MAX_AI_PURCHASES) break;
    const slot = ROLES.indexOf(player.role);
    const fee = listFee(state, player);
    const buyer = state.teams.find((team) => {
      if (team.tid === player.tid || userManaged(state, team.tid)) return false;
      if (team.strategy !== 'win_now' && team.strategy !== 'retool_2_3y') return false;
      if (team.listBuyoutSeason === state.season) return false;
      const current = state.players.find((p) => p.tid === team.tid && p.rosterSlot === slot);
      if (!current || player.ratings.ovr < current.ratings.ovr + AI_UPGRADE) return false;
      if (!canAiSignImport(state, team, player, current)) return false;
      return !hasBudget(state) || spendable(state, team.tid) >= fee + player.contract.amount + AI_RESERVE;
    });
    if (!buyer) continue;
    buyer.listBuyoutSeason = state.season;
    transfer(state, buyer, player, fee);
    bought += 1;
  }
}
