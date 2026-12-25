import React from 'react';
import { scoutingLines, starPick, userSeries } from '../engine/elimination';
import { STYLE_NAMES, STYLES } from '../engine/meta';
import { CallKind, GamePlan, LeagueState } from '../types';

/** The one decision before a series that can end the season. */
export const EliminationCallCard: React.FC<{
  state: LeagueState;
  onCall: (kind: CallKind, style?: GamePlan) => void;
}> = ({ state, onCall }) => {
  const series = userSeries(state);
  if (!series) return null;
  const call = state.call?.season === state.season && state.call.seriesId === series.id ? state.call : undefined;
  const deny = starPick(state, series.them);
  const comfort = starPick(state, series.us);
  const button = (label: string, active: boolean, onClick: () => void) => (
    <button
      type="button"
      className={`btn btn-sm ${active ? 'btn-primary' : ''}`}
      aria-pressed={active}
      disabled={series.started}
      onClick={onClick}
    >
      {label}
    </button>
  );

  return (
    <div className="card">
      <div className="card-title">
        {series.name} vs {series.them.abbrev}: your call
      </div>
      {scoutingLines(state, series).map((line) => (
        <p key={line} style={{ margin: '0 0 4px', fontSize: 12.5 }}>
          {line}
        </p>
      ))}
      <ul className="preview-list">
        {deny && (
          <li>
            {button(`Deny ${deny.champ}`, call?.kind === 'deny', () => onCall('deny'))}
            <span className="preview-sub">Ban it. A strong edge for two games, then they adapt.</span>
          </li>
        )}
        {comfort && (
          <li>
            {button(`Protect ${comfort.champ}`, call?.kind === 'comfort', () => onCall('comfort'))}
            <span className="preview-sub">Keep {comfort.player.ign} comfortable. A smaller edge all series.</span>
          </li>
        )}
        <li style={{ flexWrap: 'wrap' }}>
          <span className="preview-sub">Prepare for their</span>
          {STYLES.map((s) => (
            <React.Fragment key={s}>
              {button(STYLE_NAMES[s], call?.kind === 'counter' && call.style === s, () => onCall('counter', s))}
            </React.Fragment>
          ))}
          <span className="preview-sub">The biggest edge if right, a small penalty if wrong.</span>
        </li>
      </ul>
      {series.started && <p className="preview-sub">The series is under way.</p>}
    </div>
  );
};
