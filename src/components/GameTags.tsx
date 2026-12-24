import React from 'react';
import { GameRecord } from '../types';
import { getGameTags } from '../engine/gameTags';

const TONES = {
  red: '#ef4444', green: '#22c55e', amber: '#f59e0b', blue: '#3b82f6', purple: '#a78bfa', muted: 'var(--text-muted)',
} as const;

export const GameTags: React.FC<{ game: GameRecord }> = ({ game }) => {
  const tags = getGameTags(game);
  if (tags.length === 0) return null;
  return (
    <>
      {tags.map((t) => (
        <span
          key={t.id}
          className="badge"
          title={t.desc}
          style={{ marginLeft: 5, fontSize: 9.5, color: TONES[t.tone], border: `1px solid ${TONES[t.tone]}`, background: 'transparent', whiteSpace: 'nowrap' }}
        >
          {t.label}
        </span>
      ))}
    </>
  );
};
