import React, { useMemo } from 'react';
import { teamDuos } from '../../engine/story/combos';
import { LeagueState } from '../../types';

/** A club's pairings: what kind each is, how it does and how close it is to a play of its own. */
export const DuoCard: React.FC<{ state: LeagueState; tid: number; onSelectPlayer: (pid: number) => void }> = ({
  state,
  tid,
  onSelectPlayer,
}) => {
  const duos = useMemo(() => teamDuos(state, tid), [state, tid]);
  if (duos.length === 0) return null;
  const player = (pid: number, ign: string) => (
    <button type="button" className="player-link" data-pid={pid} onClick={() => onSelectPlayer(pid)}>
      {ign}
    </button>
  );
  return (
    <div className="card">
      <div className="card-title">Duos</div>
      <div className="duo-grid">
        {duos.map((d) => (
          <div key={`${d.a.pid}-${d.b.pid}`} className={`duo${d.play ? ' signature' : ''}`}>
            <span className="preview-sub">{d.label}</span>
            <strong>{d.name}</strong>
            <span>
              {player(d.a.pid, d.a.ign)} + {player(d.b.pid, d.b.ign)}
              {d.games > 0 && <span className="preview-sub"> {d.wins}-{d.games - d.wins}</span>}
            </span>
            <span className="preview-sub">{d.line}</span>
            {d.play ? (
              <span className="duo-play">★ {d.play}</span>
            ) : (
              <span className="duo-bond" title={`${Math.round(d.bond * 100)}% of the way to a signature play`}>
                <span style={{ width: `${Math.round(d.bond * 100)}%` }} />
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
