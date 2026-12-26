import { LeagueState } from '../types';
import { formatMoney } from '../utils/format';
import { hasBudget, SPONSOR_GOALS, sponsorGoalMet, sponsorOffers } from './budget';
import { describeGoal, describePromise, goalMet, promiseKept } from './owner';
import { questCash, formatTokenPieces } from './quests';

/** Everything the season asks of the club, in one list: the owner's must, goals, promises, sponsor and quests. */

export interface Goal {
  id: string;
  from: 'A must' | 'Owner' | 'Promise' | 'Sponsor' | 'Quest';
  text: string;
  /** Undefined while it can't be told yet. */
  met?: boolean;
  /** How far along, for goals that count. */
  progress?: [number, number];
  reward?: string;
}

export function clubGoals(state: LeagueState): Goal[] {
  if (state.settings.spectatorMode || state.owner?.jobOffers) return [];
  const goals: Goal[] = [];
  const team = state.teams.find((t) => t.tid === state.userTid)!;
  const played = team.wins + team.losses > 0;

  const meeting = state.owner?.meeting;
  if (meeting?.season === state.season) {
    // Before a match is played, "on track" would only be luck
    const met = (goal: typeof meeting.imperative) => (played ? goalMet(state, meeting, goal) : undefined);
    goals.push({ id: 'must', from: 'A must', text: describeGoal(state, meeting.imperative), met: met(meeting.imperative) });
    goals.push({ id: 'team', from: 'Owner', text: describeGoal(state, meeting.teamGoal), met: met(meeting.teamGoal) });
    goals.push({ id: 'player', from: 'Owner', text: describeGoal(state, meeting.playerGoal), met: met(meeting.playerGoal) });
    meeting.promises.forEach((p, i) =>
      goals.push({ id: `promise-${i}`, from: 'Promise', text: describePromise(state, p), met: promiseKept(state, p) })
    );
  }

  const offer =
    hasBudget(state) && team.sponsor?.season === state.season
      ? sponsorOffers(state, team.tid).find((o) => o.id === team.sponsor!.id)
      : undefined;
  if (offer?.goal) {
    const rival = state.teams.find((t) => t.tid === offer.rivalTid);
    goals.push({
      id: 'sponsor',
      from: 'Sponsor',
      text: `${offer.name} pays more if ${SPONSOR_GOALS[offer.goal]}${rival ? ` (${rival.abbrev})` : ''}`,
      met: sponsorGoalMet(state, team, offer) || undefined,
      reward: formatMoney(offer.bonus),
    });
  }

  const share = (q: { progress: number; goal: number }) => (q.goal > 0 ? q.progress / q.goal : 0);
  for (const q of (state.quests ?? []).filter((x) => !x.completed).sort((a, b) => share(b) - share(a))) {
    goals.push({
      id: q.id,
      from: 'Quest',
      text: q.title,
      progress: [q.progress, q.goal],
      reward: `${formatMoney(questCash(state, q))}${q.reward.pieces > 0 ? ` and ${formatTokenPieces(q.reward.pieces)}` : ''}`,
    });
  }
  return goals;
}

/** The list in one line: the must, then the rest. */
export function goalsLine(goals: Goal[]): string {
  const [must, ...others] = goals;
  if (!must) return '';
  const count = (n: number, what: string) => (n > 0 ? `, ${n} ${what}` : '');
  const lead = must.from !== 'A must' ? must.text : must.met === undefined ? must.text : `The owner’s main goal is ${must.met ? 'on track' : 'behind'}`;
  const rest = must.from === 'A must' ? others : goals.slice(1);
  return `${lead}${count(rest.filter((g) => g.met).length, 'on track')}${count(rest.filter((g) => g.met === false).length, 'behind')}${count(rest.filter((g) => g.met === undefined).length, 'open')}`;
}
