import React from 'react';
import { ABROAD, extraPlaceLeague, HOME_LEAGUE, placesFor } from '../../engine/worldLeagues';
import { LeagueState } from '../../types';

/** How many clubs each league sends to Worlds, with the extra place marked. */
export const PlacesNow: React.FC<{ state: LeagueState }> = ({ state }) => (
  <div className="world-places">
    {[HOME_LEAGUE, ...ABROAD].map((league) => {
      const extra = extraPlaceLeague(state) === league;
      return (
        <div key={league} className={extra ? 'extra' : ''}>
          <strong>{placesFor(state, league)}</strong>
          {league}
          {extra && ' +1'}
        </div>
      );
    })}
  </div>
);
