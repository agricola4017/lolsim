import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, GitCompare, Search, Star } from 'lucide-react';
import { ArchetypeBadge } from './ArchetypeBadge';
import { PlayerAvatar } from './PlayerAvatar';
import { computeAdvancedMetrics } from '../engine/analytics';
import { potMid, potText } from '../engine/scouting';
import { LeagueState, Player, Role } from '../types';
import { aggregateStats, formatKda, formatSigned, getRatingColor } from '../utils/format';

export interface WatchListPanelProps {
  state: LeagueState;
  onSelectPlayer: (pid: number) => void;
  onComparePlayer: (pid: number) => void;
  onToggleWatch: (pid: number) => void;
}

type WatchSortKey = 'ign' | 'team' | 'role' | 'age' | 'ovr' | 'yoy' | 'pot' | 'gp' | 'kda' | 'dpm' | 'vorp';

const ROLE_COLORS: Record<Role, string> = {
  TOP: '#d97706',
  JGL: '#059669',
  MID: '#2563eb',
  ADC: '#dc2626',
  SUP: '#7c3aed',
};

const ROLE_ORDER: Record<Role, number> = { TOP: 0, JGL: 1, MID: 2, ADC: 3, SUP: 4 };

function formatOneDecSafe(val: number): string {
  return Math.abs(val) < 0.05 ? '0.0' : val.toFixed(1);
}

function getPlayerYoyOvrDelta(player: Player): number | null {
  const hist = player.ratingsHistory ?? [];
  if (hist.length === 0) return null;
  const prevEntries = hist.filter((r) => r.season < player.ratings.season).sort((a, b) => b.season - a.season);
  if (prevEntries.length > 0) return player.ratings.ovr - prevEntries[0].ovr;
  if (hist.length >= 2) return player.ratings.ovr - hist[hist.length - 2].ovr;
  return null;
}

