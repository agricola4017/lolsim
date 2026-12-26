import React from 'react';
import { clubGoals, Goal } from '../engine/goals';
import { LeagueState } from '../types';

const standing = (goal: Goal) =>
  goal.progress ? `${goal.progress[0]}/${goal.progress[1]}` : goal.met === undefined ? 'Open' : goal.met ? 'On track' : 'Behind';

/** Everything the season asks of the club, the owner's must first. */
export const GoalsCard: React.FC<{ state: LeagueState; onOpenQuests: () => void }> = ({ state, onOpenQuests }) => {
  const goals = clubGoals(state);
  if (goals.length === 0) return null;
  return (
    <div className="card">
      <div className="card-title">
        <span>Goals this season</span>
        <button type="button" className="player-link" onClick={onOpenQuests}>
          Quests
        </button>
      </div>
      {goals.map((goal) => (
        <div key={goal.id} className="home-row">
          <span className={`home-mark ${goal.from === 'A must' ? 'matters' : ''}`}>{goal.from}</span>
          <span className="home-row-text">
            {goal.text}
            {goal.reward && <span className="preview-sub"> · {goal.reward}</span>}
          </span>
          <span
            className="preview-sub"
            style={goal.met === undefined ? undefined : { color: goal.met ? 'var(--accent-green)' : 'var(--accent-red)', fontWeight: 700 }}
          >
            {standing(goal)}
          </span>
        </div>
      ))}
    </div>
  );
};
