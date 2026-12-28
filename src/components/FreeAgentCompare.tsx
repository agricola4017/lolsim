import React from 'react';
import { Scale, X } from 'lucide-react';
import { projectRosterWithTargets } from '../engine/freeAgency';
import { calcContractDemand, getTeamStarters } from '../engine/ratings';
import { potEstimate } from '../engine/scouting';
import { LeagueState, Player } from '../types';
import { aggregateStats, formatMoney } from '../utils/format';

interface Column {
  key: string;
  name: string;
  note: string;
  pid?: number;
  /** One number per row of ROWS. Missing when there are no matches to go on. */
  values: (number | undefined)[];
}

interface Row {
  label: string;
  /** Whether a higher number is better, lower is better, or neither. */
  better: 'high' | 'low' | null;
  format: (v: number) => string;
}

const whole = (v: number) => String(Math.round(v));
const tenth = (v: number) => v.toFixed(1);

const ROWS: Row[] = [
  { label: 'OVR', better: 'high', format: whole },
  { label: 'POT', better: 'high', format: whole },
  { label: 'Age', better: 'low', format: whole },
  { label: 'Salary', better: 'low', format: (v) => formatMoney(Math.round(v)) },
  { label: 'KDA', better: 'high', format: tenth },
  { label: 'DPM', better: 'high', format: whole },
  { label: 'CS per min', better: 'high', format: tenth },
  { label: 'Gold diff at 15', better: 'high', format: whole },
];

/** Numbers for one player, with stats from their latest season with matches. */
function getValues(state: LeagueState, p: Player, salary: number): (number | undefined)[] {
  const played = p.stats.filter((s) => s.gp > 0);
  const latest = Math.max(...played.map((s) => s.season));
  const s = aggregateStats(played.filter((l) => l.season === latest));
  const stats = s.gp > 0 ? [s.kda, s.dpm, s.csm, s.goldDiff15 / s.gp] : [];
  return ROWS.map((_, i) => [p.ratings.ovr, potEstimate(state, p), p.age, salary, ...stats][i]);
}

