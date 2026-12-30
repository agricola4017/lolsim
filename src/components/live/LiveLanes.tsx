import React from 'react';
import { GameRecord } from '../../types';
import { LiveGame } from '../../utils/liveGame';
import { SubMark } from '../SubMark';

/** The five lane duels side by side: who is ahead in each, and by how much. */
export const LiveLanes: React.FC<{ game: GameRecord; live: LiveGame }> = ({ game, live }) => (
  <div className="card lv-lanes" aria-label="Lane duels">
    {game.blue.players.slice(0, 5).map((b, i) => {
      const r = game.red.players[i];
      if (!r) return null;
      const diff = live.blue.players[i].gold - live.red.players[i].gold;
      const ahead = diff > 250 ? 'blue' : diff < -250 ? 'red' : 'even';
      const line = (kda?: [number, number, number]) => (kda ? kda.join('/') : '–');
      return (
        <div key={b.pid} className={`lv-lane ${ahead}`}>
          <span className="lv-lane-role">{b.role}</span>
          <b className="blue" data-hover-pid={b.pid}>{b.ign}<SubMark line={b} /></b>
          <span>{line(live.blue.players[i].kda)}</span>
          <strong className="lv-lane-gap">{ahead === 'even' ? 'even' : `${diff > 0 ? '▲' : '▼'} ${(Math.abs(diff) / 1000).toFixed(1)}k`}</strong>
          <b className="red" data-hover-pid={r.pid}>{r.ign}<SubMark line={r} /></b>
          <span>{line(live.red.players[i].kda)}</span>
        </div>
      );
    })}
  </div>
);