/** Standalone Watch List panel extracted from TeamHistoryView for the Scouting hub. */
export const WatchListPanel: React.FC<WatchListPanelProps> = ({
  state,
  onSelectPlayer,
  onComparePlayer,
  onToggleWatch,
}) => {
  const [watchSearch, setWatchSearch] = useState('');
  const [watchSortKey, setWatchSortKey] = useState<WatchSortKey>('ovr');
  const [watchSortDir, setWatchSortDir] = useState<'asc' | 'desc'>('desc');

  const teamMap = useMemo(() => new Map(state.teams.map((t) => [t.tid, t])), [state.teams]);

  const watchedPlayers = useMemo(() => {
    return state.players
      .filter((p) => p.watch === true)
      .map((player) => {
        const regLines = player.stats.filter((s) => s.season === state.season && !s.playoffs);
        const seasonLines = regLines.length > 0 ? regLines : player.stats.filter((s) => s.season === state.season);
        const agg = aggregateStats(seasonLines);
        const metrics = computeAdvancedMetrics(player, seasonLines, player.stats);
        const yoyDelta = getPlayerYoyOvrDelta(player);
        const pTeam = player.tid >= 0 ? teamMap.get(player.tid) : undefined;
        return {
          player,
          pTeam,
          yoyDelta,
          gp: agg.gp,
          kdaNum: agg.kda,
          kills: agg.kills,
          deaths: agg.deaths,
          assists: agg.assists,
          dpm: agg.dpm,
          vorp: metrics.vorp,
        };
      });
  }, [state.players, state.season, teamMap]);

  const sortedWatchedPlayers = useMemo(() => {
    const dir = watchSortDir === 'asc' ? 1 : -1;
    return [...watchedPlayers].sort((a, b) => {
      let cmp = 0;
      switch (watchSortKey) {
        case 'ign':
          cmp = a.player.ign.localeCompare(b.player.ign);
          break;
        case 'team':
          cmp = (a.pTeam?.abbrev ?? (a.player.tid === -2 ? 'zzz' : 'zfa')).localeCompare(
            b.pTeam?.abbrev ?? (b.player.tid === -2 ? 'zzz' : 'zfa')
          );
          break;
        case 'role':
          cmp = ROLE_ORDER[a.player.role] - ROLE_ORDER[b.player.role];
          break;
        case 'age':
          cmp = a.player.age - b.player.age;
          break;
        case 'ovr':
          cmp = a.player.ratings.ovr - b.player.ratings.ovr;
          break;
        case 'yoy':
          cmp = (a.yoyDelta ?? -999) - (b.yoyDelta ?? -999);
          break;
        case 'pot':
          cmp = potMid(state, a.player) - potMid(state, b.player);
          break;
        case 'gp':
          cmp = a.gp - b.gp;
          break;
        case 'kda':
          cmp = a.kdaNum - b.kdaNum;
          break;
        case 'dpm':
          cmp = a.dpm - b.dpm;
          break;
        case 'vorp':
          cmp = a.vorp - b.vorp;
          break;
      }
      if (cmp !== 0) return cmp * dir;
      return b.player.ratings.ovr - a.player.ratings.ovr;
    });
  }, [watchedPlayers, watchSortKey, watchSortDir, state]);

  const quickSearchMatches = useMemo(() => {
    const q = watchSearch.trim().toLowerCase();
    if (!q) return [];
    return state.players
      .filter((p) => {
        const pTeam = p.tid >= 0 ? teamMap.get(p.tid) : undefined;
        const haystack = `${p.ign} ${p.firstName} ${p.lastName} ${p.role} ${pTeam?.abbrev ?? ''} ${pTeam?.name ?? ''}`.toLowerCase();
        return haystack.includes(q);
      })
      .sort((a, b) => b.ratings.ovr - a.ratings.ovr)
      .slice(0, 8);
  }, [watchSearch, state.players, teamMap]);

  const handleWatchSort = (key: WatchSortKey) => {
    if (watchSortKey === key) setWatchSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    else {
      setWatchSortKey(key);
      setWatchSortDir(key === 'ign' || key === 'role' || key === 'team' || key === 'age' ? 'asc' : 'desc');
    }
  };

  const renderSortIcon = (active: boolean, dir: 'asc' | 'desc') => {
    if (!active) return null;
    return dir === 'asc' ? (
      <ArrowUp size={11} style={{ verticalAlign: 'middle', marginLeft: 3 }} />
    ) : (
      <ArrowDown size={11} style={{ verticalAlign: 'middle', marginLeft: 3 }} />
    );
  };

  return (
    <div className="stack">
      <div className="card">
        <div className="card-title">
          <span style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <Star size={16} color="var(--accent-amber)" fill="var(--accent-amber)" />
            Quick-Flag Any League Player
          </span>
          <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 500 }}>
            {watchedPlayers.length} player{watchedPlayers.length === 1 ? '' : 's'} flagged
          </span>
        </div>

        <div style={{ position: 'relative', display: 'flex', alignItems: 'center', maxWidth: 460 }}>
          <Search size={15} style={{ position: 'absolute', left: 10, color: 'var(--text-muted)' }} />
          <input
            type="text"
            className="input"
            placeholder="Search IGN, name, role, or team abbrev to flag/star..."
            value={watchSearch}
            onChange={(e) => setWatchSearch(e.target.value)}
            style={{ width: '100%', paddingLeft: 32 }}
          />
        </div>

        {watchSearch.trim() !== '' && (
          <div style={{ marginTop: 10 }}>
            {quickSearchMatches.length === 0 ? (
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                No players matched “{watchSearch}”.
              </div>
            ) : (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))',
                  gap: 8,
                }}
              >
                {quickSearchMatches.map((p) => {
                  const pTeam = p.tid >= 0 ? teamMap.get(p.tid) : undefined;
                  const isWatched = Boolean(p.watch);
                  return (
                    <div
                      key={p.pid}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        padding: '7px 9px',
                        borderRadius: 'var(--radius)',
                        border: '1px solid var(--border)',
                        background: isWatched ? 'var(--row-warning)' : 'var(--bg-surface-alt)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                        <PlayerAvatar
                          avatar={p.avatar}
                          primaryColor={pTeam?.color}
                          secondaryColor={pTeam?.secondaryColor}
                          size={30}
                        />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                            <span
                              className="badge role-badge"
                              style={{ background: ROLE_COLORS[p.role], fontSize: 9.5, minWidth: 26 }}
                            >
                              {p.role}
                            </span>
                            <button
                              type="button"
                              className="player-link"
                              data-pid={p.pid}
                              onClick={() => onSelectPlayer(p.pid)}
                            >
                              {p.ign}
                            </button>
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                            {pTeam ? pTeam.abbrev : p.tid === -2 ? 'Retired' : 'FA'} ·{' '}
                            <span className={getRatingColor(p.ratings.ovr)}>{p.ratings.ovr}</span>/
                            <span className={getRatingColor(Math.round(potMid(state, p)))}>{potText(state, p)}</span>
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        className={`btn btn-sm ${isWatched ? '' : 'btn-primary'}`}
                        onClick={() => onToggleWatch(p.pid)}
                      >
                        <Star size={12} fill={isWatched ? 'var(--accent-amber)' : 'none'} />
                        {isWatched ? 'Unflag' : 'Flag ★'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {watchedPlayers.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
          Your Watch List is empty. Use the search bar above or click the ★ icon next to any player in the league to track them here!
        </div>
      ) : (
        <div className="card" style={{ padding: 0, overflow: 'hidden', margin: 0 }}>
          <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
            <table className="z-table">
              <thead>
                <tr>
                  <th className="sticky-col sortable" onClick={() => handleWatchSort('ign')}>
                    Player{renderSortIcon(watchSortKey === 'ign', watchSortDir)}
                  </th>
                  <th className="sortable" onClick={() => handleWatchSort('team')}>
                    Team{renderSortIcon(watchSortKey === 'team', watchSortDir)}
                  </th>
                  <th className="sortable" onClick={() => handleWatchSort('role')}>
                    Role{renderSortIcon(watchSortKey === 'role', watchSortDir)}
                  </th>
                  <th className="num sortable" onClick={() => handleWatchSort('age')}>
                    Age{renderSortIcon(watchSortKey === 'age', watchSortDir)}
                  </th>
                  <th>Archetype</th>
                  <th className="num sortable" onClick={() => handleWatchSort('ovr')}>
                    OVR{renderSortIcon(watchSortKey === 'ovr', watchSortDir)}
                  </th>
                  <th className="num sortable" onClick={() => handleWatchSort('yoy')} title="Year-over-Year OVR change">
                    YoY Δ{renderSortIcon(watchSortKey === 'yoy', watchSortDir)}
                  </th>
                  <th className="num sortable" onClick={() => handleWatchSort('pot')}>
                    POT{renderSortIcon(watchSortKey === 'pot', watchSortDir)}
                  </th>
                  <th className="num sortable" onClick={() => handleWatchSort('gp')} title={`Season ${state.season} GP`}>
                    S{state.season} GP{renderSortIcon(watchSortKey === 'gp', watchSortDir)}
                  </th>
                  <th className="num sortable" onClick={() => handleWatchSort('kda')}>
                    KDA{renderSortIcon(watchSortKey === 'kda', watchSortDir)}
                  </th>
                  <th className="num sortable" onClick={() => handleWatchSort('dpm')}>
                    DPM{renderSortIcon(watchSortKey === 'dpm', watchSortDir)}
                  </th>
                  <th className="num sortable" onClick={() => handleWatchSort('vorp')}>
                    VORP{renderSortIcon(watchSortKey === 'vorp', watchSortDir)}
                  </th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {sortedWatchedPlayers.map((row) => {
                  const { player, pTeam, yoyDelta, gp, dpm, vorp } = row;
                  const isUserPlayer = player.tid === state.userTid;
                  return (
                    <tr key={player.pid} className={isUserPlayer ? 'row-user' : undefined}>
                      <td className="sticky-col">
                        <div className="cell-inline" style={{ gap: 7 }}>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => onToggleWatch(player.pid)}
                            title="Unflag player"
                            aria-label={`Unflag ${player.ign}`}
                            style={{
                              padding: '2px 4px',
                              minHeight: 24,
                              border: 'none',
                              background: 'transparent',
                              color: 'var(--accent-amber)',
                            }}
                          >
                            <Star size={14} fill="currentColor" />
                          </button>
                          <PlayerAvatar
                            avatar={player.avatar}
                            primaryColor={pTeam?.color}
                            secondaryColor={pTeam?.secondaryColor}
                            size={26}
                          />
                          <button
                            type="button"
                            className="player-link"
                            data-pid={player.pid}
                            onClick={() => onSelectPlayer(player.pid)}
                          >
                            {player.ign}
                          </button>
                        </div>
                      </td>
                      <td>
                        {pTeam ? (
                          <span className="cell-inline" style={{ gap: 5, fontWeight: 600 }}>
                            <span className="team-dot" style={{ background: pTeam.color }} />
                            {pTeam.abbrev}
                          </span>
                        ) : (
                          <span style={{ color: 'var(--text-muted)' }}>
                            {player.tid === -2 ? 'Retired' : 'FA'}
                          </span>
                        )}
                      </td>
                      <td>
                        <span className="badge role-badge" style={{ background: ROLE_COLORS[player.role], fontSize: 10 }}>
                          {player.role}
                        </span>
                      </td>
                      <td className="num">{player.age}</td>
                      <td>
                        <ArchetypeBadge archetype={player.archetype} />
                      </td>
                      <td className={`num ${getRatingColor(player.ratings.ovr)}`}>{player.ratings.ovr}</td>
                      <td
                        className="num"
                        style={{
                          fontWeight: 700,
                          color:
                            yoyDelta === null || yoyDelta === 0
                              ? 'var(--text-muted)'
                              : yoyDelta > 0
                                ? 'var(--accent-green)'
                                : 'var(--accent-red)',
                        }}
                      >
                        {yoyDelta === null ? '—' : formatSigned(yoyDelta)}
                      </td>
                      <td className={`num ${getRatingColor(Math.round(potMid(state, player)))}`}>
                        {potText(state, player)}
                      </td>
                      <td className="num">{gp}</td>
                      <td className="num">{gp > 0 ? formatKda(row.kills, row.deaths, row.assists) : '—'}</td>
                      <td className="num">{gp > 0 ? Math.round(dpm) : '—'}</td>
                      <td
                        className="num"
                        style={{
                          fontWeight: 700,
                          color:
                            vorp >= 0.05
                              ? 'var(--accent-green)'
                              : vorp <= -0.05
                                ? 'var(--accent-red)'
                                : undefined,
                        }}
                      >
                        {gp > 0 ? formatOneDecSafe(vorp) : '0.0'}
                      </td>
                      <td>
                        <div className="cell-inline">
                          <button type="button" className="btn btn-sm" onClick={() => onComparePlayer(player.pid)}>
                            <GitCompare size={12} />
                            Compare
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
