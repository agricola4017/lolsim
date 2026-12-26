import { LeagueState, SeasonAim } from '../types';
import { formatMoney } from '../utils/format';
import { AIMS, describeGoal, goalMet } from './owner';
import { questCash } from './quests';

/** Everything the season asks of the club, in one list: the owner's must and goals, the season's aim and quests. */

export interface Goal {
  id: string;
  from: 'A must' | 'Owner' | 'Aim' | 'Quest';
  text: string;
  /** Undefined while it can't be told yet. */
  met?: boolean;
  /** How far along, for goals that count. */
  progress?: [number, number];
  reward?: string;
}

const AIM_GOALS: Record<SeasonAim, string> = {
  build: 'have two players aged 22 or under grow',
  compete: 'make the playoffs',
  all_in: 'reach the final',
};

export function clubGoals(state: LeagueState): Goal[] {
  if (state.settings.spectatorMode || state.owner?.jobOffers) return [];
  const goals: Goal[] = [];
  const team = state.teams.find((t) => t.tid === state.userTid)!;
  const played = team.wins + team.losses > 0;

  const meeting = state.owner?.meeting;
  if (meeting?.season === state.season) {
    // Before a match is played, "on track" would only be luck
    const met = (goal: typeof meeting.imperative) => {
      if (!played) return undefined;
      const now = goalMet(state, meeting, goal);
      // Growth and the All-Star teams come at the end of the season, so "behind" would be wrong until then
      return !now && (goal.kind === 'grow' || goal.kind === 'two_allstars') ? undefined : now;
    };
    goals.push({ id: 'must', from: 'A must', text: describeGoal(state, meeting.imperative), met: met(meeting.imperative) });
    goals.push({ id: 'team', from: 'Owner', text: describeGoal(state, meeting.teamGoal), met: met(meeting.teamGoal) });
    goals.push({ id: 'player', from: 'Owner', text: describeGoal(state, meeting.playerGoal), met: met(meeting.playerGoal) });
    const { aim } = meeting;
    if (aim) goals.push({ id: 'aim', from: 'Aim', text: `${AIMS[aim].name}: ${AIM_GOALS[aim]}` });
  }

  const share = (q: { progress: number; goal: number }) => (q.goal > 0 ? q.progress / q.goal : 0);
  for (const q of (state.quests ?? []).filter((x) => !x.completed).sort((a, b) => share(b) - share(a))) {
    goals.push({
      id: q.id,
      from: 'Quest',
      text: q.title,
      progress: [q.progress, q.goal],
      reward: `${formatMoney(questCash(state, q))}${q.reward.token ? ' + token' : ''}`,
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
