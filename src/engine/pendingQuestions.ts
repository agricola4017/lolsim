import { LeagueState } from '../types';
import { canChooseSponsor, hasBudget } from './budget';
import { buyoutWindowOpen } from './buyouts';
import { userSeries } from './elimination';
import { openCase } from './mystery';
import { canPromise } from './owner';
import { currentBook } from './round2/playbook';
import { openQuestion } from './seasonEvents';

/** What is waiting on the user and would expire or matter if left alone. Playing is never blocked. */

export type QuestionId = 'bid' | 'trade' | 'question' | 'promises' | 'sponsor' | 'playbook' | 'evening' | 'mystery';

export interface PendingQuestion {
  id: QuestionId;
  label: string;
}

/** Soonest to expire first. */
export function pendingQuestions(state: LeagueState): PendingQuestion[] {
  if (state.settings.spectatorMode || state.owner?.jobOffers) return [];
  const team = state.teams.find((t) => t.tid === state.userTid);
  const out: PendingQuestion[] = [];
  const add = (id: QuestionId, label: string) => out.push({ id, label });

  // These lapse at the next match day
  const bid = state.buyoutBid;
  if (bid && buyoutWindowOpen(state) && state.players.some((p) => p.pid === bid.pid && p.tid === state.userTid)) {
    add('bid', 'A bid for your player');
  }
  if (state.tradeOffers?.length) add('trade', state.tradeOffers.length > 1 ? 'Trade offers' : 'A trade offer');
  const question = openQuestion(state);
  if (question) add('question', question.title);
  // These close at the first match
  if (canPromise(state)) {
    if (!state.owner!.meeting!.agreed) add('promises', 'Your promises to the owner');
  }
  if (hasBudget(state) && canChooseSponsor(state) && team?.sponsor?.season !== state.season) add('sponsor', 'Choose a sponsor');
  const series = userSeries(state);
  if (series && !series.started && !currentBook(state, series.id)) add('playbook', `Your Playbook vs ${series.them.abbrev}`);
  if (state.phase === 'REGULAR_SEASON' && state.evening && !state.evening.result) add('evening', 'A free evening');
  const mystery = openCase(state);
  if (mystery && !mystery.result) add('mystery', 'Something is wrong in the team house');
  return out;
}
