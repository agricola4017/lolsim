import { LeagueState, Player, Team, TimelineEvent } from '../types';
import { hasBudget, spendable } from './budget';
import { cloneState } from './cloneState';
import { isCornerstone } from './decisions';
import { applyImportRamp, canAiSignImport } from './imports';
import { chargePremium } from './storyline';
import { calcPlayerValue } from './ratings';
import { inSchool } from './round2/upgrades';

/**
 * Buyouts: once a season, around game 15, a club can pay another for a player under contract. The
 * fee is about a year of salary, more if the seller is contending, and the player has to want it.
 */

export const BUYOUT_DAYS = [15, 16, 17, 18];
/** A bid this many times the normal fee can't be refused for a player who has asked to leave. */
const FORCED_MULTIPLE = 1.5;

const winShare = (team: Team) => team.wins / Math.max(1, team.wins + team.losses);

export function buyoutWindowOpen(state: LeagueState): boolean {
  return hasBudget(state) && state.phase === 'REGULAR_SEASON' && BUYOUT_DAYS.includes(state.day);
}

export function buyoutFee(state: LeagueState, player: Player): number {
  const seller = state.teams.find((t) => t.tid === player.tid);
  const contending = seller && winShare(seller) >= 0.55;
  return Math.round((player.contract.amount * (contending ? FORCED_MULTIPLE : 1)) / 5) * 5;
}

export function wantsMove(state: LeagueState, player: Player, buyer: Team): boolean {
  const seller = state.teams.find((t) => t.tid === player.tid);
  if (!seller) return false;
  return (
    Boolean(player.tradeRequested) ||
    (player.happiness ?? 65) < 60 ||
    player.rosterSlot >= 5 ||
    winShare(buyer) - winShare(seller) >= 0.15
  );
}

/** Why this club can't buy this player out now, or undefined if it can. */
export function buyoutProblem(state: LeagueState, tid: number, pid: number): string | undefined {
  const buyer = state.teams.find((t) => t.tid === tid);
  const player = state.players.find((p) => p.pid === pid);
  if (!buyer || !player || player.tid < 0 || player.tid === tid) return 'Not a player you can buy out.';
  if (!buyoutWindowOpen(state)) return 'Buyouts happen once a season, around game 15.';
  if (buyer.buyoutSeason === state.season) return 'You have used this season’s buyout.';
  if (isCornerstone(state, player)) return `${player.ign} is their cornerstone and isn’t for sale.`;
  if (!wantsMove(state, player, buyer)) return `${player.ign} doesn’t want to move.`;
  if (spendable(state, tid) < buyoutFee(state, player)) return 'Not enough cash for the fee.';
  const { capType, salaryCap } = state.settings;
  const payroll = state.players.filter((p) => p.tid === tid).reduce((n, p) => n + p.contract.amount, 0);
  if (capType === 'hard' && payroll + player.contract.amount > salaryCap) return 'Over the hard salary cap.';
  return undefined;
}

/** Move the player and the fee, and tell the league why. Mutates the state. */
function complete(state: LeagueState, buyer: Team, player: Player, fee: number, reason: string): void {
  const seller = state.teams.find((t) => t.tid === player.tid)!;
  buyer.cash -= fee;
  seller.cash += fee;
  buyer.buyoutSeason = state.season;
  player.tid = buyer.tid;
  player.rosterSlot = 99;
  player.yearsWithTeam = 0;
  player.yearsStarted = 0;
  player.tradeRequested = false;
  applyImportRamp(state, player, buyer);
  chargePremium(state, player);
  seller.mentorPairs = seller.mentorPairs.filter((m) => m.mentorPid !== player.pid && m.menteePid !== player.pid);
  const tracker = state.rivalryTracker;
  if (tracker) {
    const former = (tracker.formerTeamMap ??= {});
    former[player.pid] = [...new Set([...(former[player.pid] ?? []), seller.tid])];
  }
  const ev: TimelineEvent = {
    id: `buy-${state.season}-${player.pid}`,
    season: state.season,
    day: state.day,
    type: 'trade',
    text: `${buyer.name} bought ${player.ign} out of ${seller.name} for $${fee}K${reason}.`,
    pids: [player.pid],
    tids: [buyer.tid, seller.tid],
  };
  player.storyline.push(ev);
  state.events.push(ev);
}