/** A free agent beside the user's starter and bench in the same role. */
export const FreeAgentCompare: React.FC<{
  state: LeagueState;
  pid: number;
  onClose: () => void;
  onSelectPlayer: (pid: number) => void;
  onAddToCompare: (pid: number) => void;
}> = ({ state, pid, onClose, onSelectPlayer, onAddToCompare }) => {
  const agent = state.players.find((p) => p.pid === pid);
  if (!agent) return null;

  const { minContract, maxContract } = state.settings;
  const starters = new Set(getTeamStarters(state.players, state.userTid).map((p) => p.pid));
  const mine = state.players
    .filter((p) => p.tid === state.userTid && p.role === agent.role)
    .sort((a, b) => Number(starters.has(b.pid)) - Number(starters.has(a.pid)) || b.ratings.ovr - a.ratings.ovr);
  const hasStarter = mine.some((p) => starters.has(p.pid));

  const impact = projectRosterWithTargets(state, [agent.pid]);
  const columns: Column[] = [
    {
      key: 'agent',
      name: agent.ign,
      note: 'Free agent',
      pid: agent.pid,
      values: getValues(state, agent, calcContractDemand(agent, minContract, maxContract).amount),
    },
  ];
  if (!hasStarter) {
    const league = state.teams
      .flatMap((t) => getTeamStarters(state.players, t.tid))
      .filter((p) => p.role === agent.role)
      .map((p) => getValues(state, p, p.contract.amount));
    columns.push({
      key: 'average',
      name: 'League average',
      note: `${agent.role} starters`,
      values: ROWS.map((_, i) => {
        const known = league.flatMap((v) => (v[i] === undefined ? [] : [v[i]]));
        return known.length > 0 ? known.reduce((sum, v) => sum + v, 0) / known.length : undefined;
      }),
    });
  }
  for (const p of mine) {
    columns.push({
      key: String(p.pid),
      name: p.ign,
      note: starters.has(p.pid) ? 'Starter' : 'Bench',
      pid: p.pid,
      values: getValues(state, p, p.contract.amount),
    });
  }
  const versus = columns[1];

  const renderDifference = (row: Row, i: number) => {
    const [a, b] = [columns[0].values[i], versus.values[i]];
    if (a === undefined || b === undefined) return '–';
    const diff = a - b;
    const text = row.format(Math.abs(diff));
    if (text === row.format(0)) return 'Same';
    const good = row.better === 'high' ? diff > 0 : diff < 0;
    return (
      <span style={{ color: good ? 'var(--accent-green)' : 'var(--accent-red)', fontWeight: 700 }}>
        {diff > 0 ? '+' : '−'}
        {text}
      </span>
    );
  };

  return (
    <div className="lolsim-modal-backdrop" onClick={onClose}>
      <div
        className="lolsim-modal-card"
        style={{ maxWidth: 640 }}
        role="dialog"
        aria-label={`Compare ${agent.ign}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="card-title">
          <span>
            {agent.ign} vs your {agent.role}
          </span>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Close">
            <X size={14} />
          </button>
        </div>
        <div
          style={{
            margin: '0 0 10px',
            padding: '8px 10px',
            borderRadius: 'var(--radius)',
            background: 'var(--bg-surface-alt)',
            border: '1px solid var(--border)',
            fontSize: 12.5,
          }}
        >
          <strong>Projected Roster Impact:</strong>{' '}
          Team OVR {impact.currentTeamOvr} →{' '}
          <strong style={{ color: impact.ovrDelta > 0 ? 'var(--accent-green)' : impact.ovrDelta < 0 ? 'var(--accent-red)' : undefined }}>
            {impact.projectedTeamOvr} ({impact.ovrDelta >= 0 ? '+' : ''}{impact.ovrDelta})
          </strong>
          {' · '}Proj. Analyst Rank #{impact.currentRank} →{' '}
          <strong style={{ color: impact.rankDelta > 0 ? 'var(--accent-green)' : impact.rankDelta < 0 ? 'var(--accent-red)' : undefined }}>
            #{impact.projectedRank}
          </strong>
        </div>
        {!hasStarter && (
          <p style={{ margin: '0 0 10px', fontSize: 13, color: 'var(--text-muted)' }}>
            You have no starting {agent.role}, so this compares with the league average.
          </p>
        )}
        <div className="table-wrap">
          <table className="z-table">
            <thead>
              <tr>
                <th className="sticky-col" />
                {columns.slice(0, 2).map((c) => (
                  <th key={c.key} className="num">
                    {c.note}
                  </th>
                ))}
                <th className="num">Diff</th>
                {columns.slice(2).map((c) => (
                  <th key={c.key} className="num">
                    {c.note}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="sticky-col" />
                {columns.map((c, i) => (
                  <React.Fragment key={c.key}>
                    {i === 2 && <td />}
                    <td className="num">
                      {c.pid !== undefined ? (
                        <button
                          type="button"
                          className="player-link"
                          data-pid={c.pid!} onClick={() => onSelectPlayer(c.pid!)}
                        >
                          {c.name}
                        </button>
                      ) : (
                        c.name
                      )}
                    </td>
                  </React.Fragment>
                ))}
                {columns.length === 2 && <td />}
              </tr>
              {ROWS.map((row, i) => {
                const show = (c: Column) => {
                  const v = c.values[i];
                  return v === undefined ? '–' : row.format(v);
                };
                return (
                  <tr key={row.label}>
                    <td className="sticky-col" style={{ fontWeight: 700 }}>
                      {row.label}
                    </td>
                    {columns.slice(0, 2).map((c) => (
                      <td key={c.key} className="num">
                        {show(c)}
                      </td>
                    ))}
                    <td className="num">{renderDifference(row, i)}</td>
                    {columns.slice(2).map((c) => (
                      <td key={c.key} className="num">
                        {show(c)}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="row-wrap" style={{ justifyContent: 'space-between', marginTop: 12 }}>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Stats are from each player's latest season with matches.
          </span>
          <button type="button" className="btn btn-sm" onClick={() => onAddToCompare(agent.pid)}>
            <Scale size={13} />
            Add to compare list
          </button>
        </div>
      </div>
    </div>
  );
};
