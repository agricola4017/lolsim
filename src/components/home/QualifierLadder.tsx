import React from 'react';
import { qualifierPlaces, worldsEntrants } from '../../engine/qualifier';
import { LeagueState, Qualifier } from '../../types';
import { Logo, teamOf } from './shared';

/** The qualifier from its first round to its last, with who has gone through. */
export const QualifierLadder: React.FC<{
  state: LeagueState;
  qualifier: Qualifier;
  onSelectGame?: (gid: number) => void;
  /** Buttons for a series that can be played now. */
  actions?: (seriesId: string) => React.ReactNode;
}> = ({ state, qualifier, onSelectGame, actions }) => {
  const rounds = [...new Set(qualifier.series.map((s) => s.roundName))];
  const through = worldsEntrants(qualifier);
  const places = qualifierPlaces(qualifier);
  const side = (tid: number, place: number, won: boolean) =>
    tid < 0 ? (
      <span className="ladder-side preview-sub">To be decided</span>
    ) : (
      <span className={`ladder-side${won ? ' won' : ''}${tid === state.userTid ? ' mine' : ''}`}>
        <Logo team={teamOf(state, tid)} size={16} /> {teamOf(state, tid).abbrev} <small>#{place}</small>
      </span>
    );
  return (
    <div className="ladder">
      <p className="preview-sub">
        Through to Worlds: {through.map((tid) => teamOf(state, tid).abbrev).join(', ')}
        {through.length < places && ` and ${places - through.length} more`}
      </p>
      {rounds.map((round) => (
        <div key={round}>
          <div className="ladder-round">{round}</div>
          {qualifier.series
            .filter((s) => s.roundName === round)
            .map((s) => {
              const ready = s.highSeedTid >= 0 && s.lowSeedTid >= 0;
              const last = s.gids[s.gids.length - 1];
              return (
                <div key={s.id} className="ladder-series">
                  {side(s.highSeedTid, s.highSeed, s.winnerTid === s.highSeedTid && s.winnerTid !== undefined)}
                  <strong className="ladder-score">{ready ? `${s.highWins}–${s.lowWins}` : 'v'}</strong>
                  {side(s.lowSeedTid, s.lowSeed, s.winnerTid === s.lowSeedTid && s.winnerTid !== undefined)}
                  {onSelectGame && last !== undefined && (
                    <button type="button" className="btn btn-sm" onClick={() => onSelectGame(last)}>
                      Last game
                    </button>
                  )}
                  {ready && s.winnerTid === undefined && actions?.(s.id)}
                </div>
              );
            })}
        </div>
      ))}
    </div>
  );
};
