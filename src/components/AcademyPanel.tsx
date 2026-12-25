import React from 'react';
import { ACADEMY_JOIN_AGE, ACADEMY_SIZE, academyProblem, callUpProblem, getAcademy } from '../engine/academy';
import { LeagueState, Player } from '../types';

interface Props {
  state: LeagueState;
  onJoin: (pid: number) => void;
  onCallUp: (pid: number) => void;
  onSelectPlayer: (pid: number) => void;
}

export const AcademyPanel: React.FC<Props> = ({ state, onJoin, onCallUp, onSelectPlayer }) => {
  const tid = state.userTid;
  if (state.settings.spectatorMode) return null;
  const academy = getAcademy(state, tid);
  const eligible = (p: Player) => !academyProblem(state, tid, p);
  const roster = state.players.filter((p) => p.tid === tid && p.rosterSlot >= 5 && eligible(p));
  const prospects = state.players
    .filter((p) => p.tid === -1 && eligible(p))
    .sort((a, b) => b.ratings.pot - a.ratings.pot)
    .slice(0, 5);

  const row = (p: Player, label: string, act: (pid: number) => void, problem?: string) => (
    <li key={p.pid}>
      <button type="button" className="player-link" onClick={() => onSelectPlayer(p.pid)}>
        {p.ign}
      </button>
      <span className="preview-sub">
        {p.role} · age {p.age} · {p.ratings.ovr}/{p.ratings.pot}
      </span>
      <button type="button" className="btn btn-sm" style={{ marginLeft: 'auto' }} disabled={Boolean(problem)} title={problem} onClick={() => act(p.pid)}>
        {label}
      </button>
    </li>
  );

  return (
    <div className="card" style={{ marginTop: 14 }}>
      <div className="card-title">
        <span>Academy</span>
        <span className="preview-sub">
          {academy.length} of {ACADEMY_SIZE}
        </span>
      </div>
      <p className="preview-sub">
        Players {ACADEMY_JOIN_AGE} and younger develop here without a roster spot. Call them up at any
        time. They leave at 23.
      </p>
      <ul className="preview-list">
        {academy.length === 0 && <li>Nobody is in the academy.</li>}
        {academy.map((p) => row(p, 'Call up', onCallUp, callUpProblem(state, p)))}
      </ul>
      {(roster.length > 0 || prospects.length > 0) && (
        <>
          <div className="card-title" style={{ marginTop: 12 }}>Can join</div>
          <ul className="preview-list">
            {roster.map((p) => row(p, 'Send from bench', onJoin))}
            {prospects.map((p) => row(p, 'Sign to academy', onJoin))}
          </ul>
        </>
      )}
    </div>
  );
};
