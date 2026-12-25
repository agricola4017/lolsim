import React, { useEffect, useMemo, useState } from 'react';
import { ArchetypeBadge } from '../components/ArchetypeBadge';
import {
  ArrowDown,
  ArrowUp,
  Calendar,
  GitCompare,
  History,
  Search,
  Star,
  Trophy,
  Users,
} from 'lucide-react';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { computeAdvancedMetrics } from '../engine/analytics';
import { getTeamPayroll } from '../engine/league';
import { calcTeamOvr } from '../engine/ratings';
import {
  ARCHETYPE_LABELS,
  LeagueState,
  Player,
  PlayerAwardEntry,
  Role,
  ROLES,
} from '../types';
import {
  aggregateStats,
  formatKda,
  formatMoney,
  formatPct,
  formatSigned,
  getRatingColor,
} from '../utils/format';
import { potMid, potText } from '../engine/scouting';

export interface TeamHistoryViewProps {
  state: LeagueState;
  initialTab?: 'players' | 'seasons' | 'watch';
  selectedTid: number;
  onSelectTid: (tid: number) => void;
  onSelectPlayer: (pid: number) => void;
  onComparePlayer: (pid: number) => void;
  onToggleWatch: (pid: number) => void;
  /** The user's Museum, shown as its own tab for their franchise. */
  museum?: React.ReactNode;
}

type HistoryTab = 'players' | 'seasons' | 'watch' | 'museum';
type StatusFilter = 'all' | 'active' | 'former' | 'retired';
type PlayerSortKey =
  | 'contribScore'
  | 'ign'
  | 'status'
  | 'role'
  | 'seasons'
  | 'gp'
  | 'wins'
  | 'kda'
  | 'dpm'
  | 'vorp'
  | 'ws'
  | 'awards';

type WatchSortKey =
  | 'ign'
  | 'team'
  | 'role'
  | 'age'
  | 'ovr'
  | 'yoy'
  | 'pot'
  | 'gp'
  | 'kda'
  | 'dpm'
  | 'vorp';

const ROLE_COLORS: Record<Role, string> = {
  TOP: '#d97706',
  JGL: '#059669',
  MID: '#2563eb',
  ADC: '#dc2626',
  SUP: '#7c3aed',
};

const ROLE_ORDER: Record<Role, number> = {
  TOP: 0,
  JGL: 1,
  MID: 2,
  ADC: 3,
  SUP: 4,
};

function summarizeTeamAwards(awards: PlayerAwardEntry[]) {
  let titles = 0;
  let mvps = 0;
  let finalsMvps = 0;
  let allLeague = 0;
  let allStar = 0;
  let other = 0;

  for (const aw of awards) {
    const t = aw.type.toLowerCase().trim();
    if (t === 'champion' || t === 'championship' || t === 'title' || t === 'worlds') {
      titles += 1;
    } else if (
      t === 'mvp' ||
      t === 'season_mvp' ||
      t === 'regular_season_mvp' ||
      t === 'regular season mvp'
    ) {
      mvps += 1;
    } else if (t === 'finals_mvp' || t === 'finalsmvp' || t === 'finals mvp') {
      finalsMvps += 1;
    } else if (t.includes('all-league')) {
      allLeague += 1;
    } else if (t.includes('all-star')) {
      allStar += 1;
    } else {
      other += 1;
    }
  }

  return {
    titles,
    mvps,
    finalsMvps,
    allLeague,
    allStar,
    other,
    total: awards.length,
  };
}

function formatOneDecSafe(val: number): string {
  return Math.abs(val) < 0.05 ? '0.0' : val.toFixed(1);
}

function getPlayerYoyOvrDelta(player: Player): number | null {
  const hist = player.ratingsHistory ?? [];
  if (hist.length === 0) return null;
  const prevEntries = hist
    .filter((r) => r.season < player.ratings.season)
    .sort((a, b) => b.season - a.season);
  if (prevEntries.length > 0) {
    return player.ratings.ovr - prevEntries[0].ovr;
  }
  if (hist.length >= 2) {
    return player.ratings.ovr - hist[hist.length - 2].ovr;
  }
  return null;
}

