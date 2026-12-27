import React from 'react';
import { Mic } from 'lucide-react';
import { ANALYSTS } from '../engine/analysts';
import { answerPress, openPress } from '../engine/pressQuotes';
import { LeagueState } from '../types';

export interface PressQuoteCardProps {
  state: LeagueState;
  /** When passed (e.g. inside GameView), scope card strictly to this match. */
  gid?: number;
  onChange: (make: (prev: LeagueState) => LeagueState) => void;
}

/** Post-match press desk: 1-tap contextual quotes and immediate narrative receipt. */
export const PressQuoteCard: React.FC<PressQuoteCardProps> = ({ state, gid, onChange }) => {
  const pending = openPress(state);
  const latest = state.press?.latest;

  const showPending = pending && (gid === undefined || pending.gid === gid);
  const showReceipt =
    !showPending &&
    latest &&
    latest.season === state.season &&
    (gid !== undefined ? latest.gid === gid : latest.day === state.day);

  if (showPending && pending) {
    return (
      <div className="card press-card">
        <div className="press-eyebrow">
          <Mic size={13} aria-hidden="true" />
          <span>Post-Match Press Desk</span>
        </div>
        <p className="press-prompt">{pending.promptLine}</p>
        <div className="stack" style={{ gap: 8 }}>
          {pending.choices.map((c) => (
            <button
              key={c.id}
              type="button"
              className="choice press-choice"
              onClick={() => onChange((prev) => answerPress(prev, c.id))}
            >
              <strong>{c.label}</strong>
              <span className="press-quote">{c.quote}</span>
              <span className="preview-sub">
                {c.gives}
                {c.costs ? ` · Cost: ${c.costs}` : ''}
              </span>
            </button>
          ))}
        </div>
        <div style={{ marginTop: 8 }}>
          <button
            type="button"
            className="player-link preview-sub"
            onClick={() => onChange((prev) => answerPress(prev, 'dismiss'))}
          >
            No comment
          </button>
        </div>
      </div>
    );
  }

  if (showReceipt && latest) {
    const analyst = ANALYSTS.find((a) => a.id === latest.analystId);
    return (
      <div className="card press-card press-receipt">
        <div className="press-eyebrow">
          <Mic size={13} aria-hidden="true" />
          <span>Press Desk Reaction</span>
        </div>
        <p style={{ margin: '0 0 4px', fontSize: 13.5 }}>
          <strong>{latest.headline}</strong>
        </p>
        <p className="preview-sub" style={{ margin: '0 0 6px' }}>
          {latest.rippleSummary}
        </p>
        {analyst && (
          <div className="press-analyst-take">
            <strong>{analyst.name}:</strong> “{latest.analystTake}”
          </div>
        )}
      </div>
    );
  }

  return null;
};
