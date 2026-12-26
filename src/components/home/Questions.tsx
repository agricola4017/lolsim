import React from 'react';
import { PendingQuestion, QuestionId } from '../../engine/pendingQuestions';

/** Cards waiting on an answer, soonest to expire first. The first is open, the rest one line each. */
export const Questions: React.FC<{
  pending: PendingQuestion[];
  cards: Partial<Record<QuestionId, React.ReactNode>>;
}> = ({ pending, cards }) => (
  <>
    {pending
      .filter((q) => cards[q.id])
      .map((q, i) =>
        i === 0 ? (
          <div key={q.id} className="home-slot">
            {cards[q.id]}
          </div>
        ) : (
          <details key={q.id} className="home-question">
            <summary>{q.label}</summary>
            {cards[q.id]}
          </details>
        )
      )}
  </>
);
