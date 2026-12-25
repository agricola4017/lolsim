import React from 'react';
import { GameRecord } from '../types';
import { MatchTeam } from '../utils/matchLookup';
import { TeamLogo } from './TeamLogo';

/** One match of a series, such as "G1 ABC 18–11", with the winner's logo and kills first. */
export const SeriesGameChip: React.FC<{
  number: number;
  game?: GameRecord;
  winner?: MatchTeam;
  /** Leaves out the winner's name and the kills, for narrow bracket cards. */
  compact?: boolean;
  onClick: () => void;
}> = ({ number, game, winner, compact, onClick }) => {
  const kills = game && (game.blue.won ? [game.blue, game.red] : [game.red, game.blue]);
  return (
    <button
      type="button"
      className="btn btn-sm"
      style={{ minHeight: 26, padding: '2px 7px', fontSize: 11, gap: 4 }}
      onClick={onClick}
      title={winner ? `Game ${number}: ${winner.name} won` : `Open game ${number}`}
    >
      G{number}
      {kills && winner && (
        <>
          <TeamLogo
            abbrev={winner.abbrev}
            color={winner.color}
            secondaryColor={winner.secondaryColor}
            icon={winner.icon}
            size={14}
          />
          {!compact && (
            <>
              <strong>{winner.abbrev}</strong>
              <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                {kills[0].kills}–{kills[1].kills}
              </span>
            </>
          )}
        </>
      )}
    </button>
  );
};
