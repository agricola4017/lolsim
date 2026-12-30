import React from 'react';
import { GamePlayerBox, GameRecord } from '../types';

/** Marks a player who came on for one of the first-choice five. */
export const SubMark: React.FC<{ line: GamePlayerBox }> = ({ line }) =>
  line.sub ? (
    <span className="player-mark blue" title={line.subFor ? `Substitute, on for ${line.subFor}` : 'Substitute'}>
      SUB
    </span>
  ) : null;

/** "Subs: ABC Xi on for Ken", for the top of a match log. Nothing if both sides played their first five. */
export const SubsLine: React.FC<{ game: GameRecord; names: [string, string] }> = ({ game, names }) => {
  const parts = [game.blue, game.red].flatMap((box, i) => {
    const subs = box.players.filter((p) => p.sub);
    if (subs.length === 0) return [];
    return [`${names[i]} ${subs.map((p) => (p.subFor ? `${p.ign} on for ${p.subFor}` : p.ign)).join(', ')}`];
  });
  return parts.length > 0 ? <p className="subs-line">Subs: {parts.join(' · ')}</p> : null;
};
