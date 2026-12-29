import React from 'react';
import { summarizeImpact } from '../engine/impact';
import { getPlayerLastNStats } from '../engine/trends';
import { LeagueState, Player, PlayerStatsLine } from '../types';
import { aggregateStats, formatSigned } from '../utils/format';
import { FormDots } from './FormDots';

/** One regular season of a player's numbers, ready to show. */
export function seasonRow(player: Player, season: number) {
  const lines: PlayerStatsLine[] = player.stats.filter((s) => s.season === season && !s.playoffs);
  const agg = aggregateStats(lines);
  return {
    season,
    lines,
    gp: agg.gp,
    wins: agg.wins,
    losses: agg.losses,
    kda: agg.kda,
    dpm: Math.round(agg.dpm),
    gd15: agg.gp > 0 ? Math.round(agg.goldDiff15 / agg.gp) : 0,
    csm: agg.csm,
    impact: summarizeImpact(lines)?.impact,
  };
}

/** Seasons the player has matches in, newest first. */
export function playedSeasons(player: Player): number[] {
  return [...new Set(player.stats.filter((s) => !s.playoffs && s.gp > 0).map((s) => s.season))].sort((a, b) => b - a);
}

/** This season, the last five matches and the season before, side by side. */
export const PerformanceTable: React.FC<{ state: LeagueState; player: Player }> = ({ state, player }) => {
  const now = seasonRow(player, state.season);
  const last5 = getPlayerLastNStats(state, player.pid, 5);
  const earlier = playedSeasons(player).find((s) => s < state.season);
  const before = earlier === undefined ? undefined : seasonRow(player, earlier);
  const rows = [
    { key: 'now', label: `S${now.season}`, record: now.gp > 0 ? `${now.wins}-${now.losses}` : '', stats: now.gp > 0 ? now : undefined, impact: now.impact },
    ...(last5.gp > 0
      ? [{
          key: 'last',
          label: `Last ${last5.gp}`,
          record: `${last5.wins}-${last5.losses}`,
          stats: { gp: last5.gp, kda: last5.kda, dpm: Math.round(last5.avgDpm), gd15: Math.round(last5.avgGd15), csm: last5.avgCsm },
          impact: undefined,
        }]
      : []),
    ...(before ? [{ key: 'before', label: `S${before.season}`, record: `${before.wins}-${before.losses}`, stats: before, impact: before.impact }] : []),
  ];
  return (
    <div className="glance-perf">
      <table>
        <thead>
          <tr>
            <th />
            <th title="Games played">GP</th>
            <th>KDA</th>
            <th>DPM</th>
            <th>GD@15</th>
            <th>CS/m</th>
            <th title="100 is average for the role">Impact</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <th scope="row">
                {r.label}
                <small>{r.record}</small>
              </th>
              <td>{r.stats ? r.stats.gp : 0}</td>
              <td>{r.stats ? r.stats.kda.toFixed(2) : '—'}</td>
              <td>{r.stats ? r.stats.dpm : '—'}</td>
              <td className={r.stats ? (r.stats.gd15 >= 0 ? 'up' : 'down') : undefined}>{r.stats ? formatSigned(r.stats.gd15) : '—'}</td>
              <td>{r.stats ? r.stats.csm.toFixed(1) : '—'}</td>
              <td>{r.impact === undefined ? '—' : r.impact.toFixed(0)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {last5.gp > 0 && (
        <div className="glance-form">
          <span className="preview-sub">Form</span>
          <FormDots results={last5.games.map((g) => (g.won ? 'W' : 'L'))} />
        </div>
      )}
    </div>
  );
};
