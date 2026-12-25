import { OvrDelta } from '../components/OvrDelta';
import React, { useEffect, useMemo, useState } from 'react';
import { ArchetypeBadge } from '../components/ArchetypeBadge';
import {
  Activity,
  Award,
  Check,
  Crown,
  Edit3,
  GraduationCap,
  Lock,
  RotateCcw,
  Scale,
  Sparkles,
  Star,
  Target,
  TrendingUp,
} from 'lucide-react';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { getPlayerAdvancedStats } from '../engine/analytics';
import { getPlayerLastNStats } from '../engine/trends';
import {
  ARCHETYPE_PROFILES,
  getPlayerDevStatus,
  projectPlayerTrajectory,
} from '../engine/archetypes';
import { calcOvr, calcPlayerValue, limitRating, RATING_GROUPS, RATING_KEYS } from '../engine/ratings';
import {
  ARCHETYPE_LABELS,
  LeagueState,
  Player,
  PlayerArchetype,
  PlayerRatings,
  PlayerStatsLine,
  RatingKey,
  Role,
  ROLES,
  SKILL_BADGE_INFO,
} from '../types';
import {
  aggregateStats,
  formatKda,
  formatMoney,
  formatPct,
  formatSigned,
  getRatingBarWidth,
  getRatingColor,
  getRoleColor,
} from '../utils/format';

export interface PlayerViewProps {
  state: LeagueState;
  pid: number;
  onSelectPlayer: (pid: number) => void;
  onSelectTeam: (tid: number) => void;
  onComparePlayer: (pid: number) => void;
  onToggleWatch: (pid: number) => void;
  onGodModeEditPlayer: (
    pid: number,
    patch: {
      ign?: string;
      age?: number;
      role?: Role;
      archetype?: PlayerArchetype;
      tid?: number;
      contractAmount?: number;
      contractExp?: number;
      ratings?: Partial<Record<RatingKey, number>>;
      pot?: number;
      locked?: boolean;
    }
  ) => void;
  onGodModeSendToFA?: (pid: number) => void;
}

const ROLE_BG: Record<Role, string> = {
  TOP: '#d97706',
  JGL: '#059669',
  MID: '#2563eb',
  ADC: '#dc2626',
  SUP: '#7c3aed',
};

function getRatingHex(val: number): string {
  if (val > 100) return '#a855f7';
  if (val >= 85) return '#f59e0b';
  if (val >= 70) return '#22c55e';
  if (val >= 55) return '#3b82f6';
  if (val >= 40) return '#94a3b8';
  return '#ef4444';
}

function getOvrPillStyle(val: number): React.CSSProperties {
  if (val > 100) return {};
  if (val >= 85) return { background: 'rgba(245, 158, 11, 0.18)', color: '#d97706' };
  if (val >= 70) return { background: 'rgba(34, 197, 94, 0.18)', color: '#16a34a' };
  if (val >= 55) return { background: 'rgba(59, 130, 246, 0.16)', color: '#2563eb' };
  return { background: 'var(--bg-surface-alt)', color: 'var(--text-muted)' };
}

function buildRatingsDraft(r: PlayerRatings): Record<RatingKey, number> {
  const out = {} as Record<RatingKey, number>;
  for (const k of RATING_KEYS) {
    out[k] = r[k];
  }
  return out;
}

/** Looks the player up first, so the page below never renders (or skips hooks) without one. */
export function PlayerView(props: PlayerViewProps) {
  const { state, pid } = props;
  const player = useMemo(
    () => state.players.find((p) => p.pid === pid),
    [state.players, pid]
  );

  if (!player) {
    return (
      <div className="card">
        <h2 className="page-title">Player Not Found</h2>
        <p className="page-subtitle">No player exists with ID #{pid}.</p>
      </div>
    );
  }
  return <PlayerProfile {...props} player={player} />;
}

