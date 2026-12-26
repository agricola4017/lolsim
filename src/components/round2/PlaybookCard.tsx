import React from 'react';
import { scoutingLines, userSeries } from '../../engine/elimination';
import {
  armPlay,
  cardEffect,
  coachLine,
  currentBook,
  handOf,
  KEEP_AFTER_LOSS,
  KEEP_AFTER_WIN,
  KNOCKOUT_HAND,
  knockoutRound,
  nextPlay,
  ownedPlays,
  runningPlays,
  togglePlay,
} from '../../engine/round2/playbook';
import { PlayCard } from '../../engine/round2/types';
import { LeagueState } from '../../types';

/** The face of one card: its grade, name, where it comes from and what it does. */
const PlayFace: React.FC<{ card: PlayCard }> = ({ card }) => (
  <>
    <span className="play-grade">{card.grade}</span>
    <strong>{card.name}</strong>
    <span className="preview-sub">{card.detail}</span>
    <span>{cardEffect(card)}</span>
  </>
);

/** Bring three plays to the whole Worlds knockout, and before each game spend one or save them. */
export const PlaybookCard: React.FC<{
  state: LeagueState;
  onChange: (change: (state: LeagueState) => LeagueState) => void;
}> = ({ state, onChange }) => {
  const series = userSeries(state);
  const knockout = series && knockoutRound(state, series.id);
  if (!series || knockout === undefined) return null;
  const book = currentBook(state, series.id);
  const cards = ownedPlays(state, series);
  const held = handOf(state, series);
  const hand = held.flatMap((id) => cards.find((c) => c.id === id) ?? []);
  const armed = nextPlay(state, series)?.id;
  const running = runningPlays(state, series.id);
  const locked = Boolean(book?.spent.length);
  const size = KNOCKOUT_HAND;
  const left = hand.filter((c) => !book?.spent.includes(c.id)).length;

  return (
    <div className="card">
      <div className="card-title">
        {series.name} vs {series.them.abbrev}: the Playbook
      </div>
      <p style={{ margin: '0 0 6px', fontSize: 13 }}>
        <strong>
          {left} of {size} cards left for the whole knockout.
        </strong>{' '}
        {knockout === 2 ? 'This is the final: use them.' : 'Burn them now or save them for later rounds.'}
      </p>
      {scoutingLines(state, series).map((line) => (
        <p key={line} style={{ margin: '0 0 4px', fontSize: 12.5 }}>
          {line}
        </p>
      ))}
      <p className="preview-sub" style={{ margin: '0 0 6px' }}>
        {!series.started && `${coachLine(state, series)} `}
        After a win they keep their style {Math.round(KEEP_AFTER_WIN * 100)}% of the time, after a loss {Math.round(KEEP_AFTER_LOSS * 100)}%.
      </p>
      {running.map((r) => (
        <p key={r.card.id} style={{ margin: '0 0 6px', fontSize: 13 }}>
          <strong>{r.card.name}</strong> is still working: +{r.points} next game.
        </p>
      ))}

      {hand.length > 0 && (
        <>
          <p style={{ margin: '8px 0 4px', fontSize: 13 }}>Next game, spend one or save them:</p>
          <div className="play-cards">
            {hand.map((c) => {
              const used = Boolean(book?.spent.includes(c.id));
              return (
                <button
                  key={c.id}
                  type="button"
                  className={`play-card play-${c.grade}`}
                  aria-pressed={armed === c.id}
                  disabled={used}
                  onClick={() => onChange((s) => armPlay(s, c.id))}
                >
                  <PlayFace card={c} />
                  {used && <strong>Used</strong>}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            className={`btn btn-sm ${armed ? '' : 'btn-primary'}`}
            aria-pressed={!armed}
            style={{ marginTop: 8 }}
            onClick={() => onChange((s) => armPlay(s))}
          >
            Save them
          </button>
        </>
      )}

      <p className="preview-sub" style={{ margin: '6px 0 0' }}>
        The numbers are points of win chance. Leave it alone and your coach spends up to one card a round.
      </p>
      {!locked && cards.length > size && (
        <details style={{ marginTop: 8 }}>
          <summary style={{ cursor: 'pointer', fontSize: 13 }}>
            Change your hand: {hand.length} of {size} picked
          </summary>
          <div className="play-cards" style={{ marginTop: 6 }}>
            {cards.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`play-card play-${c.grade}`}
                aria-pressed={held.includes(c.id)}
                disabled={!held.includes(c.id) && hand.length >= size}
                onClick={() => onChange((s) => togglePlay(s, c.id))}
              >
                <PlayFace card={c} />
              </button>
            ))}
          </div>
        </details>
      )}
    </div>
  );
};
