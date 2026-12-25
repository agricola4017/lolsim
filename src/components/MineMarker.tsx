import React from 'react';
import { LeagueState } from '../types';

/** Screens that list only your own players, where marking them all would say nothing. */
const OWN_ONLY = ['roster', 'development', 'trade'];

/** Marks your players wherever a name links to a profile: the name, and the table row it is in. */
export const MineMarker: React.FC<{ state: LeagueState; view: string }> = ({ state, view }) => {
  if (state.settings.spectatorMode || OWN_ONLY.includes(view)) return null;
  const names = state.players
    .filter((p) => p.tid === state.userTid)
    .map((p) => `[data-pid="${p.pid}"]`)
    .join(',');
  if (!names) return null;
  return (
    <style>{`
      .page-content :is(${names}) { background: var(--row-user); box-shadow: 0 0 0 2px var(--row-user), inset 0 -2px 0 var(--accent-blue); border-radius: 3px; }
      .page-content tbody tr:has(:is(${names})) > td { background: var(--row-user); }
    `}</style>
  );
};
