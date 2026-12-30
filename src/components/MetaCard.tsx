import React from 'react';
import { edgeLine, STYLE_NAMES, styleTable, teamEdge } from '../engine/meta';
import { carriesOf, dutyOf, rolePoints } from '../engine/roleMeta';
import { getTeamStarters } from '../engine/ratings';
import { LeagueState, ROLE_LABELS, ROLES } from '../types';

/** This season's meta, your edge in it, and how each style is doing so the next patch can be guessed. */
export const MetaCard: React.FC<{ state: LeagueState }> = ({ state }) => {
  const meta = state.meta;
  if (!meta) return null;
  const edge = teamEdge(state, state.userTid);
  const table = styleTable(state);
  const played = table.some((r) => r.games > 0);
  const carries = carriesOf(meta.season).map((r) => ROLE_LABELS[r]).join(' and ');
  const nextCarries = carriesOf(meta.season + 1).map((r) => ROLE_LABELS[r]).join(' and ');
  const five = state.settings.spectatorMode ? [] : getTeamStarters(state.players, state.userTid);

  return (
    <div className="card">
      <div className="card-title">Season {meta.season} meta</div>
      <p style={{ margin: '0 0 4px', fontSize: 13 }}>
        <strong>{STYLE_NAMES[meta.strong]}</strong> is strong. <strong>{STYLE_NAMES[meta.weak]}</strong> is weak.
      </p>
      {!state.settings.spectatorMode && (
        <p
          style={{ margin: '0 0 4px', fontSize: 12.5 }}
          title={`Style ${edge.meta}, starters who fit ${edge.fit}, experience ${edge.experience}, rivals’ study ${edge.studied}`}
        >
          {edgeLine(edge)}
        </p>
      )}
      <p style={{ margin: '8px 0 2px', fontSize: 13 }}>
        <strong>{carries}</strong> carry this season. Next season: {nextCarries}.
      </p>
      <p className="preview-sub">
        Carries gain from selfish ratings (laning, last hitting, skill shots, risk taking). The other three gain from team
        ratings (team play, leadership, awareness, adaptability). A full fit is worth more for a carry.
      </p>
      {five.length === ROLES.length && (
        <ul className="preview-list">
          {five.map((p, i) => {
            const points = rolePoints(p, ROLES[i], meta.season);
            return (
              <li key={p.pid}>
                <strong style={{ minWidth: 90 }}>{p.ign}</strong>
                <span className="preview-sub">
                  {ROLE_LABELS[ROLES[i]]} · {dutyOf(ROLES[i], meta.season)}
                </span>
                <span className="preview-sub" style={{ marginLeft: 'auto' }}>
                  {points >= 0.5 ? `+${Math.round(points)} in matches` : 'no bonus'}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {(meta.buffed?.length || meta.nerfed?.length) && (
        <p className="preview-sub">
          {meta.buffed?.length ? `Champions stronger: ${meta.buffed.join(', ')}. ` : ''}
          {meta.nerfed?.length ? `Weaker: ${meta.nerfed.join(', ')}.` : ''}
        </p>
      )}
      {state.teams.some((t) => t.retiredNumbers?.length) && meta.buffed?.length && meta.nerfed?.length ? (
        <p className="preview-sub">
          <em>The old numbers said it: {meta.buffed[0]} rises, {meta.nerfed[0]} is forgotten.</em>
        </p>
      ) : null}
      {played && (
        <ul className="preview-list">
          {table.map((row) => {
            const over = row.wins - row.expected;
            return (
              <li key={row.style}>
                <strong style={{ minWidth: 90 }}>{STYLE_NAMES[row.style]}</strong>
                <span className="preview-sub">
                  {row.wins}–{row.games - row.wins}
                </span>
                <span className="preview-sub" style={{ marginLeft: 'auto' }}>
                  {over >= 0 ? '+' : '−'}
                  {Math.abs(over).toFixed(1)} wins against expectation
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <p className="preview-sub">The next patch weakens whatever does best and boosts whatever does worst.</p>
    </div>
  );
};
