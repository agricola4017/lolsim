import React, { useEffect, useMemo, useState } from 'react';
import { Award, Calendar, Eye, FastForward, Play, Sparkles, Trophy } from 'lucide-react';
import { getStandings } from '../engine/league';
import { SeasonSummaryPanel } from '../components/SeasonSummaryPanel';
import { TeamLogo } from '../components/TeamLogo';
import { GameRecord, LeagueState, PlayoffSeries, Team } from '../types';
import { formatPct } from '../utils/format';

export interface PlayoffsViewProps {
  state: LeagueState;
  onSimPlayoffGame: (seriesId: string, openLive?: boolean) => void;
  onSimNextDay: () => void;
  onSelectGame: (gid: number) => void;
  onSelectPlayer: (pid: number) => void;
  onSelectTeam?: (tid: number) => void;
  onSimSeries?: (seriesId: string) => void;
}

type SnapshotStage = 'start' | 'after_qf' | 'after_sf' | 'current';

const COL_W = 264;
const GAP_X = 52;
const CHAMP_GAP_X = 48;
const CHAMP_W = 200;

const COL1_X = 0;
const COL2_X = COL1_X + COL_W + GAP_X; // 316
const COL3_X = COL2_X + COL_W + GAP_X; // 632
const COL4_X = COL3_X + COL_W + CHAMP_GAP_X; // 944
const TOTAL_W = COL4_X + CHAMP_W; // 1144

const SLOT_H = 204;
const SLOT_GAP = 16;
const STEP = SLOT_H + SLOT_GAP; // 220
const TOTAL_H = SLOT_H * 4 + SLOT_GAP * 3; // 864

const Y_BYE1 = SLOT_H / 2; // 102
const Y_QF2 = STEP + SLOT_H / 2; // 322
const Y_BYE2 = STEP * 2 + SLOT_H / 2; // 542
const Y_QF1 = STEP * 3 + SLOT_H / 2; // 762
const Y_SF1 = (Y_BYE1 + Y_QF2) / 2; // 212
const Y_SF2 = (Y_BYE2 + Y_QF1) / 2; // 652
const Y_FIN = (Y_SF1 + Y_SF2) / 2; // 432
const Y_CHAMP = Y_FIN; // 432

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

function maskSeriesForSnapshot(rawSeries: PlayoffSeries[], stage: SnapshotStage): PlayoffSeries[] {
  if (stage === 'current') return rawSeries;

  return rawSeries.map((s) => {
    if (stage === 'start') {
      if (s.round === 0) {
        return { ...s, highWins: 0, lowWins: 0, winnerTid: undefined, gids: [], mvpPid: undefined };
      }
      if (s.round === 1) {
        return {
          ...s,
          lowSeedTid: -1,
          lowSeed: s.id.endsWith('sf1') ? 4 : 3,
          highWins: 0,
          lowWins: 0,
          winnerTid: undefined,
          gids: [],
          mvpPid: undefined,
        };
      }
      return {
        ...s,
        highSeedTid: -1,
        lowSeedTid: -1,
        highSeed: 1,
        lowSeed: 2,
        highWins: 0,
        lowWins: 0,
        winnerTid: undefined,
        gids: [],
        mvpPid: undefined,
      };
    }

    if (stage === 'after_qf') {
      if (s.round === 0) return s;
      if (s.round === 1) {
        return { ...s, highWins: 0, lowWins: 0, winnerTid: undefined, gids: [], mvpPid: undefined };
      }
      return {
        ...s,
        highSeedTid: -1,
        lowSeedTid: -1,
        highSeed: 1,
        lowSeed: 2,
        highWins: 0,
        lowWins: 0,
        winnerTid: undefined,
        gids: [],
        mvpPid: undefined,
      };
    }

    // after_sf
    if (s.round <= 1) return s;
    return { ...s, highWins: 0, lowWins: 0, winnerTid: undefined, gids: [], mvpPid: undefined };
  });
}

function isTeamActiveInSeries(series: PlayoffSeries | undefined, tid: number): boolean {
  if (!series || tid < 0) return false;
  if (series.highSeedTid !== tid && series.lowSeedTid !== tid) return false;
  return series.winnerTid === undefined || series.winnerTid === tid;
}

