import React, { useMemo } from 'react';
import { ABROAD, abroadDay, HOME_LEAGUE, leagueOfClub, placesFor, worldClub, worldNews, worldRanking, worldTable } from '../../engine/worldLeagues';
import { clubKey, isFollowing } from '../../engine/following';
import { LeagueState } from '../../types';
import { Crest, Navigate, openWorldClub } from '../world/ClubRow';

const NEWS = 3;

/** The day's news from the other leagues, and who would be at Worlds today. */
export const AroundTheWorld: React.FC<{ state: LeagueState; onNavigate: Navigate }> = ({ state, onNavigate }) => {
  const rank = useMemo(() => worldRanking(state).find((r) => r.club.id === clubKey(state.userTid)), [state]);
  if (state.phase !== 'REGULAR_SEASON' || abroadDay(state) === 0) return null;
  const leagues = [HOME_LEAGUE, ...ABROAD].map((league) => {
    const table = worldTable(state, league);
    const places = placesFor(state, league);
    const [last, first] = [table[places - 1], table[places]];
    const gap = first && last ? last.wins - first.wins : 0;
    return { league, inside: table.slice(0, places), out: first && worldClub(state, first.id), gap };
  });
  return (
    <div className="card home-lines" aria-label="Around the world">
      <button type="button" className="home-row" onClick={() => onNavigate('world')}>
        <strong className="home-row-text">Around the world</strong>
        {rank && !state.settings.spectatorMode && (
          <span className="preview-sub">
            You are #{rank.rank}
            {rank.moved !== 0 && <span className={rank.moved > 0 ? 'ovr-up' : 'ovr-down'}> {rank.moved > 0 ? `▲${rank.moved}` : `▼${-rank.moved}`}</span>}
          </span>
        )}
        <span aria-hidden="true">›</span>
      </button>
      {worldNews(state, NEWS).map((n) => {
        const club = worldClub(state, n.club)!;
        const starred = isFollowing(state, n.club) || Boolean(n.foe && isFollowing(state, n.foe));
        return (
          <button key={n.text} type="button" className="home-row" onClick={() => openWorldClub(onNavigate, club)}>
            <Crest club={club} />
            <span className="home-row-text">
              {n.text}
              {starred && <span className="world-star"> ★</span>}
            </span>
            <span className="preview-sub">{leagueOfClub(n.club)}</span>
          </button>
        );
      })}
      <div className="world-race">
        <div className="preview-sub">
          <strong>If Worlds started today</strong> · clubs in a place, then the first one out
        </div>
        {leagues.map(({ league, inside, out, gap }) => (
          <button key={league} type="button" onClick={() => onNavigate(`world/${league}`)}>
            <strong>{league}</strong>
            <span className="world-race-in">
              {inside.map((r) => (
                <Crest key={r.id} club={worldClub(state, r.id)!} size={22} />
              ))}
            </span>
            {out && (
              <span className="world-race-out">
                <Crest club={out} size={17} />
                {gap > 0 ? `${gap} back` : 'level'}
              </span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
};
