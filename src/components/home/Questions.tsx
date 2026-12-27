import React, { useRef } from 'react';
import { pendingQuestions, PendingQuestion, QuestionId } from '../../engine/pendingQuestions';
import { LeagueState } from '../../types';

/** Questions whose card says what came of the answer. */
const TELLS: QuestionId[] = ['press', 'evening', 'mystery', 'trip', 'scrim', 'prophecy', 'origin'];

/**
 * Everything waiting on an answer, soonest to expire first. Urgent expiring decisions stay
 * top-level (first open, rest folded); non-expiring optional invitations fold cleanly underneath
 * whenever an urgent decision is waiting.
 */
export const Questions: React.FC<{
  state: LeagueState;
  asked: PendingQuestion[];
  cards: Partial<Record<QuestionId, React.ReactNode>>;
}> = ({ state, asked, cards }) => {
  const now = `${state.season}-${state.phase}-${state.day}`;
  const seen = useRef<{ now: string; ids: QuestionId[] }>({ now, ids: [] });
  if (seen.current.now !== now) seen.current = { now, ids: [] };
  const shown = asked.filter((q) => cards[q.id]);
  const answered = seen.current.ids.filter((id) => !shown.some((q) => q.id === id));
  for (const q of shown) {
    if (TELLS.includes(q.id) && !seen.current.ids.includes(q.id)) seen.current.ids.push(q.id);
  }

  const urgentIds = new Set(pendingQuestions(state).map((q) => q.id));
  const urgent = shown.filter((q) => urgentIds.has(q.id));
  const optional = shown.filter((q) => !urgentIds.has(q.id));

  return (
    <>
      {answered.map((id) => (
        <div key={id} className="home-slot">
          {cards[id]}
        </div>
      ))}
      {urgent.map((q, i) =>
        i === 0 ? (
          <div key={q.id} id={`q-${q.id}`} className="home-slot">
            {cards[q.id]}
          </div>
        ) : (
          <details key={q.id} id={`q-${q.id}`} className="home-question">
            <summary>{q.label}</summary>
            {cards[q.id]}
          </details>
        )
      )}
      {optional.length > 0 &&
        (urgent.length > 0 ? (
          <details className="home-question home-question-optional">
            <summary>Optional invitations ({optional.length})</summary>
            <div className="stack" style={{ marginTop: 8 }}>
              {optional.map((q) => (
                <details key={q.id} id={`q-${q.id}`} className="home-question home-question-optional">
                  <summary>{q.label}</summary>
                  {cards[q.id]}
                </details>
              ))}
            </div>
          </details>
        ) : (
          <>
            <div className="home-optional-label">Optional</div>
            {optional.map((q, i) =>
              i === 0 ? (
                <div key={q.id} id={`q-${q.id}`} className="home-slot">
                  {cards[q.id]}
                </div>
              ) : (
                <details key={q.id} id={`q-${q.id}`} className="home-question home-question-optional">
                  <summary>{q.label}</summary>
                  {cards[q.id]}
                </details>
              )
            )}
          </>
        ))}
    </>
  );
};