/**
 * Buy a player for a club. `tidy` puts both rosters back in order and is passed in to keep this file
 * free of the league engine.
 */
export function buyOut(
  state: LeagueState,
  tid: number,
  pid: number,
  tidy: (s: LeagueState, tid: number) => void
): LeagueState {
  if (buyoutProblem(state, tid, pid)) return state;
  const next = cloneState(state);
  const player = next.players.find((p) => p.pid === pid)!;
  const from = player.tid;
  complete(next, next.teams.find((t) => t.tid === tid)!, player, buyoutFee(next, player), '');
  tidy(next, from);
  tidy(next, tid);
  return next;
}

/** Answer another club's bid for one of your players. */
export function answerBid(
  state: LeagueState,
  accept: boolean,
  tidy: (s: LeagueState, tid: number) => void
): LeagueState {
  const next = cloneState(state);
  const bid = next.buyoutBid;
  delete next.buyoutBid;
  if (!bid || !accept) return next;
  const player = next.players.find((p) => p.pid === bid.pid);
  const buyer = next.teams.find((t) => t.tid === bid.tid);
  if (!player || !buyer || player.tid !== next.userTid) return next;
  complete(next, buyer, player, bid.fee, '');
  tidy(next, next.userTid);
  tidy(next, buyer.tid);
  return next;
}

/**
 * The AI's window, at game 11: a win-now club buys a better player for its weakest starting role,
 * from a rebuilding club, or bids for one of yours. Mutates the state.
 */
export function runAiBuyouts(state: LeagueState, tidy: (s: LeagueState, tid: number) => void): void {
  if (!hasBudget(state)) return;
  const userManaged = (tid: number) => tid === state.userTid && !state.settings.spectatorMode;
  for (const buyer of state.teams) {
    if (userManaged(buyer.tid) || buyer.strategy !== 'win_now' || buyer.buyoutSeason === state.season) continue;
    const starters = state.players.filter((p) => p.tid === buyer.tid && p.rosterSlot < 5);
    const weakest = [...starters].sort((a, b) => a.ratings.ovr - b.ratings.ovr)[0];
    if (!weakest) continue;
    const target = state.players
      .filter((p) => p.tid >= 0 && p.tid !== buyer.tid && p.role === weakest.role)
      .filter((p) => p.ratings.ovr >= weakest.ratings.ovr + 4)
      // Only rebuilding clubs sell, except a player who has asked to leave
      .filter((p) => {
        const seller = state.teams.find((t) => t.tid === p.tid)!;
        return seller.strategy === 'rebuild_5y' || p.tradeRequested;
      })
      .filter((p) => wantsMove(state, p, buyer) && !isCornerstone(state, p))
      .filter((p) => canAiSignImport(state, buyer, p, weakest))
      // A school's graduates are wanted a little more than their ratings say
      .sort((a, b) => calcPlayerValue(b) * (inSchool(state, b.pid) ? 1.1 : 1) - calcPlayerValue(a) * (inSchool(state, a.pid) ? 1.1 : 1))[0];
    if (!target) continue;
    const forced = Boolean(target.tradeRequested);
    const fee = forced
      ? Math.round((target.contract.amount * FORCED_MULTIPLE) / 5) * 5
      : buyoutFee(state, target);
    // Keep a little cash back
    if (spendable(state, buyer.tid) < fee + 200) continue;
    if (userManaged(target.tid) && !forced) {
      if (!state.buyoutBid) state.buyoutBid = { pid: target.pid, tid: buyer.tid, fee };
      continue;
    }
    const from = target.tid;
    complete(state, buyer, target, fee, ` to fill a weak ${weakest.role} spot`);
    tidy(state, from);
    tidy(state, buyer.tid);
  }
}
