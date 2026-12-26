import React from 'react';
import { answerCall, callResult, callScore, callWaiting, openCall } from '../../engine/quickCall';
import { LeagueState } from '../../types';
import { HeroProps, Logo } from './shared';

type Props = Pick<HeroProps, 'state' | 'onSelectGame' | 'onNavigate'> & {
  onChange: (make: (prev: LeagueState) => LeagueState) => void;
};

/** One small guess at a time, with the page behind the answer. */
export const QuickCallCard: React.FC<Props> = ({ state, onSelectGame, onNavigate, onChange }) => {
  const call = openCall(state);
  const last = state.r2?.call;
  const known = last?.season === state.season ? last.known : undefined;
  const result = last && callResult(state, last);
  const { right, total } = callScore(state);
  if (!call && !last) return null;

  const outcome = known ?? result;
  const mark = outcome && (
    <strong style={{ color: outcome.right ? 'var(--accent-green)' : 'var(--accent-red)' }}>{outcome.right ? 'You called it.' : 'Not this time.'}</strong>
  );

  let before: React.ReactNode = null;
  if (last && callWaiting(state)) {
    before = (
      <button type="button" className="home-row" onClick={() => onNavigate(last.view)}>
        <span className="home-row-text">
          You said <strong>{last.label}</strong>. We’ll see.
          {total > 0 && <span className="preview-sub"> {right} of {total} right so far</span>}
        </span>
        <span aria-hidden="true">›</span>
      </button>
    );
  } else if (last && outcome && (result || !call)) {
    const gid = result?.gid;
    before = (
      <button type="button" className="home-row" onClick={() => (gid !== undefined ? onSelectGame(gid) : onNavigate(last.view))}>
        <span className="home-row-text">
          {mark} {outcome.text}
          <span className="preview-sub"> {gid !== undefined ? 'Open the match' : last.viewLabel}</span>
        </span>
        <span aria-hidden="true">›</span>
      </button>
    );
  }
  if (!call && !before) return null;

  // Nothing to answer: one line is enough
  if (!call) return <div className="card home-lines">{before}</div>;

  return (
    <div className="card home-lines">
      <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
        <strong style={{ fontSize: 13 }}>{call.ask}</strong>
        {total > 0 && (
          <span className="preview-sub">
            {right} of {total} right
          </span>
        )}
      </div>
      {before}
      <div className="call-options">
        {call.options.map((o) => {
          const team = o.tid !== undefined ? state.teams.find((t) => t.tid === o.tid) : undefined;
          return (
            <button key={o.id} type="button" className="btn btn-sm" onClick={() => onChange((prev) => answerCall(prev, o.id))}>
              {team && <Logo team={team} size={16} />} {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
};
