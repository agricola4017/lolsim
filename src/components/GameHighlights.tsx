import React from 'react';
import { GamePlayerBox, GameRecord } from '../types';
import { getGameBadges } from '../engine/playerGameBadges';

/** Standout performances of a finished match, shown with its box score. */
export const GameHighlights: React.FC<{
  game: GameRecord;
  abbrevOf: (tid: number) => string;
  renderName: (p: GamePlayerBox) => React.ReactNode;
}> = ({ game, abbrevOf, renderName }) => {
  const boxes = [...game.blue.players, ...game.red.players];
  const rows = [...getGameBadges(game).values()]
    .filter((r) => r.badges.length > 0)
    .sort((a, b) => b.badges[0].weight - a.badges[0].weight);
  if (rows.length === 0) return null;
  return (
    <div className="card">
      <div className="card-title">
        <span>Game Highlights</span>
        <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 500 }}>Standout performances</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 10 }}>
        {rows.map((r) => (
          <div key={r.pid} style={{ border: '1px solid var(--border)', borderRadius: 8, padding: '8px 10px', background: 'var(--bg-surface-alt)' }}>
            <div className="row-wrap" style={{ gap: 6, marginBottom: 4 }}>
              {renderName(boxes.find((p) => p.pid === r.pid)!)}
              <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{abbrevOf(r.tid)} · {r.champName}</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              {r.badges.map((b) => (
                <div key={b.id} style={{ fontSize: 12.5 }}>
                  <span style={{ marginRight: 5 }}>{b.icon}</span>
                  <strong>{b.label}</strong>
                  <span style={{ color: 'var(--text-muted)' }}> — {b.desc}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
