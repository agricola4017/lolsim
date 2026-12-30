import React from 'react';
import { playersToWatch } from '../engine/rivalView';
import { LeagueState } from '../types';
import { PlayerChip } from './PlayerChip';

/** A few players at other clubs with something on the line. */
export const RivalWatchCard: React.FC<{ state: LeagueState; onSelectPlayer: (pid: number) => void }> = ({
  state,
  onSelectPlayer,
}) => {
  const watched = playersToWatch(state);
  if (watched.length === 0) return null;
  return (
    <div className="card">
      <div className="card-title">Rivals to watch</div>
      {watched.map(({ player, thread }) => (
        <div key={player.pid} className="follow-row">
          <PlayerChip player={player} size={32} />
          <div className="follow-text">
            <div className="row-wrap" style={{ gap: 6 }}>
              <button type="button" className="player-link" data-pid={player.pid} onClick={() => onSelectPlayer(player.pid)}>
                {player.ign}
              </button>
              <span className="preview-sub">{state.teams.find((t) => t.tid === player.tid)?.abbrev}</span>
              <strong style={{ fontSize: 12.5 }}>{thread.title}</strong>
            </div>
            <span className="preview-sub">{thread.line}</span>
          </div>
        </div>
      ))}
    </div>
  );
};
