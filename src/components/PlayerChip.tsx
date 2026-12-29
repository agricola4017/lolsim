import React from 'react';
import { Player } from '../types';
import { ROLE_INK } from './StatWheel';

/** The start of a player's row: a role badge over the age. A bench slot still shows the player's own role. */
export const PlayerChip: React.FC<{ player: Player; size?: number; role?: string }> = ({ player, size = 40, role }) => {
  const slot = (role && role !== 'BN' ? role : player.role) as Player['role'];
  return (
    <span className="player-chip" style={{ width: size }}>
      <span className="badge role-badge" style={{ background: ROLE_INK[slot] }}>
        {slot}
      </span>
      <strong>
        <small>age </small>
        {player.age}
      </strong>
    </span>
  );
};
