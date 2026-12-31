import React from 'react';
import {
  debutProblem,
  fiveOf,
  heirCandidates,
  KID_SESSIONS,
  kidsAtHome,
  nameHeir,
  sessionDone,
  spendTime,
  SCRIM_EVERY,
  setDebut,
  setSibling,
  veterans,
} from '../engine/academyLife';
import { getAcademy } from '../engine/academy';
import { LeagueState, Player, ROLES } from '../types';
import { Hint } from './Hint';

type Change = (make: (prev: LeagueState) => LeagueState) => void;

/** A kid's ties to the first team: who looks after them, and a one-match debut. */
export const KidLinks: React.FC<{ state: LeagueState; kid: Player; onChange: Change }> = ({ state, kid, onChange }) => {
  const team = state.teams.find((t) => t.tid === state.userTid);
  if (!team || kid.loan) return null;
  const sibling = team.siblings?.find((s) => s.kidPid === kid.pid)?.starterPid;
  const debuting = team.debut === kid.pid;
  return (
    <div className="row-wrap" style={{ gap: 6, flexBasis: '100%', alignItems: 'center' }}>
      <label className="preview-sub" htmlFor={`sib-${kid.pid}`} style={{ fontWeight: 600 }}>
        Big sibling:
      </label>
      <select
        id={`sib-${kid.pid}`}
        className="select"
        value={sibling ?? ''}
        onChange={(e) => onChange((s) => setSibling(s, kid.pid, e.target.value === '' ? undefined : Number(e.target.value)))}
      >
        <option value="">Nobody</option>
        {fiveOf(state).map((p) => (
          <option key={p.pid} value={p.pid}>
            {p.ign} ({p.role})
          </option>
        ))}
      </select>
      <button
        type="button"
        className={`btn btn-sm${debuting ? ' btn-primary' : ''}`}
        aria-pressed={debuting}
        disabled={!debuting && Boolean(debutProblem(state, kid))}
        title={debutProblem(state, kid)}
        onClick={() => onChange((s) => setDebut(s, debuting ? undefined : kid.pid))}
      >
        {debuting ? 'Debuts next match' : 'One-match debut'}
      </button>
      <span className="row-wrap" style={{ gap: 6, flexBasis: '100%', alignItems: 'center' }}>
        <span className="preview-sub" style={{ fontWeight: 600 }}>
          {sessionDone(state, kid) ? 'You’ve spent time with them for now.' : 'Spend time:'}
        </span>
        {!sessionDone(state, kid) &&
          KID_SESSIONS.map((s) => (
            <button key={s.id} type="button" className="btn btn-sm" title={s.effect} onClick={() => onChange((st) => spendTime(st, kid.pid, s.id))}>
              {s.label}
            </button>
          ))}
      </span>
    </div>
  );
};

/** Depth by role, the named heirs and the latest scrims between the academy and the starters. */
export const AcademyLinks: React.FC<{ state: LeagueState; onChange: Change; onSelectPlayer: (pid: number) => void }> = ({
  state,
  onChange,
  onSelectPlayer,
}) => {
  const team = state.teams.find((t) => t.tid === state.userTid);
  if (!team) return null;
  const roster = state.players.filter((p) => p.tid === state.userTid);
  const academy = getAcademy(state, state.userTid);
  const olds = veterans(state);
  const scrims = [...(team.scrims ?? [])].reverse().slice(0, 3);
  const name = (p: Player) => (
    <button key={p.pid} type="button" className="player-link" data-pid={p.pid} onClick={() => onSelectPlayer(p.pid)}>
      {p.ign} <span className="preview-sub">{p.ratings.ovr}</span>
    </button>
  );

  return (
    <>
      <div className="card-title" style={{ marginTop: 12 }}>Depth ladder</div>
      <div className="depth-ladder">
        <span />
        <strong>Starter</strong>
        <strong>Bench</strong>
        <strong>Academy</strong>
        {ROLES.map((role, i) => (
          <React.Fragment key={role}>
            <strong>{role}</strong>
            <span>{fiveOf(state)[i] ? name(fiveOf(state)[i]) : '—'}</span>
            <span>{roster.filter((p) => p.rosterSlot >= 5 && p.role === role).map(name)}</span>
            <span>{academy.filter((p) => p.role === role).map(name)}</span>
          </React.Fragment>
        ))}
      </div>

      <div className="card-title" style={{ marginTop: 12 }}>House scrim</div>
      <Hint short={scrims.length ? 'Your starters against the academy.' : `Next one on match day ${(Math.floor(state.day / SCRIM_EVERY) + 1) * SCRIM_EVERY}.`}>
        Every {SCRIM_EVERY} match days the academy, filled out from your bench, plays your starters. A close challenger
        puts a starter on notice, and a win for the academy stings.
      </Hint>
      {kidsAtHome(state).length === 0 && <p className="preview-sub">No scrims until somebody is in the academy.</p>}
      <ul className="preview-list">
        {scrims.map((s) => {
          const closest = state.players.find((p) => p.pid === s.closestPid);
          return (
            <li key={`${s.season}-${s.day}`}>
              <span className="preview-sub">S{s.season} day {s.day}</span>
              <strong style={{ color: s.won ? 'var(--accent-amber)' : undefined }}>
                {s.won ? 'Academy won' : 'Starters won'} {s.score}
              </strong>
              <span className="preview-sub">
                gap {s.gap} OVR{closest ? ` · ${closest.ign} is closest` : ''}
              </span>
            </li>
          );
        })}
      </ul>

      {olds.length > 0 && heirCandidates(state).length > 0 && (
        <>
          <div className="card-title" style={{ marginTop: 12 }}>Name an heir</div>
          <ul className="preview-list">
            {olds.map((v) => (
              <li key={v.pid}>
                {name(v)}
                <span className="preview-sub">age {v.age}</span>
                <select
                  className="select"
                  style={{ marginLeft: 'auto' }}
                  aria-label={`Heir to ${v.ign}`}
                  value={team.heirs?.find((h) => h.veteranPid === v.pid)?.heirPid ?? ''}
                  onChange={(e) => onChange((s) => nameHeir(s, v.pid, e.target.value === '' ? undefined : Number(e.target.value)))}
                >
                  <option value="">No heir</option>
                  {heirCandidates(state)
                    .filter((p) => p.pid !== v.pid)
                    .map((p) => (
                      <option key={p.pid} value={p.pid}>
                        {p.ign} ({p.role}, {p.age})
                      </option>
                    ))}
                </select>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
};
