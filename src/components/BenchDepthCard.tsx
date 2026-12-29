import React from 'react';
import { inPlayoffs, restRuleOn, seasonLength, SUBS_NEEDED, wearPercent, workload, FRESH_SHARE } from '../engine/workload';
import { LeagueState } from '../types';

/** Warns the user when their bench is too thin, or a starter is playing enough to be worn for the playoffs. */
export const BenchDepthCard: React.FC<{ state: LeagueState; onNavigate: (view: string) => void }> = ({ state, onNavigate }) => {
  if (state.settings.spectatorMode) return null;
  const { phase } = state;
  const building = phase === 'PRESEASON' || phase === 'FREE_AGENCY' || phase === 'REGULAR_SEASON';
  if (!building && !(phase === 'PLAYOFFS' && inPlayoffs(state, state.userTid))) return null;

  const roster = state.players.filter((p) => p.tid === state.userTid);
  const subs = Math.max(0, roster.length - 5);
  const short = building && subs < SUBS_NEEDED;
  const worked =
    phase === 'REGULAR_SEASON' || phase === 'PLAYOFFS'
      ? roster
          .map((p) => ({ p, ...workload(state, p) }))
          .filter((w) => w.total >= 4 && w.share > FRESH_SHARE && (phase !== 'PLAYOFFS' || w.wear > 0))
          .sort((a, b) => b.share - a.share)
      : [];
  if (!short && worked.length === 0) return null;

  const matches = seasonLength(state, state.userTid);
  return (
    <div className="card" style={{ borderColor: 'var(--accent-amber)', backgroundColor: 'var(--row-warning)' }}>
      <div className="card-title">Bench depth</div>
      <p>
        Starters who play more than 8 of every 10 regular season matches
        {matches > 0 ? ` (more than ${Math.floor(matches * FRESH_SHARE)} of ${matches})` : ''} are weaker in the playoffs.
        {!restRuleOn(state) && phase === 'REGULAR_SEASON' ? ' This starts with your next season.' : ''}
      </p>
      {short && (
        <p>
          You have {subs === 0 ? 'no substitutes' : 'one substitute'}. Sign {SUBS_NEEDED - subs} more so your coaches can rest people.{' '}
          <button type="button" className="btn btn-sm btn-primary" onClick={() => onNavigate('free_agents')}>
            Free agents
          </button>
        </p>
      )}
      {restRuleOn(state) && worked.length > 0 && (
        <ul className="preview-list">
          {worked.map((w) => (
            <li key={w.p.pid}>
              <strong>{w.p.ign}</strong>: played {w.played} of {w.total}
              {phase === 'PLAYOFFS' ? `, −${wearPercent(w.wear)}% this playoffs` : `, on course for −${wearPercent(w.wear)}% in the playoffs`}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
