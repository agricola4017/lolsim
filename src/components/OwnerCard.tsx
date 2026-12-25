import React, { useState } from 'react';
import {
  canPromise,
  describeGoal,
  describePromise,
  goalMet,
  MAX_PROMISES,
  OWNER_NAMES,
  promiseKept,
  PROMISE_TERMS,
} from '../engine/owner';
import { LeagueState } from '../types';
import { formatMoney } from '../utils/format';

interface Props {
  state: LeagueState;
  onPromise: (picks: number[]) => void;
  onPatience: () => void;
  onTakeJob: (tid: number) => void;
}

/** The owner's demands, the promises on offer, how they stand, and the last report card. */
export const OwnerCard: React.FC<Props> = ({ state, onPromise, onPatience, onTakeJob }) => {
  const [picks, setPicks] = useState<number[]>([]);
  const owner = state.owner;
  if (!owner || state.settings.spectatorMode) return null;

  if (owner.jobOffers) {
    return (
      <div className="card">
        <div className="card-title">You have been let go</div>
        <p className="preview-sub">Your record comes with you. Three clubs will take you on.</p>
        <ul className="preview-list">
          {owner.jobOffers.map((offer) => {
            const team = state.teams.find((t) => t.tid === offer.tid)!;
            return (
              <li key={offer.tid}>
                <strong>{team.name}</strong>
                <span className="preview-sub">{OWNER_NAMES[offer.type]}</span>
                <button type="button" className="btn btn-sm" style={{ marginLeft: 'auto' }} onClick={() => onTakeJob(offer.tid)}>
                  Take the job
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    );
  }

  const meeting = owner.meeting;
  const current = meeting?.season === state.season ? meeting : undefined;
  const report = owner.reports[owner.reports.length - 1];
  const open = canPromise(state);
  const toggle = (i: number) =>
    setPicks((p) => (p.includes(i) ? p.filter((x) => x !== i) : p.length < MAX_PROMISES ? [...p, i] : p));
  const status = (met: boolean | undefined) => (met === undefined ? 'Open' : met ? 'On track' : 'Behind');

  return (
    <div className="card">
      <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between' }}>
        <span>{OWNER_NAMES[owner.type]}</span>
        <span className="preview-sub">Job security {owner.security}/100</span>
      </div>
      {current && (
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
              {!open && state.day > 0 && (
                <span className="preview-sub" style={{ marginLeft: 'auto' }}>
                  {status(goalMet(state, current, goal))}
                </span>
              )}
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
      {current && current.promises.length > 0 && (
        <ul className="preview-list">
          {current.promises.map((p, i) => (
            <li key={i}>
              <strong style={{ minWidth: 90 }}>Promise</strong>
              <span>{describePromise(state, p)}</span>
              <span className="preview-sub" style={{ marginLeft: 'auto' }}>
                {status(promiseKept(state, p))}
              </span>
            </li>
          ))}
        </ul>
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
