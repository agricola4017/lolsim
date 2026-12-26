import React from 'react';
import { isFollowing } from '../../engine/following';
import { WorldClub } from '../../engine/worldLeagues';
import { LeagueState } from '../../types';
import { TeamLogo } from '../TeamLogo';

/** Opens a page by its address, such as "world/LCK". */
export type Navigate = (view: string, teamId?: number) => void;

/** Clubs of the user's league have a roster page, and visitors have a World page. */
export const openWorldClub = (onNavigate: Navigate, club: { id: string; tid?: number }) =>
  club.tid === undefined ? onNavigate(`world/${club.id}`) : onNavigate('roster', club.tid);

export const Crest: React.FC<{ club: Pick<WorldClub, 'abbrev' | 'color' | 'secondaryColor' | 'icon'>; size?: number }> = ({ club, size = 24 }) => (
  <TeamLogo abbrev={club.abbrev} color={club.color} secondaryColor={club.secondaryColor} icon={club.icon} size={size} />
);

export const FollowStar: React.FC<{ state: LeagueState; id: string }> = ({ state, id }) =>
  isFollowing(state, id) ? (
    <span className="world-star" title="You follow them">
      {' '}
      ★
    </span>
  ) : null;

/** Filled for a win and hollow for a loss, the latest on the right. */
export const FormDots: React.FC<{ form: boolean[] }> = ({ form }) => {
  const last = form.slice(-5);
  return (
    <span className="world-dots" role="img" aria-label={`Last ${last.length}: ${last.filter(Boolean).length} won`}>
      {last.map((won, i) => (
        <span key={i} className={won ? 'won' : ''} />
      ))}
    </span>
  );
};

/** One club in a list, with anything else on its right. */
export const ClubRow: React.FC<{
  state: LeagueState;
  club: WorldClub;
  place: number;
  onNavigate: Navigate;
  children: React.ReactNode;
}> = ({ state, club, place, onNavigate, children }) => (
  <button
    type="button"
    className={`home-row world-row${club.tid === state.userTid && !state.settings.spectatorMode ? ' mine' : ''}`}
    onClick={() => openWorldClub(onNavigate, club)}
  >
    <span className="world-place">{place}</span>
    <Crest club={club} />
    <span className="home-row-text">
      <strong>{club.name}</strong>
      <FollowStar state={state} id={club.id} />
    </span>
    {children}
  </button>
);
