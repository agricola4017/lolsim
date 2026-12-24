import React from 'react';
import { GameRecord, LeagueState } from '../types';
import { getGameBadges } from '../engine/playerGameBadges';

/** "Highlights" card shown on the post-match screen with each standout player performance. */
export const GameHighlights: React.FC<{
  game: GameRecord;
  state: LeagueState;
  onSelectPlayer: (pid: number) => void;
}> = ({ game, state, onSelectPlayer }) => {
  const rows = [...getGameBadges(game).values()]
    .filter((r) => r.badges.some((b) => b.weight > 2))
    .sort((a, b) => b.badges.reduce((s, x) => s + x.weight, 0) - a.badges.reduce((s, x) => s + x.weight, 0))
    .slice(0, 6);
  if (rows.length === 0) return null;
  const abbrev = (tid: number) => state.teams.find((t) => t.tid === tid)?.abbrev ?? '';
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
              <button type="button" className="player-link" style={{ fontWeight: 800 }} onClick={() => onSelectPlayer(r.pid)}>{r.ign}</button>
              <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{abbrev(r.tid)} · {r.champName}</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              {r.badges.filter((b) => b.weight > 1).map((b) => (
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
