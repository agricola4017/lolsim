import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Calendar,
  FastForward,
  Globe,
  History,
  Play,
  Star,
  Swords,
  Trophy,
  X,
} from 'lucide-react';
import { ensureInternationalRivals } from '../engine/international';
import { TeamLogo } from '../components/TeamLogo';
import { getStandings } from '../engine/league';
import { getTeamStarters } from '../engine/ratings';
import {
  GamePlayerBox,
  GameRecord,
  GameTeamBox,
  InternationalTeam,
  LeagueState,
  PlayByPlayEvent,
  Region,
  ROLES,
  Role,
  WorldsSeries,
  WorldsTournament,
} from '../types';
import {
  formatDuration,
  formatKda,
  formatPct,
  formatSigned,
  getRatingColor,
} from '../utils/format';

export interface WorldsViewProps {
  state: LeagueState;
  onSimWorldsGame: (seriesId: string, openLive?: boolean) => void;
  onSimWorldsSeries: (seriesId: string) => void;
  onSimRemainingWorlds: () => void;
  onSelectGame: (gid: number) => void;
  onSelectTeam: (tid: number) => void;
}

type WorldsTab = 'bracket' | 'rivals' | 'history';

const ROLE_BG: Record<Role, string> = {
  TOP: '#d97706',
  JGL: '#059669',
  MID: '#2563eb',
  ADC: '#dc2626',
  SUP: '#7c3aed',
};

const REGION_STYLE: Record<Region, { bg: string; color: string; border: string }> = {
  KR: { bg: 'rgba(220, 38, 38, 0.14)', color: '#ef4444', border: 'rgba(220, 38, 38, 0.35)' },
  CN: { bg: 'rgba(217, 119, 6, 0.15)', color: '#f59e0b', border: 'rgba(217, 119, 6, 0.35)' },
  EU: { bg: 'rgba(37, 99, 235, 0.15)', color: '#3b82f6', border: 'rgba(37, 99, 235, 0.35)' },
  TW: { bg: 'rgba(8, 145, 178, 0.15)', color: '#06b6d4', border: 'rgba(8, 145, 178, 0.35)' },
  NA: { bg: 'rgba(5, 150, 105, 0.15)', color: '#10b981', border: 'rgba(5, 150, 105, 0.35)' },
  VN: { bg: 'rgba(234, 88, 12, 0.15)', color: '#f97316', border: 'rgba(234, 88, 12, 0.35)' },
  BR: { bg: 'rgba(22, 163, 74, 0.15)', color: '#22c55e', border: 'rgba(22, 163, 74, 0.35)' },
  JP: { bg: 'rgba(225, 29, 72, 0.15)', color: '#f43f5e', border: 'rgba(225, 29, 72, 0.35)' },
  OCE: { bg: 'rgba(14, 165, 233, 0.15)', color: '#38bdf8', border: 'rgba(14, 165, 233, 0.35)' },
  TR: { bg: 'rgba(168, 85, 247, 0.15)', color: '#a855f7', border: 'rgba(168, 85, 247, 0.35)' },
  LATAM: { bg: 'rgba(100, 116, 139, 0.18)', color: '#94a3b8', border: 'rgba(100, 116, 139, 0.35)' },
};

const EVENT_META: Record<PlayByPlayEvent['type'], { label: string; bg: string; color: string }> = {
  draft: { label: 'Draft', bg: 'var(--bg-surface-alt)', color: 'var(--text-muted)' },
  first_blood: { label: 'First Blood', bg: '#dc2626', color: '#fff' },
  kill: { label: 'Kill', bg: '#ea580c', color: '#fff' },
  teamfight: { label: 'Teamfight', bg: '#9333ea', color: '#fff' },
  dragon: { label: 'Dragon', bg: '#0891b2', color: '#fff' },
  herald: { label: 'Herald', bg: '#7c3aed', color: '#fff' },
  baron: { label: 'Baron', bg: '#6d28d9', color: '#fff' },
  tower: { label: 'Tower', bg: '#d97706', color: '#fff' },
  inhibitor: { label: 'Inhibitor', bg: '#b45309', color: '#fff' },
  nexus: { label: 'Nexus', bg: '#16a34a', color: '#fff' },
};

// Bracket geometry constants (4 columns: 4 QF -> 2 SF -> Finals -> Champion Trophy)
const COL_W = 264;
const GAP_X = 52;
const CHAMP_GAP_X = 48;
const CHAMP_W = 216;

const COL1_X = 0;
const COL2_X = COL1_X + COL_W + GAP_X; // 316
const COL3_X = COL2_X + COL_W + GAP_X; // 632
const COL4_X = COL3_X + COL_W + CHAMP_GAP_X; // 948
const TOTAL_W = COL4_X + CHAMP_W; // 1164

const SLOT_H = 198;
const SLOT_GAP = 16;
const STEP = SLOT_H + SLOT_GAP; // 214
const TOTAL_H = SLOT_H * 4 + SLOT_GAP * 3; // 840

const Y_QF1 = SLOT_H / 2; // 99
const Y_QF2 = STEP + SLOT_H / 2; // 313
const Y_QF3 = STEP * 2 + SLOT_H / 2; // 527
const Y_QF4 = STEP * 3 + SLOT_H / 2; // 741
const Y_SF1 = (Y_QF1 + Y_QF2) / 2; // 206
const Y_SF2 = (Y_QF3 + Y_QF4) / 2; // 634
const Y_FIN = (Y_SF1 + Y_SF2) / 2; // 420
const Y_CHAMP = Y_FIN; // 420

function buildElbowPath(x1: number, y1: number, x2: number, y2: number, radius = 8): string {
  if (Math.abs(y1 - y2) < 0.5) {
    return `M ${x1} ${y1} L ${x2} ${y2}`;
  }
  const mx = (x1 + x2) / 2;
  const dy = y2 > y1 ? 1 : -1;
  const r = Math.min(radius, Math.abs(y2 - y1) / 2, (x2 - x1) / 2);
  return [
    `M ${x1} ${y1}`,
    `L ${mx - r} ${y1}`,
    `Q ${mx} ${y1} ${mx} ${y1 + dy * r}`,
    `L ${mx} ${y2 - dy * r}`,
    `Q ${mx} ${y2} ${mx + r} ${y2}`,
    `L ${x2} ${y2}`,
  ].join(' ');
}

