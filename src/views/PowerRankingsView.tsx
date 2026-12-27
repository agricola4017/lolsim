import { LastSeasonBadge } from '../components/LastSeasonBadge';
import { TeamLogo } from '../components/TeamLogo';
import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { AnalystsPanel } from '../components/AnalystsPanel';
import { SeasonPreviewPanel } from '../components/SeasonPreviewPanel';
import { computePowerRankings, PowerRankingRow } from '../engine/powerRankings';
import { LeagueState, PHASE_LABELS } from '../types';
import { formatSigned, getRatingColor } from '../utils/format';

export type RankingsTab = 'rankings' | 'analysts' | 'preview';

export interface PowerRankingsViewProps {
  state: LeagueState;
  initialTab?: RankingsTab;
  forcedTab?: RankingsTab;
  hideHeader?: boolean;
  onSelectPlayer: (pid: number) => void;
  onSelectTeam: (tid: number) => void;
  onChange?: (change: (state: LeagueState) => LeagueState) => void;
}

type SortKey =
  | 'rank'
  | 'delta'
  | 'name'
  | 'record'
  | 'teamOvr'
  | 'form'
  | 'avgGd15'
  | 'playoffPct'
  | 'titlePct'
  | 'blurb';

type SortDir = 'asc' | 'desc';

function getLast5Wins(row: PowerRankingRow): number {
  return row.last5.filter((r) => r === 'W').length;
}

function getPlayoffBarColor(pct: number): string {
  if (pct >= 85) return 'var(--accent-green)';
  if (pct >= 50) return 'var(--accent-blue)';
  if (pct > 0) return 'var(--accent-amber)';
  return 'var(--border-strong)';
}

function getTitleBarColor(pct: number): string {
  if (pct >= 25) return 'var(--accent-amber)';
  if (pct >= 10) return 'var(--accent-blue)';
  if (pct > 0) return 'var(--god-purple)';
  return 'var(--border-strong)';
}

