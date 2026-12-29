import React, { useMemo } from 'react';
import { getStandings } from '../../engine/league';
import { HeroProps, Logo } from './shared';

/** Super-condensed Home standings showing rank, movement vs prior match day, and W-L record. */
export const MiniStandingsCard: React.FC<Pick<HeroProps, 'state' | 'onNavigate'>> = ({
  state,
  onNavigate,
}) => {
  const noGames = state.phase === 'PRESEASON' && state.teams.every((t) => t.wins + t.losses === 0);
  const standings = useMemo(() => (noGames ? [] : getStandings(state)), [state, noGames]);
  if (noGames || standings.length === 0) return null;

  const prev = state.prevStandingsRanks;
  const highlightMine = !state.settings.spectatorMode && !state.owner?.jobOffers;
  const split = Math.ceil(standings.length / 2);
  const leftRows = standings.slice(0, split);
  const rightRows = standings.slice(split);

  const renderCol = (label: string, rows: typeof standings, startRank: number) => (
    <div className="mini-standings-col">
      <div className="mini-standings-head">{label}</div>
      {rows.map((t, idx) => {
        const rank = startRank + idx;
        const delta = prev?.[t.tid] !== undefined ? prev[t.tid] - rank : 0;
        const isMine = highlightMine && t.tid === state.userTid;
        const isCut = standings.length > 12 && rank === 6;
        return (
          <button
            key={t.tid}
            type="button"
            className={`mini-standings-row${isMine ? ' mine' : ''}${isCut ? ' playoff-cut' : ''}`}
            onClick={() => onNavigate('roster', t.tid)}
            title={`${t.name} (${t.wins}-${t.losses})`}
          >
            <span className="mini-standings-rank">{rank}</span>
            <Logo team={t} size={15} />
            <span className="mini-standings-abbrev">{t.abbrev}</span>
            <span className="mini-standings-delta">
              {delta > 0 ? (
                <span className="ovr-up">▲{delta}</span>
              ) : delta < 0 ? (
                <span className="ovr-down">▼{-delta}</span>
              ) : (
                <span className="mini-standings-flat">{prev ? '·' : ''}</span>
              )}
            </span>
            <span className="mini-standings-rec">
              {t.wins}-{t.losses}
            </span>
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="card" aria-label="Standings snapshot">
      <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
        <strong style={{ fontSize: 13 }}>Standings</strong>
        <button type="button" className="player-link" onClick={() => onNavigate('standings')}>
          Full table
        </button>
      </div>
      <div className="mini-standings-grid">
        {renderCol(standings.length > 12 ? 'Top 8 · PO 1–6' : 'Playoffs', leftRows, 1)}
        {rightRows.length > 0 && renderCol('Outside', rightRows, split + 1)}
      </div>
    </div>
  );
};
