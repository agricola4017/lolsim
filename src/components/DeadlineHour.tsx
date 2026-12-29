import React, { useEffect, useState } from 'react';
import { LeagueState, TradeOffer } from '../types';

/** Feeds already watched to the end, so coming back to one doesn't replay it. */
const watched = new Set<string>();
const TICK_MS = 900;

interface Item {
  text?: string;
  offer?: TradeOffer;
}

/** What came over the wire before the offers: what was heard, and what other clubs did. */
function wire(state: LeagueState): Item[] {
  const se = state.seasonEvents;
  const rumours = se?.season === state.season ? se.rumours.slice(-2).map((r) => r.text) : [];
  const moves = state.events
    .filter((e) => e.season === state.season && (e.type === 'trade' || e.type === 'signing') && !e.tids?.includes(state.userTid))
    .slice(-2)
    .map((e) => e.text);
  return [...rumours, ...moves].map((text) => ({ text }));
}

/** The trade day told as an hour on the clock, one line at a time, with your offers arriving in it. */
export const DeadlineHour: React.FC<{ state: LeagueState; offers: TradeOffer[]; renderOffer: (offer: TradeOffer) => React.ReactNode }> = ({
  state,
  offers,
  renderOffer,
}) => {
  const items: Item[] = [{ text: 'The window is open and phones are ringing.' }, ...wire(state), ...offers.map((offer) => ({ offer }))];
  const key = `${state.name}:${state.season}:${state.day}:${offers.map((o) => o.id).join(',')}`;
  const [shown, setShown] = useState(watched.has(key) ? items.length : 1);
  const done = shown >= items.length;

  useEffect(() => {
    if (done) {
      watched.add(key);
      return;
    }
    const timer = setTimeout(() => setShown((n) => n + 1), TICK_MS);
    return () => clearTimeout(timer);
  }, [shown, done, key]);

  return (
    <>
      <ul className="deadline-feed">
        {items.slice(0, shown).map((item, i) => (
          <li key={item.offer?.id ?? i}>
            <span className="deadline-time">{`17:${String(Math.min(59, Math.round((i * 55) / Math.max(1, items.length - 1)))).padStart(2, '0')}`}</span>
            {item.offer ? <div className="deadline-offer">{renderOffer(item.offer)}</div> : <span>{item.text}</span>}
          </li>
        ))}
      </ul>
      {!done && (
        <button type="button" className="btn btn-sm" onClick={() => setShown(items.length)}>
          Skip to the offers
        </button>
      )}
    </>
  );
};
