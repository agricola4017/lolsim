import React from 'react';
import { Crest } from './world/ClubRow';
import { openIntlBid } from '../engine/transfers';
import { LeagueState } from '../types';
import { formatMoney } from '../utils/format';

interface Props {
  state: LeagueState;
  onAnswer: (accept: boolean) => void;
  onSelectPlayer: (pid: number) => void;
  onNavigate?: (target: string) => void;
}

/** An abroad club wants to buy out one of the user's starters. */
export const IntlBidCard: React.FC<Props> = ({ state, onAnswer, onSelectPlayer, onNavigate }) => {
  const open = openIntlBid(state);
  if (!open) return null;
  const { offer, player, club } = open;

  return (
    <div className="card" style={{ borderColor: 'var(--accent-blue)' }}>
      <div className="card-title">
        <span>International transfer bid</span>
        <span className="badge" style={{ background: 'rgba(37, 99, 235, 0.14)', color: 'var(--accent-blue)' }}>
          {offer.league}
        </span>
      </div>
      <div className="row-wrap" style={{ gap: 10, alignItems: 'center', marginBottom: 8 }}>
        <Crest club={club} size={32} />
        <div>
          <div style={{ fontSize: 14 }}>
            {onNavigate ? (
              <button
                type="button"
                className="player-link"
                onClick={() => onNavigate(`world/${club.id}`)}
              >
                <strong>{club.name}</strong>
              </button>
            ) : (
              <strong>{club.name}</strong>
            )}{' '}
            bid <strong>{formatMoney(offer.fee)}</strong> for{' '}
            <button
              type="button"
              className="player-link"
              data-pid={player.pid}
              onClick={() => onSelectPlayer(player.pid)}
            >
              <strong>{player.ign}</strong>
            </button>
          </div>
          <div className="preview-sub">
            {player.role} · Age {player.age} · {player.ratings.ovr} OVR · {offer.reason}
          </div>
        </div>
      </div>
      <p className="preview-sub" style={{ margin: '0 0 10px' }}>
        Accepting adds {formatMoney(offer.fee)} straight to club cash and sends {player.ign} to {club.name}. If you ignore this bid, it expires safely as a rejection.
      </p>
      <div className="row-wrap" style={{ gap: 8 }}>
        <button
          type="button"
          className="btn btn-primary"
          style={{ minHeight: 44 }}
          onClick={() => onAnswer(true)}
        >
          Accept {formatMoney(offer.fee)}
        </button>
        <button
          type="button"
          className="btn"
          style={{ minHeight: 44 }}
          onClick={() => onAnswer(false)}
        >
          Reject
        </button>
      </div>
    </div>
  );
};