export const PowerRankingsView: React.FC<PowerRankingsViewProps> = ({
  state,
  initialTab = 'rankings',
  forcedTab,
  hideHeader,
  onSelectPlayer,
  onSelectTeam,
  onChange,
}) => {
  const [internalTab, setTab] = useState<RankingsTab>(initialTab);
  const tab: RankingsTab = forcedTab ?? internalTab;
  const [sortKey, setSortKey] = useState<SortKey>('rank');
  const [sortDir, setSortDir] = useState<SortDir>('asc');

  const rankings = useMemo(() => computePowerRankings(state), [state]);

  const sortedRankings = useMemo(() => {
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...rankings].sort((a, b) => {
      switch (sortKey) {
        case 'rank':
          return (a.rank - b.rank) * dir;
        case 'delta':
          return (a.delta - b.delta) * dir;
        case 'name':
          return a.name.localeCompare(b.name) * dir;
        case 'record': {
          const wa = a.wins + a.losses > 0 ? a.wins / (a.wins + a.losses) : 0;
          const wb = b.wins + b.losses > 0 ? b.wins / (b.wins + b.losses) : 0;
          if (wa !== wb) return (wa - wb) * dir;
          return (a.wins - b.wins) * dir;
        }
        case 'teamOvr':
          return (a.teamOvr - b.teamOvr) * dir;
        case 'form':
          return (getLast5Wins(a) - getLast5Wins(b)) * dir;
        case 'avgGd15':
          return (a.avgGd15 - b.avgGd15) * dir;
        case 'playoffPct':
          return (a.playoffPct - b.playoffPct) * dir;
        case 'titlePct':
          return (a.titlePct - b.titlePct) * dir;
        case 'blurb':
          return a.blurb.localeCompare(b.blurb) * dir;
      }
    });
  }, [rankings, sortKey, sortDir]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
      return;
    }
    setSortKey(key);
    setSortDir(key === 'rank' || key === 'name' || key === 'blurb' ? 'asc' : 'desc');
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) return null;
    return sortDir === 'asc' ? (
      <ChevronUp size={12} style={{ verticalAlign: 'middle', marginLeft: 2 }} />
    ) : (
      <ChevronDown size={12} style={{ verticalAlign: 'middle', marginLeft: 2 }} />
    );
  };

  const topRanked = rankings[0];
  const titleFavorite = useMemo(() => {
    if (rankings.length === 0) return undefined;
    return [...rankings].sort((a, b) => b.titlePct - a.titlePct)[0];
  }, [rankings]);
  const userRow = rankings.find((r) => r.tid === state.userTid);

  const regularPlayed = state.schedule.filter((g) => !g.playoffs && g.played).length;
  const regularTotal = state.schedule.filter((g) => !g.playoffs).length;

  return (
    <div className="stack">
      {!hideHeader && (
        <div className="page-header">
          <div>
            <h1 className="page-title">Power Rankings &amp; Playoff Odds</h1>
            <p className="page-subtitle">
              Season {state.season} rankings from rosters, form and early leads, with odds from 1,000 simulated seasons.
            </p>
          </div>
        </div>
      )}

      {!forcedTab && (
        <div className="tabs" role="tablist" aria-label="Power rankings and analysts">
          {(
            [
              ['rankings', 'Rankings & odds'],
              ['preview', 'Season preview'],
              ['analysts', 'Analysts'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className={`tab-btn ${tab === id ? 'active' : ''}`}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {tab === 'preview' && (
        <SeasonPreviewPanel state={state} onSelectTeam={onSelectTeam} onSelectPlayer={onSelectPlayer} />
      )}
      {tab === 'analysts' && <AnalystsPanel state={state} onChange={onChange} />}
      {tab === 'rankings' && (
        <>
      {/* Top KPI Strip */}
      <div className="grid-4">
        <div className="kpi-tile">
          <div className="kpi-label">#1 Ranked Team</div>
          <div className="kpi-val" style={{ fontSize: 17 }}>
            {topRanked ? (
              <button
                type="button"
                className="player-link"
                style={{ fontSize: 17, display: 'inline-flex', alignItems: 'center', gap: 7 }}
                onClick={() => onSelectTeam(topRanked.tid)}
              >
                <span className="team-dot" style={{ background: topRanked.color }} />
                <span>{topRanked.name}</span>
              </button>
            ) : (
              '—'
            )}
          </div>
          <div className="kpi-sub">
            {topRanked
              ? `${topRanked.wins}-${topRanked.losses} · ${topRanked.teamOvr} OVR · Score ${topRanked.powerScore.toFixed(1)}`
              : ''}
          </div>
        </div>

        <div className="kpi-tile">
          <div className="kpi-label">Title Favorite</div>
          <div className="kpi-val" style={{ color: 'var(--accent-amber)' }}>
            {titleFavorite ? `${titleFavorite.titlePct.toFixed(1)}%` : '—'}
          </div>
          <div className="kpi-sub" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {titleFavorite && (
              <>
                <span className="team-dot" style={{ background: titleFavorite.color }} />
                <button
                  type="button"
                  className="player-link"
                  style={{ fontSize: 11.5 }}
                  onClick={() => onSelectTeam(titleFavorite.tid)}
                >
                  {titleFavorite.name}
                </button>
              </>
            )}
          </div>
        </div>

        <div className="kpi-tile">
          <div className="kpi-label">Your Team Rank &amp; Playoff %</div>
          <div className="kpi-val" style={{ color: 'var(--accent-blue)' }}>
            {userRow ? `#${userRow.rank} · ${userRow.playoffPct.toFixed(1)}%` : '—'}
          </div>
          <div className="kpi-sub">
            {userRow
              ? `${userRow.name} (${userRow.wins}-${userRow.losses}) · ${userRow.titlePct.toFixed(1)}% Title`
              : ''}
          </div>
        </div>

        <div className="kpi-tile">
          <div className="kpi-label">Current Match Day</div>
          <div className="kpi-val">Day {state.day}</div>
          <div className="kpi-sub">
            {PHASE_LABELS[state.phase]}
            {regularTotal > 0 ? ` · ${regularPlayed}/${regularTotal} Reg Games` : ''}
          </div>
        </div>
      </div>

      {/* Dense Sortable Power Rankings Table */}
      <div className="table-wrap">
        <table className="z-table">
          <thead>
            <tr>
              <th
                className="sticky-col sortable num"
                onClick={() => handleSort('rank')}
                style={{ width: 46 }}
              >
                Rank{renderSortIcon('rank')}
              </th>
              <th
                className="sortable num"
                onClick={() => handleSort('delta')}
                style={{ width: 64 }}
              >
                Move{renderSortIcon('delta')}
              </th>
              <th className="sortable" onClick={() => handleSort('name')}>
                Team{renderSortIcon('name')}
              </th>
              <th className="sortable num" onClick={() => handleSort('record')}>
                Record{renderSortIcon('record')}
              </th>
              <th className="sortable num" onClick={() => handleSort('teamOvr')}>
                OVR{renderSortIcon('teamOvr')}
              </th>
              <th className="sortable" onClick={() => handleSort('form')}>
                Last 5{renderSortIcon('form')}
              </th>
              <th className="sortable num" onClick={() => handleSort('avgGd15')}>
                Avg GD@15{renderSortIcon('avgGd15')}
              </th>
              <th
                className="sortable num"
                onClick={() => handleSort('playoffPct')}
                style={{ minWidth: 96 }}
              >
                Playoff %{renderSortIcon('playoffPct')}
              </th>
              <th
                className="sortable num"
                onClick={() => handleSort('titlePct')}
                style={{ minWidth: 92 }}
              >
                Title %{renderSortIcon('titlePct')}
              </th>
              <th className="sortable" onClick={() => handleSort('blurb')}>
                Outlook{renderSortIcon('blurb')}
              </th>
            </tr>
          </thead>
          <tbody>
            {sortedRankings.map((row) => {
              const isUser = row.tid === state.userTid;
              const gdColor =
                row.avgGd15 > 0
                  ? 'var(--accent-green)'
                  : row.avgGd15 < 0
                    ? 'var(--accent-red)'
                    : 'var(--text-muted)';

              return (
                <tr key={row.tid} className={isUser ? 'row-user' : ''}>
                  <td className="sticky-col num" style={{ fontWeight: 800 }}>
                    #{row.rank}
                  </td>

                  <td className="num" style={{ fontWeight: 700, fontSize: 12 }}>
                    {row.delta > 0 ? (
                      <span style={{ color: 'var(--accent-green)' }}>▲ +{row.delta}</span>
                    ) : row.delta < 0 ? (
                      <span style={{ color: 'var(--accent-red)' }}>▼ {row.delta}</span>
                    ) : (
                      <span style={{ color: 'var(--text-muted)' }}>—</span>
                    )}
                  </td>

                  <td>
                    <div className="cell-inline" style={{ gap: 7 }}>
                      <TeamLogo
                        abbrev={row.abbrev}
                        color={row.color}
                        secondaryColor={row.secondaryColor}
                        icon={row.icon}
                        size={20}
                      />
                      <button
                        type="button"
                        className="player-link"
                        style={{ fontWeight: isUser ? 800 : 700 }}
                        onClick={() => onSelectTeam(row.tid)}
                      >
                        {row.name}
                      </button><LastSeasonBadge state={state} tid={row.tid} />
                      {isUser && (
                        <span
                          className="badge"
                          style={{ background: 'var(--accent-blue)', color: '#fff', fontSize: 10 }}
                        >
                          YOU
                        </span>
                      )}
                    </div>
                  </td>

                  <td className="num" style={{ fontWeight: 700 }}>
                    {row.wins}-{row.losses}
                  </td>

                  <td className={`num ${getRatingColor(row.teamOvr)}`} style={{ fontWeight: 800 }}>
                    {row.teamOvr}
                  </td>

                  <td>
                    {row.last5.length > 0 ? (
                      <div className="cell-inline" style={{ gap: 3 }}>
                        {row.last5.map((res, idx) => (
                          <span
                            key={idx}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              width: 18,
                              height: 18,
                              borderRadius: 3,
                              fontSize: 10.5,
                              fontWeight: 800,
                              background:
                                res === 'W' ? 'var(--row-success)' : 'var(--row-danger)',
                              color:
                                res === 'W' ? 'var(--accent-green)' : 'var(--accent-red)',
                              border: `1px solid ${
                                res === 'W'
                                  ? 'rgba(34, 160, 85, 0.35)'
                                  : 'rgba(220, 53, 69, 0.35)'
                              }`,
                            }}
                          >
                            {res}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span style={{ color: 'var(--text-muted)' }}>—</span>
                    )}
                  </td>

                  <td className="num" style={{ fontWeight: 700, color: gdColor }}>
                    {row.avgGd15 === 0 ? '0' : formatSigned(row.avgGd15, 0)}
                  </td>

                  <td className="num">
                    <div className="rating-bar-wrap" style={{ alignItems: 'flex-end' }}>
                      <span style={{ fontWeight: 700 }}>{row.playoffPct.toFixed(1)}%</span>
                      <div className="rating-bar-track">
                        <div
                          className="rating-bar-fill"
                          style={{
                            width: `${Math.max(0, Math.min(100, row.playoffPct))}%`,
                            background: getPlayoffBarColor(row.playoffPct),
                          }}
                        />
                      </div>
                    </div>
                  </td>

                  <td className="num">
                    <div className="rating-bar-wrap" style={{ alignItems: 'flex-end' }}>
                      <span style={{ fontWeight: 700 }}>{row.titlePct.toFixed(1)}%</span>
                      <div className="rating-bar-track">
                        <div
                          className="rating-bar-fill"
                          style={{
                            width: `${Math.max(0, Math.min(100, row.titlePct))}%`,
                            background: getTitleBarColor(row.titlePct),
                          }}
                        />
                      </div>
                    </div>
                  </td>

                  <td
                    style={{
                      whiteSpace: 'normal',
                      minWidth: 230,
                      maxWidth: 360,
                      color: 'var(--text-muted)',
                      fontSize: 12,
                      lineHeight: 1.35,
                    }}
                  >
                    {row.blurb}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
        </>
      )}
    </div>
  );
};
