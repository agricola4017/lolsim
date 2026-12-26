import React from 'react';
import { offStyleChance, scoutingLines, userSeries, usualStyle } from '../../engine/elimination';
import { STYLE_NAMES } from '../../engine/meta';
import { armPlay, currentBook, handOf, handSize, knockoutRound, nextPlay, ownedPlays, togglePlay } from '../../engine/round2/playbook';
import { LeagueState } from '../../types';

/** Bring three plays to a series, or five to the whole Worlds knockout, and before each game spend one or save them. */
export const PlaybookCard: React.FC<{
  state: LeagueState;
  onChange: (change: (state: LeagueState) => LeagueState) => void;
}> = ({ state, onChange }) => {
  const series = userSeries(state);
  if (!series) return null;
  const book = currentBook(state, series.id);
  const cards = ownedPlays(state, series);
  const held = handOf(state, series);
  const hand = held.flatMap((id) => cards.find((c) => c.id === id) ?? []);
  const armed = nextPlay(state, series)?.id;
  const locked = Boolean(book?.spent.length);
  const size = handSize(state, series.id);
  const knockout = knockoutRound(state, series.id);
  const left = hand.filter((c) => !book?.spent.includes(c.id)).length;

  return (
    <div className="card">
      <div className="card-title">
        {series.name} vs {series.them.abbrev}: the Playbook
      </div>
      {knockout !== undefined && (
        <p style={{ margin: '0 0 6px', fontSize: 13 }}>
          <strong>
            {left} of {size} calls left for the whole knockout.
          </strong>{' '}
          {knockout === 2 ? 'This is the final: use them.' : 'Burn them now or save them for later rounds.'}
        </p>
      )}
      {scoutingLines(state, series).map((line) => (
        <p key={line} style={{ margin: '0 0 4px', fontSize: 12.5 }}>
          {line}
        </p>
      ))}
      <p className="preview-sub" style={{ margin: '0 0 6px' }}>
        They open with {STYLE_NAMES[usualStyle(series.them)]} {Math.round((1 - offStyleChance(state, series.them)) * 100)}% of the
        time. After a win they keep their style 85% of the time, after a loss 40%.
      </p>

      {hand.length > 0 && (
        <>
          <p style={{ margin: '8px 0 4px', fontSize: 13 }}>Next game, spend:</p>
          <div className="row-wrap">
            {hand.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`btn btn-sm ${armed === c.id ? 'btn-primary' : ''}`}
                aria-pressed={armed === c.id}
                disabled={book?.spent.includes(c.id)}
                title={c.detail}
                onClick={() => onChange((s) => armPlay(s, c.id))}
              >
                {c.name}
                {book?.spent.includes(c.id) ? ' (used)' : ''}
              </button>
            ))}
            <button
              type="button"
              className={`btn btn-sm ${armed ? '' : 'btn-primary'}`}
              aria-pressed={!armed}
              onClick={() => onChange((s) => armPlay(s))}
            >
              Save them
            </button>
          </div>
        </>
      )}

      <p className="preview-sub" style={{ margin: '6px 0 0' }}>
        {knockout === undefined
          ? 'Leave it alone and your plays go in from left to right.'
          : 'Leave it alone and your coach spends two in the quarterfinal, one in the semifinal and two in the final.'}
      </p>
      <details style={{ marginTop: 8 }}>
        <summary style={{ cursor: 'pointer', fontSize: 13 }}>
          Your hand: {hand.length} of {size}
          {locked ? ' (fixed)' : ''}
        </summary>
        <ul className="preview-list">
          {cards.map((c) => (
            <li key={c.id} style={{ flexWrap: 'wrap' }}>
              <button
                type="button"
                className={`btn btn-sm ${held.includes(c.id) ? 'btn-primary' : ''}`}
                aria-pressed={held.includes(c.id)}
                disabled={locked || (!held.includes(c.id) && hand.length >= size)}
                onClick={() => onChange((s) => togglePlay(s, c.id))}
              >
                {c.name}
              </button>
              <span className="preview-sub">{c.detail}</span>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
};
