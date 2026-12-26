import React from 'react';
import { getStandings } from '../../engine/league';
import { LeagueState } from '../../types';
import { ordinal } from '../../utils/format';
import { Logo, teamOf } from './shared';

/** One card saying how the club is doing. */
export const HomeStatus: React.FC<{ state: LeagueState; onNavigate: (view: string, teamId?: number) => void }> = ({
  state,
  onNavigate,
}) => {
  const team = teamOf(state, state.userTid);
  const standings = getStandings(state);
  const rank = standings.findIndex((t) => t.tid === team.tid) + 1;
  const predicted = state.seasonPreviews?.find((p) => p.season === state.season && p.user.tid === team.tid)?.user.rank;
  const days = state.schedule.reduce((m, g) => (g.playoffs ? m : Math.max(m, g.day)), 0) - state.day;
  const started = team.wins + team.losses > 0;
  const facts = [
    started && `${team.wins}-${team.losses}, ${ordinal(rank)}`,
    started && `Streak ${standings[rank - 1]?.streak ?? '-'}`,
    predicted && `Predicted ${ordinal(predicted)}`,
    state.phase === 'REGULAR_SEASON' && `${days} ${days === 1 ? 'day' : 'days'} to playoffs`,
  ].filter(Boolean);

  return (
    <div className="card home-status">
      <Logo team={team} size={28} />
      <div className="home-row-text">
        <h1 className="page-title" style={{ fontSize: 15 }}>
          {team.name}
        </h1>
        <div className="preview-sub">{facts.join(' · ') || `Season ${state.season}`}</div>
      </div>
      <button type="button" className="btn btn-sm" onClick={() => onNavigate('roster', team.tid)}>
        Roster
      </button>
    </div>
  );
};