export const TeamHistoryView: React.FC<TeamHistoryViewProps> = ({
  state,
  initialTab,
  selectedTid,
  onSelectTid,
  onSelectPlayer,
  onComparePlayer,
  onToggleWatch,
  museum,
}) => {
  const [activeTab, setActiveTab] = useState<HistoryTab>(initialTab ?? 'players');

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  const team = useMemo(
    () => state.teams.find((t) => t.tid === selectedTid) ?? state.teams[0],
    [state.teams, selectedTid]
  );

  const teamMap = useMemo(() => new Map(state.teams.map((t) => [t.tid, t])), [state.teams]);

  // Tab 1 controls
  const [playerQuery, setPlayerQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [roleFilter, setRoleFilter] = useState<Role | 'ALL'>('ALL');
  const [playerSortKey, setPlayerSortKey] = useState<PlayerSortKey>('contribScore');
  const [playerSortDir, setPlayerSortDir] = useState<'asc' | 'desc'>('desc');

  // Tab 3 controls
  const [watchSearch, setWatchSearch] = useState('');
  const [watchSortKey, setWatchSortKey] = useState<WatchSortKey>('ovr');
  const [watchSortDir, setWatchSortDir] = useState<'asc' | 'desc'>('desc');

  // Tab 1: Franchise Player History computation
  const franchisePlayers = useMemo(() => {
    const tid = team.tid;
    const rows = state.players
      .filter((p) => p.tid === tid || p.stats.some((s) => s.tid === tid))
      .map((player) => {
        const teamLines = player.stats.filter((s) => s.tid === tid);
        const agg = aggregateStats(teamLines);
        const metrics = computeAdvancedMetrics(player, teamLines, teamLines);

        const distinctSeasons = new Set(teamLines.map((s) => s.season)).size;
        const currentYwt = player.tid === tid ? player.yearsWithTeam : 0;
        const seasonsWithTeam =
          player.tid === tid
            ? Math.max(distinctSeasons, currentYwt, 1)
            : distinctSeasons;

        const teamAwards = player.awards.filter((a) => a.tid === tid);
        const awardSummary = summarizeTeamAwards(teamAwards);

        const contribScore =
          metrics.vorp * 8 +
          metrics.winShares * 5 +
          seasonsWithTeam * 3 +
          awardSummary.titles * 12 +
          awardSummary.mvps * 10;

        const status: 'Active' | 'Retired' | 'Former' =
          player.tid === tid ? 'Active' : player.tid === -2 ? 'Retired' : 'Former';

        return {
          player,
          status,
          seasonsWithTeam,
          currentYwt,
          gp: agg.gp,
          wins: agg.wins,
          losses: agg.losses,
          kills: agg.kills,
          deaths: agg.deaths,
          assists: agg.assists,
          kdaNum: agg.kda,
          dpm: agg.dpm,
          vorp: metrics.vorp,
          winShares: metrics.winShares,
          awardSummary,
          contribScore,
        };
      });

    return rows;
  }, [state.players, team.tid]);

  const filteredSortedFranchisePlayers = useMemo(() => {
    const q = playerQuery.trim().toLowerCase();
    const filtered = franchisePlayers.filter((row) => {
      if (statusFilter !== 'all' && row.status.toLowerCase() !== statusFilter) {
        return false;
      }
      if (roleFilter !== 'ALL' && row.player.role !== roleFilter) {
        return false;
      }
      if (q) {
        const full = `${row.player.ign} ${row.player.firstName} ${row.player.lastName}`.toLowerCase();
        if (!full.includes(q)) return false;
      }
      return true;
    });

    const dir = playerSortDir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      let cmp = 0;
      switch (playerSortKey) {
        case 'ign':
          cmp = a.player.ign.localeCompare(b.player.ign);
          break;
        case 'status':
          cmp = a.status.localeCompare(b.status);
          break;
        case 'role':
          cmp = ROLE_ORDER[a.player.role] - ROLE_ORDER[b.player.role];
          break;
        case 'seasons':
          cmp = a.seasonsWithTeam - b.seasonsWithTeam || a.gp - b.gp;
          break;
        case 'gp':
          cmp = a.gp - b.gp;
          break;
        case 'wins':
          cmp = a.wins - b.wins || a.losses - b.losses;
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
        case 'ws':
          cmp = a.winShares - b.winShares;
          break;
        case 'awards':
          cmp =
            a.awardSummary.titles * 10 +
            a.awardSummary.mvps * 8 +
            a.awardSummary.total -
            (b.awardSummary.titles * 10 + b.awardSummary.mvps * 8 + b.awardSummary.total);
          break;
        case 'contribScore':
        default:
          cmp = a.contribScore - b.contribScore;
          break;
      }
      if (cmp !== 0) return cmp * dir;
      return b.contribScore - a.contribScore || b.gp - a.gp;
    });
  }, [franchisePlayers, playerQuery, statusFilter, roleFilter, playerSortKey, playerSortDir]);

  const franchiseSummary = useMemo(() => {
    const byContrib = [...franchisePlayers].sort((a, b) => b.contribScore - a.contribScore);
    const byVorp = [...franchisePlayers].sort((a, b) => b.vorp - a.vorp);
    const byGp = [...franchisePlayers].sort((a, b) => b.gp - a.gp);
    return {
      totalPlayers: franchisePlayers.length,
      activeCount: franchisePlayers.filter((r) => r.status === 'Active').length,
      goatLeader: byContrib[0],
      vorpLeader: byVorp[0],
      gpLeader: byGp[0],
    };
  }, [franchisePlayers]);

  // Tab 2: Season History (past + current active season)
  const seasonRows = useMemo(() => {
    const past = team.history.map((h) => ({
      ...h,
      isCurrent: h.season === state.season,
    }));
    const hasCurrent = past.some((h) => h.season === state.season);
    if (!hasCurrent) {
      const activeResult =
        state.phase === 'PLAYOFFS'
          ? state.playoffs.some(
              (s) =>
                s.winnerTid === undefined &&
                (s.highSeedTid === team.tid || s.lowSeedTid === team.tid)
            )
            ? 'In Playoffs'
            : state.playoffs.some(
                  (s) => s.highSeedTid === team.tid || s.lowSeedTid === team.tid
                )
              ? 'Eliminated'
              : 'Missed Playoffs'
          : 'In Progress';

      past.push({
        season: state.season,
        wins: team.wins,
        losses: team.losses,
        playoffResult: activeResult,
        teamOvr: calcTeamOvr(state.players, team.tid),
        payroll: getTeamPayroll(state, team.tid),
        rosterPids: state.players.filter((p) => p.tid === team.tid).map((p) => p.pid),
        isCurrent: true,
      });
    }

    return past.sort((a, b) => b.season - a.season);
  }, [team, state]);

  const seasonSummary = useMemo(() => {
    let totalW = 0;
    let totalL = 0;
    let titles = 0;
    let playoffAppearances = 0;
    let bestSeason: (typeof seasonRows)[number] | null = null;

    for (const s of seasonRows) {
      totalW += s.wins;
      totalL += s.losses;
      if (s.playoffResult === 'Champion') titles += 1;
      if (
        s.playoffResult &&
        s.playoffResult !== 'Missed Playoffs' &&
        s.playoffResult !== 'In Progress'
      ) {
        playoffAppearances += 1;
      }
      if (
        !bestSeason ||
        s.wins - s.losses > bestSeason.wins - bestSeason.losses ||
        (s.wins - s.losses === bestSeason.wins - bestSeason.losses && s.wins > bestSeason.wins)
      ) {
        bestSeason = s;
      }
    }

    const totalGp = totalW + totalL;
    return {
      totalW,
      totalL,
      winPct: totalGp > 0 ? totalW / totalGp : 0,
      titles,
      playoffAppearances,
      bestSeason,
    };
  }, [seasonRows]);

  // Tab 3: Watch List
  const watchedPlayers = useMemo(() => {
    return state.players
      .filter((p) => p.watch === true)
      .map((player) => {
        const regLines = player.stats.filter(
          (s) => s.season === state.season && !s.playoffs
        );
        const seasonLines =
          regLines.length > 0
            ? regLines
            : player.stats.filter((s) => s.season === state.season);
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
  }, [watchedPlayers, watchSortKey, watchSortDir]);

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

  const handlePlayerSort = (key: PlayerSortKey) => {
    if (playerSortKey === key) {
      setPlayerSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setPlayerSortKey(key);
      setPlayerSortDir(key === 'ign' || key === 'role' || key === 'status' ? 'asc' : 'desc');
    }
  };

  const handleWatchSort = (key: WatchSortKey) => {
    if (watchSortKey === key) {
      setWatchSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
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
      {/* Page Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <History size={22} color="var(--accent-blue)" />
            {activeTab === 'watch' ? 'Scout Watch List & Franchise History' : `${team.name} — History`}
          </h1>
          <p className="page-subtitle">
            {activeTab === 'watch'
              ? 'Track top prospects, trade targets, and rival stars across the league.'
              : 'All-time franchise player stats, contribution rankings, and season-by-season records.'}
          </p>
        </div>

        {activeTab !== 'watch' && (
          <div className="row-wrap">
            <label htmlFor="team-history-select" style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-muted)' }}>
              Franchise:
            </label>
            <select
              id="team-history-select"
              className="select"
              value={team.tid}
              onChange={(e) => onSelectTid(Number(e.target.value))}
            >
              {state.teams.map((t) => (
                <option key={t.tid} value={t.tid}>
                  {t.abbrev} — {t.name}
                  {t.tid === state.userTid ? ' (YOU)' : ''}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="tabs">
        <button
          type="button"
          className={`tab-btn ${activeTab === 'players' ? 'active' : ''}`}
          onClick={() => setActiveTab('players')}
        >
          <Users size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />
          Franchise Player History ({franchisePlayers.length})
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'seasons' ? 'active' : ''}`}
          onClick={() => setActiveTab('seasons')}
        >
          <Calendar size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />
          Season History ({seasonRows.length})
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'watch' ? 'active' : ''}`}
          onClick={() => setActiveTab('watch')}
        >
          <Star size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />
          Flagged / Watch List ({watchedPlayers.length})
        </button>
        {museum && team.tid === state.userTid && (
          <button
            type="button"
            className={`tab-btn ${activeTab === 'museum' ? 'active' : ''}`}
            onClick={() => setActiveTab('museum')}
          >
            <Trophy size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />
            Museum
          </button>
        )}
      </div>

      {activeTab === 'museum' && team.tid === state.userTid && museum}

      {/* TAB 1: FRANCHISE PLAYER HISTORY */}
      {activeTab === 'players' && (
        <div className="stack">
          {/* Franchise KPI Strip */}
          <div className="grid-4">
            <div className="kpi-tile">
              <div className="kpi-label">All-Time Players</div>
              <div className="kpi-val">{franchiseSummary.totalPlayers}</div>
              <div className="kpi-sub">{franchiseSummary.activeCount} currently on roster</div>
            </div>
            <div className="kpi-tile">
              <div className="kpi-label">Franchise GOAT Leader</div>
              <div className="kpi-val" style={{ fontSize: 18 }}>
                {franchiseSummary.goatLeader ? (
                  <button
                    type="button"
                    className="player-link"
                    data-pid={franchiseSummary.goatLeader!.player.pid} onClick={() => onSelectPlayer(franchiseSummary.goatLeader!.player.pid)}
                  >
                    {franchiseSummary.goatLeader.player.ign}
                  </button>
                ) : (
                  '—'
                )}
              </div>
              <div className="kpi-sub">
                {franchiseSummary.goatLeader
                  ? `Score ${franchiseSummary.goatLeader.contribScore.toFixed(1)}`
                  : 'No records'}
              </div>
            </div>
            <div className="kpi-tile">
              <div className="kpi-label">Team VORP Leader</div>
              <div className="kpi-val" style={{ fontSize: 18 }}>
                {franchiseSummary.vorpLeader ? (
                  <button
                    type="button"
                    className="player-link"
                    data-pid={franchiseSummary.vorpLeader!.player.pid} onClick={() => onSelectPlayer(franchiseSummary.vorpLeader!.player.pid)}
                  >
                    {franchiseSummary.vorpLeader.player.ign}
                  </button>
                ) : (
                  '—'
                )}
              </div>
              <div className="kpi-sub">
                {franchiseSummary.vorpLeader
                  ? `${formatOneDecSafe(franchiseSummary.vorpLeader.vorp)} VORP with ${team.abbrev}`
                  : 'No games played'}
              </div>
            </div>
            <div className="kpi-tile">
              <div className="kpi-label">Most Games Played</div>
              <div className="kpi-val" style={{ fontSize: 18 }}>
                {franchiseSummary.gpLeader ? (
                  <button
                    type="button"
                    className="player-link"
                    data-pid={franchiseSummary.gpLeader!.player.pid} onClick={() => onSelectPlayer(franchiseSummary.gpLeader!.player.pid)}
                  >
                    {franchiseSummary.gpLeader.player.ign}
                  </button>
                ) : (
                  '—'
                )}
              </div>
              <div className="kpi-sub">
                {franchiseSummary.gpLeader ? `${franchiseSummary.gpLeader.gp} GP` : '0 GP'}
              </div>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="card" style={{ padding: '10px 12px' }}>
            <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
              <div className="row-wrap">
                <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                  <Search
                    size={14}
                    style={{ position: 'absolute', left: 9, color: 'var(--text-muted)' }}
                  />
                  <input
                    type="text"
                    className="input"
                    placeholder="Filter player IGN..."
                    value={playerQuery}
                    onChange={(e) => setPlayerQuery(e.target.value)}
                    style={{ paddingLeft: 28, minWidth: 180 }}
                  />
                </div>
                <select
                  className="select"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                  aria-label="Filter by status"
                >
                  <option value="all">All Statuses</option>
                  <option value="active">Active</option>
                  <option value="former">Former</option>
                  <option value="retired">Retired</option>
                </select>
                <select
                  className="select"
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value as Role | 'ALL')}
                  aria-label="Filter by role"
                >
                  <option value="ALL">All Roles</option>
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Stats aggregated strictly from games played for <strong>{team.abbrev}</strong>.
              </div>
            </div>
          </div>

          {/* Franchise Player Table */}
          <div className="table-wrap">
            <table className="z-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th title="Watch List Flag">★</th>
                  <th
                    className="sticky-col sortable"
                    onClick={() => handlePlayerSort('ign')}
                  >
                    Player{renderSortIcon(playerSortKey === 'ign', playerSortDir)}
                  </th>
                  <th className="sortable" onClick={() => handlePlayerSort('status')}>
                    Status{renderSortIcon(playerSortKey === 'status', playerSortDir)}
                  </th>
                  <th className="sortable" onClick={() => handlePlayerSort('role')}>
                    Role{renderSortIcon(playerSortKey === 'role', playerSortDir)}
                  </th>
                  <th
                    className="num sortable"
                    onClick={() => handlePlayerSort('seasons')}
                    title="Seasons / Years With Team"
                  >
                    Szn/YWT{renderSortIcon(playerSortKey === 'seasons', playerSortDir)}
                  </th>
                  <th className="num sortable" onClick={() => handlePlayerSort('gp')}>
                    GP{renderSortIcon(playerSortKey === 'gp', playerSortDir)}
                  </th>
                  <th className="num sortable" onClick={() => handlePlayerSort('wins')}>
                    W-L{renderSortIcon(playerSortKey === 'wins', playerSortDir)}
                  </th>
                  <th className="num sortable" onClick={() => handlePlayerSort('kda')}>
                    KDA{renderSortIcon(playerSortKey === 'kda', playerSortDir)}
                  </th>
                  <th className="num sortable" onClick={() => handlePlayerSort('dpm')}>
                    DPM{renderSortIcon(playerSortKey === 'dpm', playerSortDir)}
                  </th>
                  <th className="num sortable" onClick={() => handlePlayerSort('vorp')}>
                    Team VORP{renderSortIcon(playerSortKey === 'vorp', playerSortDir)}
                  </th>
                  <th className="num sortable" onClick={() => handlePlayerSort('ws')}>
                    Team WS{renderSortIcon(playerSortKey === 'ws', playerSortDir)}
                  </th>
                  <th className="sortable" onClick={() => handlePlayerSort('awards')}>
                    Awards w/ Team{renderSortIcon(playerSortKey === 'awards', playerSortDir)}
                  </th>
                  <th
                    className="num sortable"
                    onClick={() => handlePlayerSort('contribScore')}
                    title="teamVorp*8 + teamWs*5 + seasons*3 + titles*12 + mvps*10"
                  >
                    Contrib{renderSortIcon(playerSortKey === 'contribScore', playerSortDir)}
                  </th>
                  <th>Compare</th>
                </tr>
              </thead>
              <tbody>
                {filteredSortedFranchisePlayers.length === 0 ? (
                  <tr>
                    <td colSpan={15} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>
                      No players match your filter for {team.name}.
                    </td>
                  </tr>
                ) : (
                  filteredSortedFranchisePlayers.map((row, idx) => {
                    const { player, status, seasonsWithTeam, currentYwt, gp, wins, losses, awardSummary } =
                      row;
                    const isWatched = Boolean(player.watch);
                    return (
                      <tr
                        key={player.pid}
                        className={status === 'Active' ? 'row-user' : undefined}
                      >
                        <td style={{ color: 'var(--text-muted)', fontWeight: 700 }}>{idx + 1}</td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => onToggleWatch(player.pid)}
                            title={isWatched ? 'Remove from Watch List' : 'Flag to Watch List'}
                            style={{
                              padding: '2px 6px',
                              minHeight: 24,
                              border: 'none',
                              background: 'transparent',
                              color: isWatched ? 'var(--accent-amber)' : 'var(--text-muted)',
                            }}
                          >
                            <Star size={14} fill={isWatched ? 'currentColor' : 'none'} />
                          </button>
                        </td>
                        <td className="sticky-col">
                          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                            <PlayerAvatar
                              avatar={player.avatar}
                              primaryColor={team.color}
                              secondaryColor={team.secondaryColor}
                              size={26}
                            />
                            <button
                              type="button"
                              className="player-link"
                              data-pid={player.pid} onClick={() => onSelectPlayer(player.pid)}
                            >
                              {player.ign}
                            </button>
                            {player.hof && (
                              <span
                                className="badge"
                                style={{
                                  background: 'rgba(245, 158, 11, 0.16)',
                                  color: 'var(--accent-amber)',
                                  border: '1px solid rgba(245, 158, 11, 0.4)',
                                  fontSize: 9.5,
                                }}
                              >
                                HOF
                              </span>
                            )}
                          </div>
                        </td>
                        <td>
                          <span
                            className="badge"
                            style={{
                              background:
                                status === 'Active'
                                  ? 'rgba(34, 160, 85, 0.15)'
                                  : status === 'Retired'
                                    ? 'var(--bg-surface-alt)'
                                    : 'rgba(37, 99, 235, 0.12)',
                              color:
                                status === 'Active'
                                  ? 'var(--accent-green)'
                                  : status === 'Retired'
                                    ? 'var(--text-muted)'
                                    : 'var(--accent-blue)',
                              border: '1px solid var(--border)',
                            }}
                          >
                            {status}
                          </span>
                        </td>
                        <td>
                          <span
                            className="badge role-badge"
                            style={{ background: ROLE_COLORS[player.role], fontSize: 10 }}
                          >
                            {player.role}
                          </span>
                        </td>
                        <td className="num">
                          {seasonsWithTeam}
                          {status === 'Active' && currentYwt > 0 ? (
                            <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>
                              {' '}
                              ({currentYwt}y)
                            </span>
                          ) : null}
                        </td>
                        <td className="num">{gp}</td>
                        <td className="num">
                          {gp > 0 ? `${wins}-${losses}` : '0-0'}
                        </td>
                        <td className="num">
                          {gp > 0 ? formatKda(row.kills, row.deaths, row.assists) : '—'}
                        </td>
                        <td className="num">{gp > 0 ? Math.round(row.dpm) : '—'}</td>
                        <td
                          className="num"
                          style={{
                            fontWeight: 700,
                            color:
                              row.vorp >= 0.05
                                ? 'var(--accent-green)'
                                : row.vorp <= -0.05
                                  ? 'var(--accent-red)'
                                  : undefined,
                          }}
                        >
                          {gp > 0 ? formatOneDecSafe(row.vorp) : '0.0'}
                        </td>
                        <td className="num">{gp > 0 ? formatOneDecSafe(row.winShares) : '0.0'}</td>
                        <td>
                          <div className="row-wrap" style={{ gap: 4 }}>
                            {awardSummary.titles > 0 && (
                              <span
                                className="badge"
                                style={{
                                  background: 'rgba(245, 158, 11, 0.18)',
                                  color: 'var(--accent-amber)',
                                  border: '1px solid rgba(245, 158, 11, 0.4)',
                                }}
                              >
                                🏆 {awardSummary.titles}
                              </span>
                            )}
                            {awardSummary.mvps > 0 && (
                              <span
                                className="badge"
                                style={{
                                  background: 'rgba(37, 99, 235, 0.15)',
                                  color: 'var(--accent-blue)',
                                  border: '1px solid rgba(37, 99, 235, 0.35)',
                                }}
                              >
                                MVP {awardSummary.mvps > 1 ? `×${awardSummary.mvps}` : ''}
                              </span>
                            )}
                            {awardSummary.finalsMvps > 0 && (
                              <span
                                className="badge"
                                style={{
                                  background: 'rgba(168, 85, 247, 0.15)',
                                  color: '#a855f7',
                                  border: '1px solid rgba(168, 85, 247, 0.35)',
                                }}
                              >
                                FMVP {awardSummary.finalsMvps > 1 ? `×${awardSummary.finalsMvps}` : ''}
                              </span>
                            )}
                            {awardSummary.allLeague > 0 && (
                              <span className="badge archetype-badge">
                                All-Lg ×{awardSummary.allLeague}
                              </span>
                            )}
                            {awardSummary.allStar > 0 && (
                              <span className="badge archetype-badge">
                                AS ×{awardSummary.allStar}
                              </span>
                            )}
                            {awardSummary.other > 0 && (
                              <span className="badge archetype-badge">
                                +{awardSummary.other}
                              </span>
                            )}
                            {awardSummary.total === 0 && (
                              <span style={{ color: 'var(--text-muted)' }}>—</span>
                            )}
                          </div>
                        </td>
                        <td
                          className="num"
                          style={{ fontWeight: 800, color: 'var(--accent-blue)' }}
                        >
                          {row.contribScore.toFixed(1)}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => onComparePlayer(player.pid)}
                            title="Add to Compare"
                          >
                            <GitCompare size={12} />
                            Compare
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: SEASON HISTORY */}
      {activeTab === 'seasons' && (
        <div className="stack">
          <div className="grid-4">
            <div className="kpi-tile">
              <div className="kpi-label">All-Time Record</div>
              <div className="kpi-val">
                {seasonSummary.totalW}-{seasonSummary.totalL}
              </div>
              <div className="kpi-sub">{formatPct(seasonSummary.winPct)} All-Time Win%</div>
            </div>
            <div className="kpi-tile">
              <div className="kpi-label">Championships</div>
              <div
                className="kpi-val"
                style={{
                  color: seasonSummary.titles > 0 ? 'var(--accent-amber)' : 'var(--text-muted)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <Trophy size={18} />
                {seasonSummary.titles}
              </div>
              <div className="kpi-sub">League titles won</div>
            </div>
            <div className="kpi-tile">
              <div className="kpi-label">Playoff Appearances</div>
              <div className="kpi-val" style={{ color: 'var(--accent-blue)' }}>
                {seasonSummary.playoffAppearances}
              </div>
              <div className="kpi-sub">Out of {seasonRows.length} season{seasonRows.length === 1 ? '' : 's'}</div>
            </div>
            <div className="kpi-tile">
              <div className="kpi-label">Best Season</div>
              <div className="kpi-val">
                {seasonSummary.bestSeason
                  ? `${seasonSummary.bestSeason.wins}-${seasonSummary.bestSeason.losses}`
                  : '—'}
              </div>
              <div className="kpi-sub">
                {seasonSummary.bestSeason
                  ? `Season ${seasonSummary.bestSeason.season} (${seasonSummary.bestSeason.playoffResult})`
                  : 'No seasons recorded'}
              </div>
            </div>
          </div>

          <div className="table-wrap">
            <table className="z-table">
              <thead>
                <tr>
                  <th className="sticky-col">Season</th>
                  <th className="num">Record</th>
                  <th className="num">Win%</th>
                  <th>Playoff Result</th>
                  <th className="num">Team OVR</th>
                  <th className="num">Payroll</th>
                </tr>
              </thead>
              <tbody>
                {seasonRows.map((s) => {
                  const gp = s.wins + s.losses;
                  const winPct = gp > 0 ? s.wins / gp : 0;
                  const isChamp = s.playoffResult === 'Champion';
                  const isFinals = s.playoffResult === 'Finals';
                  return (
                    <tr
                      key={s.season}
                      className={
                        isChamp
                          ? 'row-warning'
                          : s.isCurrent
                            ? 'row-user'
                            : undefined
                      }
                    >
                      <td className="sticky-col" style={{ fontWeight: 700 }}>
                        Season {s.season}{' '}
                        {s.isCurrent && (
                          <span
                            className="badge"
                            style={{
                              background: 'var(--accent-blue)',
                              color: '#fff',
                              marginLeft: 4,
                              fontSize: 10,
                            }}
                          >
                            Current
                          </span>
                        )}
                      </td>
                      <td className="num" style={{ fontWeight: 700 }}>
                        {s.wins}-{s.losses}
                      </td>
                      <td className="num">{gp > 0 ? formatPct(winPct) : '—'}</td>
                      <td>
                        <span
                          className="badge"
                          style={{
                            background: isChamp
                              ? 'rgba(245, 158, 11, 0.2)'
                              : isFinals
                                ? 'rgba(34, 160, 85, 0.16)'
                                : s.playoffResult === 'Missed Playoffs'
                                  ? 'var(--bg-surface-alt)'
                                  : 'rgba(37, 99, 235, 0.14)',
                            color: isChamp
                              ? 'var(--accent-amber)'
                              : isFinals
                                ? 'var(--accent-green)'
                                : s.playoffResult === 'Missed Playoffs'
                                  ? 'var(--text-muted)'
                                  : 'var(--accent-blue)',
                            border: '1px solid var(--border)',
                          }}
                        >
                          {isChamp ? '🏆 Champion' : s.playoffResult}
                        </span>
                      </td>
                      <td className={`num ${getRatingColor(s.teamOvr)}`}>{s.teamOvr}</td>
                      <td className="num">{formatMoney(s.payroll)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: FLAGGED / WATCH LIST */}
      {activeTab === 'watch' && (
        <div className="stack" style={{ margin: 0, padding: 0 }}>
          {/* Quick Flag Search Bar */}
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
              <Search
                size={15}
                style={{ position: 'absolute', left: 10, color: 'var(--text-muted)' }}
              />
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
                    No players matched "{watchSearch}".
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
                                  data-pid={p.pid} onClick={() => onSelectPlayer(p.pid)}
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

          {/* Watched Players Table */}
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
                      <th
                        className="sticky-col sortable"
                        onClick={() => handleWatchSort('ign')}
                      >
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
                      <th
                        className="num sortable"
                        onClick={() => handleWatchSort('yoy')}
                        title="Year-over-Year OVR change"
                      >
                        YoY Δ{renderSortIcon(watchSortKey === 'yoy', watchSortDir)}
                      </th>
                      <th className="num sortable" onClick={() => handleWatchSort('pot')}>
                        POT{renderSortIcon(watchSortKey === 'pot', watchSortDir)}
                      </th>
                      <th
                        className="num sortable"
                        onClick={() => handleWatchSort('gp')}
                        title={`Season ${state.season} GP`}
                      >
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
                                data-pid={player.pid} onClick={() => onSelectPlayer(player.pid)}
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
                            <span
                              className="badge role-badge"
                              style={{ background: ROLE_COLORS[player.role], fontSize: 10 }}
                            >
                              {player.role}
                            </span>
                          </td>
                          <td className="num">{player.age}</td>
                          <td>
                            <ArchetypeBadge archetype={player.archetype} />
                          </td>
                          <td className={`num ${getRatingColor(player.ratings.ovr)}`}>
                            {player.ratings.ovr}
                          </td>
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
                          <td className="num">
                            {gp > 0 ? formatKda(row.kills, row.deaths, row.assists) : '—'}
                          </td>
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
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() => onComparePlayer(player.pid)}
                              >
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
      )}
    </div>
  );
};
