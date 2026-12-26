import React, { useState } from 'react';
import {
  canPromise,
  describeGoal,
  describePromise,
  MAX_PROMISES,
  OWNER_NAMES,
  PROMISE_TERMS,
} from '../engine/owner';
import { LeagueState } from '../types';
import { formatMoney } from '../utils/format';

interface Props {
  state: LeagueState;
  onPromise: (picks: number[]) => void;
  onPatience: () => void;
}

/** What the owner wants and the promises on offer before the season, then the last report card. */
export const OwnerCard: React.FC<Props> = ({ state, onPromise, onPatience }) => {
  const [picks, setPicks] = useState<number[]>([]);
  const owner = state.owner;
  if (!owner || state.settings.spectatorMode) return null;

  // The job offers are on Home's own screen
  if (owner.jobOffers) return null;

  const meeting = owner.meeting;
  const current = meeting?.season === state.season ? meeting : undefined;
  const report = owner.reports[owner.reports.length - 1];
  const open = canPromise(state);
  const toggle = (i: number) =>
    setPicks((p) => (p.includes(i) ? p.filter((x) => x !== i) : p.length < MAX_PROMISES ? [...p, i] : p));

  return (
    <div className="card">
      <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between' }}>
        <span>{OWNER_NAMES[owner.type]}</span>
        <span className="preview-sub">Job security {owner.security}/100</span>
      </div>
      {current && open && (
        <ul className="preview-list">
          {(
            [
              ['A must', current.imperative],
              ['Team goal', current.teamGoal],
              ['Player goal', current.playerGoal],
            ] as const
          ).map(([label, goal]) => (
            <li key={label}>
              <strong style={{ minWidth: 90 }}>{label}</strong>
              <span>{describeGoal(state, goal)}</span>
            </li>
          ))}
        </ul>
      )}
      {current && open && (
        <>
          <p style={{ margin: '10px 0 4px', fontSize: 12.5 }}>
            Promise up to {MAX_PROMISES}. The money is paid now, and the points count for or against you.
          </p>
          {current.offers.map((offer, i) => (
            <label key={i} className="row-wrap" style={{ gap: 8, fontSize: 12.5, padding: '3px 0' }}>
              <input type="checkbox" checked={picks.includes(i)} onChange={() => toggle(i)} />
              <span>{describePromise(state, offer)}</span>
              <span className="preview-sub" style={{ marginLeft: 'auto' }}>
                {PROMISE_TERMS[offer.kind].level} · {formatMoney(PROMISE_TERMS[offer.kind].cash)} ·{' '}
                {PROMISE_TERMS[offer.kind].points} pts
              </span>
            </label>
          ))}
          <div className="row-wrap" style={{ gap: 8, marginTop: 8 }}>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => {
                onPromise(picks);
                setPicks([]);
              }}
            >
              {picks.length > 0 ? `Promise ${picks.length}` : 'Promise nothing'}
            </button>
            {!owner.askedPatience && (
              <button type="button" className="btn btn-sm" onClick={onPatience}>
                Ask for two years’ patience
              </button>
            )}
          </div>
        </>
      )}
      {owner.patience && (
        <p className="preview-sub">
          {owner.patience > 1 ? 'The owner is being patient.' : 'Patience is over: a tougher target this year.'}
        </p>
      )}
      {report && (
        <p className="preview-sub" style={{ marginTop: 8 }}>
          Season {report.season} report card: <strong>{report.grade}</strong> ({report.score}). Results{' '}
          {report.results}/30, players {report.players}/20, must and goals {report.goals}/30, promises{' '}
          {report.promises}/20.{report.imperativeMet ? '' : ' You missed the must, which limits the grade to a D.'}
        </p>
      )}
    </div>
  );
};
