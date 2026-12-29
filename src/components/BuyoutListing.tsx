import React, { useState } from 'react';
import { Tag } from 'lucide-react';
import { domesticBids } from '../engine/listings';
import { shopPlayerAbroad } from '../engine/transfers';
import { potText } from '../engine/scouting';
import { LeagueState } from '../types';
import { formatMoney } from '../utils/format';

interface Props {
  state: LeagueState;
  onSellHome: (pid: number, tid: number) => void;
  onSellAbroad?: (pid: number, clubId: string) => void;
  onSelectPlayer: (pid: number) => void;
}

/** Put one of your players up for buyout and see who bids, at home and abroad. */
export const BuyoutListing: React.FC<Props> = ({ state, onSellHome, onSellAbroad, onSelectPlayer }) => {
  const [listed, setListed] = useState<number | null>(null);
  if (state.phase !== 'FREE_AGENCY' || state.settings.spectatorMode) return null;
  const roster = state.players
    .filter((p) => p.tid === state.userTid)
    .sort((a, b) => a.rosterSlot - b.rosterSlot || b.ratings.ovr - a.ratings.ovr);
  const full = roster.length > 5;

  return (
    <details className="card">
      <summary className="card-title" style={{ cursor: 'pointer', marginBottom: 0 }}>
        <span className="row-wrap" style={{ gap: 6 }}>
          <Tag size={15} />
          List your players for buyout
        </span>
      </summary>
      <p className="preview-sub" style={{ margin: '8px 0' }}>
        {full
          ? 'Clubs here and abroad can bid. You get the fee and drop the salary.'
          : 'Sign a sixth player first, so your lineup stays full.'}
      </p>
      {roster.map((p) => {
        const open = listed === p.pid;
        const home = open ? domesticBids(state, p.pid) : [];
        const abroad = open && onSellAbroad ? shopPlayerAbroad(state, p.pid) : [];
        return (
          <div key={p.pid} className="stack" style={{ gap: 6, padding: '6px 0', borderTop: '1px solid var(--border)' }}>
            <div className="row-wrap" style={{ justifyContent: 'space-between', gap: 8, flexWrap: 'nowrap' }}>
              <span style={{ minWidth: 0 }}>
                <button type="button" className="player-link" data-pid={p.pid} onClick={() => onSelectPlayer(p.pid)}>
                  {p.ign}
                </button>
                <span className="preview-sub">
                  {' '}
                  {p.role} · {p.ratings.ovr}/{potText(state, p)} · {formatMoney(p.contract.amount)}
                </span>
              </span>
              <button
                type="button"
                className={`btn btn-sm${open ? ' btn-primary' : ''}`}
                style={{ minHeight: 36 }}
                disabled={!full}
                onClick={() => setListed(open ? null : p.pid)}
              >
                {open ? 'Unlist' : 'List'}
              </button>
            </div>
            {open && home.length + abroad.length === 0 && (
              <p className="preview-sub" style={{ margin: 0 }}>
                No club is bidding for {p.ign}.
              </p>
            )}
            {open &&
              [
                ...home.map((b) => ({
                  key: `t${b.team.tid}`,
                  name: b.team.name,
                  note: b.upgrade > 0 ? `+${b.upgrade} OVR for them` : 'Fills a gap for them',
                  fee: b.fee,
                  sell: () => onSellHome(p.pid, b.team.tid),
                })),
                ...abroad.map((b) => ({
                  key: b.club.id,
                  name: `${b.club.name} (${b.league})`,
                  note: b.reason,
                  fee: b.fee,
                  sell: () => onSellAbroad!(p.pid, b.club.id),
                })),
              ].map((bid) => (
                <div key={bid.key} className="scout-bid">
                  <span style={{ minWidth: 0 }}>
                    <strong>{bid.name}</strong>
                    <span className="preview-sub scout-verdict">{bid.note}</span>
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    style={{ minHeight: 36, whiteSpace: 'nowrap' }}
                    onClick={() => {
                      bid.sell();
                      setListed(null);
                    }}
                  >
                    Sell {formatMoney(bid.fee)}
                  </button>
                </div>
              ))}
          </div>
        );
      })}
    </details>
  );
};
