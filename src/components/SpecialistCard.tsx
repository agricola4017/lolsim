import React from 'react';
import { canChooseSponsor, hasBudget } from '../engine/budget';
import {
  hireCost,
  hireProblem,
  SPECIALISTS,
  specialistOf,
  specialistPool,
  weaknesses,
} from '../engine/specialists';
import { LeagueState } from '../types';
import { formatMoney } from '../utils/format';

/** The preseason's one hire. */
export const SpecialistCard: React.FC<{ state: LeagueState; onHire: (id: number) => void }> = ({ state, onHire }) => {
  const team = state.teams.find((t) => t.tid === state.userTid);
  if (!team || state.settings.spectatorMode || !hasBudget(state)) return null;
  const hired = specialistOf(state, team);
  if (!hired && !canChooseSponsor(state)) return null;

  return (
    <div className="card">
      <div className="card-title">Specialist</div>
      {hired ? (
        <p className="preview-sub">
          <strong>{team.specialist!.name}</strong>, {SPECIALISTS[hired].name.toLowerCase()}. {SPECIALISTS[hired].covers}.
        </p>
      ) : (
        <>
          {weaknesses(state, team.tid).map((line) => (
            <p key={line} style={{ margin: '0 0 4px', fontSize: 12.5 }}>
              {line}
            </p>
          ))}
          <ul className="preview-list">
            {specialistPool(state.season).map((c) => {
              const problem = hireProblem(state, team.tid, c.id);
              return (
                <li key={c.id}>
                  <strong style={{ minWidth: 140 }}>
                    {c.name}
                    <br />
                    <span className="preview-sub">{SPECIALISTS[c.kind].name}</span>
                  </strong>
                  <span className="preview-sub">
                    {SPECIALISTS[c.kind].covers}. Catch: {SPECIALISTS[c.kind].catch.toLowerCase()}.
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ marginLeft: 'auto' }}
                    disabled={Boolean(problem)}
                    title={problem}
                    onClick={() => onHire(c.id)}
                  >
                    Hire {formatMoney(hireCost(state, team, c))}
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="preview-sub">Hiring nobody is fine. Rivals hire once the season starts.</p>
        </>
      )}
    </div>
  );
};
