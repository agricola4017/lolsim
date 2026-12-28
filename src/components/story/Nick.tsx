import React from 'react';
import { nicknameOf } from '../../engine/story/nicknames';
import { Player } from '../../types';

/** A player's nickname, set after their tag. Nothing when they have none. */
export const Nick: React.FC<{ player: Player | undefined }> = ({ player }) =>
  nicknameOf(player) ? (
    <span className="nick" title={player!.epithet!.why}>“{nicknameOf(player)}”</span>
  ) : null;
