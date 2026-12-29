import React from 'react';
import { nicknameOf } from '../../engine/story/nicknames';
import { personaOf } from '../../engine/story/persona';
import { Player } from '../../types';
import { Nick } from './Nick';

/** Who a player is in a word or two: their nickname once they have one, and until then what kind of player they are. */
export const Who: React.FC<{ player: Player | undefined }> = ({ player }) => {
  if (!player) return null;
  if (nicknameOf(player)) return <Nick player={player} />;
  return <span className="who">{personaOf(player).title}</span>;
};
