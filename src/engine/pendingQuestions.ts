import { LeagueState } from '../types';
import { openKidOffer } from './academy';
import { canChooseSponsor, hasBudget, offersBudget } from './budget';
import { buyoutWindowOpen } from './buyouts';
import { userSeries } from './elimination';
import { shouldOfferClubs } from './expansion';
import { comebackTerms } from './legacy';
import { openCase } from './mystery';
import { originOpen } from './origin';
import { canPromise } from './owner';
import { offersCompetitive } from './rivalClubs';
import { oldestGhost, prophecyOpen } from './round2/extras';
import { scrimOpen, tripOpen, tripStop } from './round2/features';
import { currentBook } from './round2/playbook';
import { openQuestion } from './seasonEvents';

/** What is waiting on the user and would expire or matter if left alone. Playing is never blocked. */

export type QuestionId = 'bid' | 'trade' | 'kid' | 'question' | 'promises' | 'sponsor' | 'playbook' | 'evening' | 'mystery' | ExtraId;

/** Invitations that wait on the user but cost nothing to leave, so they are not counted. */
type ExtraId = 'upgrade' | 'chapter' | 'comeback' | 'nickname' | 'night' | 'prophecy' | 'scrim' | 'trip' | 'origin';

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
  // This closes when free agency opens
  const wanted = openKidOffer(state);
  if (wanted) add('kid', `${wanted.buyer.name} want ${wanted.kid.ign}`);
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

/** Everything Home asks: what is waiting, then the invitations. */
export function homeQuestions(state: LeagueState): PendingQuestion[] {
  const out = pendingQuestions(state);
  const add = (id: QuestionId, label: string) => out.push({ id, label });
  if (state.owner?.jobOffers) return out;
  if (!state.settings.spectatorMode) {
    const mine = (pid?: number) => state.players.find((p) => p.pid === pid && p.tid === state.userTid);
    const chapter = state.chapterQuestion;
    if (chapter && chapter.chapter !== 'prospect' && mine(chapter.pid)) add('chapter', `A new chapter for ${mine(chapter.pid)!.ign}`);
    const back = comebackTerms(state);
    if (back) add('comeback', `${back.player.ign} would come out of retirement`);
    const r2 = state.r2;
    if (r2?.lastNights?.length) add('night', `The last night with ${r2.lastNights[0].ign}`);
    if (r2?.nickOffer) add('nickname', `A nickname for ${mine(r2.nickOffer.pid)?.ign ?? 'your player'}`);
    if (prophecyOpen(state)) add('prophecy', `${oldestGhost(state)!.ign}’s riddle`);
    if (scrimOpen(state) || (r2?.scrim?.season === state.season && r2.scrim.choose)) add('scrim', 'The Midnight Scrim');
    if (tripOpen(state) || tripStop(state)) add('trip', 'Road Trip');
    if (originOpen(state)) add('origin', 'Origin Run, before the draft');
  }
  const olderOffers = shouldOfferClubs(state) || offersBudget(state) || state.rebalanceOffer;
  if (olderOffers || offersCompetitive(state)) {
    add('upgrade', olderOffers ? 'A change offered to this league' : 'Play against tougher rivals?');
  }
  return out;
}
