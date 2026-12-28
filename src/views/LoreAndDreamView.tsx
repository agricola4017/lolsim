import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Award,
  Crown,
  Flame,
  History,
  Play,
  Share2,
  Shield,
  Sparkles,
  Swords,
  Trophy,
} from 'lucide-react';
import { useShowMore } from '../components/ShowMore';
import {
  BestSeasonEntry,
  buildLiveTeamSnapshots,
  computeBestSingleSeasons,
  computeGoatRankings,
  DreamMatchupResult,
  getBestTeamsOfAllTime,
  GoatEntry,
  simulateDreamMatchup,
  GOAT_MEASURES,
  GoatMeasure,
} from '../engine/history';
import {
  GamePlayerBox,
  GameRecord,
  GameTeamBox,
  HistoricalRosterSnapshot,
  LeagueState,
  PlayByPlayEvent,
  Role,
  ROLES,
} from '../types';
import { formatDuration, formatSigned } from '../utils/format';

export interface LoreAndDreamViewProps {
  state: LeagueState;
  onSelectPlayer: (pid: number) => void;
  onSelectTeam: (tid: number) => void;
  onSharePlayer?: (pid: number) => void;
}

type LoreTab = 'goat' | 'teams' | 'seasons' | 'dream';
type SortDir = 'asc' | 'desc';

type GoatSortKey =
  | 'rank'
  | 'ign'
  | 'role'
  | 'peakOvr'
  | 'titles'
  | 'mvps'
  | 'finalsMvps'
  | 'allLeague'
  | 'careerGp'
  | 'awards'
  | 'rings'
  | 'impact'
  | 'longevity'
  | 'goatScore';

type TeamSortKey =
  | 'rank'
  | 'season'
  | 'teamName'
  | 'winPct'
  | 'teamOvr'
  | 'dominanceScore';

type SeasonSortKey =
  | 'rank'
  | 'season'
  | 'ign'
  | 'role'
  | 'winPct'
  | 'kda'
  | 'dpm'
  | 'csm'
  | 'vorp'
  | 'winShares'
  | 'seasonScore';

