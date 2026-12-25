import React, { useState } from 'react';
import { buyoutFee, buyoutProblem, buyoutWindowOpen } from '../engine/buyouts';
import { LeagueState } from '../types';
import { formatMoney } from '../utils/format';

interface Props {
  state: LeagueState;
  onBuy: (pid: number) => void;
  onAnswerBid: (accept: boolean) => void;
  onSelectPlayer: (pid: number) => void;
}

/** The season's one buyout window, and any club bidding for your players. */
export const BuyoutCard: React.FC<Props> = ({ state, onBuy, onAnswerBid, onSelectPlayer }) => {
  const [pid, setPid] = useState(0);
  if (state.settings.spectatorMode || !buyoutWindowOpen(state)) return null;

  const bid = state.buyoutBid;
  const bidder = state.teams.find((t) => t.tid === bid?.tid);
  const wanted = state.players.find((p) => p.pid === bid?.pid && p.tid === state.userTid);
  const targets = state.players
    .filter((p) => !buyoutProblem(state, state.userTid, p.pid))
    .sort((a, b) => b.ratings.ovr - a.ratings.ovr);
  const picked = targets.find((p) => p.pid === pid) ?? targets[0];
  const used = state.teams.find((t) => t.tid === state.userTid)?.buyoutSeason === state.season;

  return (
    <div className="card">
      <div className="card-title">Buyout window</div>
      {bid && bidder && wanted && (
        <div className="row-wrap" style={{ gap: 8, marginBottom: 10 }}>
          <span>
            <strong>{bidder.abbrev}</strong> bids {formatMoney(bid.fee)} for{' '}
            <button type="button" className="player-link" data-pid={wanted.pid} onClick={() => onSelectPlayer(wanted.pid)}>
              {wanted.ign}
            </button>
          </span>
          <button type="button" className="btn btn-sm btn-primary" style={{ marginLeft: 'auto' }} onClick={() => onAnswerBid(true)}>
            Sell
          </button>
          <button type="button" className="btn btn-sm" onClick={() => onAnswerBid(false)}>
            Refuse
          </button>
        </div>
      )}
      {picked ? (
        <div className="row-wrap" style={{ gap: 8 }}>
          <select className="select" value={picked.pid} onChange={(e) => setPid(Number(e.target.value))}>
            {targets.map((p) => (
              <option key={p.pid} value={p.pid}>
                {p.ign} ({p.role} {p.ratings.ovr}, {state.teams.find((t) => t.tid === p.tid)?.abbrev}) · fee{' '}
                {formatMoney(buyoutFee(state, p))}
              </option>
            ))}
          </select>
          <button type="button" className="btn btn-sm btn-success" onClick={() => onBuy(picked.pid)}>
            Pay the fee
          </button>
        </div>
      ) : (
        <p className="preview-sub">
          {used ? 'You have used this season’s buyout.' : 'Nobody you can afford wants to move right now.'}
        </p>
      )}
      <p className="preview-sub">One a season. Bought players keep their contracts.</p>
    </div>
  );
};
