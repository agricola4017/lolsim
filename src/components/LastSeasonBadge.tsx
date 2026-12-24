import React from 'react';
import { LeagueState } from '../types';

/** True during the first 30% of the regular season. */
export function showLastSeasonBadges(state: LeagueState): boolean {
  if (state.phase !== 'REGULAR_SEASON') return false;
  const total = state.schedule.reduce((m, g) => (g.playoffs ? m : Math.max(m, g.day)), 0);
  return total > 0 && state.day <= total * 0.3;
}

export function getLastSeasonFinish(state: LeagueState, tid: number): { label: string; record: string; tone: string } | null {
  const team = state.teams.find((t) => t.tid === tid);
  const h = team?.history.find((x) => x.season === state.season - 1);
  if (!h || h.playoffResult === 'Active Season') return null;
  const tone =
    h.playoffResult === 'Champion' ? '#f59e0b'
    : h.playoffResult === 'Finals' ? '#a78bfa'
    : h.playoffResult === 'Missed Playoffs' ? 'var(--text-muted)'
    : 'var(--accent-blue)';
  return { label: h.playoffResult === 'Champion' ? '?? Champs' : h.playoffResult, record: `${h.wins}-${h.losses}`, tone };
}

export const LastSeasonBadge: React.FC<{ state: LeagueState; tid: number }> = ({ state, tid }) => {
  if (!showLastSeasonBadges(state)) return null;
  const f = getLastSeasonFinish(state, tid);
  if (!f) return null;
  return (
    <span
      className="badge"
      title={`Season ${state.season - 1} finish: ${f.label} (${f.record})`}
      style={{ marginLeft: 6, fontSize: 9.5, color: f.tone, border: `1px solid ${f.tone}`, background: 'transparent', whiteSpace: 'nowrap' }}
    >
      &apos;{String(state.season - 1).slice(-2)}: {f.label}
    </span>
  );
};
