import React from 'react';
import { evaluateMatchStakes } from '../engine/rivalries';
import { getTeamStarters } from '../engine/ratings';
import { GamePlan, LeagueState } from '../types';

interface Props {
  state: LeagueState;
  onChoose: (plan: GamePlan | undefined) => void;
}

const PLANS: [GamePlan | undefined, string, string][] = [
  [undefined, 'Coach’s call', 'Plays to your strongest suit.'],
  ['lane', 'Lane', 'Stronger laning, weaker teamfights.'],
  ['fight', 'Teamfights', 'Stronger fights, weaker map play.'],
  ['objectives', 'Objectives', 'Stronger map play, weaker laning.'],
];

/** The next match, what is riding on it, and how to play it. */
export const MatchPlanCard: React.FC<Props> = ({ state, onChoose }) => {
  const team = state.teams.find((t) => t.tid === state.userTid);
  if (!team || state.settings.spectatorMode) return null;

  const mine = (a: number, b: number) => a === state.userTid || b === state.userTid;
  const game = state.schedule.find((g) => !g.played && mine(g.blueTid, g.redTid));
  const series = state.playoffs.find((s) => s.winnerTid === undefined && mine(s.highSeedTid, s.lowSeedTid));
  const pair =
    state.phase === 'PLAYOFFS'
      ? series && [series.highSeedTid, series.lowSeedTid]
      : state.phase === 'REGULAR_SEASON' || state.phase === 'PRESEASON'
        ? game && [game.blueTid, game.redTid]
        : undefined;
  if (!pair || pair.some((tid) => tid < 0)) return null;

  const [blue, red] = pair;
  const rival = state.teams.find((t) => t.tid === (blue === state.userTid ? red : blue));
  const stakes = evaluateMatchStakes(
    state,
    blue,
    red,
    getTeamStarters(state.players, blue),
    getTeamStarters(state.players, red)
  );
  const grudges = stakes.revengePlayers.map((p) => p.ign).join(', ');
  const chosen = PLANS.find(([id]) => id === team.gamePlan) ?? PLANS[0];

  return (
    <div className="card">
      <div className="card-title">
        <span>Game plan vs {rival?.abbrev}</span>
        <span className="preview-sub">
          {stakes.heat >= 60 ? 'Heated rivalry' : stakes.heat >= 30 ? 'A rivalry is brewing' : 'No history yet'}
          {grudges ? ` · ${grudges} against a former team` : ''}
        </span>
      </div>
      <div className="row-wrap" style={{ gap: 6 }}>
        {PLANS.map(([id, label]) => (
          <button
            key={label}
            type="button"
            className={`btn btn-sm ${team.gamePlan === id ? 'btn-primary' : ''}`}
            aria-pressed={team.gamePlan === id}
            onClick={() => onChoose(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="preview-sub">{chosen[2]} Stays until you change it.</p>
    </div>
  );
};
