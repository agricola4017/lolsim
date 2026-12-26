import React from 'react';
import { worldClub } from '../../engine/worldLeagues';
import { Clash, LeagueState } from '../../types';
import { Crest, Navigate, openWorldClub } from './ClubRow';

/** The Midseason Clash, round by round. */
export const ClashBracket: React.FC<{
  state: LeagueState;
  clash: Clash;
  onNavigate: Navigate;
  onSelectGame: (gid: number) => void;
}> = ({ state, clash, onNavigate, onSelectGame }) => {
  const side = (id: string, wins: number, lost: boolean) => {
    const club = id ? worldClub(state, id) : undefined;
    if (!club) return <span className="clash-side preview-sub">To be decided</span>;
    const mine = club.tid === state.userTid && !state.settings.spectatorMode;
    return (
      <button type="button" className={`clash-side${lost ? ' lost' : ''}${mine ? ' mine' : ''}`} onClick={() => openWorldClub(onNavigate, club)}>
        <Crest club={club} size={20} />
        <span className="home-row-text">{club.name}</span>
        <strong>{wins}</strong>
      </button>
    );
  };
  return (
    <div className="clash-bracket">
      {[0, 1, 2].map((round) => {
        const series = clash.series.filter((s) => s.round === round);
        // Later rounds appear once a club has reached them
        if (!series.some((s) => s.blueId || s.redId)) return null;
        return (
          <div key={round}>
            <div className="ladder-round">{['Quarterfinals', 'Semifinals', 'Final'][round]}</div>
            {series.map((s) => (
              <div key={s.id} className="clash-series">
                {side(s.blueId, s.blueWins, Boolean(s.winnerId) && s.winnerId !== s.blueId)}
                {side(s.redId, s.redWins, Boolean(s.winnerId) && s.winnerId !== s.redId)}
                {s.gids.length > 0 && (
                  <div className="clash-games">
                    {s.gids.map((gid, i) => (
                      <button key={gid} type="button" className="player-link" onClick={() => onSelectGame(gid)}>
                        Game {i + 1}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
};
