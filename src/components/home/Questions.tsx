import React, { useRef } from 'react';
import { PendingQuestion, QuestionId } from '../../engine/pendingQuestions';
import { LeagueState } from '../../types';

/** Questions whose card says what came of the answer. */
const TELLS: QuestionId[] = ['evening', 'mystery', 'trip', 'scrim', 'prophecy', 'origin'];

/**
 * Everything waiting on an answer, soonest to expire first. The first is open and the rest are one
 * line each. A question just answered stays on show with its outcome until the day moves on.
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

  return (
    <>
      {answered.map((id) => (
        <div key={id} className="home-slot">
          {cards[id]}
        </div>
      ))}
      {shown.map((q, i) =>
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
    </>
  );
};
