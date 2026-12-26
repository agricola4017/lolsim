import React from 'react';
import { Player } from '../types';

/** Season-over-season OVR (and optionally POT) change shown as a +/- chip. */
export const OvrDelta: React.FC<{ player: Player; stat?: 'ovr' | 'pot' }> = ({ player, stat = 'ovr' }) => {
  const cur = player.ratings;
  const prev = [...(player.ratingsHistory ?? [])].reverse().find((r) => r.season < cur.season);
  if (!prev) return null;
  const d = cur[stat] - prev[stat];
  if (d === 0) return <span style={{ fontSize: 10.5, marginLeft: 3, color: 'var(--text-muted)' }} title={`No change vs Season ${prev.season}`}>±0</span>;
  return (
    <span
      style={{ fontSize: 10.5, fontWeight: 700, marginLeft: 3, color: d > 0 ? 'var(--accent-green)' : 'var(--accent-red)' }}
      title={`${stat.toUpperCase()} ${prev[stat]} → ${cur[stat]} vs Season ${prev.season}`}
    >
      {d > 0 ? '+' : ''}{d}
    </span>
  );
};
