import { LeagueState, Player, Team, TradeOffer } from '../types';
import { calcTradeValue, getTeamTradeProfile } from './aiStrategy';
import { cloneState } from './cloneState';
import { answerMidseason } from './decisions';
import { rumouredFirst } from './events/rumours';
import { evaluateTrade, executeTrade } from './league';
import { isCompetitive } from './rivalClubs';

/** Match days when other teams come calling. */
export const TRADE_DAYS = [15, 22];
const MAX_OFFERS = 2;

/** Whether swapping `out` for `into` moves a team toward its plan or relieves tight budget/cap pressure. */
function suitsPlan(state: LeagueState, team: Team, into: Player, out: Player): boolean {
  const profile = getTeamTradeProfile(state, team.tid);
  if (profile.desperation >= 2 && out.contract.amount - into.contract.amount >= 120) return true;
  if (team.strategy === 'win_now') return into.ratings.ovr > out.ratings.ovr;
  if (team.strategy === 'rebuild_5y') return into.age < out.age && into.ratings.pot > out.ratings.pot;
  return into.age <= 24 && into.ratings.pot > out.ratings.pot;
}

/** Roughly fair to the other side, judged without any team's preferences. */
const fairFor = (gets: Player, gives: Player, competitive: boolean) =>
  calcTradeValue(gets, 'balanced', false, competitive) >= calcTradeValue(gives, 'balanced', false, competitive) * 0.8;

/**
 * A one-for-one swap in the same role that `team` wants and `otherTid` could reasonably take.
 * Same-role swaps leave both lineups complete.
 */
function findSwap(
  state: LeagueState,
  team: Team,
  otherTid: number,
  suits: (give: Player, get: Player) => boolean = () => true
): [Player, Player] | undefined {
  const mine = state.players.filter((p) => p.tid === team.tid);
  const theirs = state.players.filter((p) => p.tid === otherTid);
  const swaps: [Player, Player][] = [];
  for (const get of theirs) {
    for (const give of mine) {
      if (give.role !== get.role || !suits(give, get) || !suitsPlan(state, team, get, give) || !fairFor(give, get, isCompetitive(state))) continue;
      // The proposer must itself be content with the price, by the same rule it uses on offers
      if (!evaluateTrade(state, otherTid, team.tid, [get.pid], [give.pid]).accepted) continue;
      swaps.push([give, get]);
    }
  }
  return swaps.sort((a, b) => b[1].ratings.ovr - a[1].ratings.ovr)[0];
}

/** Clubs with a swap they would put to the user, and the player each wants. */
export function tradeInterest(state: LeagueState): { fromTid: number; pid: number }[] {
  return state.teams
    .filter((t) => t.tid !== state.userTid)
    .flatMap((t) => {
      const swap = findSwap(state, t, state.userTid);
      return swap ? [{ fromTid: t.tid, pid: swap[1].pid }] : [];
    });
}

const shuffled = <T>(list: T[]) => [...list].sort(() => Math.random() - 0.5);

/** What a swap must bring the user when they are buying or selling. */
const STANCES = {
  buy: (give: Player, get: Player) => give.ratings.ovr > get.ratings.ovr,
  sell: (give: Player, get: Player) => give.age < get.age && give.ratings.pot > get.ratings.pot,
};

function offersFor(state: LeagueState, clubs: Team[], stance?: 'buy' | 'sell'): TradeOffer[] {
  const offers: TradeOffer[] = [];
  for (const team of clubs) {
    if (offers.length >= MAX_OFFERS) break;
    const swap = findSwap(state, team, state.userTid, stance && STANCES[stance]);
    if (!swap) continue;
    const [give, get] = swap;
    if (offers.some((o) => o.wants.includes(get.pid))) continue;
    offers.push({
      id: `offer-${state.season}-${state.day}-${team.tid}`,
      fromTid: team.tid,
      gives: [give.pid],
      wants: [get.pid],
      season: state.season,
      day: state.day,
    });
  }
  return offers;
}