export const PlayoffsView: React.FC<PlayoffsViewProps> = ({
  state,
  onSimPlayoffGame,
  onSimNextDay,
  onSelectGame,
  onSelectPlayer,
  onSelectTeam,
  onSimSeries,
}) => {
  const [selectedSeason, setSelectedSeason] = useState<number>(state.season);
  const [snapshotStage, setSnapshotStage] = useState<SnapshotStage>('current');
  const [hoveredTid, setHoveredTid] = useState<number | null>(null);
  const [showSummary, setShowSummary] = useState(false);

  useEffect(() => {
    setSelectedSeason(state.season);
    setSnapshotStage('current');
    setShowSummary(false);
  }, [state.season]);

  const availableSeasons = useMemo(() => {
    const set = new Set<number>([state.season]);
    if (state.playoffHistory) {
      for (const key of Object.keys(state.playoffHistory)) {
        const num = Number(key);
        if (!Number.isNaN(num)) set.add(num);
      }
    }
    return [...set].sort((a, b) => b - a);
  }, [state.season, state.playoffHistory]);

  const teamMap = useMemo(() => {
    const map = new Map<number, Team>();
    for (const t of state.teams) map.set(t.tid, t);
    return map;
  }, [state.teams]);

  const playerMap = useMemo(() => {
    return new Map(state.players.map((p) => [p.pid, p]));
  }, [state.players]);

  const gameMap = useMemo(() => {
    const map = new Map<number, GameRecord>();
    for (const g of state.games) map.set(g.gid, g);
    return map;
  }, [state.games]);

  const standings = useMemo(() => getStandings(state), [state]);

  const isCurrentSeason = selectedSeason === state.season;
  const rawSeries: PlayoffSeries[] = useMemo(() => {
    if (isCurrentSeason) return state.playoffs;
    return state.playoffHistory?.[selectedSeason] ?? [];
  }, [isCurrentSeason, selectedSeason, state.playoffs, state.playoffHistory]);

  const isProjectedRegularSeason = isCurrentSeason && rawSeries.length === 0;

  // Snapshot availability for playoffs/completed seasons
  const rawQf1 = rawSeries.find((s) => s.id.endsWith('-qf1') || (s.round === 0 && s.highSeed === 3));
  const rawQf2 = rawSeries.find((s) => s.id.endsWith('-qf2') || (s.round === 0 && s.highSeed === 4));
  const rawSf1 = rawSeries.find((s) => s.id.endsWith('-sf1') || (s.round === 1 && s.highSeed === 1));
  const rawSf2 = rawSeries.find((s) => s.id.endsWith('-sf2') || (s.round === 1 && s.highSeed === 2));

  const qfComplete = Boolean(rawQf1?.winnerTid !== undefined && rawQf2?.winnerTid !== undefined);
  const sfComplete = Boolean(rawSf1?.winnerTid !== undefined && rawSf2?.winnerTid !== undefined);

  const projectedSeries: PlayoffSeries[] = useMemo(() => {
    if (!isProjectedRegularSeason || standings.length < 6) return [];
    const s = standings.slice(0, 6);
    return [
      {
        id: `proj-${state.season}-qf1`,
        round: 0,
        roundName: 'Quarterfinals',
        bestOf: 5,
        highSeedTid: s[2].tid,
        lowSeedTid: s[5].tid,
        highSeed: 3,
        lowSeed: 6,
        highWins: 0,
        lowWins: 0,
        gids: [],
      },
      {
        id: `proj-${state.season}-qf2`,
        round: 0,
        roundName: 'Quarterfinals',
        bestOf: 5,
        highSeedTid: s[3].tid,
        lowSeedTid: s[4].tid,
        highSeed: 4,
        lowSeed: 5,
        highWins: 0,
        lowWins: 0,
        gids: [],
      },
      {
        id: `proj-${state.season}-sf1`,
        round: 1,
        roundName: 'Semifinals',
        bestOf: 5,
        highSeedTid: s[0].tid,
        lowSeedTid: -1,
        highSeed: 1,
        lowSeed: 4,
        highWins: 0,
        lowWins: 0,
        gids: [],
      },
      {
        id: `proj-${state.season}-sf2`,
        round: 1,
        roundName: 'Semifinals',
        bestOf: 5,
        highSeedTid: s[1].tid,
        lowSeedTid: -1,
        highSeed: 2,
        lowSeed: 3,
        highWins: 0,
        lowWins: 0,
        gids: [],
      },
      {
        id: `proj-${state.season}-fin`,
        round: 2,
        roundName: 'Finals',
        bestOf: 5,
        highSeedTid: -1,
        lowSeedTid: -1,
        highSeed: 1,
        lowSeed: 2,
        highWins: 0,
        lowWins: 0,
        gids: [],
      },
    ];
  }, [isProjectedRegularSeason, standings, state.season]);

  const effectiveStage: SnapshotStage = useMemo(() => {
    if (snapshotStage === 'after_sf' && !sfComplete) return qfComplete ? 'after_qf' : 'start';
    if (snapshotStage === 'after_qf' && !qfComplete) return 'start';
    return snapshotStage;
  }, [snapshotStage, qfComplete, sfComplete]);

  const displaySeries = useMemo(() => {
    if (isProjectedRegularSeason) return projectedSeries;
    return maskSeriesForSnapshot(rawSeries, effectiveStage);
  }, [isProjectedRegularSeason, projectedSeries, rawSeries, effectiveStage]);

  const qf1 = displaySeries.find((s) => s.id.endsWith('-qf1') || (s.round === 0 && s.highSeed === 3));
  const qf2 = displaySeries.find((s) => s.id.endsWith('-qf2') || (s.round === 0 && s.highSeed === 4));
  const sf1 = displaySeries.find((s) => s.id.endsWith('-sf1') || (s.round === 1 && s.highSeed === 1));
  const sf2 = displaySeries.find((s) => s.id.endsWith('-sf2') || (s.round === 1 && s.highSeed === 2));
  const finals = displaySeries.find((s) => s.round === 2);

  const actualFinals = rawSeries.find((s) => s.round === 2);
  const actualFinalsFinished = actualFinals?.winnerTid !== undefined;
  const displayFinalsFinished = finals?.winnerTid !== undefined;
  const hasActiveSeries =
    isCurrentSeason &&
    rawSeries.some((s) => s.winnerTid === undefined && s.highSeedTid >= 0 && s.lowSeedTid >= 0);

  const userInPlayoffs = rawSeries.some(
    (s) => s.highSeedTid === state.userTid || s.lowSeedTid === state.userTid
  );
  const userEliminated =
    userInPlayoffs &&
    rawSeries.some(
      (s) =>
        s.winnerTid !== undefined &&
        (s.highSeedTid === state.userTid || s.lowSeedTid === state.userTid) &&
        s.winnerTid !== state.userTid
    );
  const userMissed = rawSeries.length > 0 && !userInPlayoffs;

  // Spectator Mode banner ONLY while state.phase === 'PLAYOFFS' and Finals is still active
  const showSpectatorBanner =
    isCurrentSeason &&
    state.phase === 'PLAYOFFS' &&
    !actualFinalsFinished &&
    (userMissed || userEliminated);

  const seasonAwards = state.awards.find((a) => a.season === selectedSeason);

  const actualChampTeam =
    actualFinals?.winnerTid !== undefined ? teamMap.get(actualFinals.winnerTid) : undefined;
  const actualRunnerUpTid =
    actualFinals?.winnerTid !== undefined
      ? actualFinals.winnerTid === actualFinals.highSeedTid
        ? actualFinals.lowSeedTid
        : actualFinals.highSeedTid
      : undefined;
  const actualRunnerUpTeam =
    actualRunnerUpTid !== undefined ? teamMap.get(actualRunnerUpTid) : undefined;
  const finalsMvpPid = seasonAwards?.finalsMvp?.pid ?? actualFinals?.mvpPid;
  const finalsMvp = finalsMvpPid ? playerMap.get(finalsMvpPid) : undefined;

  const displayChampTeam =
    finals?.winnerTid !== undefined ? teamMap.get(finals.winnerTid) : undefined;

  const getTeamRecordLabel = (tid: number): string | null => {
    if (tid < 0) return null;
    const team = teamMap.get(tid);
    if (!team) return null;
    if (isCurrentSeason) return `${team.wins}-${team.losses}`;
    const hist = team.history.find((h) => h.season === selectedSeason);
    return hist ? `${hist.wins}-${hist.losses}` : null;
  };

  const hoveredColor =
    hoveredTid !== null ? teamMap.get(hoveredTid)?.color ?? 'var(--accent-blue)' : 'var(--accent-blue)';

  const connectors = useMemo(() => {
    const bye1Tid = sf1?.highSeedTid ?? -1;
    const bye2Tid = sf2?.highSeedTid ?? -1;

    const specs = [
      {
        id: 'c-bye1-sf1',
        x1: COL1_X + COL_W,
        y1: Y_BYE1,
        x2: COL2_X,
        y2: Y_SF1,
        decided: bye1Tid >= 0,
        activeForHover: hoveredTid !== null && bye1Tid === hoveredTid,
      },
      {
        id: 'c-qf2-sf1',
        x1: COL1_X + COL_W,
        y1: Y_QF2,
        x2: COL2_X,
        y2: Y_SF1,
        decided: qf2?.winnerTid !== undefined,
        activeForHover: hoveredTid !== null && isTeamActiveInSeries(qf2, hoveredTid),
      },
      {
        id: 'c-bye2-sf2',
        x1: COL1_X + COL_W,
        y1: Y_BYE2,
        x2: COL2_X,
        y2: Y_SF2,
        decided: bye2Tid >= 0,
        activeForHover: hoveredTid !== null && bye2Tid === hoveredTid,
      },
      {
        id: 'c-qf1-sf2',
        x1: COL1_X + COL_W,
        y1: Y_QF1,
        x2: COL2_X,
        y2: Y_SF2,
        decided: qf1?.winnerTid !== undefined,
        activeForHover: hoveredTid !== null && isTeamActiveInSeries(qf1, hoveredTid),
      },
      {
        id: 'c-sf1-fin',
        x1: COL2_X + COL_W,
        y1: Y_SF1,
        x2: COL3_X,
        y2: Y_FIN,
        decided: sf1?.winnerTid !== undefined,
        activeForHover: hoveredTid !== null && isTeamActiveInSeries(sf1, hoveredTid),
      },
      {
        id: 'c-sf2-fin',
        x1: COL2_X + COL_W,
        y1: Y_SF2,
        x2: COL3_X,
        y2: Y_FIN,
        decided: sf2?.winnerTid !== undefined,
        activeForHover: hoveredTid !== null && isTeamActiveInSeries(sf2, hoveredTid),
      },
      {
        id: 'c-fin-champ',
        x1: COL3_X + COL_W,
        y1: Y_FIN,
        x2: COL4_X,
        y2: Y_CHAMP,
        decided: finals?.winnerTid !== undefined,
        activeForHover: hoveredTid !== null && isTeamActiveInSeries(finals, hoveredTid),
      },
    ];
    return specs;
  }, [qf1, qf2, sf1, sf2, finals, hoveredTid]);

  const renderWinPips = (needed: number, wins: number, color: string, isWinner: boolean) => {
    return (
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
                border: `1.5px solid ${filled ? (isWinner ? 'var(--accent-green)' : color) : 'var(--border-strong)'}`,
              }}
            />
          );
        })}
      </span>
    );
  };

  const renderTeamRow = (series: PlayoffSeries, tid: number, seed: number, wins: number) => {
    const team = tid >= 0 ? teamMap.get(tid) : undefined;
    const isWinner = series.winnerTid !== undefined && series.winnerTid === tid;
    const isLoser = series.winnerTid !== undefined && series.winnerTid !== tid && tid >= 0;
    const isUser = tid >= 0 && tid === state.userTid;
    const isHovered = tid >= 0 && hoveredTid === tid;
    const needed = Math.ceil(series.bestOf / 2);
    const rec = isProjectedRegularSeason ? getTeamRecordLabel(tid) : null;

    const classes = ['series-team', isWinner ? 'winner' : '', isUser ? 'user' : '']
      .filter(Boolean)
      .join(' ');

    return (
      <div
        className={classes}
        onMouseEnter={() => {
          if (tid >= 0) setHoveredTid(tid);
        }}
        onMouseLeave={() => {
          if (tid >= 0) setHoveredTid((cur) => (cur === tid ? null : cur));
        }}
        style={{
          opacity: isLoser ? 0.58 : 1,
          background: isHovered ? 'var(--bg-hover)' : undefined,
          boxShadow: isHovered && team ? `inset 3px 0 0 ${team.color}` : undefined,
          transition: 'background 0.12s, opacity 0.12s',
          cursor: tid >= 0 ? 'default' : undefined,
          padding: '6px 9px',
        }}
      >
        <div className="row-wrap" style={{ gap: 6, flexWrap: 'nowrap', minWidth: 0, flex: 1 }}>
          <span
            className="badge"
            style={{
              background: 'var(--bg-surface-alt)',
              border: '1px solid var(--border)',
              color: 'var(--text-muted)',
              fontSize: 10,
              minWidth: 22,
              justifyContent: 'center',
              padding: '0 4px',
            }}
          >
            {tid >= 0 ? `#${seed}` : '—'}
          </span>
          {team ? (
            <>
              <TeamLogo
                abbrev={team.abbrev}
                color={team.color}
                secondaryColor={team.secondaryColor}
                icon={team.icon}
                size={18}
              />
              <span
                style={{
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  fontSize: 12.5,
                  fontWeight: isWinner || isUser ? 800 : 600,
                }}
                title={team.name}
              >
                {team.name}
              </span>
            </>
          ) : (
            <span style={{ color: 'var(--text-muted)', fontStyle: 'italic', fontSize: 12 }}>TBD</span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', marginLeft: 6, flexShrink: 0 }}>
          {isProjectedRegularSeason ? (
            <span
              style={{
                fontSize: 11.5,
                fontWeight: 700,
                color: 'var(--text-muted)',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {rec ?? '—'}
            </span>
          ) : (
            <>
              {tid >= 0 && renderWinPips(needed, wins, team?.color ?? 'var(--accent-blue)', isWinner)}
              <span
                style={{
                  fontWeight: 800,
                  fontVariantNumeric: 'tabular-nums',
                  fontSize: 13.5,
                  minWidth: 11,
                  textAlign: 'right',
                }}
              >
                {wins}
              </span>
            </>
          )}
        </div>
      </div>
    );
  };

  const renderByeCard = (seed: number, tid: number, targetLabel: string) => {
    const team = tid >= 0 ? teamMap.get(tid) : undefined;
    const isUser = tid >= 0 && tid === state.userTid;
    const isHovered = tid >= 0 && hoveredTid === tid;
    const rec = getTeamRecordLabel(tid);

    return (
      <div
        className="series-card"
        onMouseEnter={() => {
          if (tid >= 0) setHoveredTid(tid);
        }}
        onMouseLeave={() => {
          if (tid >= 0) setHoveredTid((cur) => (cur === tid ? null : cur));
        }}
        style={{
          width: '100%',
          borderColor: isHovered && team ? team.color : undefined,
          boxShadow: isHovered && team ? `0 0 0 1px ${team.color}, var(--shadow-sm)` : undefined,
          transition: 'border-color 0.12s, box-shadow 0.12s',
        }}
      >
        <div className="series-header">
          <span>Top-{seed === 1 ? '1' : '2'} Seed Bye</span>
          <span
            className="badge"
            style={{
              background: 'var(--row-success)',
              color: 'var(--accent-green)',
              border: '1px solid rgba(34, 160, 85, 0.35)',
              fontSize: 10,
            }}
          >
            BYE → {targetLabel}
          </span>
        </div>
        <div
          className={`series-team ${isUser ? 'user' : ''}`}
          style={{
            borderBottom: 'none',
            background: isHovered ? 'var(--bg-hover)' : undefined,
            padding: '8px 9px',
          }}
        >
          <div className="row-wrap" style={{ gap: 6, flexWrap: 'nowrap', minWidth: 0, flex: 1 }}>
            <span
              className="badge"
              style={{
                background: 'var(--bg-surface-alt)',
                border: '1px solid var(--border)',
                color: 'var(--text-main)',
                fontSize: 10.5,
                minWidth: 24,
                justifyContent: 'center',
              }}
            >
              #{seed}
            </span>
            {team ? (
              <>
                <TeamLogo
                  abbrev={team.abbrev}
                  color={team.color}
                  secondaryColor={team.secondaryColor}
                  icon={team.icon}
                  size={18}
                />
                <span
                  style={{
                    fontWeight: isUser ? 800 : 700,
                    fontSize: 13,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                  title={team.name}
                >
                  {team.name}
                </span>
              </>
            ) : (
              <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>TBD</span>
            )}
          </div>
          {rec && (
            <span
              style={{
                fontSize: 11.5,
                fontWeight: 700,
                color: 'var(--text-muted)',
                fontVariantNumeric: 'tabular-nums',
                marginLeft: 6,
              }}
            >
              {rec}
            </span>
          )}
        </div>
      </div>
    );
  };

  const renderSeriesCard = (series: PlayoffSeries, labelOverride?: string) => {
    const canSimLive =
      isCurrentSeason &&
      !isProjectedRegularSeason &&
      effectiveStage === 'current' &&
      series.winnerTid === undefined &&
      series.highSeedTid >= 0 &&
      series.lowSeedTid >= 0;
    const mvp = series.mvpPid ? playerMap.get(series.mvpPid) : undefined;
    const hasHoveredTeam =
      hoveredTid !== null && (series.highSeedTid === hoveredTid || series.lowSeedTid === hoveredTid);

    return (
      <div
        key={series.id}
        className="series-card"
        style={{
          width: '100%',
          borderColor: hasHoveredTeam ? hoveredColor : undefined,
          boxShadow: hasHoveredTeam ? `0 0 0 1px ${hoveredColor}, var(--shadow-sm)` : undefined,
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
              color: isProjectedRegularSeason ? 'var(--accent-blue)' : 'var(--text-main)',
              fontSize: 10,
            }}
          >
            {isProjectedRegularSeason ? `Proj. Bo${series.bestOf}` : `Bo${series.bestOf}`}
          </span>
        </div>

        {renderTeamRow(series, series.highSeedTid, series.highSeed, series.highWins)}
        {renderTeamRow(series, series.lowSeedTid, series.lowSeed, series.lowWins)}

        {series.winnerTid !== undefined && mvp && (
          <div
            style={{
              padding: '4px 9px',
              fontSize: 11.5,
              borderBottom: series.gids.length > 0 ? '1px solid var(--border)' : 'none',
              display: 'flex',
              alignItems: 'center',
              gap: 5,
            }}
          >
            <Award size={12} style={{ color: 'var(--accent-amber)', flexShrink: 0 }} />
            <span style={{ color: 'var(--text-muted)' }}>MVP:</span>
            <button
              type="button"
              className="player-link"
              style={{ fontSize: 11.5 }}
              onClick={() => onSelectPlayer(mvp.pid)}
            >
              {mvp.ign}
            </button>
          </div>
        )}

        {(canSimLive || series.gids.length > 0) && (
          <div className="series-actions" style={{ padding: '5px 8px', gap: 4 }}>
            {canSimLive && (
              <div className="row-wrap" style={{ gap: 4, width: '100%' }}>
                <button
                  type="button"
                  className="btn btn-sm btn-success"
                  style={{ minHeight: 24, padding: '2px 7px', fontSize: 11, flex: 1 }}
                  onClick={() => onSimPlayoffGame(series.id, true)}
                  title="Watch & play-by-play next game"
                >
                  <Eye size={11} />
                  Watch Next Game
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  style={{ minHeight: 24, padding: '2px 7px', fontSize: 11 }}
                  onClick={() => onSimPlayoffGame(series.id, false)}
                >
                  <Play size={11} />
                  Sim Game
                </button>
                {onSimSeries && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ minHeight: 24, padding: '2px 7px', fontSize: 11 }}
                    onClick={() => onSimSeries(series.id)}
                    title="Simulate remaining games in this series"
                  >
                    <FastForward size={11} />
                    Sim Series
                  </button>
                )}
              </div>
            )}

            {series.gids.length > 0 && (
              <div className="row-wrap" style={{ gap: 4, width: '100%' }}>
                {series.gids.map((gid, idx) => {
                  const g = gameMap.get(gid);
                  const winTeam = g ? teamMap.get(g.winnerTid) : undefined;
                  return (
                    <button
                      key={gid}
                      type="button"
                      className="btn btn-sm"
                      style={{ minHeight: 22, padding: '1px 6px', fontSize: 10.5 }}
                      onClick={() => onSelectGame(gid)}
                      title={
                        g
                          ? `Game ${idx + 1}: ${winTeam?.abbrev ?? ''} Win (${g.blue.kills}-${g.red.kills})`
                          : `Game ${idx + 1}`
                      }
                    >
                      G{idx + 1}
                      {winTeam ? ` · ${winTeam.abbrev}` : ''}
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
    const isHovered = displayChampTeam && hoveredTid === displayChampTeam.tid;
    const scoreStr =
      finals && displayFinalsFinished
        ? `${Math.max(finals.highWins, finals.lowWins)}-${Math.min(finals.highWins, finals.lowWins)}`
        : null;
    const cardMvpPid =
      effectiveStage === 'current'
        ? seasonAwards?.finalsMvp?.pid ?? finals?.mvpPid
        : finals?.mvpPid;
    const cardMvp = cardMvpPid ? playerMap.get(cardMvpPid) : undefined;

    return (
      <div
        className="series-card"
        onMouseEnter={() => {
          if (displayChampTeam) setHoveredTid(displayChampTeam.tid);
        }}
        onMouseLeave={() => {
          if (displayChampTeam) setHoveredTid((cur) => (cur === displayChampTeam.tid ? null : cur));
        }}
        style={{
          width: '100%',
          borderColor: displayChampTeam
            ? isHovered
              ? displayChampTeam.color
              : 'var(--accent-amber)'
            : undefined,
          background: displayChampTeam ? 'var(--row-warning)' : undefined,
          boxShadow: isHovered && displayChampTeam ? `0 0 0 1px ${displayChampTeam.color}` : undefined,
        }}
      >
        <div className="series-header">
          <span>Season {selectedSeason}</span>
          <span
            className="badge"
            style={{
              background: displayChampTeam ? 'var(--accent-amber)' : 'var(--bg-surface)',
              color: displayChampTeam ? '#fff' : 'var(--text-muted)',
              border: displayChampTeam ? 'none' : '1px solid var(--border)',
              fontSize: 10,
            }}
          >
            CHAMPION
          </span>
        </div>
        <div
          style={{
            padding: '14px 12px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            gap: 6,
          }}
        >
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: '50%',
              background: displayChampTeam ? displayChampTeam.color : 'var(--bg-surface-alt)',
              border: displayChampTeam ? 'none' : '1px solid var(--border-strong)',
              color: displayChampTeam ? '#fff' : 'var(--text-muted)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: displayChampTeam ? 'var(--shadow-sm)' : 'none',
            }}
          >
            <Trophy size={18} />
          </div>
          {displayChampTeam ? (
            <>
              <div style={{ fontWeight: 800, fontSize: 14, lineHeight: 1.2 }}>
                {displayChampTeam.name}
              </div>
              {scoreStr && (
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', fontWeight: 600 }}>
                  Finals Win ({scoreStr})
                </div>
              )}
              {cardMvp && (
                <div style={{ fontSize: 11.5 }}>
                  <span style={{ color: 'var(--text-muted)' }}>FMVP: </span>
                  <button
                    type="button"
                    className="player-link"
                    style={{ fontSize: 11.5 }}
                    onClick={() => onSelectPlayer(cardMvp.pid)}
                  >
                    {cardMvp.ign}
                  </button>
                </div>
              )}
            </>
          ) : (
            <div style={{ fontSize: 12, color: 'var(--text-muted)', fontStyle: 'italic' }}>
              {isProjectedRegularSeason ? 'Projected Crown' : 'Awaiting Champion'}
            </div>
          )}
        </div>
      </div>
    );
  };

  const bubbleTeams = standings.slice(6, 10);
  const cutoffWins = standings[5]?.wins ?? 0;

  return (
    <div className="stack">
      {/* Header + Season Selector + Sim Action */}
      <div className="page-header">
        <div>
          <h1 className="page-title">
            Season {selectedSeason} Playoffs
            {!isCurrentSeason && (
              <span
                className="badge"
                style={{
                  marginLeft: 10,
                  verticalAlign: 'middle',
                  background: 'var(--bg-surface-alt)',
                  border: '1px solid var(--border-strong)',
                  color: 'var(--text-muted)',
                }}
              >
                Archive
              </span>
            )}
          </h1>
          <p className="page-subtitle">
            {isProjectedRegularSeason
              ? `If Playoffs Started Today (Day ${state.day} Snapshot) — Top 6 teams qualify for Best-of-5 series.`
              : actualFinalsFinished
                ? `${actualChampTeam?.name ?? 'Champion'} captured the Season ${selectedSeason} title!`
                : '6-Team Best-of-5 Championship Bracket'}
          </p>
        </div>

        <div className="row-wrap" style={{ gap: 8 }}>
          <div className="row-wrap" style={{ gap: 6 }}>
            <Calendar size={14} style={{ color: 'var(--text-muted)' }} />
            <label htmlFor="playoff-season-select" style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
              Season:
            </label>
            <select
              id="playoff-season-select"
              className="select"
              value={selectedSeason}
              onChange={(e) => {
                setSelectedSeason(Number(e.target.value));
                setSnapshotStage('current');
                setShowSummary(false);
              }}
              style={{ minHeight: 34 }}
            >
              {availableSeasons.map((yr) => (
                <option key={yr} value={yr}>
                  Season {yr} {yr === state.season ? '(Current)' : '(Saved)'}
                </option>
              ))}
            </select>
          </div>

          {isCurrentSeason && isProjectedRegularSeason && (
            <button className="btn btn-success" onClick={onSimNextDay}>
              <Play size={14} />
              Sim Next Day
            </button>
          )}

          {isCurrentSeason && state.phase === 'PLAYOFFS' && hasActiveSeries && (
            <button className="btn btn-success" onClick={onSimNextDay}>
              <Play size={14} />
              Sim Next Playoff Day
            </button>
          )}
        </div>
      </div>

      {/* Champion Banner (shown once Finals finishes for the selected season) */}
      {actualFinals && actualFinalsFinished && actualChampTeam && (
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
                  background: actualChampTeam.color,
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
                  style={{
                    fontSize: 11,
                    fontWeight: 800,
                    textTransform: 'uppercase',
                    letterSpacing: 0.6,
                    color: 'var(--accent-amber)',
                  }}
                >
                  Season {selectedSeason} League Champions
                </div>
                <div style={{ fontSize: 20, fontWeight: 800 }}>
                  {actualChampTeam.name}{' '}
                  <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-muted)' }}>
                    def. {actualRunnerUpTeam?.name ?? 'Opponent'} (
                    {Math.max(actualFinals.highWins, actualFinals.lowWins)}-
                    {Math.min(actualFinals.highWins, actualFinals.lowWins)})
                  </span>
                </div>
                {finalsMvp && (
                  <div style={{ fontSize: 13, marginTop: 2 }}>
                    Finals MVP:{' '}
                    <button
                      type="button"
                      className="player-link"
                      onClick={() => onSelectPlayer(finalsMvp.pid)}
                    >
                      {finalsMvp.ign}
                    </button>{' '}
                    <span style={{ color: 'var(--text-muted)' }}>
                      ({finalsMvp.role}, {finalsMvp.ratings.ovr} OVR)
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="row-wrap">
              {actualFinals.gids.length > 0 && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => onSelectGame(actualFinals.gids[actualFinals.gids.length - 1])}
                >
                  Finals Box Score
                </button>
              )}
              {seasonAwards && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setShowSummary((v) => !v)}
                >
                  <Sparkles size={14} />
                  {showSummary ? 'Hide Season Summary' : 'Season Summary'}
                </button>
              )}
            </div>
          </div>

          {showSummary && seasonAwards && (
            <div
              style={{
                marginTop: 14,
                paddingTop: 12,
                borderTop: '1px solid var(--border-strong)',
              }}
            >
              <SeasonSummaryPanel
                state={state}
                season={selectedSeason}
                onSelectPlayer={onSelectPlayer}
                onSelectTeam={onSelectTeam}
                onSelectGame={onSelectGame}
              />
              <div className="card-title" style={{ margin: '16px 0 8px' }}>Season Awards</div>
              <div className="grid-4">
                <div className="kpi-tile">
                  <div className="kpi-label">Regular Season MVP</div>
                  <div className="kpi-val" style={{ fontSize: 16 }}>
                    {seasonAwards.mvp ? (
                      <button
                        type="button"
                        className="player-link"
                        onClick={() => onSelectPlayer(seasonAwards.mvp!.pid)}
                      >
                        {seasonAwards.mvp.ign}
                      </button>
                    ) : (
                      '—'
                    )}
                  </div>
                  <div className="kpi-sub">
                    {seasonAwards.mvp
                      ? `${teamMap.get(seasonAwards.mvp.tid)?.abbrev ?? ''} · ${seasonAwards.mvp.summary}`
                      : ''}
                  </div>
                </div>

                <div className="kpi-tile">
                  <div className="kpi-label">Finals MVP</div>
                  <div className="kpi-val" style={{ fontSize: 16 }}>
                    {seasonAwards.finalsMvp ? (
                      <button
                        type="button"
                        className="player-link"
                        onClick={() => onSelectPlayer(seasonAwards.finalsMvp!.pid)}
                      >
                        {seasonAwards.finalsMvp.ign}
                      </button>
                    ) : (
                      '—'
                    )}
                  </div>
                  <div className="kpi-sub">
                    {seasonAwards.finalsMvp
                      ? `${teamMap.get(seasonAwards.finalsMvp.tid)?.abbrev ?? ''} · ${seasonAwards.finalsMvp.summary}`
                      : ''}
                  </div>
                </div>

                <div className="kpi-tile">
                  <div className="kpi-label">Rookie of the Year</div>
                  <div className="kpi-val" style={{ fontSize: 16 }}>
                    {seasonAwards.roy ? (
                      <button
                        type="button"
                        className="player-link"
                        onClick={() => onSelectPlayer(seasonAwards.roy!.pid)}
                      >
                        {seasonAwards.roy.ign}
                      </button>
                    ) : (
                      '—'
                    )}
                  </div>
                  <div className="kpi-sub">
                    {seasonAwards.roy
                      ? `${teamMap.get(seasonAwards.roy.tid)?.abbrev ?? ''} · ${seasonAwards.roy.summary}`
                      : ''}
                  </div>
                </div>

                <div className="kpi-tile">
                  <div className="kpi-label">Most Improved</div>
                  <div className="kpi-val" style={{ fontSize: 16 }}>
                    {seasonAwards.mip ? (
                      <button
                        type="button"
                        className="player-link"
                        onClick={() => onSelectPlayer(seasonAwards.mip!.pid)}
                      >
                        {seasonAwards.mip.ign}
                      </button>
                    ) : (
                      '—'
                    )}
                  </div>
                  <div className="kpi-sub">
                    {seasonAwards.mip
                      ? `${teamMap.get(seasonAwards.mip.tid)?.abbrev ?? ''} · ${seasonAwards.mip.summary}`
                      : ''}
                  </div>
                </div>
              </div>

              {seasonAwards.allLeagueFirst.length > 0 && (
                <div style={{ marginTop: 10, fontSize: 12.5 }}>
                  <strong>1st Team All-League:</strong>{' '}
                  {seasonAwards.allLeagueFirst.map((r, i) => (
                    <React.Fragment key={r.pid}>
                      {i > 0 && ' · '}
                      <span>{r.role} </span>
                      <button
                        type="button"
                        className="player-link"
                        onClick={() => onSelectPlayer(r.pid)}
                      >
                        {r.ign}
                      </button>{' '}
                      <span style={{ color: 'var(--text-muted)' }}>
                        ({teamMap.get(r.tid)?.abbrev ?? ''})
                      </span>
                    </React.Fragment>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Spectator Mode Banner ONLY while state.phase === 'PLAYOFFS' and Finals is active */}
      {showSpectatorBanner && (
        <div
          className="card"
          style={{
            borderLeft: '4px solid var(--accent-blue)',
            background: 'var(--row-user)',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <Eye size={18} style={{ color: 'var(--accent-blue)', flexShrink: 0 }} />
          <div style={{ fontSize: 13 }}>
            <strong>Your team is out — enjoy Spectator Mode!</strong> Sim or Watch any series
            game-by-game below.
          </div>
        </div>
      )}

      {/* Bracket Snapshot Scrubber (during Playoffs / Completed Season) */}
      {!isProjectedRegularSeason && rawSeries.length > 0 && (
        <div
          className="card"
          style={{
            padding: '10px 12px',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.4 }}>
            Bracket Snapshot Scrubber
          </div>
          <div className="row-wrap" style={{ gap: 6 }}>
            {(
              [
                { id: 'start', label: 'Start of Playoffs', enabled: true },
                { id: 'after_qf', label: 'After Quarterfinals', enabled: qfComplete },
                { id: 'after_sf', label: 'After Semifinals', enabled: sfComplete },
                { id: 'current', label: 'Current / Final', enabled: true },
              ] as const
            ).map((pill) => {
              const active = effectiveStage === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  disabled={!pill.enabled}
                  onClick={() => setSnapshotStage(pill.id)}
                  className={`btn btn-sm ${active ? 'btn-primary' : ''}`}
                  style={{
                    borderRadius: 999,
                    padding: '4px 12px',
                    minHeight: 28,
                    fontSize: 12,
                  }}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* True Visual SVG-Connected Bracket Diagram */}
      <div className="card" style={{ padding: '14px 14px 18px' }}>
        <div className="card-title" style={{ marginBottom: 12 }}>
          <span>
            {isProjectedRegularSeason
              ? `If Playoffs Started Today (Day ${state.day} Snapshot)`
              : `Season ${selectedSeason} Playoff Bracket`}
          </span>
          <span
            className="badge desktop-only-hint"
            style={{
              background: 'var(--bg-surface-alt)',
              border: '1px solid var(--border)',
              color: 'var(--text-muted)',
              fontWeight: 600,
            }}
          >
            <span className="hint-mouse">Hover</span>
            <span className="hint-touch">Tap</span>&nbsp;a team to trace its bracket path
          </span>
        </div>

        {/* Phones: rounds stacked top to bottom, because the diagram is 1144px wide */}
        <div className="mobile-only-cards">
          <div className="bracket-round-title">Quarterfinals &amp; Top-2 Byes</div>
          {renderByeCard(1, sf1?.highSeedTid ?? -1, 'SF1')}
          {qf2 && renderSeriesCard(qf2, 'Quarterfinal 2 (winner to SF1)')}
          {renderByeCard(2, sf2?.highSeedTid ?? -1, 'SF2')}
          {qf1 && renderSeriesCard(qf1, 'Quarterfinal 1 (winner to SF2)')}
          <div className="bracket-round-title">Semifinals</div>
          {sf1 && renderSeriesCard(sf1, 'Semifinal 1')}
          {sf2 && renderSeriesCard(sf2, 'Semifinal 2')}
          <div className="bracket-round-title">Finals</div>
          {finals && renderSeriesCard(finals, 'League Finals')}
          {renderChampionCard()}
        </div>

        <div
          className="desktop-only-table"
          style={{ width: '100%', overflowX: 'auto', WebkitOverflowScrolling: 'touch', paddingBottom: 6 }}
        >
          <div style={{ width: TOTAL_W, minWidth: TOTAL_W }}>
            {/* Column Headers */}
            <div style={{ position: 'relative', height: 24, marginBottom: 8 }}>
              {[
                { x: COL1_X, w: COL_W, label: 'Quarterfinals & Top-2 Byes' },
                { x: COL2_X, w: COL_W, label: 'Semifinals (Bo5)' },
                { x: COL3_X, w: COL_W, label: 'Finals (Bo5)' },
                { x: COL4_X, w: CHAMP_W, label: 'Champion' },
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
                {/* Base / inactive paths */}
                {connectors
                  .filter((c) => !c.activeForHover)
                  .map((c) => (
                    <g key={c.id}>
                      <path
                        d={buildElbowPath(c.x1, c.y1, c.x2, c.y2)}
                        fill="none"
                        stroke={c.decided ? 'var(--text-muted)' : 'var(--border-strong)'}
                        strokeWidth={c.decided ? 2 : 1.75}
                        strokeDasharray={isProjectedRegularSeason ? '4 4' : undefined}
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

                {/* Hover-highlighted team paths on top */}
                {connectors
                  .filter((c) => c.activeForHover)
                  .map((c) => (
                    <g key={`${c.id}-hover`}>
                      <path
                        d={buildElbowPath(c.x1, c.y1, c.x2, c.y2)}
                        fill="none"
                        stroke={hoveredColor}
                        strokeWidth={3}
                        strokeDasharray={isProjectedRegularSeason ? '5 4' : undefined}
                      />
                      <circle cx={c.x1} cy={c.y1} r={3.5} fill={hoveredColor} />
                      <circle cx={c.x2} cy={c.y2} r={3.5} fill={hoveredColor} />
                    </g>
                  ))}
              </svg>

              {/* Column 1: #1 BYE, QF2 (#4 vs #5), #2 BYE, QF1 (#3 vs #6) */}
              <div
                style={{
                  position: 'absolute',
                  left: COL1_X,
                  top: 0,
                  width: COL_W,
                  height: SLOT_H,
                  display: 'flex',
                  alignItems: 'center',
                }}
              >
                {renderByeCard(1, sf1?.highSeedTid ?? -1, 'SF1')}
              </div>

              <div
                style={{
                  position: 'absolute',
                  left: COL1_X,
                  top: STEP,
                  width: COL_W,
                  height: SLOT_H,
                  display: 'flex',
                  alignItems: 'center',
                }}
              >
                {qf2 && renderSeriesCard(qf2, 'Quarterfinal 2')}
              </div>

              <div
                style={{
                  position: 'absolute',
                  left: COL1_X,
                  top: STEP * 2,
                  width: COL_W,
                  height: SLOT_H,
                  display: 'flex',
                  alignItems: 'center',
                }}
              >
                {renderByeCard(2, sf2?.highSeedTid ?? -1, 'SF2')}
              </div>

              <div
                style={{
                  position: 'absolute',
                  left: COL1_X,
                  top: STEP * 3,
                  width: COL_W,
                  height: SLOT_H,
                  display: 'flex',
                  alignItems: 'center',
                }}
              >
                {qf1 && renderSeriesCard(qf1, 'Quarterfinal 1')}
              </div>

              {/* Column 2: SF1 & SF2 */}
              <div
                style={{
                  position: 'absolute',
                  left: COL2_X,
                  top: Y_SF1 - SLOT_H / 2,
                  width: COL_W,
                  height: SLOT_H,
                  display: 'flex',
                  alignItems: 'center',
                }}
              >
                {sf1 && renderSeriesCard(sf1, 'Semifinal 1')}
              </div>

              <div
                style={{
                  position: 'absolute',
                  left: COL2_X,
                  top: Y_SF2 - SLOT_H / 2,
                  width: COL_W,
                  height: SLOT_H,
                  display: 'flex',
                  alignItems: 'center',
                }}
              >
                {sf2 && renderSeriesCard(sf2, 'Semifinal 2')}
              </div>

              {/* Column 3: Finals */}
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
                {finals && renderSeriesCard(finals, 'League Finals')}
              </div>

              {/* Column 4: Champion Trophy Card */}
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

      {/* Regular Season: On the Bubble (#7-#10) Card */}
      {isProjectedRegularSeason && bubbleTeams.length > 0 && (
        <div className="card">
          <div className="card-title">
            <span>On the Bubble (#7–#10)</span>
            <span
              className="badge"
              style={{
                background: 'var(--row-danger)',
                color: 'var(--accent-red)',
              }}
            >
              Outside Top-6 Playoff Cutoff
            </span>
          </div>
          <div className="table-wrap">
            <table className="z-table">
              <thead>
                <tr>
                  <th className="sticky-col">Rank</th>
                  <th>Team</th>
                  <th className="num">W</th>
                  <th className="num">L</th>
                  <th className="num">Win%</th>
                  <th className="num">GB (#6)</th>
                  <th className="num">OVR</th>
                  <th>Streak</th>
                </tr>
              </thead>
              <tbody>
                {bubbleTeams.map((t, idx) => {
                  const seed = idx + 7;
                  const isUser = t.tid === state.userTid;
                  const gb = Math.max(0, cutoffWins - t.wins);
                  return (
                    <tr key={t.tid} className={isUser ? 'row-user' : ''}>
                      <td className="sticky-col" style={{ fontWeight: 700 }}>
                        #{seed}
                      </td>
                      <td>
                        <div className="row-wrap" style={{ gap: 6, flexWrap: 'nowrap' }}>
                          <span className="team-dot" style={{ background: t.color }} />
                          <span style={{ fontWeight: isUser ? 800 : 600 }}>{t.name}</span>
                          {isUser && (
                            <span
                              className="badge"
                              style={{ background: 'var(--accent-blue)', color: '#fff' }}
                            >
                              YOU
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="num">{t.wins}</td>
                      <td className="num">{t.losses}</td>
                      <td className="num">{formatPct(t.winPct)}</td>
                      <td className="num" style={{ color: 'var(--text-muted)' }}>
                        {gb === 0 ? 'Tied' : `${gb}`}
                      </td>
                      <td className="num" style={{ fontWeight: 700 }}>
                        {t.teamOvr}
                      </td>
                      <td>{t.streak}</td>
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