function PlayerProfile({
  state,
  pid,
  player,
  onSelectPlayer,
  onSelectTeam,
  onComparePlayer,
  onToggleWatch,
  onGodModeEditPlayer,
  onGodModeSendToFA,
}: PlayerViewProps & { player: Player }) {
  const teamMap = useMemo(
    () => new Map(state.teams.map((t) => [t.tid, t])),
    [state.teams]
  );

  const champMap = useMemo(
    () => new Map(state.champions.map((c) => [c.id, c])),
    [state.champions]
  );

  const [statsMode, setStatsMode] = useState<'regular' | 'playoffs' | 'all'>('regular');
  const [godEditOpen, setGodEditOpen] = useState(false);

  // God mode editor draft state
  const [draftIgn, setDraftIgn] = useState('');
  const [draftAge, setDraftAge] = useState(20);
  const [draftRole, setDraftRole] = useState<Role>('MID');
  const [draftArchetype, setDraftArchetype] = useState<PlayerArchetype>('exciting_newbie');
  const [draftTid, setDraftTid] = useState(-1);
  const [draftAmount, setDraftAmount] = useState(100);
  const [draftExp, setDraftExp] = useState(1);
  const [draftPot, setDraftPot] = useState(75);
  const [draftLocked, setDraftLocked] = useState(false);
  const [draftRatings, setDraftRatings] = useState<Record<RatingKey, number>>(() =>
    buildRatingsDraft(player.ratings)
  );

  const syncDraftFromPlayer = (p: Player) => {
    setDraftIgn(p.ign);
    setDraftAge(p.age);
    setDraftRole(p.role);
    setDraftArchetype(p.archetype);
    setDraftTid(p.tid);
    setDraftAmount(p.contract.amount);
    setDraftExp(p.contract.exp);
    setDraftPot(p.ratings.pot);
    setDraftLocked(Boolean(p.locked));
    setDraftRatings(buildRatingsDraft(p.ratings));
  };

  useEffect(() => {
    setGodEditOpen(false);
  }, [pid]);

  useEffect(() => {
    syncDraftFromPlayer(player);
  }, [pid, player]);

  const team = player.tid >= 0 ? teamMap.get(player.tid) : undefined;
  const tradeValue = calcPlayerValue(player);
  const godModeEnabled = state.settings.enabled;

  const archetypeProfile = ARCHETYPE_PROFILES[player.archetype];
  const inPeakWindow =
    player.age >= archetypeProfile.peakStart && player.age <= archetypeProfile.peakEnd;
  const devStatus =
    player.tid >= 0 ? getPlayerDevStatus(player, state.season, team) : undefined;

  const mentorPairAsMentee = team?.mentorPairs.find((mp) => mp.menteePid === player.pid);
  const mentorPlayer = mentorPairAsMentee
    ? state.players.find((p) => p.pid === mentorPairAsMentee.mentorPid)
    : undefined;
  const menteePlayers = team
    ? team.mentorPairs
        .filter((mp) => mp.mentorPid === player.pid)
        .map((mp) => state.players.find((p) => p.pid === mp.menteePid))
        .filter((p): p is Player => Boolean(p))
    : [];

  const projectedTrajectory = projectPlayerTrajectory(
    player,
    Boolean(mentorPlayer),
    Boolean(devStatus?.isFocus)
  );

  const ratingLabelMap = new Map<RatingKey, string>();
  for (const grp of RATING_GROUPS) {
    for (const item of grp.keys) {
      ratingLabelMap.set(item.key, item.label);
    }
  }

  // Previous season ratings entry for YoY deltas
  const prevRatings = useMemo(() => {
    const sorted = [...player.ratingsHistory].sort((a, b) => a.season - b.season);
    for (let i = sorted.length - 1; i >= 0; i--) {
      if (sorted[i].season < player.ratings.season) {
        return sorted[i];
      }
    }
    return undefined;
  }, [player.ratingsHistory, player.ratings.season]);

  // Career OVR/POT trajectory points
  const trajectoryPoints = useMemo(() => {
    const bySeason = new Map<number, { season: number; ovr: number; pot: number }>();
    for (const r of player.ratingsHistory) {
      bySeason.set(r.season, { season: r.season, ovr: r.ovr, pot: r.pot });
    }
    bySeason.set(player.ratings.season, {
      season: player.ratings.season,
      ovr: player.ratings.ovr,
      pot: player.ratings.pot,
    });
    return [...bySeason.values()].sort((a, b) => a.season - b.season);
  }, [player.ratingsHistory, player.ratings]);

  // Top 6 champions for the player's role with mastery + games played
  const topChampions = useMemo(() => {
    const playedCounts: Record<string, number> = {};
    for (const st of player.stats) {
      for (const [cid, count] of Object.entries(st.champsPlayed ?? {})) {
        playedCounts[cid] = (playedCounts[cid] ?? 0) + count;
      }
    }

    const roleChamps = state.champions.filter((c) => c.roles.includes(player.role));
    const pool = roleChamps.length >= 6 ? roleChamps : state.champions;

    return pool
      .map((c) => ({
        champ: c,
        mastery: player.champMastery[c.id] ?? 0,
        games: playedCounts[c.id] ?? 0,
      }))
      .sort((a, b) => {
        if (b.mastery !== a.mastery) return b.mastery - a.mastery;
        return b.games - a.games;
      })
      .slice(0, 6);
  }, [state.champions, player.role, player.champMastery, player.stats]);

  // Stats filtering
  const hasPlayoffStats = player.stats.some((s) => s.playoffs && s.gp > 0);
  const filteredStats: PlayerStatsLine[] = useMemo(() => {
    const rows = player.stats.filter((s) => {
      if (s.gp <= 0) return false;
      if (statsMode === 'regular') return !s.playoffs;
      if (statsMode === 'playoffs') return s.playoffs;
      return true;
    });
    return [...rows].sort((a, b) => {
      if (a.season !== b.season) return a.season - b.season;
      return Number(a.playoffs) - Number(b.playoffs);
    });
  }, [player.stats, statsMode]);

  const careerTotals = useMemo(() => {
    const agg = aggregateStats(filteredStats);
    const rawGd15Sum = filteredStats.reduce((sum, l) => sum + l.goldDiff15, 0);
    const rawCsd15Sum = filteredStats.reduce((sum, l) => sum + l.csDiff15, 0);
    return {
      ...agg,
      avgGd15: agg.gp > 0 ? rawGd15Sum / agg.gp : 0,
      avgCsd15: agg.gp > 0 ? rawCsd15Sum / agg.gp : 0,
    };
  }, [filteredStats]);

  const seasonAdv = useMemo(
    () => getPlayerAdvancedStats(player, state.season, false),
    [player, state.season]
  );
  const careerAdv = useMemo(
    () => getPlayerAdvancedStats(player, undefined, false),
    [player]
  );
  const last5 = useMemo(
    () => getPlayerLastNStats(state, player.pid, 5),
    [state, player.pid]
  );

  // Grouped awards for Awards Shelf
  const groupedAwards = useMemo(() => {
    const map = new Map<string, number[]>();
    for (const aw of player.awards) {
      const list = map.get(aw.type) ?? [];
      list.push(aw.season);
      map.set(aw.type, list);
    }
    return [...map.entries()].map(([type, seasons]) => ({
      type,
      count: seasons.length,
      seasons: [...seasons].sort((a, b) => a - b),
    }));
  }, [player.awards]);

  const storylineReversed = useMemo(
    () => [...player.storyline].reverse(),
    [player.storyline]
  );

  const previewDraftOvr = useMemo(
    () => calcOvr(draftRatings, draftRole),
    [draftRatings, draftRole]
  );

  const applyPreset = (mode: 'plus15' | 'set100' | 'set250' | 'set1000') => {
    const next = { ...draftRatings };
    if (mode === 'plus15') {
      for (const k of RATING_KEYS) {
        next[k] = limitRating((next[k] ?? 50) + 15, true);
      }
      setDraftPot((prev) => limitRating(prev + 15, true));
    } else {
      const val = mode === 'set100' ? 100 : mode === 'set250' ? 250 : 1000;
      for (const k of RATING_KEYS) {
        next[k] = val;
      }
      setDraftPot(val);
    }
    setDraftRatings(next);
  };

  const handleSaveGodMode = (e: React.FormEvent) => {
    e.preventDefault();
    onGodModeEditPlayer(player.pid, {
      ign: draftIgn.trim() || player.ign,
      age: Math.max(15, Math.min(99, Math.round(draftAge) || player.age)),
      role: draftRole,
      archetype: draftArchetype,
      tid: draftTid,
      contractAmount: Math.max(0, Math.round(draftAmount) || 0),
      contractExp: Math.max(state.season, Math.round(draftExp) || state.season),
      ratings: draftRatings,
      pot: limitRating(draftPot, true),
      locked: draftLocked,
    });
    setGodEditOpen(false);
  };

  const formatTopChamps = (champsPlayed: Record<string, number>) => {
    const entries = Object.entries(champsPlayed ?? {})
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3);
    if (entries.length === 0) return '—';
    return entries
      .map(([cid, cnt]) => `${champMap.get(cid)?.name ?? cid} (${cnt})`)
      .join(', ');
  };

  // SVG Chart geometry
  const renderTrajectoryChart = () => {
    if (trajectoryPoints.length < 1) return null;
    const W = 460;
    const H = 190;
    const padL = 36;
    const padR = 18;
    const padT = 18;
    const padB = 28;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const allVals = trajectoryPoints.flatMap((pt) => [pt.ovr, pt.pot]);
    const rawMin = Math.min(...allVals);
    const rawMax = Math.max(...allVals);
    const minY = Math.max(0, Math.floor((rawMin - 8) / 10) * 10);
    const maxY = Math.max(minY + 20, Math.ceil((rawMax + 8) / 10) * 10);

    const xFor = (idx: number) =>
      trajectoryPoints.length === 1
        ? padL + plotW / 2
        : padL + (idx / (trajectoryPoints.length - 1)) * plotW;

    const yFor = (val: number) =>
      padT + plotH - ((val - minY) / Math.max(1, maxY - minY)) * plotH;

    const ovrPolyline = trajectoryPoints
      .map((pt, i) => `${xFor(i).toFixed(1)},${yFor(pt.ovr).toFixed(1)}`)
      .join(' ');
    const potPolyline = trajectoryPoints
      .map((pt, i) => `${xFor(i).toFixed(1)},${yFor(pt.pot).toFixed(1)}`)
      .join(' ');

    const yTicks = [minY, Math.round((minY + maxY) / 2), maxY];

    return (
      <div className="card">
        <div className="card-title">
          <span className="row-wrap">
            <TrendingUp size={16} />
            OVR / POT Career Trajectory
          </span>
          <div className="row-wrap" style={{ fontSize: 11.5, fontWeight: 600 }}>
            <span style={{ color: 'var(--accent-blue)' }}>● OVR</span>
            <span style={{ color: 'var(--accent-amber)' }}>--- POT</span>
          </div>
        </div>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          style={{ width: '100%', height: 'auto', display: 'block' }}
          role="img"
          aria-label="OVR and POT career trajectory"
        >
          {yTicks.map((tick) => {
            const y = yFor(tick);
            return (
              <g key={tick}>
                <line
                  x1={padL}
                  y1={y}
                  x2={W - padR}
                  y2={y}
                  stroke="var(--border)"
                  strokeDasharray="3 3"
                />
                <text
                  x={padL - 6}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="10"
                  fill="var(--text-muted)"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {trajectoryPoints.length > 1 && (
            <>
              <polyline
                fill="none"
                stroke="var(--accent-amber)"
                strokeWidth="2"
                strokeDasharray="5 4"
                points={potPolyline}
              />
              <polyline
                fill="none"
                stroke="var(--accent-blue)"
                strokeWidth="2.5"
                points={ovrPolyline}
              />
            </>
          )}

          {trajectoryPoints.map((pt, i) => {
            const x = xFor(i);
            const yOvr = yFor(pt.ovr);
            const yPot = yFor(pt.pot);
            const ovrColor = pt.ovr > 100 ? '#a855f7' : 'var(--accent-blue)';
            return (
              <g key={pt.season}>
                <circle cx={x} cy={yPot} r="3.5" fill="var(--accent-amber)">
                  <title>{`S${pt.season} POT: ${pt.pot}`}</title>
                </circle>
                <circle cx={x} cy={yOvr} r="4.5" fill={ovrColor} stroke="#fff" strokeWidth="1.2">
                  <title>{`S${pt.season} OVR: ${pt.ovr} | POT: ${pt.pot}`}</title>
                </circle>
                <text
                  x={x}
                  y={H - 8}
                  textAnchor="middle"
                  fontSize="10.5"
                  fill="var(--text-muted)"
                >
                  S{pt.season}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    );
  };

  return (
    <div className="stack">
      {/* Header Card */}
      <div className="card">
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 16,
            alignItems: 'flex-start',
            justifyContent: 'space-between',
          }}
        >
          {/* Left Identity */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'center', minWidth: 0 }}>
            <PlayerAvatar
              avatar={player.avatar}
              primaryColor={team?.color ?? '#475569'}
              secondaryColor={team?.secondaryColor ?? '#1e293b'}
              size={88}
            />
            <div style={{ minWidth: 0 }}>
              <div className="row-wrap" style={{ gap: 8 }}>
                <h1 className="page-title" style={{ margin: 0 }}>
                  {player.ign}
                </h1>
                <span
                  className={`badge role-badge ${getRoleColor(player.role)}`}
                  style={{ background: ROLE_BG[player.role] }}
                >
                  {player.role}
                </span>
                {player.secondaryRole && (
                  <span
                    className={`badge ${getRoleColor(player.secondaryRole)}`}
                    style={{
                      background: 'var(--bg-surface-alt)',
                      border: '1px solid var(--border-strong)',
                      color: 'var(--text-muted)',
                    }}
                    title="Secondary Role"
                  >
                    2nd: {player.secondaryRole}
                  </span>
                )}
                <ArchetypeBadge archetype={player.archetype} />
                {player.hof && (
                  <span
                    className="badge"
                    style={{ background: '#d97706', color: '#fff', gap: 4 }}
                  >
                    <Crown size={11} />
                    Hall of Fame
                  </span>
                )}
                {player.godModeEdited && (
                  <span className="badge god-badge" style={{ gap: 4 }}>
                    <Sparkles size={11} />
                    God Edited
                  </span>
                )}
                {player.locked && (
                  <span
                    className="badge"
                    style={{
                      background: 'var(--bg-surface-alt)',
                      border: '1px solid var(--border-strong)',
                      gap: 3,
                    }}
                    title="Ratings locked from offseason changes"
                  >
                    <Lock size={10} />
                    Locked
                  </span>
                )}
              </div>

              <div className="page-subtitle" style={{ marginTop: 4 }}>
                {player.firstName} &lsquo;{player.ign}&rsquo; {player.lastName}
                {' · '}
                {team ? (
                  <button
                    type="button"
                    className="player-link"
                    onClick={() => onSelectTeam(team.tid)}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                  >
                    <span className="team-dot" style={{ background: team.color }} />
                    {team.name} ({team.abbrev})
                  </button>
                ) : player.tid === -3 ? (
                  <span style={{ fontWeight: 600 }}>
                    {player.academyTid === undefined
                      ? 'Academy prospect'
                      : `${teamMap.get(player.academyTid)?.abbrev} academy`}
                  </span>
                ) : player.tid === -1 ? (
                  <span style={{ fontWeight: 600, color: 'var(--accent-amber)' }}>
                    Free Agent
                  </span>
                ) : (
                  <span style={{ fontWeight: 600 }}>
                    Retired{player.retiredYear ? ` (S${player.retiredYear})` : ''}
                  </span>
                )}
              </div>

              <div
                className="row-wrap"
                style={{ marginTop: 6, fontSize: 12.5, color: 'var(--text-muted)', gap: 12 }}
              >
                <span>
                  Age <strong>{player.age}</strong> (Born S{player.bornYear})
                </span>
                <span>
                  {player.region} · {player.country}
                </span>
                <span>
                  Contract:{' '}
                  <strong>
                    {player.tid === -2
                      ? 'Retired'
                      : player.tid === -1
                        ? `FA (~${formatMoney(player.contract.amount)}/yr)`
                        : `${formatMoney(player.contract.amount)}/yr thru S${player.contract.exp}`}
                  </strong>
                </span>
                <span>
                  Trade Value: <strong>{tradeValue}</strong>
                </span>
              </div>

              {player.skills.length > 0 && (
                <div className="row-wrap" style={{ marginTop: 8, gap: 5 }}>
                  {player.skills.map((sk) => {
                    const info = SKILL_BADGE_INFO[sk];
                    return (
                      <span
                        key={sk}
                        className="skill-badge"
                        title={`${info.name}: ${info.desc}`}
                        style={{ padding: '2px 6px', fontSize: 11, cursor: 'help' }}
                      >
                        {sk} · {info.name}
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right OVR/POT & Action Buttons */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-end' }}>
            <div className="row-wrap" style={{ gap: 10 }}>
              <div style={{ textAlign: 'center' }}>
                <div className="kpi-label">OVR</div>
                <span
                  className={`ovr-pill ${player.ratings.ovr > 100 ? 'ovr-transcendent' : ''}`}
                  style={{
                    fontSize: 18,
                    padding: '4px 10px',
                    ...getOvrPillStyle(player.ratings.ovr),
                  }}
                >
                  {player.ratings.ovr}
                </span><OvrDelta player={player} stat="ovr" />
              </div>
              <div style={{ textAlign: 'center' }}>
                <div className="kpi-label">POT</div>
                <span
                  className={`ovr-pill ${player.ratings.pot > 100 ? 'ovr-transcendent' : ''}`}
                  style={{
                    fontSize: 18,
                    padding: '4px 10px',
                    ...getOvrPillStyle(player.ratings.pot),
                  }}
                >
                  {player.ratings.pot}
                </span><OvrDelta player={player} stat="pot" />
              </div>
              <div style={{ textAlign: 'center' }}>
                <div className="kpi-label">Peak</div>
                <span
                  className={`ovr-pill ${player.peakOvr > 100 ? 'ovr-transcendent' : ''}`}
                  style={{
                    fontSize: 15,
                    padding: '4px 9px',
                    ...getOvrPillStyle(player.peakOvr),
                  }}
                >
                  {player.peakOvr}
                </span>
              </div>
            </div>

            <div className="row-wrap" style={{ gap: 6 }}>
              <button
                type="button"
                className={`btn btn-sm ${player.watch ? 'btn-primary' : ''}`}
                onClick={() => onToggleWatch(player.pid)}
              >
                <Star size={14} fill={player.watch ? 'currentColor' : 'none'} />
                {player.watch ? 'Watching' : 'Watch'}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onComparePlayer(player.pid)}
              >
                <Scale size={14} />
                Compare
              </button>
              {godModeEnabled && (
                <>
                  <button
                    type="button"
                    className="btn btn-sm btn-god"
                    onClick={() => {
                      if (!godEditOpen) syncDraftFromPlayer(player);
                      setGodEditOpen((v) => !v);
                    }}
                  >
                    <Edit3 size={14} />
                    {godEditOpen ? 'Close God Editor' : 'Edit Player (God Mode)'}
                  </button>
                  {onGodModeSendToFA && player.tid >= 0 && (
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      onClick={() => onGodModeSendToFA(player.pid)}
                      title="Immediately send player to Free Agency with zero penalty"
                    >
                      Send to FA (No Penalty)
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Inline God Mode Editor */}
      {godModeEnabled && godEditOpen && (
        <form className="card god-card stack" onSubmit={handleSaveGodMode}>
          <div className="card-title">
            <span className="row-wrap" style={{ color: 'var(--god-purple)' }}>
              <Sparkles size={16} />
              God Mode Player Editor — {player.ign}
            </span>
            <div className="row-wrap">
              <span className="badge god-badge">Preview OVR: {previewDraftOvr}</span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => applyPreset('plus15')}
              >
                +15 All
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => applyPreset('set100')}
              >
                Set 100
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => applyPreset('set250')}
              >
                Set 250
              </button>
              <button
                type="button"
                className="btn btn-sm btn-god"
                onClick={() => applyPreset('set1000')}
              >
                Set 1000
              </button>
            </div>
          </div>

          <div className="grid-4">
            <label className="stack" style={{ gap: 4 }}>
              <span className="kpi-label">IGN</span>
              <input
                className="input"
                type="text"
                value={draftIgn}
                onChange={(e) => setDraftIgn(e.target.value)}
              />
            </label>
            <label className="stack" style={{ gap: 4 }}>
              <span className="kpi-label">Age</span>
              <input
                className="input"
                type="number"
                min={15}
                max={99}
                value={draftAge}
                onChange={(e) => setDraftAge(Number(e.target.value))}
              />
            </label>
            <label className="stack" style={{ gap: 4 }}>
              <span className="kpi-label">Role</span>
              <select
                className="select"
                value={draftRole}
                onChange={(e) => setDraftRole(e.target.value as Role)}
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </label>
            <label className="stack" style={{ gap: 4 }}>
              <span className="kpi-label">Archetype</span>
              <select
                className="select"
                value={draftArchetype}
                onChange={(e) => setDraftArchetype(e.target.value as PlayerArchetype)}
              >
                {(Object.keys(ARCHETYPE_LABELS) as PlayerArchetype[]).map((arch) => (
                  <option key={arch} value={arch}>
                    {ARCHETYPE_LABELS[arch]}
                  </option>
                ))}
              </select>
            </label>
            <label className="stack" style={{ gap: 4 }}>
              <span className="kpi-label">Team</span>
              <select
                className="select"
                value={draftTid}
                onChange={(e) => setDraftTid(Number(e.target.value))}
              >
                <option value={-1}>Free Agent</option>
                <option value={-2}>Retired</option>
                {state.teams.map((t) => (
                  <option key={t.tid} value={t.tid}>
                    {t.abbrev} — {t.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="stack" style={{ gap: 4 }}>
              <span className="kpi-label">Contract ($K/yr)</span>
              <input
                className="input"
                type="number"
                min={0}
                value={draftAmount}
                onChange={(e) => setDraftAmount(Number(e.target.value))}
              />
            </label>
            <label className="stack" style={{ gap: 4 }}>
              <span className="kpi-label">Contract Exp (Season)</span>
              <input
                className="input"
                type="number"
                min={1}
                value={draftExp}
                onChange={(e) => setDraftExp(Number(e.target.value))}
              />
            </label>
            <label className="stack" style={{ gap: 4 }}>
              <span className="kpi-label">POT (Uncapped)</span>
              <input
                className="input"
                type="number"
                min={0}
                max={999999}
                value={draftPot}
                onChange={(e) => setDraftPot(Number(e.target.value))}
              />
            </label>
          </div>

          <div className="grid-4" style={{ gap: 10 }}>
            {RATING_GROUPS.map((grp) => (
              <div
                key={grp.title}
                style={{
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--radius)',
                  padding: 10,
                }}
              >
                <div className="kpi-label" style={{ marginBottom: 6 }}>
                  {grp.title}
                </div>
                <div className="stack" style={{ gap: 6 }}>
                  {grp.keys.map((k) => (
                    <label
                      key={k.key}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        fontSize: 12.5,
                      }}
                    >
                      <span>{k.label}</span>
                      <input
                        className="input"
                        type="number"
                        min={0}
                        max={999999}
                        style={{ width: 82, minHeight: 28, padding: '3px 6px', textAlign: 'right' }}
                        value={draftRatings[k.key] ?? 50}
                        onChange={(e) =>
                          setDraftRatings((prev) => ({
                            ...prev,
                            [k.key]: Number(e.target.value),
                          }))
                        }
                      />
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
            <label className="row-wrap" style={{ cursor: 'pointer', fontSize: 13 }}>
              <input
                type="checkbox"
                checked={draftLocked}
                onChange={(e) => setDraftLocked(e.target.checked)}
              />
              <span>Lock ratings (immune to offseason progression/regression)</span>
            </label>
            <div className="row-wrap">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => syncDraftFromPlayer(player)}
              >
                <RotateCcw size={13} />
                Reset
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setGodEditOpen(false)}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-sm btn-god">
                <Check size={14} />
                Apply Changes
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Last 5 Games Form & Trend Card */}
      <div className="card">
        <div className="card-title" style={{ flexWrap: 'wrap' }}>
          <span className="row-wrap" style={{ gap: 8 }}>
            <TrendingUp size={16} color="var(--accent-blue)" />
            <span>Last 5 Games Form &amp; Trend</span>
          </span>
          {last5.gp > 0 ? (
            <span
              className="badge"
              style={
                last5.trend === 'hot'
                  ? {
                      background: 'rgba(34, 197, 94, 0.16)',
                      color: 'var(--accent-green)',
                      border: '1px solid rgba(34, 197, 94, 0.35)',
                    }
                  : last5.trend === 'cold'
                    ? {
                        background: 'rgba(220, 53, 69, 0.15)',
                        color: 'var(--accent-red)',
                        border: '1px solid rgba(220, 53, 69, 0.35)',
                      }
                    : {
                        background: 'var(--bg-surface-alt)',
                        color: 'var(--text-muted)',
                        border: '1px solid var(--border)',
                      }
              }
            >
              {last5.trend === 'hot'
                ? '🔥 Hot Form'
                : last5.trend === 'cold'
                  ? '❄️ Cold Stretch'
                  : 'Steady Form'}
            </span>
          ) : (
            <span className="badge archetype-badge">No games played</span>
          )}
        </div>

        {last5.gp === 0 ? (
          <p className="page-subtitle">
            Recent form trends and Last-5 game logs appear once {player.ign} plays matches.
          </p>
        ) : (
          <div className="stack" style={{ gap: 10 }}>
            <div className="grid-4" style={{ gap: 8 }}>
              <div className="kpi-tile" style={{ background: 'var(--bg-surface-alt)' }}>
                <div className="kpi-label">Last {last5.gp} Record</div>
                <div
                  className="kpi-val"
                  style={{
                    fontSize: 18,
                    color:
                      last5.wins > last5.losses
                        ? 'var(--accent-green)'
                        : last5.wins < last5.losses
                          ? 'var(--accent-red)'
                          : undefined,
                  }}
                >
                  {last5.wins}-{last5.losses}
                </div>
                <div className="kpi-sub">
                  {last5.kills}/{last5.deaths}/{last5.assists} total K/D/A
                </div>
              </div>
              <div className="kpi-tile" style={{ background: 'var(--bg-surface-alt)' }}>
                <div className="kpi-label">Last {last5.gp} KDA</div>
                <div className="kpi-val" style={{ fontSize: 18 }}>
                  {last5.kda.toFixed(2)}
                </div>
                <div className="kpi-sub">Avg MVP Score {last5.avgMvp.toFixed(1)}</div>
              </div>
              <div className="kpi-tile" style={{ background: 'var(--bg-surface-alt)' }}>
                <div className="kpi-label">Last {last5.gp} DPM &amp; CS/m</div>
                <div className="kpi-val" style={{ fontSize: 18 }}>
                  {last5.avgDpm}{' '}
                  <span style={{ fontSize: 13, color: 'var(--text-muted)', fontWeight: 600 }}>
                    / {last5.avgCsm.toFixed(1)}
                  </span>
                </div>
                <div className="kpi-sub">Damage &amp; farming pace</div>
              </div>
              <div className="kpi-tile" style={{ background: 'var(--bg-surface-alt)' }}>
                <div className="kpi-label">Last {last5.gp} Avg GD@15</div>
                <div
                  className="kpi-val"
                  style={{
                    fontSize: 18,
                    color:
                      last5.avgGd15 >= 0 ? 'var(--accent-green)' : 'var(--accent-red)',
                  }}
                >
                  {formatSigned(last5.avgGd15)}
                </div>
                <div className="kpi-sub">Early laning differential</div>
              </div>
            </div>

            <div className="row-wrap" style={{ gap: 6 }}>
              {last5.games.map((g) => (
                <span
                  key={g.gid}
                  className="badge"
                  title={`S${g.season} Day ${g.day} • ${g.dpm} DPM • ${g.csm} CS/m • GD@15 ${formatSigned(g.gd15)}`}
                  style={{
                    padding: '4px 9px',
                    fontSize: 11.5,
                    background: g.won
                      ? 'rgba(34, 197, 94, 0.14)'
                      : 'rgba(220, 53, 69, 0.14)',
                    border: `1px solid ${
                      g.won ? 'rgba(34, 197, 94, 0.38)' : 'rgba(220, 53, 69, 0.38)'
                    }`,
                    color: 'var(--text-main)',
                    gap: 5,
                  }}
                >
                  <strong style={{ color: g.won ? 'var(--accent-green)' : 'var(--accent-red)' }}>
                    {g.won ? 'W' : 'L'}
                  </strong>
                  <span>
                    {g.kills}/{g.deaths}/{g.assists}
                  </span>
                  <span style={{ fontWeight: 600 }}>{g.champName}</span>
                  <span style={{ color: 'var(--text-muted)' }}>vs {g.oppAbbrev}</span>
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Archetype DNA & Development Status Card */}
      <div className="card">
        <div className="card-title" style={{ flexWrap: 'wrap' }}>
          <span className="row-wrap" style={{ gap: 8 }}>
            <Target size={16} color="var(--accent-blue)" />
            <span>Archetype DNA &amp; Development Status</span>
          </span>
          <div className="row-wrap" style={{ gap: 6 }}>
            <span className="badge archetype-badge">
              Peak Window: Ages {archetypeProfile.peakStart}–{archetypeProfile.peakEnd}
            </span>
            <span
              className="badge"
              style={
                inPeakWindow
                  ? {
                      background: 'rgba(34, 197, 94, 0.16)',
                      color: 'var(--accent-green)',
                      border: '1px solid rgba(34, 197, 94, 0.35)',
                    }
                  : {
                      background: 'var(--bg-surface-alt)',
                      color: 'var(--text-muted)',
                      border: '1px solid var(--border)',
                    }
              }
            >
              {inPeakWindow
                ? 'In Peak Window'
                : player.age < archetypeProfile.peakStart
                  ? 'Pre-Peak'
                  : 'Post-Peak'}
            </span>
          </div>
        </div>

        <div className="grid-2" style={{ gap: 14, alignItems: 'start' }}>
          {/* Left: Archetype DNA + Live Development Status */}
          <div className="stack" style={{ gap: 10 }}>
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 'var(--radius)',
                background: 'var(--bg-surface-alt)',
                border: '1px solid var(--border)',
              }}
            >
              <div className="row-wrap" style={{ justifyContent: 'space-between', gap: 6 }}>
                <strong style={{ fontSize: 13.5 }}>{archetypeProfile.label}</strong>
                <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  Breakthrough +{Math.round(archetypeProfile.breakthroughBonus * 100)}%
                </span>
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 4 }}>
                {archetypeProfile.tagline}
              </div>
              <div className="row-wrap" style={{ marginTop: 7, gap: 4 }}>
                <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>
                  DNA Focus:
                </span>
                {archetypeProfile.signatureRatings.map((rk) => (
                  <span key={rk} className="skill-badge" style={{ padding: '1px 5px' }}>
                    {ratingLabelMap.get(rk) ?? rk}
                  </span>
                ))}
              </div>
            </div>

            {player.tid >= 0 && devStatus ? (
              <div className="grid-2" style={{ gap: 8 }}>
                <div
                  style={{
                    padding: '8px 10px',
                    borderRadius: 'var(--radius)',
                    border: '1px solid var(--border)',
                    background: 'var(--bg-surface)',
                  }}
                >
                  <div className="kpi-label">Playing-Time Tier</div>
                  <div style={{ fontSize: 13, fontWeight: 700, marginTop: 2 }}>
                    {devStatus.playingTimeTier}{' '}
                    <span style={{ fontWeight: 500, color: 'var(--text-muted)', fontSize: 12 }}>
                      ({devStatus.gp} GP)
                    </span>
                  </div>
                </div>

                <div
                  style={{
                    padding: '8px 10px',
                    borderRadius: 'var(--radius)',
                    border: '1px solid var(--border)',
                    background: 'var(--bg-surface)',
                  }}
                >
                  <div className="kpi-label">Performance Cushion</div>
                  <div style={{ marginTop: 3 }}>
                    <span
                      className="badge"
                      style={
                        devStatus.cushionStatus === 'Boosted'
                          ? {
                              background: 'rgba(34, 197, 94, 0.16)',
                              color: 'var(--accent-green)',
                            }
                          : devStatus.cushionStatus === 'Protected'
                            ? {
                                background: 'rgba(37, 99, 235, 0.15)',
                                color: 'var(--accent-blue)',
                              }
                            : devStatus.cushionStatus === 'At Risk'
                              ? {
                                  background: 'rgba(220, 53, 69, 0.15)',
                                  color: 'var(--accent-red)',
                                }
                              : {
                                  background: 'var(--bg-surface-alt)',
                                  color: 'var(--text-muted)',
                                }
                      }
                    >
                      {devStatus.cushionStatus}
                    </span>
                  </div>
                </div>

                <div
                  style={{
                    padding: '8px 10px',
                    borderRadius: 'var(--radius)',
                    border: '1px solid var(--border)',
                    background: 'var(--bg-surface)',
                  }}
                >
                  <div className="kpi-label">Focus Prospect</div>
                  <div style={{ marginTop: 3 }}>
                    {devStatus.isFocus ? (
                      <span
                        className="badge"
                        style={{
                          background: 'rgba(245, 158, 11, 0.18)',
                          color: 'var(--accent-amber)',
                          gap: 4,
                        }}
                      >
                        <Sparkles size={11} />
                        Active Focus Prospect
                      </span>
                    ) : (
                      <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                        Standard Rotation
                      </span>
                    )}
                  </div>
                </div>

                <div
                  style={{
                    padding: '8px 10px',
                    borderRadius: 'var(--radius)',
                    border: '1px solid var(--border)',
                    background: 'var(--bg-surface)',
                  }}
                >
                  <div className="kpi-label">
                    <span className="row-wrap" style={{ gap: 4 }}>
                      <GraduationCap size={12} />
                      Mentorship
                    </span>
                  </div>
                  <div style={{ marginTop: 3, fontSize: 12.5 }}>
                    {mentorPlayer ? (
                      <div className="row-wrap" style={{ gap: 4 }}>
                        <span style={{ color: 'var(--text-muted)' }}>Mentor:</span>
                        <button
                          type="button"
                          className="player-link"
                          onClick={() => onSelectPlayer(mentorPlayer.pid)}
                        >
                          {mentorPlayer.ign} ({mentorPlayer.role})
                        </button>
                      </div>
                    ) : menteePlayers.length > 0 ? (
                      <div className="row-wrap" style={{ gap: 4 }}>
                        <span style={{ color: 'var(--text-muted)' }}>Mentee:</span>
                        {menteePlayers.map((mentee, idx) => (
                          <React.Fragment key={mentee.pid}>
                            {idx > 0 && <span>,</span>}
                            <button
                              type="button"
                              className="player-link"
                              onClick={() => onSelectPlayer(mentee.pid)}
                            >
                              {mentee.ign} ({mentee.role})
                            </button>
                          </React.Fragment>
                        ))}
                      </div>
                    ) : (
                      <span style={{ color: 'var(--text-muted)' }}>Unpaired</span>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: 'var(--radius)',
                  border: '1px solid var(--border)',
                  background: 'var(--bg-surface-alt)',
                  fontSize: 12.5,
                  color: 'var(--text-muted)',
                }}
              >
                {player.tid === -1
                  ? 'Free Agent — sign to a roster to track live Playing-Time Tier, Focus status, and Mentorship.'
                  : player.tid === -3
                    ? 'Academy — develops off the roster. Manage academy players from the Roster page.'
                    : 'Retired — offseason development and mentorship inactive.'}
              </div>
            )}
          </div>

          {/* Right: 5-Year Projected OVR Preview & Mini-Table */}
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 'var(--radius)',
              background: 'var(--bg-surface-alt)',
              border: '1px solid var(--border)',
            }}
          >
            <div
              className="row-wrap"
              style={{ justifyContent: 'space-between', marginBottom: 8, gap: 6 }}
            >
              <strong style={{ fontSize: 13 }}>5-Year Projected OVR</strong>
              <div className="row-wrap" style={{ fontSize: 11, fontWeight: 600, gap: 8 }}>
                <span style={{ color: 'var(--accent-blue)' }}>● Expected</span>
                <span style={{ color: 'var(--accent-green)' }}>--- Upside</span>
              </div>
            </div>

            {(() => {
              const W = 320;
              const H = 86;
              const padL = 26;
              const padR = 12;
              const padT = 10;
              const padB = 18;
              const plotW = W - padL - padR;
              const plotH = H - padT - padB;
              const vals = projectedTrajectory.flatMap((pt) => [pt.expectedOvr, pt.upsideOvr]);
              const minY = Math.max(0, Math.floor((Math.min(...vals) - 5) / 5) * 5);
              const maxY = Math.max(minY + 10, Math.ceil((Math.max(...vals) + 5) / 5) * 5);
              const xFor = (i: number) =>
                padL + (i / Math.max(1, projectedTrajectory.length - 1)) * plotW;
              const yFor = (v: number) =>
                padT + plotH - ((v - minY) / Math.max(1, maxY - minY)) * plotH;
              const expLine = projectedTrajectory
                .map((pt, i) => `${xFor(i).toFixed(1)},${yFor(pt.expectedOvr).toFixed(1)}`)
                .join(' ');
              const upLine = projectedTrajectory
                .map((pt, i) => `${xFor(i).toFixed(1)},${yFor(pt.upsideOvr).toFixed(1)}`)
                .join(' ');

              return (
                <svg
                  viewBox={`0 0 ${W} ${H}`}
                  style={{ width: '100%', height: 'auto', display: 'block', marginBottom: 8 }}
                  role="img"
                  aria-label="5-year projected OVR trajectory"
                >
                  {[minY, maxY].map((tick) => (
                    <g key={tick}>
                      <line
                        x1={padL}
                        y1={yFor(tick)}
                        x2={W - padR}
                        y2={yFor(tick)}
                        stroke="var(--border)"
                        strokeDasharray="2 2"
                      />
                      <text
                        x={padL - 4}
                        y={yFor(tick) + 3}
                        textAnchor="end"
                        fontSize="9"
                        fill="var(--text-muted)"
                      >
                        {tick}
                      </text>
                    </g>
                  ))}
                  <polyline
                    fill="none"
                    stroke="var(--accent-green)"
                    strokeWidth="1.8"
                    strokeDasharray="4 3"
                    points={upLine}
                  />
                  <polyline
                    fill="none"
                    stroke="var(--accent-blue)"
                    strokeWidth="2.2"
                    points={expLine}
                  />
                  {projectedTrajectory.map((pt, i) => (
                    <g key={pt.seasonOffset}>
                      <circle cx={xFor(i)} cy={yFor(pt.upsideOvr)} r="2.5" fill="var(--accent-green)">
                        <title>{`Age ${pt.age} Upside: ${pt.upsideOvr}`}</title>
                      </circle>
                      <circle cx={xFor(i)} cy={yFor(pt.expectedOvr)} r="3.2" fill="var(--accent-blue)">
                        <title>{`Age ${pt.age} Expected: ${pt.expectedOvr}`}</title>
                      </circle>
                      <text
                        x={xFor(i)}
                        y={H - 4}
                        textAnchor="middle"
                        fontSize="9"
                        fill="var(--text-muted)"
                      >
                        {pt.seasonOffset === 0 ? 'Now' : `+${pt.seasonOffset}y`}
                      </text>
                    </g>
                  ))}
                </svg>
              );
            })()}

            <div className="table-wrap">
              <table className="z-table" style={{ fontSize: 11.5 }}>
                <thead>
                  <tr>
                    <th>Horizon</th>
                    <th className="num">Age</th>
                    <th className="num">Expected OVR</th>
                    <th className="num">Upside OVR</th>
                  </tr>
                </thead>
                <tbody>
                  {projectedTrajectory.map((pt) => (
                    <tr key={pt.seasonOffset}>
                      <td style={{ fontWeight: 600 }}>
                        {pt.seasonOffset === 0 ? 'Current' : `S${state.season + pt.seasonOffset}`}
                      </td>
                      <td className="num">{pt.age}</td>
                      <td className="num" style={{ fontWeight: 700, color: 'var(--accent-blue)' }}>
                        {pt.expectedOvr}
                      </td>
                      <td className="num" style={{ fontWeight: 700, color: 'var(--accent-green)' }}>
                        {pt.upsideOvr}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      {/* 4-Group 15 Ratings Card */}
      <div className="card">
        <div className="card-title">
          <span>Player Attributes (15 Ratings)</span>
          <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 500 }}>
            {prevRatings ? `YoY deltas vs S${prevRatings.season}` : 'Rookie Season'}
          </span>
        </div>
        <div className="grid-4">
          {RATING_GROUPS.map((grp) => (
            <div
              key={grp.title}
              style={{
                background: 'var(--bg-surface-alt)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius)',
                padding: 10,
              }}
            >
              <div className="kpi-label" style={{ marginBottom: 8 }}>
                {grp.title}
              </div>
              <div className="stack" style={{ gap: 8 }}>
                {grp.keys.map(({ key, label }) => {
                  const val = player.ratings[key];
                  const delta = prevRatings ? val - prevRatings[key] : 0;
                  const width = getRatingBarWidth(val);
                  const isTranscendent = val > 100;
                  return (
                    <div key={key} className="rating-bar-wrap">
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          fontSize: 12.5,
                        }}
                      >
                        <span>{label}</span>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          {prevRatings && delta !== 0 && (
                            <span
                              style={{
                                fontSize: 11,
                                fontWeight: 700,
                                color: delta > 0 ? 'var(--accent-green)' : 'var(--accent-red)',
                              }}
                            >
                              ({formatSigned(delta)})
                            </span>
                          )}
                          <span
                            className={getRatingColor(val)}
                            style={{
                              color: getRatingHex(val),
                              fontWeight: val >= 70 ? 800 : 600,
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            {val}
                          </span>
                        </span>
                      </div>
                      <div
                        className="rating-bar-track"
                        style={
                          isTranscendent
                            ? { boxShadow: '0 0 8px rgba(168, 85, 247, 0.7)' }
                            : undefined
                        }
                      >
                        <div
                          className="rating-bar-fill"
                          style={{
                            width: `${width}%`,
                            background: isTranscendent
                              ? 'linear-gradient(90deg, #7c3aed, #e879f9)'
                              : getRatingHex(val),
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Top Champions Pool + Career Trajectory */}
      <div className="grid-2">
        <div className="card">
          <div className="card-title">
            <span>Top Champions Pool ({player.role})</span>
            <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 500 }}>
              Mastery 35–100
            </span>
          </div>
          <div className="stack" style={{ gap: 8 }}>
            {topChampions.map(({ champ, mastery, games }) => (
              <div key={champ.id} className="rating-bar-wrap">
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    fontSize: 13,
                  }}
                >
                  <span style={{ fontWeight: 600 }}>
                    {champ.name}{' '}
                    <span style={{ fontSize: 11.5, color: 'var(--text-muted)', fontWeight: 400 }}>
                      · {champ.champClass}
                      {games > 0 ? ` · ${games}G` : ''}
                    </span>
                  </span>
                  <span
                    className={getRatingColor(mastery)}
                    style={{ color: getRatingHex(mastery), fontWeight: 700 }}
                  >
                    {mastery}
                  </span>
                </div>
                <div className="rating-bar-track">
                  <div
                    className="rating-bar-fill"
                    style={{
                      width: `${getRatingBarWidth(mastery)}%`,
                      background: getRatingHex(mastery),
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {renderTrajectoryChart()}
      </div>

      {/* Advanced Analytics (Season vs Career) Card */}
      <div className="card">
        <div className="card-title" style={{ flexWrap: 'wrap' }}>
          <span className="row-wrap" style={{ gap: 7 }}>
            <Activity size={16} color="var(--accent-blue)" />
            <span>Advanced Analytics (Season vs Career)</span>
          </span>
          <span className="badge archetype-badge">
            S{state.season}: {seasonAdv.gp} GP • Career: {careerAdv.gp} GP
          </span>
        </div>

        {seasonAdv.gp === 0 && careerAdv.gp === 0 ? (
          <p className="page-subtitle">
            No recorded games yet. VORP, Win Shares, and BBGM ratings appear once matches are played.
          </p>
        ) : (
          <div className="stack" style={{ gap: 12 }}>
            <div className="grid-4" style={{ gap: 10 }}>
              <div className="kpi-tile" style={{ background: 'var(--bg-surface-alt)' }}>
                <div className="kpi-label">VORP (S{state.season} / Career)</div>
                <div
                  className="kpi-val"
                  style={{
                    fontSize: 18,
                    color:
                      (seasonAdv.gp > 0 ? seasonAdv.vorp : careerAdv.vorp) >= 0
                        ? 'var(--accent-green)'
                        : 'var(--accent-red)',
                  }}
                >
                  {seasonAdv.gp > 0 ? formatSigned(seasonAdv.vorp, 2) : '—'}{' '}
                  <span style={{ fontSize: 13, color: 'var(--text-muted)', fontWeight: 600 }}>
                    / {careerAdv.gp > 0 ? formatSigned(careerAdv.vorp, 2) : '—'}
                  </span>
                </div>
                <div className="kpi-sub">Value Over Replacement</div>
              </div>

              <div className="kpi-tile" style={{ background: 'var(--bg-surface-alt)' }}>
                <div className="kpi-label">Win Shares (S{state.season} / Career)</div>
                <div className="kpi-val" style={{ fontSize: 18 }}>
                  {seasonAdv.gp > 0 ? seasonAdv.winShares.toFixed(2) : '—'}{' '}
                  <span style={{ fontSize: 13, color: 'var(--text-muted)', fontWeight: 600 }}>
                    / {careerAdv.gp > 0 ? careerAdv.winShares.toFixed(2) : '—'}
                  </span>
                </div>
                <div className="kpi-sub">
                  {seasonAdv.gp > 0
                    ? `${seasonAdv.wsPer18.toFixed(2)} WS/18 pace`
                    : `${careerAdv.wsPer18.toFixed(2)} career WS/18`}
                </div>
              </div>

              <div className="kpi-tile" style={{ background: 'var(--bg-surface-alt)' }}>
                <div className="kpi-label">
                  Lane / TF / Macro ({seasonAdv.gp > 0 ? `S${state.season}` : 'Career'})
                </div>
                <div className="kpi-val" style={{ fontSize: 17 }}>
                  {(() => {
                    const m = seasonAdv.gp > 0 ? seasonAdv : careerAdv;
                    return (
                      <>
                        <span className={getRatingColor(m.laneRating)}>
                          {m.laneRating.toFixed(0)}
                        </span>
                        <span style={{ color: 'var(--text-muted)' }}> / </span>
                        <span className={getRatingColor(m.teamfightRating)}>
                          {m.teamfightRating.toFixed(0)}
                        </span>
                        <span style={{ color: 'var(--text-muted)' }}> / </span>
                        <span className={getRatingColor(m.macroRating)}>
                          {m.macroRating.toFixed(0)}
                        </span>
                      </>
                    );
                  })()}
                </div>
                <div className="kpi-sub">50 = League Avg · 65+ Elite</div>
              </div>

              <div className="kpi-tile" style={{ background: 'var(--bg-surface-alt)' }}>
                <div className="kpi-label">Clutch Rating (Playoffs)</div>
                <div className="kpi-val" style={{ fontSize: 18 }}>
                  {careerAdv.hasPlayoffSample ? (
                    <span className={getRatingColor(careerAdv.clutchRating)}>
                      {careerAdv.clutchRating.toFixed(1)}
                    </span>
                  ) : (
                    <span style={{ color: 'var(--text-muted)' }}>—</span>
                  )}
                </div>
                <div className="kpi-sub">
                  {careerAdv.hasPlayoffSample ? 'Playoff elevation index' : 'No playoff sample yet'}
                </div>
              </div>
            </div>

            <div className="table-wrap">
              <table className="z-table">
                <thead>
                  <tr>
                    <th className="sticky-col">Advanced Metric</th>
                    <th className="num">Season {state.season}</th>
                    <th className="num">Career</th>
                    <th className="sticky-col">Efficiency &amp; Impact</th>
                    <th className="num">Season {state.season}</th>
                    <th className="num">Career</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="sticky-col" style={{ fontWeight: 600 }}>
                      VORP
                    </td>
                    <td
                      className="num"
                      style={{
                        fontWeight: 700,
                        color:
                          seasonAdv.vorp > 0
                            ? 'var(--accent-green)'
                            : seasonAdv.vorp < 0
                              ? 'var(--accent-red)'
                              : undefined,
                      }}
                    >
                      {seasonAdv.gp > 0 ? formatSigned(seasonAdv.vorp, 2) : '—'}
                    </td>
                    <td
                      className="num"
                      style={{
                        fontWeight: 700,
                        color:
                          careerAdv.vorp > 0
                            ? 'var(--accent-green)'
                            : careerAdv.vorp < 0
                              ? 'var(--accent-red)'
                              : undefined,
                      }}
                    >
                      {careerAdv.gp > 0 ? formatSigned(careerAdv.vorp, 2) : '—'}
                    </td>
                    <td className="sticky-col" style={{ fontWeight: 600 }}>
                      DMG / Gold
                    </td>
                    <td className="num">
                      {seasonAdv.gp > 0 ? seasonAdv.dmgPerGold.toFixed(2) : '—'}
                    </td>
                    <td className="num">
                      {careerAdv.gp > 0 ? careerAdv.dmgPerGold.toFixed(2) : '—'}
                    </td>
                  </tr>
                  <tr>
                    <td className="sticky-col" style={{ fontWeight: 600 }}>
                      Win Shares (WS/18)
                    </td>
                    <td className="num">
                      {seasonAdv.gp > 0
                        ? `${seasonAdv.winShares.toFixed(2)} (${seasonAdv.wsPer18.toFixed(2)})`
                        : '—'}
                    </td>
                    <td className="num">
                      {careerAdv.gp > 0
                        ? `${careerAdv.winShares.toFixed(2)} (${careerAdv.wsPer18.toFixed(2)})`
                        : '—'}
                    </td>
                    <td className="sticky-col" style={{ fontWeight: 600 }}>
                      Kill Share
                    </td>
                    <td className="num">
                      {seasonAdv.gp > 0 ? formatPct(seasonAdv.killShare) : '—'}
                    </td>
                    <td className="num">
                      {careerAdv.gp > 0 ? formatPct(careerAdv.killShare) : '—'}
                    </td>
                  </tr>
                  <tr>
                    <td className="sticky-col" style={{ fontWeight: 600 }}>
                      Lane Rating
                    </td>
                    <td className="num">
                      {seasonAdv.gp > 0 ? (
                        <span className={getRatingColor(seasonAdv.laneRating)}>
                          {seasonAdv.laneRating.toFixed(1)}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="num">
                      {careerAdv.gp > 0 ? (
                        <span className={getRatingColor(careerAdv.laneRating)}>
                          {careerAdv.laneRating.toFixed(1)}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="sticky-col" style={{ fontWeight: 600 }}>
                      Solo Kills / G
                    </td>
                    <td className="num">
                      {seasonAdv.gp > 0 ? seasonAdv.soloKillRate.toFixed(2) : '—'}
                    </td>
                    <td className="num">
                      {careerAdv.gp > 0 ? careerAdv.soloKillRate.toFixed(2) : '—'}
                    </td>
                  </tr>
                  <tr>
                    <td className="sticky-col" style={{ fontWeight: 600 }}>
                      Teamfight Rating
                    </td>
                    <td className="num">
                      {seasonAdv.gp > 0 ? (
                        <span className={getRatingColor(seasonAdv.teamfightRating)}>
                          {seasonAdv.teamfightRating.toFixed(1)}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="num">
                      {careerAdv.gp > 0 ? (
                        <span className={getRatingColor(careerAdv.teamfightRating)}>
                          {careerAdv.teamfightRating.toFixed(1)}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="sticky-col" style={{ fontWeight: 600 }}>
                      First Blood %
                    </td>
                    <td className="num">
                      {seasonAdv.gp > 0 ? formatPct(seasonAdv.firstBloodRate) : '—'}
                    </td>
                    <td className="num">
                      {careerAdv.gp > 0 ? formatPct(careerAdv.firstBloodRate) : '—'}
                    </td>
                  </tr>
                  <tr>
                    <td className="sticky-col" style={{ fontWeight: 600 }}>
                      Macro Rating
                    </td>
                    <td className="num">
                      {seasonAdv.gp > 0 ? (
                        <span className={getRatingColor(seasonAdv.macroRating)}>
                          {seasonAdv.macroRating.toFixed(1)}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="num">
                      {careerAdv.gp > 0 ? (
                        <span className={getRatingColor(careerAdv.macroRating)}>
                          {careerAdv.macroRating.toFixed(1)}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="sticky-col" style={{ fontWeight: 600 }}>
                      Clutch Rating (PO)
                    </td>
                    <td className="num">
                      {seasonAdv.hasPlayoffSample ? (
                        <span className={getRatingColor(seasonAdv.clutchRating)}>
                          {seasonAdv.clutchRating.toFixed(1)}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="num">
                      {careerAdv.hasPlayoffSample ? (
                        <span className={getRatingColor(careerAdv.clutchRating)}>
                          {careerAdv.clutchRating.toFixed(1)}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Season-by-Season Stats Table */}
      <div className="card">
        <div className="card-title" style={{ flexWrap: 'wrap' }}>
          <span>Season-by-Season Stats</span>
          <div className="row-wrap" style={{ gap: 4 }}>
            <button
              type="button"
              className={`btn btn-sm ${statsMode === 'regular' ? 'btn-primary' : ''}`}
              onClick={() => setStatsMode('regular')}
            >
              Regular Season
            </button>
            <button
              type="button"
              className={`btn btn-sm ${statsMode === 'playoffs' ? 'btn-primary' : ''}`}
              onClick={() => setStatsMode('playoffs')}
              disabled={!hasPlayoffStats && statsMode !== 'playoffs'}
            >
              Playoffs
            </button>
            <button
              type="button"
              className={`btn btn-sm ${statsMode === 'all' ? 'btn-primary' : ''}`}
              onClick={() => setStatsMode('all')}
            >
              All
            </button>
          </div>
        </div>

        {filteredStats.length === 0 ? (
          <p className="page-subtitle">
            No {statsMode === 'playoffs' ? 'playoff' : 'recorded'} stats yet.
          </p>
        ) : (
          <div className="table-wrap">
            <table className="z-table">
              <thead>
                <tr>
                  <th className="sticky-col">Season</th>
                  {statsMode === 'all' && <th>Stage</th>}
                  <th>Team</th>
                  <th className="num">GP</th>
                  <th className="num">W-L</th>
                  <th className="num">K / D / A</th>
                  <th className="num">KDA</th>
                  <th className="num">DPM</th>
                  <th className="num">DMG%</th>
                  <th className="num">CS/m</th>
                  <th className="num">GD@15</th>
                  <th className="num">CSD@15</th>
                  <th className="num">KP%</th>
                  <th className="num">Vision</th>
                  <th>Most Played Champs</th>
                </tr>
              </thead>
              <tbody>
                {filteredStats.map((l, idx) => {
                  const stTeam = teamMap.get(l.tid);
                  const mins = l.minutes > 0 ? l.minutes : l.gp * 30;
                  const kpg = (l.kills / l.gp).toFixed(1);
                  const dpg = (l.deaths / l.gp).toFixed(1);
                  const apg = (l.assists / l.gp).toFixed(1);
                  const dpm = Math.round(l.damage / Math.max(1, mins));
                  const dmgPct = l.damageShareSum / l.gp;
                  const csm = (l.cs / Math.max(1, mins)).toFixed(1);
                  const gd15 = l.goldDiff15 / l.gp;
                  const csd15 = l.csDiff15 / l.gp;
                  const kp = l.kpSum / l.gp;
                  const vis = (l.visionScore / l.gp).toFixed(1);

                  return (
                    <tr key={`${l.season}-${l.tid}-${l.playoffs ? 'po' : 'reg'}-${idx}`}>
                      <td className="sticky-col" style={{ fontWeight: 700 }}>
                        S{l.season}
                      </td>
                      {statsMode === 'all' && (
                        <td>
                          <span className="badge archetype-badge">
                            {l.playoffs ? 'Playoffs' : 'Reg'}
                          </span>
                        </td>
                      )}
                      <td>
                        {stTeam ? (
                          <button
                            type="button"
                            className="player-link"
                            onClick={() => onSelectTeam(stTeam.tid)}
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                          >
                            <span className="team-dot" style={{ background: stTeam.color }} />
                            {stTeam.abbrev}
                          </button>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="num">{l.gp}</td>
                      <td className="num">
                        {l.wins}-{l.losses}
                      </td>
                      <td className="num">
                        {kpg} / {dpg} / {apg}
                      </td>
                      <td className="num" style={{ fontWeight: 700 }}>
                        {formatKda(l.kills, l.deaths, l.assists)}
                      </td>
                      <td className="num">{dpm}</td>
                      <td className="num">{formatPct(dmgPct)}</td>
                      <td className="num">{csm}</td>
                      <td
                        className="num"
                        style={{
                          color: gd15 >= 0 ? 'var(--accent-green)' : 'var(--accent-red)',
                        }}
                      >
                        {formatSigned(gd15, 0)}
                      </td>
                      <td
                        className="num"
                        style={{
                          color: csd15 >= 0 ? 'var(--accent-green)' : 'var(--accent-red)',
                        }}
                      >
                        {formatSigned(csd15, 1)}
                      </td>
                      <td className="num">{formatPct(kp)}</td>
                      <td className="num">{vis}</td>
                      <td>{formatTopChamps(l.champsPlayed)}</td>
                    </tr>
                  );
                })}

                {/* Career Totals Row */}
                {careerTotals.gp > 0 && (
                  <tr style={{ background: 'var(--bg-surface-alt)', fontWeight: 700 }}>
                    <td className="sticky-col">Career Totals</td>
                    {statsMode === 'all' && <td>All</td>}
                    <td>—</td>
                    <td className="num">{careerTotals.gp}</td>
                    <td className="num">
                      {careerTotals.wins}-{careerTotals.losses}
                    </td>
                    <td className="num">
                      {(careerTotals.kills / careerTotals.gp).toFixed(1)} /{' '}
                      {(careerTotals.deaths / careerTotals.gp).toFixed(1)} /{' '}
                      {(careerTotals.assists / careerTotals.gp).toFixed(1)}
                    </td>
                    <td className="num">
                      {formatKda(careerTotals.kills, careerTotals.deaths, careerTotals.assists)}
                    </td>
                    <td className="num">{Math.round(careerTotals.dpm)}</td>
                    <td className="num">{formatPct(careerTotals.damageShare)}</td>
                    <td className="num">{careerTotals.csm.toFixed(1)}</td>
                    <td
                      className="num"
                      style={{
                        color:
                          careerTotals.avgGd15 >= 0
                            ? 'var(--accent-green)'
                            : 'var(--accent-red)',
                      }}
                    >
                      {formatSigned(careerTotals.avgGd15, 0)}
                    </td>
                    <td
                      className="num"
                      style={{
                        color:
                          careerTotals.avgCsd15 >= 0
                            ? 'var(--accent-green)'
                            : 'var(--accent-red)',
                      }}
                    >
                      {formatSigned(careerTotals.avgCsd15, 1)}
                    </td>
                    <td className="num">{formatPct(careerTotals.kp)}</td>
                    <td className="num">
                      {(careerTotals.visionScore / careerTotals.gp).toFixed(1)}
                    </td>
                    <td>—</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Awards Shelf & Storyline Timeline */}
      <div className="grid-2">
        <div className="card">
          <div className="card-title">
            <span className="row-wrap">
              <Award size={16} />
              Awards Shelf ({player.awards.length})
            </span>
          </div>
          {groupedAwards.length === 0 ? (
            <p className="page-subtitle">No league awards won yet.</p>
          ) : (
            <div className="row-wrap" style={{ gap: 8 }}>
              {groupedAwards.map((g) => {
                const lower = g.type.toLowerCase();
                const isMajor =
                  lower.includes('mvp') || lower.includes('champion');
                return (
                  <div
                    key={g.type}
                    className="badge"
                    title={`Seasons: ${g.seasons.map((s) => `S${s}`).join(', ')}`}
                    style={{
                      padding: '5px 10px',
                      fontSize: 12.5,
                      background: isMajor
                        ? 'rgba(245, 158, 11, 0.16)'
                        : 'var(--bg-surface-alt)',
                      border: `1px solid ${
                        isMajor ? 'rgba(245, 158, 11, 0.45)' : 'var(--border-strong)'
                      }`,
                      color: isMajor ? 'var(--accent-amber)' : 'var(--text-main)',
                      gap: 6,
                    }}
                  >
                    <span>
                      {g.count}x {g.type}
                    </span>
                    <span style={{ fontSize: 11, opacity: 0.8, fontWeight: 500 }}>
                      ({g.seasons.map((s) => `S${s}`).join(', ')})
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-title">
            <span>Player Storyline Timeline ({storylineReversed.length})</span>
          </div>
          {storylineReversed.length === 0 ? (
            <p className="page-subtitle">No storyline events recorded yet.</p>
          ) : (
            <div
              className="stack"
              style={{ gap: 8, maxHeight: 280, overflowY: 'auto', paddingRight: 4 }}
            >
              {storylineReversed.map((ev) => (
                <div
                  key={ev.id}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 8,
                    paddingBottom: 7,
                    borderBottom: '1px solid var(--border)',
                    fontSize: 12.5,
                  }}
                >
                  <span
                    className="badge archetype-badge"
                    style={{ flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}
                  >
                    S{ev.season} D{ev.day}
                  </span>
                  <span
                    className="badge"
                    style={{
                      flexShrink: 0,
                      textTransform: 'uppercase',
                      fontSize: 10,
                      background:
                        ev.type === 'award' || ev.type === 'championship'
                          ? 'rgba(245, 158, 11, 0.16)'
                          : ev.type === 'feat' || ev.type === 'breakout'
                            ? 'rgba(34, 197, 94, 0.16)'
                            : 'var(--bg-surface-alt)',
                      color:
                        ev.type === 'award' || ev.type === 'championship'
                          ? 'var(--accent-amber)'
                          : ev.type === 'feat' || ev.type === 'breakout'
                            ? 'var(--accent-green)'
                            : 'var(--text-muted)',
                    }}
                  >
                    {ev.type}
                  </span>
                  <span>{ev.text}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