function formatGoldShort(gold: number): string {
  const abs = Math.abs(gold);
  if (abs >= 1000) {
    return `${gold < 0 ? '-' : ''}${(abs / 1000).toFixed(1)}k`;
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

function avgStarterOvr(team: InternationalTeam): number {
  if (team.starters.length === 0) return 0;
  const total = team.starters.reduce((acc, p) => acc + p.ratings.ovr, 0);
  return Math.round(total / team.starters.length);
}

function isParticipantActiveInSeries(series: WorldsSeries | undefined, pid: string): boolean {
  if (!series || !pid) return false;
  if (series.blueId !== pid && series.redId !== pid) return false;
  return series.winnerId === undefined || series.winnerId === pid;
}

function getPrlBestFinish(w: WorldsTournament): string {
  const pMap = new Map(w.participants.map((p) => [p.id, p]));
  const isReg = (id?: string) => Boolean(id && id.startsWith('reg-'));

  if (isReg(w.championId)) {
    const champ = pMap.get(w.championId!);
    return `Champion (${champ?.abbrev ?? w.championName ?? 'PRL'})`;
  }

  const finals = w.series.find((s) => s.round === 2 || s.id.endsWith('-fin'));
  if (finals) {
    const regInFinals = [finals.blueId, finals.redId].find((id) => isReg(id));
    if (regInFinals) {
      const team = pMap.get(regInFinals);
      const score = `${Math.max(finals.blueWins, finals.redWins)}-${Math.min(finals.blueWins, finals.redWins)}`;
      return `Runner-Up (${team?.abbrev ?? 'PRL'}, ${score})`;
    }
  }

  const semis = w.series.filter((s) => s.round === 1);
  const sfTeams = semis
    .flatMap((s) => [s.blueId, s.redId])
    .filter((id) => isReg(id))
    .map((id) => pMap.get(id)?.abbrev ?? id);
  if (sfTeams.length > 0) {
    return `Semifinals (${Array.from(new Set(sfTeams)).join(', ')})`;
  }

  const qfTeams = w.series
    .filter((s) => s.round === 0)
    .flatMap((s) => [s.blueId, s.redId])
    .filter((id) => isReg(id))
    .map((id) => pMap.get(id)?.abbrev ?? id);
  if (qfTeams.length > 0) {
    return `Quarterfinals (${Array.from(new Set(qfTeams)).join(', ')})`;
  }

  return '—';
}

const RegionPill: React.FC<{ region: Region }> = ({ region }) => {
  const st = REGION_STYLE[region] ?? REGION_STYLE.LATAM;
  return (
    <span
      className="badge"
      style={{
        background: st.bg,
        color: st.color,
        border: `1px solid ${st.border}`,
        fontSize: 10,
        padding: '0 5px',
        lineHeight: 1.45,
        flexShrink: 0,
      }}
    >
      {region}
    </span>
  );
};

export const WorldsView: React.FC<WorldsViewProps> = ({
  state,
  onSimWorldsGame,
  onSimWorldsSeries,
  onSimRemainingWorlds,
  onSelectGame,
  onSelectTeam,
}) => {
  const [activeTab, setActiveTab] = useState<WorldsTab>('bracket');
  const [hoveredParticipantId, setHoveredParticipantId] = useState<string | null>(null);
  const [selectedBoxGid, setSelectedBoxGid] = useState<number | null>(null);
  const boxPanelRef = useRef<HTMLDivElement | null>(null);

  const openInlineBoxScore = (gid: number) => {
    setSelectedBoxGid((cur) => {
      const next = cur === gid ? null : gid;
      if (next !== null) {
        requestAnimationFrame(() => {
          boxPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        });
      }
      return next;
    });
  };

  const historyList = useMemo(
    () => [...(state.worldsHistory ?? [])].sort((a, b) => b.season - a.season),
    [state.worldsHistory]
  );

  // Build map of season -> WorldsTournament (live state.worlds overrides history for that season)
  const worldsBySeason = useMemo(() => {
    const map = new Map<number, WorldsTournament>();
    for (const w of historyList) {
      map.set(w.season, w);
    }
    if (state.worlds) {
      map.set(state.worlds.season, state.worlds);
    }
    return map;
  }, [historyList, state.worlds]);

  const availableSeasons = useMemo(
    () => Array.from(worldsBySeason.keys()).sort((a, b) => b - a),
    [worldsBySeason]
  );

  const isOffseason =
    state.phase === 'RESIGNING' || state.phase === 'FREE_AGENCY' || state.phase === 'PRESEASON';

  // Season selector value: number for an existing WorldsTournament, or 'projected' for Regular Season / Playoffs preview
  const computeDefaultSelection = (): number | 'projected' => {
    if (state.worlds && (state.phase === 'WORLDS' || state.worlds.season === state.season)) {
      return state.worlds.season;
    }
    if (isOffseason && availableSeasons.length > 0) {
      return availableSeasons[0];
    }
    return 'projected';
  };

  const [selectedSeasonKey, setSelectedSeasonKey] = useState<number | 'projected'>(
    computeDefaultSelection
  );

  // Keep default selection synced when entering WORLDS or advancing seasons
  useEffect(() => {
    setSelectedBoxGid(null);
    setHoveredParticipantId(null);
    if (state.phase === 'WORLDS' && state.worlds) {
      setSelectedSeasonKey(state.worlds.season);
    } else if (state.worlds && state.worlds.season === state.season) {
      setSelectedSeasonKey(state.worlds.season);
    } else if (isOffseason && availableSeasons.length > 0) {
      setSelectedSeasonKey(availableSeasons[0]);
    } else {
      setSelectedSeasonKey('projected');
    }
  }, [state.season, state.phase, state.worlds?.season, availableSeasons.length, isOffseason]);

  // Ensure persistent 5 International Rivals without mutating incoming React state prop
  const internationalRivals = useMemo<InternationalTeam[]>(() => {
    if (state.internationalRivals && state.internationalRivals.length > 0) {
      return state.internationalRivals;
    }
    const shallowClone: LeagueState = {
      ...state,
      internationalRivals: undefined,
    };
    return ensureInternationalRivals(shallowClone);
  }, [state.internationalRivals, state.season, state.players.length]);

  const activeWorlds: WorldsTournament | undefined =
    selectedSeasonKey === 'projected' ? undefined : worldsBySeason.get(selectedSeasonKey);

  const isViewingLiveWorlds = Boolean(
    activeWorlds &&
      state.worlds &&
      activeWorlds.season === state.worlds.season &&
      !state.worlds.completed &&
      state.phase === 'WORLDS'
  );

  const participantMap = useMemo(() => {
    const map = new Map<string, InternationalTeam>();
    if (activeWorlds) {
      for (const p of activeWorlds.participants) {
        map.set(p.id, p);
      }
    }
    return map;
  }, [activeWorlds]);

  const worldsGameMap = useMemo(() => {
    const map = new Map<number, GameRecord>();
    if (activeWorlds) {
      for (const g of activeWorlds.games) {
        map.set(g.gid, g);
      }
    }
    return map;
  }, [activeWorlds]);

  const selectedBoxScore = useMemo(() => {
    if (!activeWorlds || selectedBoxGid === null) return undefined;
    const game = worldsGameMap.get(selectedBoxGid);
    if (!game) return undefined;
    const series = activeWorlds.series.find((s) => s.gids.includes(game.gid));
    const blueP = series ? participantMap.get(series.blueId) : undefined;
    const redP = series ? participantMap.get(series.redId) : undefined;
    return { game, series, blueP, redP };
  }, [activeWorlds, selectedBoxGid, worldsGameMap, participantMap]);

  // Projected Top 3 PRL Qualifiers (during Regular Season / Playoffs)
  const projectedPrlQualifiers = useMemo(() => {
    const standings = getStandings(state);
    const finals = state.playoffs.find((s) => s.round === 2);

    // If regional playoffs finished (or semifinals decided), reflect actual playoff seeds when available
    if (finals && finals.winnerTid !== undefined) {
      const champTid = finals.winnerTid;
      const runnerTid =
        champTid === finals.highSeedTid ? finals.lowSeedTid : finals.highSeedTid;
      const sfLosers = state.playoffs
        .filter((s) => s.round === 1 && s.winnerTid !== undefined)
        .map((s) => (s.winnerTid === s.highSeedTid ? s.lowSeedTid : s.highSeedTid));
      const thirdTid =
        standings.find((t) => sfLosers.includes(t.tid))?.tid ??
        standings.find((t) => t.tid !== champTid && t.tid !== runnerTid)?.tid ??
        standings[2]?.tid;

      const orderedTids = [champTid, runnerTid, thirdTid].filter(
        (tid): tid is number => tid !== undefined
      );
      return orderedTids
        .map((tid, idx) => {
          const team = standings.find((t) => t.tid === tid);
          if (!team) return undefined;
          return {
            seedLabel: `PRL #${idx + 1}`,
            team,
            starters: getTeamStarters(state.players, team.tid),
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));
    }

    return standings.slice(0, 3).map((team, idx) => ({
      seedLabel: `PRL #${idx + 1}`,
      team,
      starters: getTeamStarters(state.players, team.tid),
    }));
  }, [state]);

  // Bracket series slots
  const qf1 = activeWorlds?.series.find((s) => s.id.endsWith('-qf1') || (s.round === 0 && s.id.includes('qf1')));
  const qf2 = activeWorlds?.series.find((s) => s.id.endsWith('-qf2') || (s.round === 0 && s.id.includes('qf2')));
  const qf3 = activeWorlds?.series.find((s) => s.id.endsWith('-qf3') || (s.round === 0 && s.id.includes('qf3')));
  const qf4 = activeWorlds?.series.find((s) => s.id.endsWith('-qf4') || (s.round === 0 && s.id.includes('qf4')));
  const sf1 = activeWorlds?.series.find((s) => s.id.endsWith('-sf1') || (s.round === 1 && s.id.includes('sf1')));
  const sf2 = activeWorlds?.series.find((s) => s.id.endsWith('-sf2') || (s.round === 1 && s.id.includes('sf2')));
  const finals = activeWorlds?.series.find((s) => s.round === 2 || s.id.endsWith('-fin'));

  const hoveredColor =
    (hoveredParticipantId ? participantMap.get(hoveredParticipantId)?.color : undefined) ??
    'var(--accent-blue)';

  const connectors = useMemo(() => {
    return [
      {
        id: 'c-qf1-sf1',
        x1: COL1_X + COL_W,
        y1: Y_QF1,
        x2: COL2_X,
        y2: Y_SF1,
        decided: Boolean(qf1?.winnerId),
        activeForHover:
          hoveredParticipantId !== null && isParticipantActiveInSeries(qf1, hoveredParticipantId),
      },
      {
        id: 'c-qf2-sf1',
        x1: COL1_X + COL_W,
        y1: Y_QF2,
        x2: COL2_X,
        y2: Y_SF1,
        decided: Boolean(qf2?.winnerId),
        activeForHover:
          hoveredParticipantId !== null && isParticipantActiveInSeries(qf2, hoveredParticipantId),
      },
      {
        id: 'c-qf3-sf2',
        x1: COL1_X + COL_W,
        y1: Y_QF3,
        x2: COL2_X,
        y2: Y_SF2,
        decided: Boolean(qf3?.winnerId),
        activeForHover:
          hoveredParticipantId !== null && isParticipantActiveInSeries(qf3, hoveredParticipantId),
      },
      {
        id: 'c-qf4-sf2',
        x1: COL1_X + COL_W,
        y1: Y_QF4,
        x2: COL2_X,
        y2: Y_SF2,
        decided: Boolean(qf4?.winnerId),
        activeForHover:
          hoveredParticipantId !== null && isParticipantActiveInSeries(qf4, hoveredParticipantId),
      },
      {
        id: 'c-sf1-fin',
        x1: COL2_X + COL_W,
        y1: Y_SF1,
        x2: COL3_X,
        y2: Y_FIN,
        decided: Boolean(sf1?.winnerId),
        activeForHover:
          hoveredParticipantId !== null && isParticipantActiveInSeries(sf1, hoveredParticipantId),
      },
      {
        id: 'c-sf2-fin',
        x1: COL2_X + COL_W,
        y1: Y_SF2,
        x2: COL3_X,
        y2: Y_FIN,
        decided: Boolean(sf2?.winnerId),
        activeForHover:
          hoveredParticipantId !== null && isParticipantActiveInSeries(sf2, hoveredParticipantId),
      },
      {
        id: 'c-fin-champ',
        x1: COL3_X + COL_W,
        y1: Y_FIN,
        x2: COL4_X,
        y2: Y_CHAMP,
        decided: Boolean(finals?.winnerId),
        activeForHover:
          hoveredParticipantId !== null && isParticipantActiveInSeries(finals, hoveredParticipantId),
      },
    ];
  }, [qf1, qf2, qf3, qf4, sf1, sf2, finals, hoveredParticipantId]);

  const renderWinPips = (needed: number, wins: number, color: string, isWinner: boolean) => (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 3,
        marginRight: 6,
        flexShrink: 0,
      }}
      aria-label={`${wins} of ${needed} wins`}
    >
      {Array.from({ length: needed }).map((_, i) => {
        const filled = i < wins;
        return (
          <span
            key={i}
            style={{
              width: 7,
              height: 7,
              borderRadius: '50%',
              display: 'inline-block',
              background: filled ? (isWinner ? 'var(--accent-green)' : color) : 'transparent',
              border: `1.5px solid ${
                filled ? (isWinner ? 'var(--accent-green)' : color) : 'var(--border-strong)'
              }`,
            }}
          />
        );
      })}
    </span>
  );

  const renderParticipantRow = (series: WorldsSeries, participantId: string, wins: number) => {
    const team = participantId ? participantMap.get(participantId) : undefined;
    const isWinner = Boolean(series.winnerId && series.winnerId === participantId);
    const isLoser = Boolean(series.winnerId && participantId && series.winnerId !== participantId);
    const isUser = Boolean(team && team.tid !== undefined && team.tid === state.userTid);
    const isHovered = Boolean(participantId && hoveredParticipantId === participantId);
    const needed = Math.ceil(series.bestOf / 2);

    const classes = ['series-team', isWinner ? 'winner' : '', isUser ? 'user' : '']
      .filter(Boolean)
      .join(' ');

    return (
      <div
        className={classes}
        onMouseEnter={() => {
          if (participantId) setHoveredParticipantId(participantId);
        }}
        onMouseLeave={() => {
          if (participantId) {
            setHoveredParticipantId((cur) => (cur === participantId ? null : cur));
          }
        }}
        style={{
          opacity: isLoser ? 0.56 : 1,
          background: isHovered ? 'var(--bg-hover)' : undefined,
          boxShadow: isHovered && team ? `inset 3px 0 0 ${team.color}` : undefined,
          transition: 'background 0.12s, opacity 0.12s',
          padding: '6px 8px',
        }}
      >
        <div className="row-wrap" style={{ gap: 5, flexWrap: 'nowrap', minWidth: 0, flex: 1 }}>
          {team ? (
            <>
              <RegionPill region={team.region} />
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  color: 'var(--text-muted)',
                  flexShrink: 0,
                }}
              >
                {team.seedLabel}
              </span>
              <TeamLogo
                abbrev={team.abbrev}
                color={team.color}
                secondaryColor={team.secondaryColor}
                icon={team.icon}
                size={17}
              />
              {team.tid !== undefined ? (
                <button
                  type="button"
                  className="player-link"
                  style={{
                    fontSize: 12,
                    fontWeight: isWinner || isUser ? 800 : 700,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    color: 'var(--text-main)',
                  }}
                  title={`${team.name} (${team.seedLabel}) — Click to view team`}
                  onClick={() => onSelectTeam(team.tid!)}
                >
                  {team.name}
                </button>
              ) : (
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: isWinner ? 800 : 600,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                  title={`${team.name} (${team.seedLabel})`}
                >
                  {team.name}
                </span>
              )}
            </>
          ) : (
            <span style={{ color: 'var(--text-muted)', fontStyle: 'italic', fontSize: 12 }}>
              TBD
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', marginLeft: 5, flexShrink: 0 }}>
          {team && renderWinPips(needed, wins, team.color, isWinner)}
          <span
            style={{
              fontWeight: 800,
              fontVariantNumeric: 'tabular-nums',
              fontSize: 13,
              minWidth: 11,
              textAlign: 'right',
            }}
          >
            {wins}
          </span>
        </div>
      </div>
    );
  };

  const renderWorldsSeriesCard = (series: WorldsSeries, labelOverride?: string) => {
    const canSim =
      isViewingLiveWorlds &&
      !series.winnerId &&
      Boolean(series.blueId) &&
      Boolean(series.redId);
    const hasHovered =
      hoveredParticipantId !== null &&
      (series.blueId === hoveredParticipantId || series.redId === hoveredParticipantId);

    return (
      <div
        key={series.id}
        className="series-card"
        style={{
          width: '100%',
          borderColor: hasHovered ? hoveredColor : undefined,
          boxShadow: hasHovered ? `0 0 0 1px ${hoveredColor}, var(--shadow-sm)` : undefined,
          transition: 'border-color 0.12s, box-shadow 0.12s',
        }}
      >
        <div className="series-header">
          <span>{labelOverride ?? series.roundName}</span>
          <span
            className="badge"
            style={{
              background: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              color: 'var(--text-main)',
              fontSize: 10,
            }}
          >
            Bo{series.bestOf}
          </span>
        </div>

        {renderParticipantRow(series, series.blueId, series.blueWins)}
        {renderParticipantRow(series, series.redId, series.redWins)}

        {series.winnerId && series.mvpIgn && (
          <div
            style={{
              padding: '4px 8px',
              fontSize: 11.5,
              borderBottom: series.gids.length > 0 ? '1px solid var(--border)' : 'none',
              display: 'flex',
              alignItems: 'center',
              gap: 5,
            }}
          >
            <Award size={12} style={{ color: 'var(--accent-amber)', flexShrink: 0 }} />
            <span style={{ color: 'var(--text-muted)' }}>Series MVP:</span>
            <strong style={{ color: 'var(--text-main)' }}>{series.mvpIgn}</strong>
          </div>
        )}

        {(canSim || series.gids.length > 0) && (
          <div className="series-actions" style={{ padding: '5px 8px', gap: 4 }}>
            {canSim && (
              <div className="row-wrap" style={{ gap: 4, width: '100%' }}>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  style={{ minHeight: 24, padding: '2px 8px', fontSize: 11, flex: 1 }}
                  onClick={() => onSimWorldsGame(series.id, false)}
                >
                  <Play size={11} />
                  Sim Game
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-success"
                  style={{ minHeight: 24, padding: '2px 8px', fontSize: 11, flex: 1 }}
                  onClick={() => onSimWorldsSeries(series.id)}
                >
                  <FastForward size={11} />
                  Sim Series
                </button>
              </div>
            )}

            {series.gids.length > 0 && (
              <div className="row-wrap" style={{ gap: 4, width: '100%' }}>
                {series.gids.map((gid, idx) => {
                  const g = worldsGameMap.get(gid);
                  const winP = g
                    ? g.winnerTid === g.blue.tid
                      ? participantMap.get(series.blueId)
                      : participantMap.get(series.redId)
                    : undefined;
                  const isOpen = selectedBoxGid === gid;
                  return (
                    <button
                      key={gid}
                      type="button"
                      className={`btn btn-sm ${isOpen ? 'btn-primary' : ''}`}
                      style={{ minHeight: 22, padding: '1px 6px', fontSize: 10.5 }}
                      onClick={() => openInlineBoxScore(gid)}
                      title={
                        g
                          ? `Game ${idx + 1}: ${winP?.abbrev ?? ''} Win (${g.blue.kills}-${g.red.kills}) — View Box Score`
                          : `Game ${idx + 1}`
                      }
                    >
                      G{idx + 1}
                      {winP ? ` · ${winP.abbrev}` : ''}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderChampionCard = () => {
    if (!activeWorlds) return null;
    const champTeam = activeWorlds.championId
      ? participantMap.get(activeWorlds.championId)
      : undefined;
    const isHovered = Boolean(champTeam && hoveredParticipantId === champTeam.id);
    const scoreStr =
      finals && finals.winnerId
        ? `${Math.max(finals.blueWins, finals.redWins)}-${Math.min(finals.blueWins, finals.redWins)}`
        : null;

    return (
      <div
        className="series-card"
        onMouseEnter={() => {
          if (champTeam) setHoveredParticipantId(champTeam.id);
        }}
        onMouseLeave={() => {
          if (champTeam) {
            setHoveredParticipantId((cur) => (cur === champTeam.id ? null : cur));
          }
        }}
        style={{
          width: '100%',
          borderColor: champTeam
            ? isHovered
              ? champTeam.color
              : 'var(--accent-amber)'
            : undefined,
          background: champTeam ? 'var(--row-warning)' : undefined,
          boxShadow: isHovered && champTeam ? `0 0 0 1px ${champTeam.color}` : undefined,
        }}
      >
        <div className="series-header">
          <span>Season {activeWorlds.season}</span>
          <span
            className="badge"
            style={{
              background: champTeam ? 'var(--accent-amber)' : 'var(--bg-surface)',
              color: champTeam ? '#fff' : 'var(--text-muted)',
              border: champTeam ? 'none' : '1px solid var(--border)',
              fontSize: 10,
            }}
          >
            WORLDS CHAMP
          </span>
        </div>
        <div
          style={{
            padding: '13px 12px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            gap: 6,
          }}
        >
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: '50%',
              background: champTeam ? champTeam.color : 'var(--bg-surface-alt)',
              border: champTeam ? 'none' : '1px solid var(--border-strong)',
              color: champTeam ? '#fff' : 'var(--text-muted)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: champTeam ? 'var(--shadow-sm)' : 'none',
            }}
          >
            <Trophy size={19} />
          </div>

          {champTeam ? (
            <>
              <div className="row-wrap" style={{ justifyContent: 'center', gap: 5 }}>
                <RegionPill region={champTeam.region} />
                <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text-muted)' }}>
                  {champTeam.seedLabel}
                </span>
              </div>
              {champTeam.tid !== undefined ? (
                <button
                  type="button"
                  className="player-link"
                  style={{ fontWeight: 800, fontSize: 14, lineHeight: 1.2, textAlign: 'center' }}
                  onClick={() => onSelectTeam(champTeam.tid!)}
                >
                  {champTeam.name}
                </button>
              ) : (
                <div style={{ fontWeight: 800, fontSize: 14, lineHeight: 1.2 }}>
                  {champTeam.name}
                </div>
              )}
              {scoreStr && (
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', fontWeight: 600 }}>
                  Grand Finals ({scoreStr})
                </div>
              )}
              {activeWorlds.finalsMvpIgn && (
                <div style={{ fontSize: 11.5 }}>
                  <span style={{ color: 'var(--text-muted)' }}>FMVP: </span>
                  <strong>{activeWorlds.finalsMvpIgn}</strong>
                </div>
              )}
            </>
          ) : (
            <div style={{ fontSize: 12, color: 'var(--text-muted)', fontStyle: 'italic' }}>
              Awaiting Worlds Champion
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderInlineBoxScoreTable = (
    teamBox: GameTeamBox,
    teamMeta: InternationalTeam | undefined,
    side: 'BLUE' | 'RED',
    mvpPid: number
  ) => {
    const isBlue = side === 'BLUE';
    const isUser = Boolean(teamMeta?.tid !== undefined && teamMeta.tid === state.userTid);

    return (
      <div className="card" style={{ padding: '10px 12px' }}>
        <div className="card-title" style={{ marginBottom: 8 }}>
          <div className="row-wrap" style={{ gap: 6 }}>
            <span
              className="badge"
              style={{
                background: isBlue ? 'var(--accent-blue)' : 'var(--accent-red)',
                color: '#fff',
              }}
            >
              {side}
            </span>
            {teamMeta && <RegionPill region={teamMeta.region} />}
            {teamMeta && <span className="team-dot" style={{ background: teamMeta.color }} />}
            <span style={{ fontWeight: 800 }}>{teamMeta?.name ?? `${side} Side`}</span>
            {teamMeta && (
              <span style={{ fontSize: 11.5, color: 'var(--text-muted)', fontWeight: 600 }}>
                ({teamMeta.seedLabel})
              </span>
            )}
            {teamBox.won && (
              <span
                className="badge"
                style={{ background: 'var(--row-success)', color: 'var(--accent-green)' }}
              >
                WIN
              </span>
            )}
          </div>
          <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>
            {teamBox.kills}/{teamBox.deaths}/{teamBox.assists} · {formatGoldShort(teamBox.gold)}g ·{' '}
            {teamBox.towers}T · {teamBox.dragons}D · {teamBox.barons}B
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
                <th className="num">KDA</th>
                <th className="num">CS</th>
                <th className="num">CSD@15</th>
                <th className="num">GD@15</th>
                <th className="num">Damage</th>
                <th className="num">DPM</th>
                <th className="num">DMG%</th>
                <th className="num">KP%</th>
                <th className="num">Vision</th>
                <th className="num">MVP</th>
              </tr>
            </thead>
            <tbody>
              {teamBox.players.map((pb: GamePlayerBox) => {
                const isMvp = pb.pid === mvpPid;
                return (
                  <tr key={pb.pid} className={isUser ? 'row-user' : ''}>
                    <td className="sticky-col">
                      <div className="row-wrap" style={{ gap: 5, flexWrap: 'nowrap' }}>
                        <span style={{ fontWeight: 700 }}>{pb.ign}</span>
                        {isMvp && (
                          <span title="Game MVP" style={{ display: 'inline-flex', color: '#eab308' }}>
                            <Star size={12} fill="#eab308" />
                          </span>
                        )}
                      </div>
                    </td>
                    <td>
                      <span className="badge role-badge" style={{ background: ROLE_BG[pb.role] }}>
                        {pb.role}
                      </span>
                    </td>
                    <td style={{ fontWeight: 600 }}>{pb.champName}</td>
                    <td className="num">
                      {pb.kills}/{pb.deaths}/{pb.assists}
                    </td>
                    <td className="num" style={{ fontWeight: 700 }}>
                      {formatKda(pb.kills, pb.deaths, pb.assists)}
                    </td>
                    <td className="num">{pb.cs}</td>
                    <td
                      className="num"
                      style={{
                        color:
                          pb.csDiff15 > 0
                            ? 'var(--accent-green)'
                            : pb.csDiff15 < 0
                              ? 'var(--accent-red)'
                              : undefined,
                        fontWeight: 600,
                      }}
                    >
                      {formatSigned(pb.csDiff15)}
                    </td>
                    <td
                      className="num"
                      style={{
                        color:
                          pb.goldDiff15 > 0
                            ? 'var(--accent-green)'
                            : pb.goldDiff15 < 0
                              ? 'var(--accent-red)'
                              : undefined,
                        fontWeight: 600,
                      }}
                    >
                      {formatSigned(pb.goldDiff15)}
                    </td>
                    <td className="num">{pb.damage.toLocaleString()}</td>
                    <td className="num">{pb.dpm}</td>
                    <td className="num">{formatPct(pb.damageShare)}</td>
                    <td className="num">{formatPct(pb.kp)}</td>
                    <td className="num">{pb.visionScore}</td>
                    <td className="num" style={{ fontWeight: 700 }}>
                      {pb.mvpScore.toFixed(1)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  const renderInlineWorldsGamePanel = () => {
    if (!selectedBoxScore) return null;
    const { game, series, blueP, redP } = selectedBoxScore;
    const existsInLeagueGames = state.games.some((g) => g.gid === game.gid);

    // Compact SVG Gold Differential Timeline geometry
    const svgW = 720;
    const svgH = 160;
    const padL = 46;
    const padR = 14;
    const padT = 12;
    const padB = 22;
    const plotW = svgW - padL - padR;
    const plotH = svgH - padT - padB;
    const zeroY = padT + plotH / 2;

    const pts = game.goldTimeline.length > 0 ? game.goldTimeline : [{ min: 0, diff: 0 }];
    const maxMin = Math.max(20, game.durationMin, pts[pts.length - 1]?.min ?? 25);
    const maxAbsDiff = pts.reduce((m, pt) => Math.max(m, Math.abs(pt.diff)), 2500);
    const yBound = Math.ceil(maxAbsDiff / 1000) * 1000;
    const toX = (min: number) => padL + (min / maxMin) * plotW;
    const toY = (diff: number) => zeroY - (diff / yBound) * (plotH / 2);

    const linePoints = pts.map((pt) => `${toX(pt.min).toFixed(1)},${toY(pt.diff).toFixed(1)}`).join(' ');
    const areaPoints =
      pts.length > 0
        ? `${toX(pts[0].min).toFixed(1)},${zeroY} ${linePoints} ${toX(pts[pts.length - 1].min).toFixed(1)},${zeroY}`
        : '';
    const clipId = `worlds-gold-${game.gid}`;

    return (
      <div
        ref={boxPanelRef}
        className="card"
        style={{
          borderColor: 'var(--accent-blue)',
          boxShadow: 'var(--shadow-md)',
        }}
      >
        {/* Panel Header */}
        <div
          className="page-header"
          style={{
            marginBottom: 10,
            paddingBottom: 10,
            borderBottom: '1px solid var(--border)',
          }}
        >
          <div>
            <div className="row-wrap" style={{ gap: 8 }}>
              <span className="badge" style={{ background: 'var(--accent-blue)', color: '#fff' }}>
                {game.roundName ?? series?.roundName ?? 'Worlds'} · Game {game.gameNumber ?? 1}
              </span>
              <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 700 }}>
                Duration: {formatDuration(game.durationMin)}
              </span>
            </div>
            <div style={{ fontSize: 16, fontWeight: 800, marginTop: 4 }}>
              <span style={{ color: 'var(--accent-blue)' }}>
                {blueP?.name ?? 'Blue Side'} ({game.blue.kills})
              </span>
              <span style={{ margin: '0 8px', color: 'var(--text-muted)' }}>vs</span>
              <span style={{ color: 'var(--accent-red)' }}>
                {redP?.name ?? 'Red Side'} ({game.red.kills})
              </span>
            </div>
          </div>

          <div className="row-wrap" style={{ gap: 6 }}>
            {series && series.gids.length > 1 && (
              <div className="row-wrap" style={{ gap: 4 }}>
                {series.gids.map((gid, i) => (
                  <button
                    key={gid}
                    type="button"
                    className={`btn btn-sm ${gid === game.gid ? 'btn-primary' : ''}`}
                    onClick={() => setSelectedBoxGid(gid)}
                  >
                    G{i + 1}
                  </button>
                ))}
              </div>
            )}
            {existsInLeagueGames && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onSelectGame(game.gid)}
              >
                Full Game View
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setSelectedBoxGid(null)}
              aria-label="Close Worlds game box score"
            >
              <X size={14} />
              Close
            </button>
          </div>
        </div>

        {/* Picks & Bans Strip */}
        <div
          className="grid-2"
          style={{
            marginBottom: 12,
            padding: '8px 10px',
            background: 'var(--bg-surface-alt)',
            borderRadius: 'var(--radius)',
            fontSize: 12,
          }}
        >
          <div>
            <div>
              <strong style={{ color: 'var(--accent-blue)' }}>{blueP?.abbrev ?? 'BLU'} Picks:</strong>{' '}
              {game.blue.picks.join(', ')}
            </div>
            <div style={{ color: 'var(--text-muted)', marginTop: 2 }}>
              <strong>Bans:</strong> {game.blue.bans.join(', ')}
            </div>
          </div>
          <div>
            <div>
              <strong style={{ color: 'var(--accent-red)' }}>{redP?.abbrev ?? 'RED'} Picks:</strong>{' '}
              {game.red.picks.join(', ')}
            </div>
            <div style={{ color: 'var(--text-muted)', marginTop: 2 }}>
              <strong>Bans:</strong> {game.red.bans.join(', ')}
            </div>
          </div>
        </div>

        {/* 10-Player Box Scores */}
        <div className="stack" style={{ gap: 10 }}>
          {renderInlineBoxScoreTable(game.blue, blueP, 'BLUE', game.mvpPid)}
          {renderInlineBoxScoreTable(game.red, redP, 'RED', game.mvpPid)}
        </div>

        {/* Gold Diff Chart + Play-by-Play Side-by-Side / Stacked */}
        <div className="grid-2" style={{ marginTop: 12 }}>
          <div className="card" style={{ padding: '10px 12px' }}>
            <div className="card-title" style={{ marginBottom: 6 }}>
              <span>Gold Differential Timeline</span>
              <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>
                Final: {formatGoldDiffShort(game.blue.gold - game.red.gold)}
              </span>
            </div>
            <svg
              viewBox={`0 0 ${svgW} ${svgH}`}
              style={{ width: '100%', height: 'auto', display: 'block' }}
              role="img"
              aria-label="Worlds game gold differential chart"
            >
              <defs>
                <clipPath id={`${clipId}-above`}>
                  <rect x={padL} y={padT} width={plotW} height={Math.max(0, zeroY - padT)} />
                </clipPath>
                <clipPath id={`${clipId}-below`}>
                  <rect
                    x={padL}
                    y={zeroY}
                    width={plotW}
                    height={Math.max(0, padT + plotH - zeroY)}
                  />
                </clipPath>
              </defs>
              <line
                x1={padL}
                y1={padT}
                x2={svgW - padR}
                y2={padT}
                stroke="var(--border)"
                strokeDasharray="3 3"
              />
              <line
                x1={padL}
                y1={padT + plotH}
                x2={svgW - padR}
                y2={padT + plotH}
                stroke="var(--border)"
                strokeDasharray="3 3"
              />
              <line
                x1={padL}
                y1={zeroY}
                x2={svgW - padR}
                y2={zeroY}
                stroke="var(--border-strong)"
                strokeWidth={1.5}
              />
              <text
                x={padL - 5}
                y={padT + 4}
                textAnchor="end"
                fontSize="10"
                fill="var(--accent-blue)"
                fontWeight="700"
              >
                +{formatGoldShort(yBound)}
              </text>
              <text x={padL - 5} y={zeroY + 4} textAnchor="end" fontSize="10" fill="var(--text-muted)">
                0
              </text>
              <text
                x={padL - 5}
                y={padT + plotH + 3}
                textAnchor="end"
                fontSize="10"
                fill="var(--accent-red)"
                fontWeight="700"
              >
                -{formatGoldShort(yBound)}
              </text>
              <text x={padL} y={svgH - 5} textAnchor="start" fontSize="10" fill="var(--text-muted)">
                0m
              </text>
              <text
                x={svgW - padR}
                y={svgH - 5}
                textAnchor="end"
                fontSize="10"
                fill="var(--text-muted)"
              >
                {Math.round(maxMin)}m
              </text>
              {pts.length > 1 && (
                <>
                  <polygon
                    points={areaPoints}
                    fill="var(--accent-blue)"
                    fillOpacity={0.22}
                    clipPath={`url(#${clipId}-above)`}
                  />
                  <polyline
                    points={linePoints}
                    fill="none"
                    stroke="var(--accent-blue)"
                    strokeWidth={2}
                    clipPath={`url(#${clipId}-above)`}
                  />
                  <polygon
                    points={areaPoints}
                    fill="var(--accent-red)"
                    fillOpacity={0.22}
                    clipPath={`url(#${clipId}-below)`}
                  />
                  <polyline
                    points={linePoints}
                    fill="none"
                    stroke="var(--accent-red)"
                    strokeWidth={2}
                    clipPath={`url(#${clipId}-below)`}
                  />
                </>
              )}
            </svg>
          </div>

          <div className="card" style={{ padding: '10px 12px' }}>
            <div className="card-title" style={{ marginBottom: 6 }}>
              <span>Play-by-Play Log</span>
              <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>
                {game.playByPlay.length} events
              </span>
            </div>
            <div
              style={{
                maxHeight: 240,
                overflowY: 'auto',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius)',
              }}
            >
              {game.playByPlay.map((ev, idx) => {
                const meta = EVENT_META[ev.type];
                const evTeam =
                  ev.tid < 0
                    ? undefined
                    : ev.tid === game.blue.tid
                      ? blueP
                      : ev.tid === game.red.tid
                        ? redP
                        : undefined;
                return (
                  <div
                    key={`${ev.minute}-${ev.type}-${idx}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      padding: '6px 8px',
                      borderBottom: '1px solid var(--border)',
                      fontSize: 12,
                    }}
                  >
                    <div className="row-wrap" style={{ gap: 6, flex: 1, minWidth: 0 }}>
                      <span
                        style={{
                          fontWeight: 800,
                          fontVariantNumeric: 'tabular-nums',
                          minWidth: 28,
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
                          minWidth: 70,
                          justifyContent: 'center',
                          fontSize: 10,
                        }}
                      >
                        {meta.label}
                      </span>
                      {evTeam && <span className="team-dot" style={{ background: evTeam.color }} />}
                      <span style={{ flex: 1, minWidth: 120 }}>{ev.text}</span>
                    </div>
                    <span
                      style={{
                        fontVariantNumeric: 'tabular-nums',
                        fontWeight: 700,
                        fontSize: 11.5,
                        whiteSpace: 'nowrap',
                        color:
                          ev.goldDiff > 0
                            ? 'var(--accent-blue)'
                            : ev.goldDiff < 0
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
      </div>
    );
  };

  const renderProjectedQualifiers = () => {
    const prl1 = projectedPrlQualifiers[0];
    const prl2 = projectedPrlQualifiers[1];
    const prl3 = projectedPrlQualifiers[2];
    const [lck1, lck2, lpl1, lec1, pcs1] = internationalRivals;

    const projectedMatchups = [
      { label: 'Projected QF 1', blue: prl1?.team.name ?? 'PRL #1', blueSeed: 'PRL #1', red: pcs1?.name ?? 'PCS #1', redSeed: pcs1?.seedLabel ?? 'PCS #1' },
      { label: 'Projected QF 2', blue: lpl1?.name ?? 'LPL #1', blueSeed: lpl1?.seedLabel ?? 'LPL #1', red: lec1?.name ?? 'LEC #1', redSeed: lec1?.seedLabel ?? 'LEC #1' },
      { label: 'Projected QF 3', blue: lck1?.name ?? 'LCK #1', blueSeed: lck1?.seedLabel ?? 'LCK #1', red: prl3?.team.name ?? 'PRL #3', redSeed: 'PRL #3' },
      { label: 'Projected QF 4', blue: prl2?.team.name ?? 'PRL #2', blueSeed: 'PRL #2', red: lck2?.name ?? 'LCK #2', redSeed: lck2?.seedLabel ?? 'LCK #2' },
    ];

    return (
      <div className="stack">
        <div
          className="card"
          style={{
            borderLeft: '4px solid var(--accent-blue)',
            background: 'var(--row-user)',
          }}
        >
          <div className="row-wrap" style={{ justifyContent: 'space-between', gap: 10 }}>
            <div>
              <div style={{ fontWeight: 800, fontSize: 15 }}>
                Projected Worlds Qualifiers — Season {state.season}
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
                Top 3 PRL teams (Champion, Runner-Up, top Semifinalist) qualify to battle the 5
                international powerhouses in an 8-team Best-of-5 Knockout Bracket after Playoffs.
              </div>
            </div>
            <span className="badge" style={{ background: 'var(--accent-blue)', color: '#fff' }}>
              LIVE PROJECTION
            </span>
          </div>
        </div>

        {/* Projected QF Matchups Preview */}
        <div className="grid-4">
          {projectedMatchups.map((m) => (
            <div key={m.label} className="series-card">
              <div className="series-header">
                <span>{m.label}</span>
                <span>Bo5</span>
              </div>
              <div className="series-team" style={{ padding: '6px 9px' }}>
                <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 700 }}>
                  {m.blueSeed}
                </span>
                <span style={{ fontWeight: 700, fontSize: 12.5 }}>{m.blue}</span>
              </div>
              <div className="series-team" style={{ padding: '6px 9px', borderBottom: 'none' }}>
                <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 700 }}>
                  {m.redSeed}
                </span>
                <span style={{ fontWeight: 700, fontSize: 12.5 }}>{m.red}</span>
              </div>
            </div>
          ))}
        </div>

        {/* Top 3 PRL Qualifiers */}
        <div className="card">
          <div className="card-title">
            <span>Projected PRL Representatives (Top 3)</span>
            <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>
              Based on {state.phase === 'PLAYOFFS' ? 'Playoffs & Standings' : 'Current Standings'}
            </span>
          </div>
          <div className="grid-3">
            {projectedPrlQualifiers.map(({ seedLabel, team, starters }) => {
              const isUser = team.tid === state.userTid;
              return (
                <div
                  key={team.tid}
                  className="card"
                  style={{
                    padding: 12,
                    borderColor: isUser ? 'var(--accent-blue)' : undefined,
                    background: isUser ? 'var(--row-user)' : 'var(--bg-surface-alt)',
                  }}
                >
                  <div className="row-wrap" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                    <div className="row-wrap" style={{ gap: 6 }}>
                      <RegionPill region={team.region} />
                      <span className="badge" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
                        {seedLabel}
                      </span>
                      <TeamLogo
                        abbrev={team.abbrev}
                        color={team.color}
                        secondaryColor={team.secondaryColor}
                        icon={team.icon}
                        size={19}
                      />
                      <button
                        type="button"
                        className="player-link"
                        style={{ fontSize: 13.5 }}
                        onClick={() => onSelectTeam(team.tid)}
                      >
                        {team.name}
                      </button>
                    </div>
                    <span className="badge" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
                      {team.wins}-{team.losses} · {team.teamOvr} OVR
                    </span>
                  </div>

                  <div className="stack" style={{ gap: 4 }}>
                    {starters.map((p, idx) => (
                      <div
                        key={p.pid}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          fontSize: 12,
                          padding: '3px 6px',
                          background: 'var(--bg-surface)',
                          borderRadius: 4,
                          border: '1px solid var(--border)',
                        }}
                      >
                        <div className="row-wrap" style={{ gap: 6 }}>
                          <span
                            className="badge role-badge"
                            style={{ background: ROLE_BG[ROLES[idx] ?? p.role], fontSize: 10 }}
                          >
                            {ROLES[idx] ?? p.role}
                          </span>
                          <span style={{ fontWeight: 700 }}>{p.ign}</span>
                        </div>
                        <span className={getRatingColor(p.ratings.ovr)} style={{ fontWeight: 800 }}>
                          {p.ratings.ovr}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 5 International Powerhouses */}
        <div className="card">
          <div className="card-title">
            <span>5 International Powerhouses Waiting at Worlds</span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setActiveTab('rivals')}
            >
              Inspect Full Rosters
            </button>
          </div>
          <div className="table-wrap">
            <table className="z-table">
              <thead>
                <tr>
                  <th className="sticky-col">Team</th>
                  <th>Region</th>
                  <th>Seed</th>
                  <th className="num">Team OVR</th>
                  <th className="num">Worlds Titles</th>
                  <th>Star Carries</th>
                </tr>
              </thead>
              <tbody>
                {internationalRivals.map((r) => {
                  const ovr = avgStarterOvr(r);
                  const topTwo = [...r.starters]
                    .sort((a, b) => b.ratings.ovr - a.ratings.ovr)
                    .slice(0, 2);
                  return (
                    <tr key={r.id}>
                      <td className="sticky-col">
                        <div className="row-wrap" style={{ gap: 6, flexWrap: 'nowrap' }}>
                          <TeamLogo
                            abbrev={r.abbrev}
                            color={r.color}
                            secondaryColor={r.secondaryColor}
                            icon={r.icon}
                            size={19}
                          />
                          <span style={{ fontWeight: 700 }}>{r.name}</span>
                          <span style={{ color: 'var(--text-muted)', fontSize: 11.5 }}>
                            ({r.abbrev})
                          </span>
                        </div>
                      </td>
                      <td>
                        <RegionPill region={r.region} />
                      </td>
                      <td style={{ fontWeight: 700 }}>{r.seedLabel}</td>
                      <td className="num">
                        <span className={getRatingColor(ovr)} style={{ fontWeight: 800 }}>
                          {ovr}
                        </span>
                      </td>
                      <td className="num" style={{ fontWeight: 700 }}>
                        {r.worldsTitles}
                      </td>
                      <td style={{ fontSize: 12 }}>
                        {topTwo.map((p) => `${p.ign} (${p.role} ${p.ratings.ovr})`).join(' · ')}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  };

  const renderBracketTab = () => {
    const champParticipant =
      activeWorlds?.championId ? participantMap.get(activeWorlds.championId) : undefined;
    const finalsScore =
      finals && finals.winnerId
        ? `${Math.max(finals.blueWins, finals.redWins)}-${Math.min(finals.blueWins, finals.redWins)}`
        : null;
    const finalsRunnerUp =
      finals && finals.winnerId
        ? participantMap.get(
            finals.winnerId === finals.blueId ? finals.redId : finals.blueId
          )
        : undefined;

    return (
      <div className="stack">
        {/* Season Selector & Top Actions */}
        {(availableSeasons.length > 0 || isViewingLiveWorlds) && (
          <div
            className="card"
            style={{
              padding: '10px 14px',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
            }}
          >
            <div className="row-wrap" style={{ gap: 8 }}>
              <Calendar size={14} style={{ color: 'var(--text-muted)' }} />
              <label
                htmlFor="worlds-season-select"
                style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}
              >
                Tournament:
              </label>
              <select
                id="worlds-season-select"
                className="select"
                value={selectedSeasonKey}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedBoxGid(null);
                  setHoveredParticipantId(null);
                  setSelectedSeasonKey(val === 'projected' ? 'projected' : Number(val));
                }}
                style={{ minHeight: 32 }}
              >
                {!state.worlds && !isOffseason && (
                  <option value="projected">Season {state.season} (Projected Qualifiers)</option>
                )}
                {availableSeasons.map((yr) => {
                  const isLive = Boolean(
                    state.worlds && state.worlds.season === yr && !state.worlds.completed
                  );
                  return (
                    <option key={yr} value={yr}>
                      Season {yr} Worlds {isLive ? '(Live)' : '(Completed)'}
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="row-wrap" style={{ gap: 8 }}>
              {activeWorlds && (
                <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>
                  {activeWorlds.completed
                    ? `Champion: ${activeWorlds.championName ?? '—'}`
                    : `${activeWorlds.games.length} Games Played`}
                </span>
              )}
            </div>
          </div>
        )}

        {!activeWorlds ? (
          renderProjectedQualifiers()
        ) : (
          <>
            {/* Worlds Champion Banner when Completed */}
            {activeWorlds.completed && champParticipant && (
              <div
                className="card"
                style={{
                  borderColor: 'var(--accent-amber)',
                  background: 'var(--row-warning)',
                }}
              >
                <div
                  className="row-wrap"
                  style={{ justifyContent: 'space-between', alignItems: 'center', gap: 12 }}
                >
                  <div className="row-wrap" style={{ gap: 12 }}>
                    <div
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: '50%',
                        background: champParticipant.color,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: '#fff',
                        flexShrink: 0,
                        boxShadow: 'var(--shadow-sm)',
                      }}
                    >
                      <Trophy size={22} />
                    </div>
                    <div>
                      <div
                        className="row-wrap"
                        style={{
                          gap: 6,
                          fontSize: 11,
                          fontWeight: 800,
                          textTransform: 'uppercase',
                          letterSpacing: 0.6,
                          color: 'var(--accent-amber)',
                        }}
                      >
                        <span>Season {activeWorlds.season} Worlds Champions</span>
                        <RegionPill region={champParticipant.region} />
                      </div>
                      <div style={{ fontSize: 20, fontWeight: 800 }}>
                        {champParticipant.name}{' '}
                        {finalsRunnerUp && finalsScore && (
                          <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-muted)' }}>
                            def. {finalsRunnerUp.name} ({finalsScore})
                          </span>
                        )}
                      </div>
                      {activeWorlds.finalsMvpIgn && (
                        <div style={{ fontSize: 13, marginTop: 2 }}>
                          Worlds Finals MVP: <strong>{activeWorlds.finalsMvpIgn}</strong>
                        </div>
                      )}
                    </div>
                  </div>

                  {finals && finals.gids.length > 0 && (
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() =>
                        setSelectedBoxGid(finals.gids[finals.gids.length - 1])
                      }
                    >
                      Finals Box Score
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* 8-Team SVG-Connected Worlds Bracket Diagram */}
            <div className="card" style={{ padding: '14px 14px 18px' }}>
              <div className="card-title" style={{ marginBottom: 12 }}>
                <span>Season {activeWorlds.season} Worlds Knockout Bracket (8-Team Bo5)</span>
                <span
                  className="badge desktop-only-hint"
                  style={{
                    background: 'var(--bg-surface-alt)',
                    border: '1px solid var(--border)',
                    color: 'var(--text-muted)',
                    fontWeight: 600,
                  }}
                >
                  <span className="hint-mouse">Hover team to trace path · Click G1–G5 for Box Score</span>
                  <span className="hint-touch">Tap a team to trace path · Tap G1–G5 for Box Score</span>
                </span>
              </div>

              {/* Phones: rounds stacked top to bottom, because the diagram is 1164px wide */}
              <div className="mobile-only-cards">
                <div className="bracket-round-title">Quarterfinals</div>
                {qf1 && renderWorldsSeriesCard(qf1, 'Quarterfinal 1 (winner to SF1)')}
                {qf2 && renderWorldsSeriesCard(qf2, 'Quarterfinal 2 (winner to SF1)')}
                {qf3 && renderWorldsSeriesCard(qf3, 'Quarterfinal 3 (winner to SF2)')}
                {qf4 && renderWorldsSeriesCard(qf4, 'Quarterfinal 4 (winner to SF2)')}
                <div className="bracket-round-title">Semifinals</div>
                {sf1 && renderWorldsSeriesCard(sf1, 'Semifinal 1')}
                {sf2 && renderWorldsSeriesCard(sf2, 'Semifinal 2')}
                <div className="bracket-round-title">Grand Finals</div>
                {finals && renderWorldsSeriesCard(finals, 'Worlds Grand Finals')}
                {renderChampionCard()}
              </div>

              <div
                className="desktop-only-table"
                style={{
                  width: '100%',
                  overflowX: 'auto',
                  WebkitOverflowScrolling: 'touch',
                  paddingBottom: 6,
                }}
              >
                <div style={{ width: TOTAL_W, minWidth: TOTAL_W }}>
                  {/* Column Headers */}
                  <div style={{ position: 'relative', height: 24, marginBottom: 8 }}>
                    {[
                      { x: COL1_X, w: COL_W, label: 'Quarterfinals (Bo5)' },
                      { x: COL2_X, w: COL_W, label: 'Semifinals (Bo5)' },
                      { x: COL3_X, w: COL_W, label: 'Worlds Grand Finals' },
                      { x: COL4_X, w: CHAMP_W, label: 'Worlds Champion' },
                    ].map((h) => (
                      <div
                        key={h.label}
                        style={{
                          position: 'absolute',
                          left: h.x,
                          width: h.w,
                          fontSize: 11.5,
                          fontWeight: 800,
                          textTransform: 'uppercase',
                          letterSpacing: 0.5,
                          color: 'var(--text-muted)',
                          textAlign: h.x === COL4_X ? 'center' : 'left',
                        }}
                      >
                        {h.label}
                      </div>
                    ))}
                  </div>

                  {/* Bracket Canvas + SVG Elbow Connectors */}
                  <div style={{ position: 'relative', width: TOTAL_W, height: TOTAL_H }}>
                    <svg
                      width={TOTAL_W}
                      height={TOTAL_H}
                      style={{
                        position: 'absolute',
                        inset: 0,
                        pointerEvents: 'none',
                        overflow: 'visible',
                      }}
                    >
                      {connectors
                        .filter((c) => !c.activeForHover)
                        .map((c) => (
                          <g key={c.id}>
                            <path
                              d={buildElbowPath(c.x1, c.y1, c.x2, c.y2)}
                              fill="none"
                              stroke={c.decided ? 'var(--text-muted)' : 'var(--border-strong)'}
                              strokeWidth={c.decided ? 2 : 1.75}
                              opacity={c.decided ? 0.78 : 0.7}
                            />
                            <circle
                              cx={c.x1}
                              cy={c.y1}
                              r={2.5}
                              fill={c.decided ? 'var(--text-muted)' : 'var(--border-strong)'}
                            />
                            <circle
                              cx={c.x2}
                              cy={c.y2}
                              r={2.5}
                              fill={c.decided ? 'var(--text-muted)' : 'var(--border-strong)'}
                            />
                          </g>
                        ))}

                      {connectors
                        .filter((c) => c.activeForHover)
                        .map((c) => (
                          <g key={`${c.id}-hover`}>
                            <path
                              d={buildElbowPath(c.x1, c.y1, c.x2, c.y2)}
                              fill="none"
                              stroke={hoveredColor}
                              strokeWidth={3}
                            />
                            <circle cx={c.x1} cy={c.y1} r={3.5} fill={hoveredColor} />
                            <circle cx={c.x2} cy={c.y2} r={3.5} fill={hoveredColor} />
                          </g>
                        ))}
                    </svg>

                    {/* Column 1: 4 Quarterfinals */}
                    {[
                      { ser: qf1, top: 0, label: 'Quarterfinal 1' },
                      { ser: qf2, top: STEP, label: 'Quarterfinal 2' },
                      { ser: qf3, top: STEP * 2, label: 'Quarterfinal 3' },
                      { ser: qf4, top: STEP * 3, label: 'Quarterfinal 4' },
                    ].map(
                      ({ ser, top, label }) =>
                        ser && (
                          <div
                            key={ser.id}
                            style={{
                              position: 'absolute',
                              left: COL1_X,
                              top,
                              width: COL_W,
                              height: SLOT_H,
                              display: 'flex',
                              alignItems: 'center',
                            }}
                          >
                            {renderWorldsSeriesCard(ser, label)}
                          </div>
                        )
                    )}

                    {/* Column 2: 2 Semifinals */}
                    {[
                      { ser: sf1, top: Y_SF1 - SLOT_H / 2, label: 'Semifinal 1' },
                      { ser: sf2, top: Y_SF2 - SLOT_H / 2, label: 'Semifinal 2' },
                    ].map(
                      ({ ser, top, label }) =>
                        ser && (
                          <div
                            key={ser.id}
                            style={{
                              position: 'absolute',
                              left: COL2_X,
                              top,
                              width: COL_W,
                              height: SLOT_H,
                              display: 'flex',
                              alignItems: 'center',
                            }}
                          >
                            {renderWorldsSeriesCard(ser, label)}
                          </div>
                        )
                    )}

                    {/* Column 3: Worlds Grand Finals */}
                    {finals && (
                      <div
                        style={{
                          position: 'absolute',
                          left: COL3_X,
                          top: Y_FIN - SLOT_H / 2,
                          width: COL_W,
                          height: SLOT_H,
                          display: 'flex',
                          alignItems: 'center',
                        }}
                      >
                        {renderWorldsSeriesCard(finals, 'Worlds Grand Finals')}
                      </div>
                    )}

                    {/* Column 4: Worlds Champion Trophy Card */}
                    <div
                      style={{
                        position: 'absolute',
                        left: COL4_X,
                        top: Y_CHAMP - SLOT_H / 2,
                        width: CHAMP_W,
                        height: SLOT_H,
                        display: 'flex',
                        alignItems: 'center',
                      }}
                    >
                      {renderChampionCard()}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Inline Worlds Game Box Score & Play-by-Play Panel */}
            {renderInlineWorldsGamePanel()}
          </>
        )}
      </div>
    );
  };

  const renderRivalsTab = () => (
    <div className="stack">
      <div className="card">
        <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontWeight: 800, fontSize: 15 }}>
              Persistent International Powerhouses
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
              The 5 global champions that represent LCK, LPL, LEC, and PCS every season at Worlds.
            </div>
          </div>
          <span className="badge" style={{ background: 'var(--bg-surface-alt)', border: '1px solid var(--border)' }}>
            {internationalRivals.length} Global Organizations
          </span>
        </div>
      </div>

      <div className="grid-2">
        {internationalRivals.map((team) => {
          const teamOvr = avgStarterOvr(team);
          return (
            <div
              key={team.id}
              className="card"
              style={{
                borderTop: `3px solid ${team.color}`,
                padding: 14,
              }}
            >
              <div
                className="row-wrap"
                style={{ justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 }}
              >
                <div>
                  <div className="row-wrap" style={{ gap: 6 }}>
                    <RegionPill region={team.region} />
                    <span
                      className="badge"
                      style={{
                        background: 'var(--bg-surface-alt)',
                        border: '1px solid var(--border)',
                        color: 'var(--text-main)',
                      }}
                    >
                      {team.seedLabel}
                    </span>
                    <span className="badge" style={{ background: 'var(--bg-surface-alt)', border: '1px solid var(--border)' }}>
                      OVR <strong style={{ marginLeft: 4 }} className={getRatingColor(teamOvr)}>{teamOvr}</strong>
                    </span>
                  </div>
                  <div className="row-wrap" style={{ gap: 7, marginTop: 6 }}>
                    <span className="team-dot" style={{ background: team.color, width: 11, height: 11 }} />
                    <span style={{ fontSize: 17, fontWeight: 800 }}>{team.name}</span>
                    <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 700 }}>
                      ({team.abbrev})
                    </span>
                  </div>
                </div>

                <div
                  className="badge"
                  style={{
                    background: team.worldsTitles > 0 ? 'var(--row-warning)' : 'var(--bg-surface-alt)',
                    color: team.worldsTitles > 0 ? 'var(--accent-amber)' : 'var(--text-muted)',
                    border: `1px solid ${team.worldsTitles > 0 ? 'var(--accent-amber)' : 'var(--border)'}`,
                    padding: '4px 9px',
                    fontSize: 12,
                    gap: 5,
                  }}
                >
                  <Trophy size={13} />
                  {team.worldsTitles} {team.worldsTitles === 1 ? 'Worlds Title' : 'Worlds Titles'}
                </div>
              </div>

              <div className="table-wrap">
                <table className="z-table">
                  <thead>
                    <tr>
                      <th>Role</th>
                      <th className="sticky-col">IGN</th>
                      <th className="num">Age</th>
                      <th className="num">OVR</th>
                      <th className="num">POT</th>
                    </tr>
                  </thead>
                  <tbody>
                    {team.starters.map((p, idx) => {
                      const slotRole = ROLES[idx] ?? p.role;
                      return (
                        <tr key={p.pid}>
                          <td>
                            <span
                              className="badge role-badge"
                              style={{ background: ROLE_BG[slotRole] }}
                            >
                              {slotRole}
                            </span>
                          </td>
                          <td className="sticky-col" style={{ fontWeight: 700 }}>
                            {p.ign}
                          </td>
                          <td className="num">{p.age}</td>
                          <td className="num">
                            <span className={getRatingColor(p.ratings.ovr)} style={{ fontWeight: 800 }}>
                              {p.ratings.ovr}
                            </span>
                          </td>
                          <td className="num">
                            <span className={getRatingColor(p.ratings.pot)} style={{ fontWeight: 700 }}>
                              {p.ratings.pot}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  const renderHistoryTab = () => {
    if (historyList.length === 0) {
      return (
        <div className="card" style={{ textAlign: 'center', padding: '32px 16px' }}>
          <History size={28} style={{ color: 'var(--text-muted)', marginBottom: 8 }} />
          <div style={{ fontWeight: 800, fontSize: 16 }}>No Completed Worlds Tournaments Yet</div>
          <p style={{ color: 'var(--text-muted)', fontSize: 13, margin: '6px auto 0', maxWidth: 440 }}>
            Complete the regional Playoffs and finish the Season {state.season} Worlds Championship to
            record history in the global trophy ledger.
          </p>
        </div>
      );
    }

    // Region title tally
    const regionCounts = new Map<Region, number>();
    for (const w of historyList) {
      const champ = w.participants.find((p) => p.id === w.championId);
      if (champ) {
        regionCounts.set(champ.region, (regionCounts.get(champ.region) ?? 0) + 1);
      }
    }

    return (
      <div className="stack">
        {/* Region Title Tally */}
        <div className="card">
          <div className="card-title">
            <span>Worlds Titles by Region</span>
            <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>
              {historyList.length} {historyList.length === 1 ? 'Tournament' : 'Tournaments'}
            </span>
          </div>
          <div className="row-wrap" style={{ gap: 10 }}>
            {Array.from(regionCounts.entries())
              .sort((a, b) => b[1] - a[1])
              .map(([region, count]) => (
                <div
                  key={region}
                  className="kpi-tile"
                  style={{
                    minWidth: 110,
                    padding: '8px 12px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                  }}
                >
                  <RegionPill region={region} />
                  <span style={{ fontSize: 18, fontWeight: 800 }}>{count}</span>
                </div>
              ))}
          </div>
        </div>

        {/* Desktop Table */}
        <div className="desktop-only-table table-wrap">
          <table className="z-table">
            <thead>
              <tr>
                <th className="sticky-col">Season</th>
                <th>Worlds Champion</th>
                <th>Region</th>
                <th>Finals MVP</th>
                <th>PRL Best Finish</th>
                <th className="num">Bracket</th>
              </tr>
            </thead>
            <tbody>
              {historyList.map((w) => {
                const champ = w.participants.find((p) => p.id === w.championId);
                const isPrlChamp = Boolean(champ && champ.tid !== undefined);
                const prlFinish = getPrlBestFinish(w);

                return (
                  <tr key={w.season}>
                    <td className="sticky-col" style={{ fontWeight: 800 }}>
                      Season {w.season}
                    </td>
                    <td>
                      <div className="row-wrap" style={{ gap: 6, flexWrap: 'nowrap' }}>
                        {champ && <span className="team-dot" style={{ background: champ.color }} />}
                        {isPrlChamp && champ?.tid !== undefined ? (
                          <button
                            type="button"
                            className="player-link"
                            onClick={() => onSelectTeam(champ.tid!)}
                          >
                            {champ.name}
                          </button>
                        ) : (
                          <span style={{ fontWeight: 700 }}>
                            {champ?.name ?? w.championName ?? '—'}
                          </span>
                        )}
                        {champ && (
                          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                            ({champ.seedLabel})
                          </span>
                        )}
                      </div>
                    </td>
                    <td>{champ ? <RegionPill region={champ.region} /> : '—'}</td>
                    <td style={{ fontWeight: 700 }}>{w.finalsMvpIgn ?? '—'}</td>
                    <td style={{ fontWeight: isPrlChamp ? 800 : 600, color: isPrlChamp ? 'var(--accent-green)' : undefined }}>
                      {prlFinish}
                    </td>
                    <td className="num">
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => {
                          setSelectedSeasonKey(w.season);
                          setSelectedBoxGid(null);
                          setActiveTab('bracket');
                        }}
                      >
                        View Bracket
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Mobile Cards */}
        <div className="mobile-only-cards">
          {historyList.map((w) => {
            const champ = w.participants.find((p) => p.id === w.championId);
            const isPrlChamp = Boolean(champ && champ.tid !== undefined);
            const prlFinish = getPrlBestFinish(w);

            return (
              <div key={w.season} className="card">
                <div className="row-wrap" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                  <span style={{ fontWeight: 800, fontSize: 15 }}>Season {w.season}</span>
                  {champ && <RegionPill region={champ.region} />}
                </div>
                <div className="row-wrap" style={{ gap: 6, marginBottom: 6 }}>
                  <Trophy size={15} style={{ color: 'var(--accent-amber)' }} />
                  {champ && <span className="team-dot" style={{ background: champ.color }} />}
                  {isPrlChamp && champ?.tid !== undefined ? (
                    <button
                      type="button"
                      className="player-link"
                      style={{ fontSize: 14 }}
                      onClick={() => onSelectTeam(champ.tid!)}
                    >
                      {champ.name}
                    </button>
                  ) : (
                    <strong style={{ fontSize: 14 }}>{champ?.name ?? w.championName ?? '—'}</strong>
                  )}
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                  Finals MVP: <strong style={{ color: 'var(--text-main)' }}>{w.finalsMvpIgn ?? '—'}</strong>
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
                  PRL Best Finish:{' '}
                  <strong style={{ color: isPrlChamp ? 'var(--accent-green)' : 'var(--text-main)' }}>
                    {prlFinish}
                  </strong>
                </div>
                <div style={{ marginTop: 8 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      setSelectedSeasonKey(w.season);
                      setSelectedBoxGid(null);
                      setActiveTab('bracket');
                    }}
                  >
                    View Bracket
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="stack">
      {/* Page Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Globe size={22} style={{ color: 'var(--accent-blue)' }} />
            Worlds Championship
          </h1>
          <p className="page-subtitle">
            Global 8-team Best-of-5 showdown: Top 3 PRL seeds vs LCK, LPL, LEC, and PCS champions.
          </p>
        </div>

        {isViewingLiveWorlds && (
          <button
            type="button"
            className="btn btn-success"
            onClick={onSimRemainingWorlds}
          >
            <FastForward size={15} />
            Sim Remaining Worlds
          </button>
        )}
      </div>

      {/* Navigation Tabs */}
      <div className="tabs" role="tablist" aria-label="Worlds Championship tabs">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'bracket'}
          className={`tab-btn ${activeTab === 'bracket' ? 'active' : ''}`}
          onClick={() => setActiveTab('bracket')}
        >
          <span className="row-wrap" style={{ gap: 6 }}>
            <Trophy size={14} />
            Worlds Bracket
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'rivals'}
          className={`tab-btn ${activeTab === 'rivals' ? 'active' : ''}`}
          onClick={() => setActiveTab('rivals')}
        >
          <span className="row-wrap" style={{ gap: 6 }}>
            <Swords size={14} />
            International Rivals
            <span
              className="badge"
              style={{
                background: 'var(--bg-surface-alt)',
                border: '1px solid var(--border)',
                color: 'var(--text-muted)',
              }}
            >
              {internationalRivals.length}
            </span>
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'history'}
          className={`tab-btn ${activeTab === 'history' ? 'active' : ''}`}
          onClick={() => setActiveTab('history')}
        >
          <span className="row-wrap" style={{ gap: 6 }}>
            <History size={14} />
            Worlds History
            <span
              className="badge"
              style={{
                background: 'var(--bg-surface-alt)',
                border: '1px solid var(--border)',
                color: 'var(--text-muted)',
              }}
            >
              {historyList.length}
            </span>
          </span>
        </button>
      </div>

      {activeTab === 'bracket' && renderBracketTab()}
      {activeTab === 'rivals' && renderRivalsTab()}
      {activeTab === 'history' && renderHistoryTab()}
    </div>
  );
};
