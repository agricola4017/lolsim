import React from 'react';
import { Player } from '../types';
import { ROLE_INK } from './StatWheel';

/** The start of a player's row: the role over the age. */
export const PlayerChip: React.FC<{ player: Player; size?: number; role?: string }> = ({ player, size = 40, role }) => {
  const slot = role ?? player.role;
  return (
    <span className="player-chip" style={{ width: size }}>
      <b style={{ color: ROLE_INK[slot as Player['role']] ?? 'var(--text-muted)' }}>{slot}</b>
      <strong>
        <small>age </small>
        {player.age}
      </strong>
    </span>
  );
};
