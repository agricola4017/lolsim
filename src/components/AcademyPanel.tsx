import React from 'react';
import {
  ACADEMY_SIZE,
  academyProblem,
  academySalary,
  CALL_UP_AGE,
  callUpProblem,
  getAcademy,
  getProspects,
  PROSPECT_MAX_AGE,
  SEND_DOWN_MAX_AGE,
} from '../engine/academy';
import { potText } from '../engine/scouting';
import { LeagueState, Player } from '../types';
import { formatMoney } from '../utils/format';

interface Props {
  state: LeagueState;
  onJoin: (pid: number) => void;
  onCallUp: (pid: number) => void;
  onRelease: (pid: number) => void;
  onSelectPlayer: (pid: number) => void;
}

export const AcademyPanel: React.FC<Props> = ({ state, onJoin, onCallUp, onRelease, onSelectPlayer }) => {
  const tid = state.userTid;
  if (state.settings.spectatorMode) return null;
  const academy = getAcademy(state, tid);
  const full = academy.length >= ACADEMY_SIZE;
  const bench = state.players.filter(
    (p) => p.tid === tid && p.rosterSlot >= 5 && p.age <= SEND_DOWN_MAX_AGE
  );
  const prospects = getProspects(state).filter((p) => p.age <= PROSPECT_MAX_AGE);

  const row = (p: Player, salary: number, actions: React.ReactNode) => (
    <li key={p.pid}>
      <button type="button" className="player-link" data-pid={p.pid} onClick={() => onSelectPlayer(p.pid)}>
        {p.ign}
      </button>
      <span className="preview-sub">
        {p.role} · age {p.age} · {p.ratings.ovr}/{potText(state, p)} · {formatMoney(salary)}
      </span>
      <span className="row-wrap" style={{ marginLeft: 'auto', gap: 6 }}>
        {actions}
      </span>
    </li>
  );
  const button = (label: string, act: () => void, problem?: string) => (
    <button type="button" className="btn btn-sm" disabled={Boolean(problem)} title={problem} onClick={act}>
      {label}
    </button>
  );

  return (
    <div className="card" style={{ marginTop: 14 }}>
      <div className="card-title">
        <span>Academy</span>
        <span className="preview-sub">
          {academy.length} of {ACADEMY_SIZE} spots
        </span>
      </div>
      <p className="preview-sub">
        A place to develop weak young players, or to give one on your bench more games. Salaries count
        toward payroll. Players can be called up from age {CALL_UP_AGE} and leave at 20.
      </p>
      <ul className="preview-list">
        {academy.length === 0 && <li>Nobody is in the academy.</li>}
        {academy.map((p) =>
          row(
            p,
            p.contract.amount,
            <>
              {button(
                p.age < CALL_UP_AGE ? `Call up at ${CALL_UP_AGE}` : 'Call up',
                () => onCallUp(p.pid),
                callUpProblem(state, p)
              )}
              {button('Release', () => onRelease(p.pid))}
            </>
          )
        )}
      </ul>
      {!full && bench.length > 0 && (
        <>
          <div className="card-title" style={{ marginTop: 12 }}>From your bench</div>
          <ul className="preview-list">
            {bench.map((p) =>
              row(p, p.contract.amount, button('Send down', () => onJoin(p.pid), academyProblem(state, tid, p)))
            )}
          </ul>
        </>
      )}
      {!full && prospects.length > 0 && (
        <>
          <div className="card-title" style={{ marginTop: 12 }}>Prospects</div>
          <ul className="preview-list">
            {prospects.map((p) =>
              row(p, academySalary(state), button('Sign', () => onJoin(p.pid), academyProblem(state, tid, p)))
            )}
          </ul>
        </>
      )}
    </div>
  );
};
