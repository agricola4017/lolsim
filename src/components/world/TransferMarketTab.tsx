import React, { useMemo } from 'react';
import { ArrowRightLeft } from 'lucide-react';
import { Navigate } from './ClubRow';
import { LeagueState } from '../../types';
import { formatMoney } from '../../utils/format';

export interface TransferMarketTabProps {
  state: LeagueState;
  onNavigate: Navigate;
  onSelectPlayer?: (pid: number) => void;
}

/** Who has moved between here and abroad. Buying and selling happen on the free agency screen. */
export const TransferMarketTab: React.FC<TransferMarketTabProps> = ({ state, onNavigate, onSelectPlayer }) => {
  const activeLoans = useMemo(
    () => state.players.filter((p) => p.loan && p.loan.season === state.season),
    [state.players, state.season]
  );

  const log = useMemo(() => [...(state.transferLog ?? [])].reverse(), [state.transferLog]);

  return (
    <div className="stack">
      {state.phase === 'FREE_AGENCY' && (
        <div className="card row-wrap" style={{ justifyContent: 'space-between', gap: 8 }}>
          <span style={{ fontSize: 13 }}>Players from LCK, LPL, LEC and PCS can be bought out in free agency.</span>
          <button type="button" className="btn btn-sm btn-primary" onClick={() => onNavigate('free_agents')}>
            <ArrowRightLeft size={14} aria-hidden="true" /> Free agency
          </button>
        </div>
      )}

      <div className="card home-lines">
        <div className="card-title">Active overseas academy loans ({activeLoans.length})</div>
        {activeLoans.length === 0 ? (
          <p className="preview-sub" style={{ margin: 0 }}>
            No academy prospects are currently on loan abroad.
          </p>
        ) : (
          activeLoans.map((p) => {
            const loan = p.loan!;
            const parent = state.teams.find((t) => t.tid === p.academyTid);
            return (
              <div key={p.pid} className="home-row">
                <span className="home-mark">{loan.league}</span>
                <span className="home-row-text">
                  {onSelectPlayer ? (
                    <button type="button" className="player-link" data-pid={p.pid} onClick={() => onSelectPlayer(p.pid)}>
                      {p.ign}
                    </button>
                  ) : (
                    <strong data-hover-pid={p.pid}>{p.ign}</strong>
                  )}{' '}
                  <span className="preview-sub">
                    ({parent?.abbrev ?? 'PRL'} →{' '}
                    <button type="button" className="player-link" onClick={() => onNavigate(`world/${loan.clubId}`)}>
                      {loan.clubName}
                    </button>
                    )
                  </span>
                </span>
                <span className="preview-sub">
                  {loan.matchesPlayed} GP ({loan.wins}–{loan.losses})
                </span>
              </div>
            );
          })
        )}
      </div>

      <div className="card home-lines">
        <div className="card-title">Transfer log ({log.length})</div>
        {log.length === 0 ? (
          <p className="preview-sub" style={{ margin: 0 }}>
            No cross-region transfers or loans have occurred yet.
          </p>
        ) : (
          log.map((rec) => (
            <div key={rec.id} className="home-row">
              <span
                className={`player-mark ${
                  rec.direction === 'in' ? 'green' : rec.direction === 'out' ? 'amber' : 'blue'
                }`}
              >
                {rec.direction.toUpperCase()}
              </span>
              <span className="home-row-text">
                <strong>{rec.ign}</strong>{' '}
                <span className="preview-sub">
                  {rec.role} · {rec.ovr} OVR · {rec.from} → {rec.to}
                </span>
              </span>
              <span className="preview-sub">
                {rec.fee === 0 ? 'Free' : rec.fee < 0 ? `+${formatMoney(-rec.fee)}` : formatMoney(rec.fee)}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
