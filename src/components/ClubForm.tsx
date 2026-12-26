import React from 'react';
import { InternationalTeam, RivalPhase } from '../types';

/** Small facts about a club from another league. */

/** Where a club is in its rise and fall. */
export const ERA_TEXT: Record<RivalPhase, string> = {
  rise: 'On the rise',
  peak: 'At its peak',
  fade: 'Fading',
  rebuild: 'Rebuilding',
};

export function avgStarterOvr(team: InternationalTeam): number {
  if (team.starters.length === 0) return 0;
  const total = team.starters.reduce((acc, p) => acc + p.ratings.ovr, 0);
  return Math.round(total / team.starters.length);
}

/** How far a club's rating has moved since last year, when that is worth a look. */
export const OvrChange: React.FC<{ club: InternationalTeam }> = ({ club }) => {
  const change = club.year ? avgStarterOvr(club) - Math.round(club.year.was) : 0;
  if (change === 0) return null;
  return (
    <span className={change > 0 ? 'ovr-up' : 'ovr-down'} title="Since last year">
      {change > 0 ? `+${change}` : `−${-change}`}
    </span>
  );
};
