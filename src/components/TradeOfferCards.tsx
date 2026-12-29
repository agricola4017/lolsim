import { DeadlineHour } from './DeadlineHour';
import { Who } from './story/Who';
import { marketLine } from '../engine/story/spot';
import React, { useState } from 'react';
import { LeagueState } from '../types';
import { potText } from '../engine/scouting';

interface Props {
  state: LeagueState;
  onAccept: (offerId: string) => { ok: boolean; error?: string };
  onDecline: (offerId: string) => void;
  /** Open the trade machine to propose something else. */
  onCounter: (partnerTid: number) => void;
  onSelectPlayer: (pid: number) => void;
}

export const TradeOfferCards: React.FC<Props> = ({ state, onAccept, onDecline, onCounter, onSelectPlayer }) => {
  const [error, setError] = useState<string>();
  const offers = state.tradeOffers ?? [];
  if (offers.length === 0) return null;

  const players = (pids: number[]) =>
    pids.map((pid) => {
      const p = state.players.find((x) => x.pid === pid);
      if (!p) return null;
      return (
        <span key={pid}>
          <button type="button" className="player-link" data-pid={pid} onClick={() => onSelectPlayer(pid)}>
            {p.ign}
          </button>
          <Who player={p} />{' '}
          <span className="preview-sub">
            {p.role} · {p.ratings.ovr}/{potText(state, p)} · age {p.age} · ${p.contract.amount}K
          </span>
          <span className="market-line">{marketLine(state, p)}</span>
        </span>
      );
    });

  return (
    <div className="card">
      <div className="card-title">Deadline hour: trade offers</div>
      {error && <p className="pick-result wrong">{error}</p>}
      <DeadlineHour
        state={state}
        offers={offers}
        renderOffer={(offer) => {
          const team = state.teams.find((t) => t.tid === offer.fromTid);
          return (
            <div className="preview-list deadline-card">
              <strong>{team?.abbrev}</strong>
              <span>offers</span> {players(offer.gives)}
              <span>for</span> {players(offer.wants)}
              <span className="row-wrap" style={{ marginLeft: 'auto', gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => setError(onAccept(offer.id).error)}
                >
                  Accept
                </button>
                <button type="button" className="btn btn-sm" onClick={() => onCounter(offer.fromTid)}>
                  Counter
                </button>
                <button type="button" className="btn btn-sm" onClick={() => onDecline(offer.id)}>
                  Decline
                </button>
              </span>
            </div>
          );
        }}
      />
      <p className="preview-sub">Offers lapse at the next match day.</p>
    </div>
  );
};