/** Tell the league the user is buying, selling or holding. Buyers and sellers hear offers at once. */
export function takeStance(state: LeagueState, stance: 'buy' | 'sell' | 'hold'): LeagueState {
  const next = answerMidseason(state, stance);
  if (next === state) return state;
  const clubs = shuffled(next.teams.filter((t) => t.tid !== next.userTid));
  next.tradeOffers = stance === 'hold' ? [] : offersFor(next, clubs, stance);
  return next;
}

/** Put offers to the user and let two AI teams deal with each other. Changes the state given. */
export function runTradeWindow(state: LeagueState): void {
  const userActive = !state.settings.spectatorMode;
  const ai = shuffled(state.teams.filter((t) => !userActive || t.tid !== state.userTid));

  if (userActive) {
    const stance = state.decisions?.season === state.season ? state.decisions.midseason : undefined;
    state.tradeOffers = stance === 'hold' ? [] : offersFor(state, rumouredFirst(state, ai), stance);
  }

  // One deal a window between a rebuilding or money-saving team and a contender or cap-flexible club
  const sellers = ai.filter((t) => t.strategy === 'rebuild_5y' || getTeamTradeProfile(state, t.tid).desperation >= 2);
  const buyers = ai.filter((t) => t.strategy === 'win_now' || getTeamTradeProfile(state, t.tid).desperation === 0);
  for (const seller of sellers) {
    for (const buyer of buyers) {
      if (seller.tid === buyer.tid) continue;
      const swap = findSwap(state, seller, buyer.tid);
      if (!swap) continue;
      const [give, get] = swap;
      // Both front offices have to agree
      if (!evaluateTrade(state, seller.tid, buyer.tid, [give.pid], [get.pid]).accepted) continue;
      const done = executeTrade(state, seller.tid, buyer.tid, [give.pid], [get.pid]);
      if (!done.ok) continue;
      state.players = done.state.players;
      state.teams = done.state.teams;
      state.events = done.state.events;
      state.rivalryTracker = done.state.rivalryTracker;
      // This deal may have moved someone an offer to the user named
      state.tradeOffers = state.tradeOffers?.filter((o) =>
        o.gives.every((pid) => state.players.some((p) => p.pid === pid && p.tid === o.fromTid))
      );
      return;
    }
  }
}

/** Take an offer as made. The other side has already agreed to it. */
export function acceptTradeOffer(
  state: LeagueState,
  offerId: string
): { ok: boolean; error?: string; state: LeagueState } {
  const offer = state.tradeOffers?.find((o) => o.id === offerId);
  const missing = () => ({ ok: false, error: 'That offer has been withdrawn.', state });
  if (!offer) return missing();
  const owns = (tid: number, pids: number[]) =>
    pids.every((pid) => state.players.some((p) => p.pid === pid && p.tid === tid));
  if (!owns(state.userTid, offer.wants) || !owns(offer.fromTid, offer.gives)) return missing();

  // Their own offer, so a manager with a grudge doesn't turn it down
  const gm = state.r2?.rivalGm;
  const asked = gm?.tid === offer.fromTid ? { ...state, r2: { ...state.r2, rivalGm: { ...gm, refusals: 0 } } } : state;
  const done = executeTrade(asked, state.userTid, offer.fromTid, offer.wants, offer.gives);
  if (done.ok && gm && done.state.r2?.rivalGm) done.state.r2.rivalGm.refusals = gm.refusals;
  if (!done.ok) return done;
  done.state.tradeOffers = (done.state.tradeOffers ?? []).filter((o) => o.id !== offerId);
  return done;
}

export function declineTradeOffer(state: LeagueState, offerId: string): LeagueState {
  const next = cloneState(state);
  next.tradeOffers = (next.tradeOffers ?? []).filter((o) => o.id !== offerId);
  return next;
}
