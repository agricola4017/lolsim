import React from 'react';
import { onCourseToWear } from '../engine/restPlan';
import { inPlayoffs, restRuleOn, SUBS_NEEDED, wearPercent, workload } from '../engine/workload';
import { LeagueState } from '../types';

/** Warns the user when their bench is too thin, or a player has played or will play more than their stamina allows. */
export const BenchDepthCard: React.FC<{ state: LeagueState; onNavigate: (view: string) => void }> = ({ state, onNavigate }) => {
  if (state.settings.spectatorMode) return null;
  const { phase } = state;
  const building = phase === 'PRESEASON' || phase === 'FREE_AGENCY' || phase === 'REGULAR_SEASON';
  if (!building && !(phase === 'PLAYOFFS' && inPlayoffs(state, state.userTid))) return null;

  const roster = state.players.filter((p) => p.tid === state.userTid);
  const subs = Math.max(0, roster.length - 5);
  const short = building && subs < SUBS_NEEDED;
  // In the season: who is worn now, and who the rest plan can't keep fresh
  const course = phase === 'REGULAR_SEASON' ? onCourseToWear(state, state.userTid) : [];
  const worked =
    phase === 'REGULAR_SEASON' || phase === 'PLAYOFFS'
      ? roster
          .map((p) => ({ p, ...workload(state, p), ahead: course.find((c) => c.player.pid === p.pid) }))
          .filter((w) => w.wear > 0 || w.ahead)
          .sort((a, b) => b.wear - a.wear)
          .map((w) => ({
            p: w.p,
            text: [
              w.wear > 0 ? `−${wearPercent(w.wear)}% now after ${w.played} of ${w.total} matches` : '',
              w.ahead ? `on course for ${w.ahead.end} of ${w.ahead.total}` : '',
              `stamina ${Math.round(w.p.ratings.stamina)} allows ${w.limit}`,
            ]
              .filter(Boolean)
              .join(', '),
          }))
      : [];
  if (!short && worked.length === 0) return null;

  return (
    <div className="card" style={{ borderColor: 'var(--accent-amber)', backgroundColor: 'var(--row-warning)' }}>
      <div className="card-title">Bench depth</div>
      <p>
        Players who play more than their stamina allows, about 7 to 9 in every 10 matches, play worse for the rest of the season
        and the playoffs. Resting them wins it back.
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
              <strong>{w.p.ign}</strong>: {w.text}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