const ROLE_BG: Record<Role, string> = {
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

const EVENT_META: Record<
  PlayByPlayEvent['type'],
  { label: string; bg: string; color: string; isKey: boolean }
> = {
  draft: { label: 'Draft', bg: 'var(--bg-surface-alt)', color: 'var(--text-muted)', isKey: false },
  first_blood: { label: 'First Blood', bg: '#dc2626', color: '#fff', isKey: true },
  kill: { label: 'Kill', bg: '#ea580c', color: '#fff', isKey: false },
  teamfight: { label: 'Teamfight', bg: '#9333ea', color: '#fff', isKey: true },
  dragon: { label: 'Dragon', bg: '#0891b2', color: '#fff', isKey: true },
  herald: { label: 'Herald', bg: '#7c3aed', color: '#fff', isKey: true },
  baron: { label: 'Baron', bg: '#6d28d9', color: '#fff', isKey: true },
  tower: { label: 'Tower', bg: '#d97706', color: '#fff', isKey: false },
  inhibitor: { label: 'Inhibitor', bg: '#b45309', color: '#fff', isKey: true },
  nexus: { label: 'Nexus', bg: '#16a34a', color: '#fff', isKey: true },
  story: { label: 'Story', bg: 'var(--bg-surface-alt)', color: 'var(--accent-amber)', isKey: true },
};

function getOvrPillStyle(val: number): React.CSSProperties | undefined {
  if (val > 100) return undefined;
  if (val >= 85) {
    return {
      backgroundColor: 'rgba(245, 158, 11, 0.18)',
      color: 'var(--accent-amber)',
      border: '1px solid rgba(245, 158, 11, 0.45)',
    };
  }
  if (val >= 70) {
    return {
      backgroundColor: 'rgba(34, 160, 85, 0.16)',
      color: 'var(--accent-green)',
      border: '1px solid rgba(34, 160, 85, 0.4)',
    };
  }
  if (val >= 55) {
    return {
      backgroundColor: 'rgba(37, 99, 235, 0.15)',
      color: 'var(--accent-blue)',
      border: '1px solid rgba(37, 99, 235, 0.35)',
    };
  }
  if (val >= 40) {
    return {
      backgroundColor: 'var(--bg-surface-alt)',
      color: 'var(--text-main)',
      border: '1px solid var(--border-strong)',
    };
  }
  return {
    backgroundColor: 'rgba(220, 53, 69, 0.15)',
    color: 'var(--accent-red)',
    border: '1px solid rgba(220, 53, 69, 0.35)',
  };
}

function getSnapKey(snap: HistoricalRosterSnapshot): string {
  const mode = snap.playoffResult === 'Active Season' ? 'live' : 'hist';
  return `${snap.season}-${snap.tid}-${mode}`;
}

function formatGoldShort(gold: number): string {
  if (Math.abs(gold) >= 1000) {
    return `${(gold / 1000).toFixed(1)}k`;
  }
  return `${Math.round(gold)}`;
}

function formatGoldDiffShort(diff: number): string {
  if (diff === 0) return 'Even';
  const sign = diff > 0 ? '+' : '-';
  const abs = Math.abs(diff);
  if (abs >= 1000) return `${sign}${(abs / 1000).toFixed(1)}k`;
  return `${sign}${Math.round(abs)}`;
}

function getAwardPillMeta(award: string): { label: string; style: React.CSSProperties } {
  const lower = award.toLowerCase();
  if (lower === 'champion') {
    return {
      label: 'Champ',
      style: {
        backgroundColor: 'rgba(245, 158, 11, 0.2)',
        color: 'var(--accent-amber)',
        border: '1px solid rgba(245, 158, 11, 0.45)',
      },
    };
  }
  if (lower === 'regular season mvp') {
    return {
      label: 'MVP',
      style: {
        backgroundColor: 'rgba(139, 92, 246, 0.2)',
        color: 'var(--god-purple)',
        border: '1px solid rgba(139, 92, 246, 0.45)',
      },
    };
  }
  if (lower === 'finals mvp') {
    return {
      label: 'FMVP',
      style: {
        backgroundColor: 'rgba(245, 158, 11, 0.18)',
        color: 'var(--accent-amber)',
        border: '1px solid rgba(245, 158, 11, 0.4)',
      },
    };
  }
  if (lower === 'semifinals mvp') {
    return {
      label: 'SF MVP',
      style: {
        backgroundColor: 'var(--bg-surface-alt)',
        color: 'var(--text-main)',
        border: '1px solid var(--border-strong)',
      },
    };
  }
  if (lower.startsWith('1st team')) {
    return {
      label: '1st Team',
      style: {
        backgroundColor: 'rgba(37, 99, 235, 0.16)',
        color: 'var(--accent-blue)',
        border: '1px solid rgba(37, 99, 235, 0.4)',
      },
    };
  }
  if (lower.startsWith('2nd team')) {
    return {
      label: '2nd Team',
      style: {
        backgroundColor: 'var(--bg-surface-alt)',
        color: 'var(--text-main)',
        border: '1px solid var(--border-strong)',
      },
    };
  }
  if (lower.startsWith('3rd team')) {
    return {
      label: '3rd Team',
      style: {
        backgroundColor: 'var(--bg-surface-alt)',
        color: 'var(--text-muted)',
        border: '1px solid var(--border)',
      },
    };
  }
  if (lower === 'rookie of the year') {
    return {
      label: 'ROY',
      style: {
        backgroundColor: 'rgba(34, 160, 85, 0.16)',
        color: 'var(--accent-green)',
        border: '1px solid rgba(34, 160, 85, 0.4)',
      },
    };
  }
  if (lower.includes('most improved')) {
    return {
      label: 'MIP',
      style: {
        backgroundColor: 'rgba(8, 145, 178, 0.16)',
        color: '#0891b2',
        border: '1px solid rgba(8, 145, 178, 0.35)',
      },
    };
  }
  if (lower === 'all-star') {
    return {
      label: 'All-Star',
      style: {
        backgroundColor: 'var(--bg-surface-alt)',
        color: 'var(--text-muted)',
        border: '1px solid var(--border)',
      },
    };
  }
  return {
    label: award,
    style: {
      backgroundColor: 'var(--bg-surface-alt)',
      color: 'var(--text-muted)',
      border: '1px solid var(--border)',
    },
  };
}

function getPlayoffResultBadgeStyle(result: string): React.CSSProperties {
  const lower = result.toLowerCase();
  if (lower.includes('champion')) {
    return {
      backgroundColor: 'rgba(245, 158, 11, 0.2)',
      color: 'var(--accent-amber)',
      border: '1px solid rgba(245, 158, 11, 0.45)',
    };
  }
  if (lower.includes('final') && !lower.includes('semi') && !lower.includes('quarter')) {
    return {
      backgroundColor: 'rgba(37, 99, 235, 0.16)',
      color: 'var(--accent-blue)',
      border: '1px solid rgba(37, 99, 235, 0.4)',
    };
  }
  if (lower === 'active season') {
    return {
      backgroundColor: 'rgba(34, 160, 85, 0.16)',
      color: 'var(--accent-green)',
      border: '1px solid rgba(34, 160, 85, 0.4)',
    };
  }
  return {
    backgroundColor: 'var(--bg-surface-alt)',
    color: 'var(--text-muted)',
    border: '1px solid var(--border)',
  };
}

/**
 * All-Time Lore & Dream Matchups view:
 * 1. GOAT Rankings
 * 2. Best Teams of All Time
 * 3. Best Single Seasons
 * 4. Dream Matchup Simulator
 */
export const LoreAndDreamView: React.FC<LoreAndDreamViewProps> = ({
  state,
  onSelectPlayer,
  onSelectTeam,
  onSharePlayer,
}) => {
  const [activeTab, setActiveTab] = useState<LoreTab>('goat');

  // GOAT tab state
  const [goatMeasure, setGoatMeasure] = useState<GoatMeasure>('balanced');
  const [goatSortKey, setGoatSortKey] = useState<GoatSortKey>('goatScore');
  const [goatSortDir, setGoatSortDir] = useState<SortDir>('desc');
  const [goatRoleFilter, setGoatRoleFilter] = useState<Role | 'ALL'>('ALL');
  const [goatSearch, setGoatSearch] = useState<string>('');

  // Best Teams tab state
  const [includeCurrent, setIncludeCurrent] = useState<boolean>(
    () => (state.historicalSnapshots?.length ?? 0) === 0
  );
  const [teamSortKey, setTeamSortKey] = useState<TeamSortKey>('dominanceScore');
  const [teamSortDir, setTeamSortDir] = useState<SortDir>('desc');

  // Best Single Seasons tab state
  const [seasonSortKey, setSeasonSortKey] = useState<SeasonSortKey>('seasonScore');
  const [seasonSortDir, setSeasonSortDir] = useState<SortDir>('desc');
  const [seasonRoleFilter, setSeasonRoleFilter] = useState<Role | 'ALL'>('ALL');

  // Dream Matchup tab state
  const liveSnapshots = useMemo(() => buildLiveTeamSnapshots(state), [state]);
  const allMatchupSnapshots = useMemo(() => {
    const saved = [...(state.historicalSnapshots ?? [])].sort(
      (a, b) => b.season - a.season || b.dominanceScore - a.dominanceScore
    );
    const live = [...liveSnapshots].sort((a, b) => b.dominanceScore - a.dominanceScore);
    return [...saved, ...live];
  }, [state.historicalSnapshots, liveSnapshots]);

  const [blueKey, setBlueKey] = useState<string>(() => {
    const first = allMatchupSnapshots[0];
    return first ? getSnapKey(first) : '';
  });
  const [redKey, setRedKey] = useState<string>(() => {
    const second = allMatchupSnapshots[1] ?? allMatchupSnapshots[0];
    return second ? getSnapKey(second) : '';
  });
  const [bestOf, setBestOf] = useState<1 | 3 | 5>(5);
  const [dreamResult, setDreamResult] = useState<DreamMatchupResult | null>(null);
  const [selectedGameIdx, setSelectedGameIdx] = useState<number>(0);
  const [showFullPlayByPlay, setShowFullPlayByPlay] = useState<boolean>(false);

  // Ensure selected snapshot keys stay valid if league state resets/changes
  useEffect(() => {
    if (allMatchupSnapshots.length === 0) return;
    if (!allMatchupSnapshots.some((s) => getSnapKey(s) === blueKey)) {
      setBlueKey(getSnapKey(allMatchupSnapshots[0]));
    }
    if (!allMatchupSnapshots.some((s) => getSnapKey(s) === redKey)) {
      const fallback = allMatchupSnapshots[1] ?? allMatchupSnapshots[0];
      setRedKey(getSnapKey(fallback));
    }
  }, [allMatchupSnapshots, blueKey, redKey]);

  const teamMap = useMemo(
    () => new Map(state.teams.map((t) => [t.tid, t])),
    [state.teams]
  );
  const playerMap = useMemo(
    () => new Map(state.players.map((p) => [p.pid, p])),
    [state.players]
  );

  // Computed data
  const goatRankings = useMemo(
    () => computeGoatRankings(state, 100, goatMeasure),
    [state, goatMeasure]
  );
  const bestTeamsRaw = useMemo(
    () => getBestTeamsOfAllTime(state, includeCurrent),
    [state, includeCurrent]
  );
  const bestSeasonsRaw = useMemo(() => computeBestSingleSeasons(state, 60), [state]);

  // Sorted & filtered GOAT list
  const sortedGoat = useMemo(() => {
    const q = goatSearch.trim().toLowerCase();
    const filtered = goatRankings.filter((e) => {
      if (goatRoleFilter !== 'ALL' && e.role !== goatRoleFilter) return false;
      if (q && !e.ign.toLowerCase().includes(q) && !e.status.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });

    const mult = goatSortDir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      switch (goatSortKey) {
        case 'rank':
          return (a.rank - b.rank) * mult;
        case 'ign':
          return a.ign.localeCompare(b.ign) * mult;
        case 'role':
          return (ROLE_ORDER[a.role] - ROLE_ORDER[b.role]) * mult;
        case 'peakOvr':
          return (a.peakOvr - b.peakOvr) * mult;
        case 'titles':
          return (a.titles - b.titles) * mult;
        case 'mvps':
          return (a.mvps - b.mvps) * mult;
        case 'finalsMvps':
          return (a.finalsMvps - b.finalsMvps) * mult;
        case 'allLeague':
          return (a.allLeague - b.allLeague) * mult;
        case 'careerGp':
          return (a.careerGp - b.careerGp) * mult;
        case 'awards':
        case 'rings':
        case 'impact':
        case 'longevity':
          return (a[goatSortKey] - b[goatSortKey]) * mult;
        case 'goatScore':
        default:
          return (a.goatScore - b.goatScore) * mult;
      }
    });
  }, [goatRankings, goatRoleFilter, goatSearch, goatSortKey, goatSortDir]);

  // Ranked + sorted Best Teams list
  const sortedBestTeams = useMemo(() => {
    const ranked = bestTeamsRaw.map((snap, idx) => ({
      snap,
      rank: idx + 1,
      winPct: snap.wins + snap.losses > 0 ? snap.wins / (snap.wins + snap.losses) : 0,
    }));

    const mult = teamSortDir === 'asc' ? 1 : -1;
    return [...ranked].sort((a, b) => {
      switch (teamSortKey) {
        case 'rank':
          return (a.rank - b.rank) * mult;
        case 'season':
          return (a.snap.season - b.snap.season) * mult;
        case 'teamName':
          return a.snap.teamName.localeCompare(b.snap.teamName) * mult;
        case 'winPct':
          return (a.winPct - b.winPct) * mult;
        case 'teamOvr':
          return (a.snap.teamOvr - b.snap.teamOvr) * mult;
        case 'dominanceScore':
        default:
          return (a.snap.dominanceScore - b.snap.dominanceScore) * mult;
      }
    });
  }, [bestTeamsRaw, teamSortKey, teamSortDir]);

  const teams = useShowMore(sortedBestTeams, 10);
  const legends = useShowMore(sortedGoat, 25);

  // Filtered & sorted Best Single Seasons list
  const sortedBestSeasons = useMemo(() => {
    const filtered = bestSeasonsRaw.filter((r) =>
      seasonRoleFilter === 'ALL' ? true : r.role === seasonRoleFilter
    );
    const mult = seasonSortDir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      const aWinPct = a.gp > 0 ? a.wins / a.gp : 0;
      const bWinPct = b.gp > 0 ? b.wins / b.gp : 0;
      switch (seasonSortKey) {
        case 'rank':
          return (a.rank - b.rank) * mult;
        case 'season':
          return (a.season - b.season) * mult;
        case 'ign':
          return a.ign.localeCompare(b.ign) * mult;
        case 'role':
          return (ROLE_ORDER[a.role] - ROLE_ORDER[b.role]) * mult;
        case 'winPct':
          return (aWinPct - bWinPct) * mult;
        case 'kda':
          return (a.kda - b.kda) * mult;
        case 'dpm':
          return (a.dpm - b.dpm) * mult;
        case 'csm':
          return (a.csm - b.csm) * mult;
        case 'vorp':
          return (a.vorp - b.vorp) * mult;
        case 'winShares':
          return (a.winShares - b.winShares) * mult;
        case 'seasonScore':
        default:
          return (a.seasonScore - b.seasonScore) * mult;
      }
    });
  }, [bestSeasonsRaw, seasonRoleFilter, seasonSortKey, seasonSortDir]);
  const seasons = useShowMore(sortedBestSeasons, 25);

  const blueSnap = useMemo(
    () => allMatchupSnapshots.find((s) => getSnapKey(s) === blueKey) ?? allMatchupSnapshots[0],
    [allMatchupSnapshots, blueKey]
  );
  const redSnap = useMemo(
    () =>
      allMatchupSnapshots.find((s) => getSnapKey(s) === redKey) ??
      allMatchupSnapshots[1] ??
      allMatchupSnapshots[0],
    [allMatchupSnapshots, redKey]
  );

  const toggleGoatSort = (key: GoatSortKey) => {
    if (goatSortKey === key) {
      setGoatSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setGoatSortKey(key);
      setGoatSortDir(key === 'rank' || key === 'ign' || key === 'role' ? 'asc' : 'desc');
    }
  };

  const toggleTeamSort = (key: TeamSortKey) => {
    if (teamSortKey === key) {
      setTeamSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setTeamSortKey(key);
      setTeamSortDir(key === 'rank' || key === 'teamName' ? 'asc' : 'desc');
    }
  };

  const toggleSeasonSort = (key: SeasonSortKey) => {
    if (seasonSortKey === key) {
      setSeasonSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSeasonSortKey(key);
      setSeasonSortDir(key === 'rank' || key === 'ign' || key === 'role' ? 'asc' : 'desc');
    }
  };

  const sortArrow = (active: boolean, dir: SortDir) => {
    if (!active) return null;
    return <span style={{ marginLeft: 3 }}>{dir === 'desc' ? '▼' : '▲'}</span>;
  };

  const handleChallengeTeam = (snap: HistoricalRosterSnapshot) => {
    const key = getSnapKey(snap);
    setBlueKey(key);
    if (redKey === key && allMatchupSnapshots.length > 1) {
      const alt = allMatchupSnapshots.find((s) => getSnapKey(s) !== key);
      if (alt) setRedKey(getSnapKey(alt));
    }
    setDreamResult(null);
    setSelectedGameIdx(0);
    setActiveTab('dream');
  };

  const handleSwapSides = () => {
    setBlueKey(redKey);
    setRedKey(blueKey);
    setDreamResult(null);
    setSelectedGameIdx(0);
  };

  const handleSimulateDream = () => {
    if (!blueSnap || !redSnap) return;
    const res = simulateDreamMatchup(state, blueSnap, redSnap, bestOf);
    setDreamResult(res);
    setSelectedGameIdx(0);
    setShowFullPlayByPlay(false);
  };

  const renderRoleBadge = (role: Role) => (
    <span className="badge role-badge" style={{ background: ROLE_BG[role] }}>
      {role}
    </span>
  );

  const renderOvrPill = (ovr: number) => (
    <span
      className={`ovr-pill ${ovr > 100 ? 'ovr-transcendent' : ''}`}
      style={getOvrPillStyle(ovr)}
    >
      {ovr}
    </span>
  );

  const renderGoatStatus = (entry: GoatEntry) => {
    const player = playerMap.get(entry.pid);
    if (player && player.tid >= 0) {
      const tm = teamMap.get(player.tid);
      if (tm) {
        return (
          <button
            type="button"
            className="player-link"
            onClick={() => onSelectTeam(tm.tid)}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
          >
            <span className="team-dot" style={{ background: tm.color }} />
            {tm.abbrev}
          </button>
        );
      }
    }
    if (entry.status.includes('(HoF)')) {
      return (
        <span className="row-wrap" style={{ gap: 4 }}>
          <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>Retired</span>
          <span
            className="badge"
            style={{
              backgroundColor: 'rgba(245, 158, 11, 0.2)',
              color: 'var(--accent-amber)',
              border: '1px solid rgba(245, 158, 11, 0.45)',
            }}
          >
            HoF
          </span>
        </span>
      );
    }
    if (entry.status === 'FA') {
      return (
        <span
          className="badge"
          style={{
            backgroundColor: 'var(--bg-surface-alt)',
            color: 'var(--text-muted)',
            border: '1px solid var(--border)',
          }}
        >
          FA
        </span>
      );
    }
    return <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>{entry.status}</span>;
  };

  const renderDreamLineupCard = (
    snap: HistoricalRosterSnapshot | undefined,
    sideLabel: string,
    accentVar: string
  ) => {
    if (!snap) return null;
    const sortedStarters = [...snap.starters]
      .slice(0, 5)
      .sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role]);

    return (
      <div className="card" style={{ borderTop: `3px solid ${accentVar}` }}>
        <div className="card-title">
          <span className="row-wrap" style={{ gap: 8 }}>
            <span
              className="badge"
              style={{
                backgroundColor: accentVar,
                color: '#fff',
              }}
            >
              {sideLabel}
            </span>
            <span className="team-dot" style={{ background: snap.color }} />
            <span>
              S{snap.season} {snap.teamName}
            </span>
          </span>
          <span className="row-wrap" style={{ gap: 6 }}>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {snap.wins}-{snap.losses} · {snap.playoffResult}
            </span>
            {renderOvrPill(snap.teamOvr)}
          </span>
        </div>

        <div className="table-wrap">
          <table className="z-table">
            <thead>
              <tr>
                <th>Role</th>
                <th>Player</th>
                <th className="num">OVR</th>
              </tr>
            </thead>
            <tbody>
              {sortedStarters.map((p) => {
                const exists = playerMap.has(p.pid);
                return (
                  <tr key={p.pid}>
                    <td>{renderRoleBadge(p.role)}</td>
                    <td>
                      {exists ? (
                        <button
                          type="button"
                          className="player-link"
                          data-pid={p.pid} onClick={() => onSelectPlayer(p.pid)}
                        >
                          {p.ign}
                        </button>
                      ) : (
                        <strong>{p.ign}</strong>
                      )}
                    </td>
                    <td className="num">{renderOvrPill(p.ratings.ovr)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  const renderDreamBoxScore = (
    box: GameTeamBox,
    snap: HistoricalRosterSnapshot,
    sideLabel: 'BLUE' | 'RED',
    mvpPid: number
  ) => {
    const accent = sideLabel === 'BLUE' ? 'var(--accent-blue)' : 'var(--accent-red)';
    return (
      <div className="card" style={{ borderTop: `3px solid ${accent}` }}>
        <div className="card-title">
          <span className="row-wrap" style={{ gap: 8 }}>
            <span className="badge" style={{ backgroundColor: accent, color: '#fff' }}>
              {sideLabel}
            </span>
            <span className="team-dot" style={{ background: snap.color }} />
            <span>
              S{snap.season} {snap.teamName}
            </span>
            {box.won && (
              <span
                className="badge"
                style={{
                  backgroundColor: 'rgba(34, 160, 85, 0.16)',
                  color: 'var(--accent-green)',
                  border: '1px solid rgba(34, 160, 85, 0.4)',
                }}
              >
                WIN
              </span>
            )}
          </span>
          <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>
            {box.kills}K · {formatGoldShort(box.gold)} Gold · {box.towers}T · {box.dragons}D ·{' '}
            {box.barons}B
          </span>
        </div>

        <div className="table-wrap">
          <table className="z-table">
            <thead>
              <tr>
                <th className="sticky-col">Player</th>
                <th>Role</th>
                <th>Champ</th>
                <th className="num">K/D/A</th>
                <th className="num">DPM</th>
                <th className="num">CS</th>
                <th className="num">GD@15</th>
                <th className="num">Vision</th>
              </tr>
            </thead>
            <tbody>
              {box.players.map((pb: GamePlayerBox) => {
                const isMvp = pb.pid === mvpPid;
                const canClick = playerMap.has(pb.pid);
                return (
                  <tr key={pb.pid} className={isMvp ? 'row-warning' : undefined}>
                    <td className="sticky-col">
                      <span className="row-wrap" style={{ gap: 5 }}>
                        {canClick ? (
                          <button
                            type="button"
                            className="player-link"
                            data-pid={pb.pid} onClick={() => onSelectPlayer(pb.pid)}
                          >
                            {pb.ign}
                          </button>
                        ) : (
                          <strong>{pb.ign}</strong>
                        )}
                        {isMvp && (
                          <span
                            className="badge"
                            style={{
                              backgroundColor: 'rgba(245, 158, 11, 0.22)',
                              color: 'var(--accent-amber)',
                              border: '1px solid rgba(245, 158, 11, 0.45)',
                            }}
                          >
                            MVP
                          </span>
                        )}
                      </span>
                    </td>
                    <td>{renderRoleBadge(pb.role)}</td>
                    <td style={{ fontWeight: 600 }}>{pb.champName}</td>
                    <td className="num" style={{ fontWeight: 700 }}>
                      {pb.kills}/{pb.deaths}/{pb.assists}
                    </td>
                    <td className="num">{Math.round(pb.dpm)}</td>
                    <td className="num">{pb.cs}</td>
                    <td
                      className="num"
                      style={{
                        fontWeight: 700,
                        color:
                          pb.goldDiff15 > 0
                            ? 'var(--accent-green)'
                            : pb.goldDiff15 < 0
                              ? 'var(--accent-red)'
                              : 'var(--text-muted)',
                      }}
                    >
                      {formatSigned(Math.round(pb.goldDiff15))}
                    </td>
                    <td className="num">{Math.round(pb.visionScore)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  const selectedGame: GameRecord | undefined =
    dreamResult?.games[selectedGameIdx] ?? dreamResult?.games[0];

  const dreamEvents = useMemo(() => {
    if (!selectedGame) return [];
    if (showFullPlayByPlay) return selectedGame.playByPlay;
    const keyOnly = selectedGame.playByPlay.filter((ev) => EVENT_META[ev.type].isKey);
    return keyOnly.length > 0 ? keyOnly : selectedGame.playByPlay;
  }, [selectedGame, showFullPlayByPlay]);

  return (
    <div className="stack">
      {/* Page Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title row-wrap" style={{ gap: 8 }}>
            <Crown size={22} style={{ color: 'var(--accent-amber)' }} />
            All-Time Lore &amp; Dream Matchups
          </h1>
          <p className="page-subtitle">
            GOAT rankings, legendary rosters, historic single seasons, and cross-era Dream Matchup simulations.
          </p>
        </div>
        <div className="row-wrap" style={{ gap: 8 }}>
          <span className="badge archetype-badge">
            Season {state.season} · {(state.historicalSnapshots?.length ?? 0)} Archived Squads
          </span>
        </div>
      </div>

      {/* 4 Main Tabs */}
      <div className="tabs" role="tablist" aria-label="Lore and Dream Matchups tabs">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'goat'}
          className={`tab-btn ${activeTab === 'goat' ? 'active' : ''}`}
          onClick={() => setActiveTab('goat')}
        >
          <span className="row-wrap" style={{ gap: 6 }}>
            <Crown size={14} />
            GOAT Rankings
          </span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'teams'}
          className={`tab-btn ${activeTab === 'teams' ? 'active' : ''}`}
          onClick={() => setActiveTab('teams')}
        >
          <span className="row-wrap" style={{ gap: 6 }}>
            <Trophy size={14} />
            Best Teams of All Time
          </span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'seasons'}
          className={`tab-btn ${activeTab === 'seasons' ? 'active' : ''}`}
          onClick={() => setActiveTab('seasons')}
        >
          <span className="row-wrap" style={{ gap: 6 }}>
            <Flame size={14} />
            Best Single Seasons
          </span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'dream'}
          className={`tab-btn ${activeTab === 'dream' ? 'active' : ''}`}
          onClick={() => setActiveTab('dream')}
        >
          <span className="row-wrap" style={{ gap: 6 }}>
            <Swords size={14} />
            Dream Matchup Simulator
          </span>
        </button>
      </div>

      {/* TAB 1: GOAT RANKINGS */}
      {activeTab === 'goat' && (
        <div className="stack">
          <div className="card">
            <div className="row-wrap" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
              <div className="row-wrap" style={{ gap: 8 }}>
                <input
                  type="text"
                  className="input"
                  placeholder="Filter by IGN or Team..."
                  value={goatSearch}
                  onChange={(e) => setGoatSearch(e.target.value)}
                  style={{ minWidth: 180 }}
                />
                <select
                  className="select"
                  value={goatRoleFilter}
                  onChange={(e) => setGoatRoleFilter(e.target.value as Role | 'ALL')}
                  aria-label="Filter GOAT rankings by role"
                >
                  <option value="ALL">All Roles</option>
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Showing {sortedGoat.length} legends · Top 3 highlighted
              </span>
            </div>
            <div className="row-wrap" style={{ gap: 6, marginBottom: 6 }} role="group" aria-label="GOAT measure">
              {(Object.keys(GOAT_MEASURES) as GoatMeasure[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`btn btn-sm ${goatMeasure === m ? 'btn-primary' : ''}`}
                  aria-pressed={goatMeasure === m}
                  onClick={() => {
                    setGoatMeasure(m);
                    setGoatSortKey('goatScore');
                    setGoatSortDir('desc');
                  }}
                >
                  {GOAT_MEASURES[m].label}
                </button>
              ))}
            </div>
            <p className="preview-sub" style={{ margin: '0 0 10px' }}>{GOAT_MEASURES[goatMeasure].desc}</p>

            {sortedGoat.length === 0 ? (
              <p style={{ margin: 0, color: 'var(--text-muted)' }}>
                No players qualify yet. Play games across the season to build career GOAT resumes.
              </p>
            ) : (
              <div className="table-wrap">
                <table className="z-table">
                  <thead>
                    <tr>
                      <th
                        className="sortable sticky-col num"
                        onClick={() => toggleGoatSort('rank')}
                      >
                        Rank{sortArrow(goatSortKey === 'rank', goatSortDir)}
                      </th>
                      <th className="sortable" onClick={() => toggleGoatSort('ign')}>
                        Player{sortArrow(goatSortKey === 'ign', goatSortDir)}
                      </th>
                      <th className="sortable" onClick={() => toggleGoatSort('role')}>
                        Role{sortArrow(goatSortKey === 'role', goatSortDir)}
                      </th>
                      <th>Status</th>
                      <th className="sortable num" onClick={() => toggleGoatSort('peakOvr')}>
                        Peak{sortArrow(goatSortKey === 'peakOvr', goatSortDir)}
                      </th>
                      <th className="sortable num" onClick={() => toggleGoatSort('titles')}>
                        Titles{sortArrow(goatSortKey === 'titles', goatSortDir)}
                      </th>
                      <th className="sortable num" onClick={() => toggleGoatSort('mvps')}>
                        MVPs{sortArrow(goatSortKey === 'mvps', goatSortDir)}
                      </th>
                      <th className="sortable num" onClick={() => toggleGoatSort('finalsMvps')}>
                        FMVP{sortArrow(goatSortKey === 'finalsMvps', goatSortDir)}
                      </th>
                      <th className="sortable num" onClick={() => toggleGoatSort('allLeague')}>
                        All-Lg{sortArrow(goatSortKey === 'allLeague', goatSortDir)}
                      </th>
                      <th className="sortable num" onClick={() => toggleGoatSort('careerGp')}>
                        GP{sortArrow(goatSortKey === 'careerGp', goatSortDir)}
                      </th>
                      <th className="sortable num" onClick={() => toggleGoatSort('awards')}>
                        Awards pts{sortArrow(goatSortKey === 'awards', goatSortDir)}
                      </th>
                      <th className="sortable num" onClick={() => toggleGoatSort('rings')}>
                        Title pts{sortArrow(goatSortKey === 'rings', goatSortDir)}
                      </th>
                      <th className="sortable num" onClick={() => toggleGoatSort('impact')}>
                        Impact pts{sortArrow(goatSortKey === 'impact', goatSortDir)}
                      </th>
                      <th className="sortable num" onClick={() => toggleGoatSort('longevity')}>
                        Longevity pts{sortArrow(goatSortKey === 'longevity', goatSortDir)}
                      </th>
                      <th className="sortable num" onClick={() => toggleGoatSort('goatScore')}>
                        GOAT Score{sortArrow(goatSortKey === 'goatScore', goatSortDir)}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {legends.shown.map((entry) => {
                      const isTop3 = entry.rank <= 3;
                      const medalColor =
                        entry.rank === 1
                          ? '#f59e0b'
                          : entry.rank === 2
                            ? '#94a3b8'
                            : entry.rank === 3
                              ? '#d97706'
                              : undefined;
                      return (
                        <tr
                          key={entry.pid}
                          className={entry.rank === 1 ? 'row-warning' : undefined}
                        >
                          <td className="sticky-col num" style={{ fontWeight: 800 }}>
                            {isTop3 ? (
                              <span
                                className="badge"
                                style={{
                                  backgroundColor: `${medalColor}26`,
                                  color: medalColor,
                                  border: `1px solid ${medalColor}66`,
                                  minWidth: 28,
                                  justifyContent: 'center',
                                }}
                              >
                                #{entry.rank}
                              </span>
                            ) : (
                              entry.rank
                            )}
                          </td>
                          <td>
                            <span className="cell-inline" style={{ gap: 6 }}>
                              <button
                                type="button"
                                className="player-link"
                                data-pid={entry.pid} onClick={() => onSelectPlayer(entry.pid)}
                                style={{ fontWeight: isTop3 ? 800 : 700 }}
                              >
                                {entry.ign}
                              </button>
                              {onSharePlayer && (
                                <button
                                  type="button"
                                  className="btn-icon"
                                  style={{ width: 24, height: 24, padding: 0 }}
                                  aria-label={`Share ${entry.ign} career card`}
                                  title={`Share ${entry.ign} career card`}
                                  onClick={() => onSharePlayer(entry.pid)}
                                >
                                  <Share2 size={12} />
                                </button>
                              )}
                            </span>
                          </td>
                          <td>{renderRoleBadge(entry.role)}</td>
                          <td>{renderGoatStatus(entry)}</td>
                          <td className="num">{renderOvrPill(entry.peakOvr)}</td>
                          <td className="num" style={{ fontWeight: entry.titles > 0 ? 700 : 400 }}>
                            {entry.titles}
                          </td>
                          <td className="num" style={{ fontWeight: entry.mvps > 0 ? 700 : 400 }}>
                            {entry.mvps}
                          </td>
                          <td className="num">{entry.finalsMvps}</td>
                          <td className="num">{entry.allLeague}</td>
                          <td className="num">{entry.careerGp}</td>
                          <td className="num">{Math.round(entry.awards)}</td>
                          <td className="num">{Math.round(entry.rings)}</td>
                          <td className="num">{Math.round(entry.impact)}</td>
                          <td className="num">{Math.round(entry.longevity)}</td>
                          <td
                            className="num"
                            style={{
                              fontWeight: isTop3 ? 900 : 700,
                              fontSize: isTop3 ? 13.5 : 12.5,
                              color: isTop3 ? 'var(--accent-amber)' : 'var(--text-main)',
                            }}
                          >
                            {entry.goatScore.toFixed(1)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {legends.more}
          </div>
        </div>
      )}

      {/* TAB 2: BEST TEAMS OF ALL TIME */}
      {activeTab === 'teams' && (
        <div className="stack">
          <div className="card">
            <div className="row-wrap" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
              <label
                className="row-wrap"
                style={{ gap: 8, cursor: 'pointer', fontWeight: 600, fontSize: 13 }}
              >
                <input
                  type="checkbox"
                  checked={includeCurrent}
                  onChange={(e) => setIncludeCurrent(e.target.checked)}
                />
                <span>Include Current Season Rosters</span>
              </label>
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {sortedBestTeams.length} squads ranked by Dominance Score
              </span>
            </div>

            {sortedBestTeams.length === 0 ? (
              <p style={{ margin: 0, color: 'var(--text-muted)' }}>
                No archived seasons yet. Toggle &ldquo;Include Current Season Rosters&rdquo; above or complete a season to snapshot rosters.
              </p>
            ) : (
              <div className="table-wrap">
                <table className="z-table">
                  <thead>
                    <tr>
                      <th className="sortable sticky-col num" onClick={() => toggleTeamSort('rank')}>
                        Rank{sortArrow(teamSortKey === 'rank', teamSortDir)}
                      </th>
                      <th className="sortable" onClick={() => toggleTeamSort('season')}>
                        Season{sortArrow(teamSortKey === 'season', teamSortDir)}
                      </th>
                      <th className="sortable" onClick={() => toggleTeamSort('teamName')}>
                        Team{sortArrow(teamSortKey === 'teamName', teamSortDir)}
                      </th>
                      <th className="sortable num" onClick={() => toggleTeamSort('winPct')}>
                        W-L{sortArrow(teamSortKey === 'winPct', teamSortDir)}
                      </th>
                      <th>Playoff Result</th>
                      <th className="sortable num" onClick={() => toggleTeamSort('teamOvr')}>
                        Team OVR{sortArrow(teamSortKey === 'teamOvr', teamSortDir)}
                      </th>
                      <th>Starting 5</th>
                      <th className="sortable num" onClick={() => toggleTeamSort('dominanceScore')}>
                        Dominance{sortArrow(teamSortKey === 'dominanceScore', teamSortDir)}
                      </th>
                      <th>Dream Matchup</th>
                    </tr>
                  </thead>
                  <tbody>
                    {teams.shown.map(({ snap, rank }) => {
                      const canClickTeam = teamMap.has(snap.tid);
                      const orderedStarters = [...snap.starters]
                        .slice(0, 5)
                        .sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role]);
                      return (
                        <tr
                          key={getSnapKey(snap)}
                          className={rank <= 3 ? 'row-warning' : undefined}
                        >
                          <td className="sticky-col num" style={{ fontWeight: 800 }}>
                            #{rank}
                          </td>
                          <td style={{ fontWeight: 700 }}>S{snap.season}</td>
                          <td>
                            <span className="row-wrap" style={{ gap: 6 }}>
                              <span className="team-dot" style={{ background: snap.color }} />
                              {canClickTeam ? (
                                <button
                                  type="button"
                                  className="player-link"
                                  onClick={() => onSelectTeam(snap.tid)}
                                >
                                  {snap.teamName}
                                </button>
                              ) : (
                                <strong>{snap.teamName}</strong>
                              )}
                            </span>
                          </td>
                          <td className="num" style={{ fontWeight: 700 }}>
                            {snap.wins}-{snap.losses}
                          </td>
                          <td>
                            <span
                              className="badge"
                              style={getPlayoffResultBadgeStyle(snap.playoffResult)}
                            >
                              {snap.playoffResult}
                            </span>
                          </td>
                          <td className="num">{renderOvrPill(snap.teamOvr)}</td>
                          <td>
                            <div className="row-wrap" style={{ gap: 4 }}>
                              {orderedStarters.map((p) => {
                                const canClickPlayer = playerMap.has(p.pid);
                                return canClickPlayer ? (
                                  <button
                                    key={p.pid}
                                    type="button"
                                    className="badge archetype-badge"
                                    style={{ cursor: 'pointer' }}
                                    data-pid={p.pid} onClick={() => onSelectPlayer(p.pid)}
                                    title={`${p.role} · ${p.ratings.ovr} OVR`}
                                  >
                                    {p.ign}
                                  </button>
                                ) : (
                                  <span
                                    key={p.pid}
                                    className="badge archetype-badge"
                                    title={`${p.role} · ${p.ratings.ovr} OVR`}
                                  >
                                    {p.ign}
                                  </span>
                                );
                              })}
                            </div>
                          </td>
                          <td
                            className="num"
                            style={{
                              fontWeight: 800,
                              color: rank <= 3 ? 'var(--accent-amber)' : 'var(--text-main)',
                            }}
                          >
                            {snap.dominanceScore.toFixed(1)}
                          </td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              onClick={() => handleChallengeTeam(snap)}
                            >
                              <Swords size={12} />
                              Challenge in Dream Matchup
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {teams.more}
          </div>
        </div>
      )}

      {/* TAB 3: BEST SINGLE SEASONS */}
      {activeTab === 'seasons' && (
        <div className="stack">
          <div className="card">
            <div className="row-wrap" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
              <div className="row-wrap" style={{ gap: 8 }}>
                <select
                  className="select"
                  value={seasonRoleFilter}
                  onChange={(e) => setSeasonRoleFilter(e.target.value as Role | 'ALL')}
                  aria-label="Filter best single seasons by role"
                >
                  <option value="ALL">All Roles</option>
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Minimum 6 regular-season games played · Top {sortedBestSeasons.length} campaigns
              </span>
            </div>

            {sortedBestSeasons.length === 0 ? (
              <p style={{ margin: 0, color: 'var(--text-muted)' }}>
                No qualifying single-season campaigns yet (requires at least 6 regular-season games).
              </p>
            ) : (
              <div className="table-wrap">
                <table className="z-table">
                  <thead>
                    <tr>
                      <th
                        className="sortable sticky-col num"
                        onClick={() => toggleSeasonSort('rank')}
                      >
                        Rank{sortArrow(seasonSortKey === 'rank', seasonSortDir)}
                      </th>
                      <th className="sortable" onClick={() => toggleSeasonSort('season')}>
                        Season{sortArrow(seasonSortKey === 'season', seasonSortDir)}
                      </th>
                      <th className="sortable" onClick={() => toggleSeasonSort('ign')}>
                        Player{sortArrow(seasonSortKey === 'ign', seasonSortDir)}
                      </th>
                      <th className="sortable" onClick={() => toggleSeasonSort('role')}>
                        Role{sortArrow(seasonSortKey === 'role', seasonSortDir)}
                      </th>
                      <th>Team</th>
                      <th className="sortable num" onClick={() => toggleSeasonSort('winPct')}>
                        W-L{sortArrow(seasonSortKey === 'winPct', seasonSortDir)}
                      </th>
                      <th className="sortable num" onClick={() => toggleSeasonSort('kda')}>
                        KDA{sortArrow(seasonSortKey === 'kda', seasonSortDir)}
                      </th>
                      <th className="sortable num" onClick={() => toggleSeasonSort('dpm')}>
                        DPM{sortArrow(seasonSortKey === 'dpm', seasonSortDir)}
                      </th>
                      <th className="sortable num" onClick={() => toggleSeasonSort('csm')}>
                        CS/m{sortArrow(seasonSortKey === 'csm', seasonSortDir)}
                      </th>
                      <th className="sortable num" onClick={() => toggleSeasonSort('vorp')}>
                        VORP{sortArrow(seasonSortKey === 'vorp', seasonSortDir)}
                      </th>
                      <th className="sortable num" onClick={() => toggleSeasonSort('winShares')}>
                        WS{sortArrow(seasonSortKey === 'winShares', seasonSortDir)}
                      </th>
                      <th>Awards</th>
                      <th className="sortable num" onClick={() => toggleSeasonSort('seasonScore')}>
                        Score{sortArrow(seasonSortKey === 'seasonScore', seasonSortDir)}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {seasons.shown.map((row: BestSeasonEntry) => {
                      const tm = teamMap.get(row.tid);
                      return (
                        <tr
                          key={`${row.season}-${row.pid}`}
                          className={row.rank <= 3 ? 'row-warning' : undefined}
                        >
                          <td className="sticky-col num" style={{ fontWeight: 800 }}>
                            #{row.rank}
                          </td>
                          <td style={{ fontWeight: 700 }}>S{row.season}</td>
                          <td>
                            <button
                              type="button"
                              className="player-link"
                              data-pid={row.pid} onClick={() => onSelectPlayer(row.pid)}
                            >
                              {row.ign}
                            </button>
                          </td>
                          <td>{renderRoleBadge(row.role)}</td>
                          <td>
                            {tm ? (
                              <button
                                type="button"
                                className="player-link"
                                onClick={() => onSelectTeam(tm.tid)}
                                style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                              >
                                <span className="team-dot" style={{ background: tm.color }} />
                                {tm.abbrev}
                              </button>
                            ) : (
                              <span style={{ color: 'var(--text-muted)' }}>—</span>
                            )}
                          </td>
                          <td className="num">
                            {row.wins}-{row.losses}
                          </td>
                          <td className="num" style={{ fontWeight: 700 }}>
                            {row.kda.toFixed(2)}
                          </td>
                          <td className="num">{Math.round(row.dpm)}</td>
                          <td className="num">{row.csm.toFixed(1)}</td>
                          <td className="num">{row.vorp.toFixed(1)}</td>
                          <td className="num">{row.winShares.toFixed(1)}</td>
                          <td>
                            <div className="row-wrap" style={{ gap: 4 }}>
                              {row.awards.length === 0 ? (
                                <span style={{ color: 'var(--text-muted)' }}>—</span>
                              ) : (
                                row.awards.map((aw, idx) => {
                                  const meta = getAwardPillMeta(aw);
                                  return (
                                    <span
                                      key={`${aw}-${idx}`}
                                      className="badge"
                                      style={meta.style}
                                      title={aw}
                                    >
                                      {meta.label}
                                    </span>
                                  );
                                })
                              )}
                            </div>
                          </td>
                          <td
                            className="num"
                            style={{
                              fontWeight: 800,
                              color: row.rank <= 3 ? 'var(--accent-amber)' : 'var(--text-main)',
                            }}
                          >
                            {row.seasonScore.toFixed(1)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {seasons.more}
          </div>
        </div>
      )}

      {/* TAB 4: DREAM MATCHUP SIMULATOR */}
      {activeTab === 'dream' && (
        <div className="stack">
          {/* Setup Controls */}
          <div className="card">
            <div className="card-title">
              <span className="row-wrap" style={{ gap: 7 }}>
                <Swords size={16} style={{ color: 'var(--accent-blue)' }} />
                Cross-Era Dream Matchup Simulator
              </span>
              <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 500 }}>
                Exhibition only · Does not affect league standings
              </span>
            </div>

            <div
              className="grid-3"
              style={{ alignItems: 'end', gap: 12 }}
            >
              <div>
                <label
                  htmlFor="dream-blue-select"
                  style={{
                    display: 'block',
                    fontSize: 11.5,
                    fontWeight: 700,
                    color: 'var(--accent-blue)',
                    marginBottom: 4,
                    textTransform: 'uppercase',
                  }}
                >
                  Blue Side Team
                </label>
                <select
                  id="dream-blue-select"
                  className="select"
                  style={{ width: '100%' }}
                  value={blueKey}
                  onChange={(e) => {
                    setBlueKey(e.target.value);
                    setDreamResult(null);
                  }}
                >
                  {allMatchupSnapshots.map((s) => (
                    <option key={getSnapKey(s)} value={getSnapKey(s)}>
                      S{s.season} {s.abbrev} — {s.teamName} ({s.wins}-{s.losses}, {s.teamOvr} OVR
                      {s.playoffResult === 'Active Season' ? ', Live' : `, ${s.playoffResult}`})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="dream-red-select"
                  style={{
                    display: 'block',
                    fontSize: 11.5,
                    fontWeight: 700,
                    color: 'var(--accent-red)',
                    marginBottom: 4,
                    textTransform: 'uppercase',
                  }}
                >
                  Red Side Team
                </label>
                <select
                  id="dream-red-select"
                  className="select"
                  style={{ width: '100%' }}
                  value={redKey}
                  onChange={(e) => {
                    setRedKey(e.target.value);
                    setDreamResult(null);
                  }}
                >
                  {allMatchupSnapshots.map((s) => (
                    <option key={getSnapKey(s)} value={getSnapKey(s)}>
                      S{s.season} {s.abbrev} — {s.teamName} ({s.wins}-{s.losses}, {s.teamOvr} OVR
                      {s.playoffResult === 'Active Season' ? ', Live' : `, ${s.playoffResult}`})
                    </option>
                  ))}
                </select>
              </div>

              <div className="row-wrap" style={{ gap: 8 }}>
                <div className="row-wrap" style={{ gap: 4 }}>
                  {([1, 3, 5] as const).map((bo) => (
                    <button
                      key={bo}
                      type="button"
                      className={`btn btn-sm ${bestOf === bo ? 'btn-primary' : ''}`}
                      onClick={() => setBestOf(bo)}
                    >
                      Bo{bo}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={handleSwapSides}
                  title="Swap Blue and Red sides"
                >
                  <ArrowLeftRight size={13} />
                  Swap
                </button>
                <button
                  type="button"
                  className="btn btn-success"
                  onClick={handleSimulateDream}
                  disabled={!blueSnap || !redSnap}
                  style={{ flex: 1 }}
                >
                  <Play size={14} />
                  Simulate Dream Matchup
                </button>
              </div>
            </div>
          </div>

          {/* Starting 5 Lineups Side-by-Side */}
          <div className="grid-2">
            {renderDreamLineupCard(
              dreamResult ? dreamResult.blueSnapshot : blueSnap,
              'BLUE SIDE',
              'var(--accent-blue)'
            )}
            {renderDreamLineupCard(
              dreamResult ? dreamResult.redSnapshot : redSnap,
              'RED SIDE',
              'var(--accent-red)'
            )}
          </div>

          {/* Simulation Results */}
          {dreamResult && selectedGame && (
            <div className="stack">
              {/* Series Score Banner */}
              <div className="card">
                <div
                  className="row-wrap"
                  style={{ justifyContent: 'space-between', alignItems: 'center', gap: 14 }}
                >
                  <div className="row-wrap" style={{ gap: 10 }}>
                    <span
                      className="team-dot"
                      style={{
                        background: dreamResult.blueSnapshot.color,
                        width: 12,
                        height: 12,
                      }}
                    />
                    <div>
                      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent-blue)' }}>
                        BLUE · S{dreamResult.blueSnapshot.season}
                      </div>
                      <div style={{ fontSize: 17, fontWeight: 800 }}>
                        {dreamResult.blueSnapshot.teamName}
                      </div>
                    </div>
                  </div>

                  <div style={{ textAlign: 'center' }}>
                    <div
                      style={{
                        fontSize: 28,
                        fontWeight: 900,
                        fontVariantNumeric: 'tabular-nums',
                        letterSpacing: 1,
                      }}
                    >
                      <span
                        style={{
                          color:
                            dreamResult.winnerSide === 'blue'
                              ? 'var(--accent-blue)'
                              : 'var(--text-muted)',
                        }}
                      >
                        {dreamResult.blueWins}
                      </span>
                      <span style={{ margin: '0 8px', color: 'var(--text-muted)' }}>-</span>
                      <span
                        style={{
                          color:
                            dreamResult.winnerSide === 'red'
                              ? 'var(--accent-red)'
                              : 'var(--text-muted)',
                        }}
                      >
                        {dreamResult.redWins}
                      </span>
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)', fontWeight: 600 }}>
                      Best of {dreamResult.bestOf} · Exhibition Series
                    </div>
                  </div>

                  <div className="row-wrap" style={{ gap: 10, justifyContent: 'flex-end' }}>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent-red)' }}>
                        RED · S{dreamResult.redSnapshot.season}
                      </div>
                      <div style={{ fontSize: 17, fontWeight: 800 }}>
                        {dreamResult.redSnapshot.teamName}
                      </div>
                    </div>
                    <span
                      className="team-dot"
                      style={{
                        background: dreamResult.redSnapshot.color,
                        width: 12,
                        height: 12,
                      }}
                    />
                  </div>
                </div>

                {/* Winner & Series MVP */}
                <div
                  className="row-wrap"
                  style={{
                    justifyContent: 'space-between',
                    marginTop: 12,
                    paddingTop: 10,
                    borderTop: '1px solid var(--border)',
                  }}
                >
                  <div className="row-wrap" style={{ gap: 8 }}>
                    <Trophy size={15} style={{ color: 'var(--accent-amber)' }} />
                    <span>
                      <strong>Winner:</strong>{' '}
                      {dreamResult.winnerSide === 'blue'
                        ? `S${dreamResult.blueSnapshot.season} ${dreamResult.blueSnapshot.teamName}`
                        : `S${dreamResult.redSnapshot.season} ${dreamResult.redSnapshot.teamName}`}
                    </span>
                  </div>
                  <div className="row-wrap" style={{ gap: 8 }}>
                    <Award size={15} style={{ color: 'var(--accent-amber)' }} />
                    <span>
                      <strong>Series MVP:</strong>{' '}
                      <span style={{ fontWeight: 800, color: 'var(--accent-amber)' }}>
                        {dreamResult.mvpIgn}
                      </span>
                    </span>
                  </div>
                </div>
              </div>

              {/* Game Tabs */}
              <div className="tabs" role="tablist" aria-label="Dream matchup games">
                {dreamResult.games.map((g, idx) => {
                  const blueWon = g.winnerTid === g.blue.tid;
                  const winAbbrev = blueWon
                    ? dreamResult.blueSnapshot.abbrev
                    : dreamResult.redSnapshot.abbrev;
                  return (
                    <button
                      key={g.gid}
                      type="button"
                      role="tab"
                      aria-selected={selectedGameIdx === idx}
                      className={`tab-btn ${selectedGameIdx === idx ? 'active' : ''}`}
                      onClick={() => setSelectedGameIdx(idx)}
                    >
                      Game {idx + 1} ({winAbbrev} W · {formatDuration(g.durationMin)})
                    </button>
                  );
                })}
              </div>

              {/* Selected Game Team Stats & Draft */}
              <div className="card">
                <div className="card-title">
                  <span className="row-wrap" style={{ gap: 8 }}>
                    <Shield size={15} style={{ color: 'var(--accent-blue)' }} />
                    Game {selectedGameIdx + 1} Summary
                  </span>
                  <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>
                    Duration {formatDuration(selectedGame.durationMin)} ·{' '}
                    {selectedGame.winnerTid === selectedGame.blue.tid
                      ? `${dreamResult.blueSnapshot.abbrev} Victory`
                      : `${dreamResult.redSnapshot.abbrev} Victory`}
                  </span>
                </div>

                <div className="grid-4" style={{ marginBottom: 12 }}>
                  <div className="kpi-tile">
                    <div className="kpi-label">Kills (Blue / Red)</div>
                    <div className="kpi-val">
                      <span style={{ color: 'var(--accent-blue)' }}>{selectedGame.blue.kills}</span>
                      {' / '}
                      <span style={{ color: 'var(--accent-red)' }}>{selectedGame.red.kills}</span>
                    </div>
                  </div>
                  <div className="kpi-tile">
                    <div className="kpi-label">Total Gold (Blue / Red)</div>
                    <div className="kpi-val" style={{ fontSize: 19 }}>
                      <span style={{ color: 'var(--accent-blue)' }}>
                        {formatGoldShort(selectedGame.blue.gold)}
                      </span>
                      {' / '}
                      <span style={{ color: 'var(--accent-red)' }}>
                        {formatGoldShort(selectedGame.red.gold)}
                      </span>
                    </div>
                  </div>
                  <div className="kpi-tile">
                    <div className="kpi-label">Towers / Dragons</div>
                    <div className="kpi-val" style={{ fontSize: 19 }}>
                      {selectedGame.blue.towers}T · {selectedGame.blue.dragons}D{' '}
                      <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>vs</span>{' '}
                      {selectedGame.red.towers}T · {selectedGame.red.dragons}D
                    </div>
                  </div>
                  <div className="kpi-tile">
                    <div className="kpi-label">Barons (Blue / Red)</div>
                    <div className="kpi-val">
                      <span style={{ color: 'var(--accent-blue)' }}>
                        {selectedGame.blue.barons}
                      </span>
                      {' / '}
                      <span style={{ color: 'var(--accent-red)' }}>
                        {selectedGame.red.barons}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Draft Picks */}
                <div
                  className="grid-2"
                  style={{
                    paddingTop: 10,
                    borderTop: '1px solid var(--border)',
                    fontSize: 12.5,
                  }}
                >
                  <div>
                    <div>
                      <strong style={{ color: 'var(--accent-blue)' }}>
                        {dreamResult.blueSnapshot.abbrev} Picks:
                      </strong>{' '}
                      {selectedGame.blue.picks.join(', ')}
                    </div>
                    <div style={{ color: 'var(--text-muted)', marginTop: 2 }}>
                      <strong>Bans:</strong> {selectedGame.blue.bans.join(', ')}
                    </div>
                  </div>
                  <div>
                    <div>
                      <strong style={{ color: 'var(--accent-red)' }}>
                        {dreamResult.redSnapshot.abbrev} Picks:
                      </strong>{' '}
                      {selectedGame.red.picks.join(', ')}
                    </div>
                    <div style={{ color: 'var(--text-muted)', marginTop: 2 }}>
                      <strong>Bans:</strong> {selectedGame.red.bans.join(', ')}
                    </div>
                  </div>
                </div>
              </div>

              {/* Compact Blue & Red Box Scores */}
              <div className="stack">
                {renderDreamBoxScore(
                  selectedGame.blue,
                  dreamResult.blueSnapshot,
                  'BLUE',
                  selectedGame.mvpPid
                )}
                {renderDreamBoxScore(
                  selectedGame.red,
                  dreamResult.redSnapshot,
                  'RED',
                  selectedGame.mvpPid
                )}
              </div>

              {/* Key Play-by-Play Highlights */}
              <div className="card">
                <div className="card-title">
                  <span className="row-wrap" style={{ gap: 7 }}>
                    <Sparkles size={15} style={{ color: 'var(--accent-amber)' }} />
                    {showFullPlayByPlay
                      ? `Full Play-by-Play (${dreamEvents.length} events)`
                      : `Key Play-by-Play Highlights (${dreamEvents.length})`}
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setShowFullPlayByPlay((v) => !v)}
                  >
                    <History size={12} />
                    {showFullPlayByPlay ? 'Highlights Only' : 'Show Full Log'}
                  </button>
                </div>

                <div
                  style={{
                    maxHeight: 340,
                    overflowY: 'auto',
                    border: '1px solid var(--border)',
                    borderRadius: 'var(--radius)',
                  }}
                >
                  {dreamEvents.map((ev, idx) => {
                    const meta = EVENT_META[ev.type];
                    const dotColor =
                      ev.tid === selectedGame.blue.tid
                        ? dreamResult.blueSnapshot.color
                        : ev.tid === selectedGame.red.tid
                          ? dreamResult.redSnapshot.color
                          : undefined;
                    const isBlueGold = ev.goldDiff > 0;
                    const isRedGold = ev.goldDiff < 0;

                    return (
                      <div
                        key={`${ev.minute}-${ev.type}-${idx}`}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10,
                          padding: '7px 10px',
                          borderBottom: '1px solid var(--border)',
                          fontSize: 12.5,
                        }}
                      >
                        <div className="row-wrap" style={{ gap: 8, flex: 1, minWidth: 0 }}>
                          <span
                            style={{
                              fontWeight: 800,
                              fontVariantNumeric: 'tabular-nums',
                              minWidth: 32,
                              color: 'var(--text-muted)',
                            }}
                          >
                            {ev.minute}m
                          </span>
                          <span
                            className="badge"
                            style={{
                              background: meta.bg,
                              color: meta.color,
                              minWidth: 76,
                              justifyContent: 'center',
                            }}
                          >
                            {meta.label}
                          </span>
                          {dotColor && (
                            <span className="team-dot" style={{ background: dotColor }} />
                          )}
                          <span style={{ flex: 1, minWidth: 160 }}>{ev.text}</span>
                        </div>

                        <span
                          style={{
                            fontVariantNumeric: 'tabular-nums',
                            fontWeight: 700,
                            fontSize: 12,
                            whiteSpace: 'nowrap',
                            color: isBlueGold
                              ? 'var(--accent-blue)'
                              : isRedGold
                                ? 'var(--accent-red)'
                                : 'var(--text-muted)',
                          }}
                        >
                          {formatGoldDiffShort(ev.goldDiff)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
