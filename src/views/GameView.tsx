import { GameHighlights } from '../components/GameHighlights';
import { getGameBadges } from '../engine/playerGameBadges';
import { MatchTimeline } from '../components/MatchTimeline';
import { ResultBanner } from '../components/ResultBanner';
import { WinChanceChart } from '../components/WinChanceChart';
import { GameTags } from '../components/GameTags';
import { LastSeasonBadge } from '../components/LastSeasonBadge';
import { TeamLogo } from '../components/TeamLogo';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  FastForward,
  Flame,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Star,
} from 'lucide-react';
import { GamePlayerBox, GameTeamBox, LeagueState, PlayByPlayEvent, Role } from '../types';
import { formatDuration, formatKda, formatPct, formatSigned } from '../utils/format';
import { getLiveGame } from '../utils/liveGame';
import { LiveClock } from '../components/LiveClock';
import { eventDelays, eventSeconds, LIVE_SPEEDS, LiveSpeed, loadLiveSpeed, saveLiveSpeed } from '../utils/livePace';
import { findGame, getMatchTeams, isWorldsGame, MatchTeam } from '../utils/matchLookup';

export interface GameViewProps {
  state: LeagueState;
  gid: number | null;
  autoPlayLive?: boolean;
  /** Called when a game opened live reaches its end, so its result can be shown elsewhere. */
  onLiveFinished?: (gid: number) => void;
  onSelectGame: (gid: number) => void;
  onSelectPlayer: (pid: number) => void;
  onBack: () => void;
}

const ROLE_BG: Record<Role, string> = {
  TOP: '#d97706',
  JGL: '#059669',
  MID: '#2563eb',
  ADC: '#dc2626',
  SUP: '#7c3aed',
};

const EVENT_META: Record<
  PlayByPlayEvent['type'],
  { label: string; bg: string; color: string }
> = {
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

export const GameView: React.FC<GameViewProps> = ({
  state,
  gid,
  autoPlayLive = false,
  onLiveFinished,
  onSelectGame,
  onSelectPlayer,
  onBack,
}) => {
  const leaguePids = useMemo(() => new Set(state.players.map((p) => p.pid)), [state.players]);

  const game = useMemo(
    () => (gid !== null ? findGame(state, gid) : state.games[state.games.length - 1]),
    [state, gid]
  );

  const [liveMode, setLiveMode] = useState<boolean>(Boolean(autoPlayLive));
  const [eventIdx, setEventIdx] = useState<number>(0);
  const [liveGid, setLiveGid] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(Boolean(autoPlayLive));
  const [speed, setSpeed] = useState<LiveSpeed>(loadLiveSpeed);
  const [tab, setTab] = useState<'summary' | 'box' | 'log'>('box');
  const [selectedEvent, setSelectedEvent] = useState<number | null>(null);
  const logContainerRef = useRef<HTMLDivElement | null>(null);
  const logPinned = useRef(true); // follow new events until the reader scrolls up

  // Sync live mode state when selected game or autoPlayLive changes
  useEffect(() => {
    if (!game) return;
    setLiveGid(autoPlayLive ? game.gid : null);
    setTab('box');
    setSelectedEvent(null);
    logPinned.current = true;
    if (autoPlayLive) {
      setLiveMode(true);
      setEventIdx(0);
      setIsPlaying(true);
    } else {
      setLiveMode(false);
      setEventIdx(Math.max(0, game.playByPlay.length - 1));
      setIsPlaying(false);
    }
  }, [game?.gid, autoPlayLive]);

  const delays = useMemo(() => (game ? eventDelays(game.playByPlay, speed) : []), [game, speed]);

  const seconds = useMemo(() => (game ? eventSeconds(game.playByPlay) : []), [game]);

  // Step through play-by-play events in live mode
  useEffect(() => {
    if (!liveMode || !isPlaying) return;
    if (eventIdx >= delays.length) {
      setIsPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => setEventIdx((prev) => prev + 1), delays[eventIdx]);
    return () => window.clearTimeout(timer);
  }, [liveMode, isPlaying, delays, eventIdx]);

  // Keep the newest play in view, unless the reader has scrolled up
  useEffect(() => {
    if (!liveMode || !logContainerRef.current || !logPinned.current) return;
    logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
  }, [eventIdx, liveMode]);

  const recentGames = useMemo(() => {
    return [...state.games].reverse().slice(0, 60);
  }, [state.games]);

  const lastEventIdx = game ? Math.max(0, game.playByPlay.length - 1) : 0;
  const liveFinished = !liveMode || eventIdx >= lastEventIdx;

  // liveGid is set together with the live state, so this can't fire on the previous game's state
  useEffect(() => {
    if (liveGid !== null && liveGid === game?.gid && liveFinished) onLiveFinished?.(liveGid);
  }, [liveGid, game?.gid, liveFinished, onLiveFinished]);

  const live = useMemo(() => (game ? getLiveGame(game, eventIdx) : null), [game, eventIdx]);

  if (!game || !live) {
    const latestGame = recentGames[0];
    return (
      <div className="stack">
        <div className="page-header">
          <button type="button" className="btn" onClick={onBack}>
            <ArrowLeft size={14} />
            Back
          </button>
        </div>
        <div className="card">
          <div className="card-title">
            {latestGame ? 'Box Score Not Available' : 'No Games Played Yet'}
          </div>
          <p style={{ margin: 0, color: 'var(--text-muted)' }}>
            {latestGame
              ? 'This game is no longer in your save, so its box score can’t be shown.'
              : 'Simulate a day or series to view box scores, gold charts, and live play-by-play broadcasts.'}
          </p>
          {latestGame && (
            <button
              type="button"
              className="btn"
              style={{ marginTop: 12 }}
              onClick={() => onSelectGame(latestGame.gid)}
            >
              Open Latest Game
            </button>
          )}
        </div>
      </div>
    );
  }

  const { blue: blueTeam, red: redTeam } = getMatchTeams(state, game);
  const lastSeenEvent = liveFinished ? lastEventIdx : eventIdx;
  const visibleEvents = game.playByPlay.slice(0, lastSeenEvent + 1);
  // A live match must not give away its length, so the charts keep room for more time
  const axisMinutes = liveFinished
    ? Math.max(1, game.durationMin)
    : Math.max(35, Math.ceil((live.minute + 2) / 5) * 5);
  const seriesInfo = game.playoffs
    ? `${game.roundName ?? 'Playoffs'} · Game ${game.gameNumber ?? ''}`
    : `Season ${game.season} · Day ${game.day}`;

  const displayBlue = liveFinished ? game.blue : live.blue;
  const displayRed = liveFinished ? game.red : live.red;

  const renderPlayerName = (p: GamePlayerBox) =>
    leaguePids.has(p.pid) ? (
      <button type="button" className="player-link" data-pid={p.pid} onClick={() => onSelectPlayer(p.pid)}>
        {p.ign}
      </button>
    ) : (
      <span style={{ fontWeight: 600 }}>{p.ign}</span>
    );

  const clock = (
    <LiveClock
      key={game.gid}
      from={seconds[lastSeenEvent] ?? 0}
      to={seconds[lastSeenEvent + 1] ?? seconds[lastSeenEvent] ?? 0}
      ms={delays[lastSeenEvent] ?? 0}
      running={isPlaying && !liveFinished}
    />
  );

  const startReplay = () => {
    logPinned.current = true;
    setLiveMode(true);
    setSelectedEvent(null);
    setEventIdx(0);
    setIsPlaying(true);
  };

  const skipToFinal = () => {
    setIsPlaying(false);
    setEventIdx(lastEventIdx);
    setLiveMode(false);
  };

  const stepNext = () => {
    setIsPlaying(false);
    setEventIdx((prev) => Math.min(lastEventIdx, prev + 1));
  };

  const changeSpeed = (next: LiveSpeed) => {
    setSpeed(next);
    saveLiveSpeed(next);
  };

  const gameBadgeMap = getGameBadges(game);
  const renderBadgeChips = (p: GamePlayerBox) => (
    <>
      {p.firstBlood && (
        <span title="Drew first blood" aria-label="First blood" style={{ fontSize: 11, cursor: 'help' }}>
          🩸
        </span>
      )}
      {gameBadgeMap.get(p.pid)?.badges.map((b) => (
        <span key={b.id} title={`${b.label}: ${b.desc}`} style={{ fontSize: 11, cursor: 'help', border: '1px solid var(--border)', borderRadius: 999, padding: '0 5px', background: 'var(--bg-surface-alt)', whiteSpace: 'nowrap' }}>
          {b.icon}
          <span style={{ fontSize: 9.5, marginLeft: 2, fontWeight: 700 }}>{b.label}</span>
        </span>
      ))}
    </>
  );

  const renderSideBySideScoreboard = () => {
    const kdaText = (p: GamePlayerBox, now: [number, number, number] | undefined) => {
      if (liveFinished) return `${p.kills}/${p.deaths}/${p.assists}`;
      return now ? now.join('/') : '–';
    };

    return (
      <div className="card">
        <div className="card-title">
          <div className="row-wrap" style={{ gap: 8 }}>
            <span className="badge" style={{ background: 'var(--accent-blue)', color: '#fff', fontSize: 10.5 }}>
              BLUE
            </span>
            {blueTeam && (
              <TeamLogo
                abbrev={blueTeam.abbrev}
                color={blueTeam.color}
                secondaryColor={blueTeam.secondaryColor}
                icon={blueTeam.icon}
                size={20}
              />
            )}
            <span>{blueTeam?.abbrev ?? 'BLU'}</span>
            <LastSeasonBadge state={state} tid={game.blue.tid} />
            {liveFinished && game.blue.won && (
              <span className="badge" style={{ background: 'var(--row-success)', color: 'var(--accent-green)' }}>
                WIN
              </span>
            )}
            <span style={{ color: 'var(--text-muted)', fontWeight: 700, fontSize: 13 }}>
              {displayBlue.kills} – {displayRed.kills}
            </span>
            {liveFinished && game.red.won && (
              <span className="badge" style={{ background: 'var(--row-success)', color: 'var(--accent-green)' }}>
                WIN
              </span>
            )}
            <span>{redTeam?.abbrev ?? 'RED'}</span>
            <LastSeasonBadge state={state} tid={game.red.tid} />
            {redTeam && (
              <TeamLogo
                abbrev={redTeam.abbrev}
                color={redTeam.color}
                secondaryColor={redTeam.secondaryColor}
                icon={redTeam.icon}
                size={20}
              />
            )}
            <span className="badge" style={{ background: 'var(--accent-red)', color: '#fff', fontSize: 10.5 }}>
              RED
            </span>
          </div>
          <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>
            {formatGoldShort(displayBlue.gold)}g vs {formatGoldShort(displayRed.gold)}g ·{' '}
            {liveFinished ? formatDuration(game.durationMin) : <>{clock} LIVE</>}{liveFinished && <GameTags game={game} />}
          </span>
        </div>

        <div className="table-wrap">
          <table className="z-table">
            <thead>
              <tr>
                <th>Blue Player</th>
                <th>Champ</th>
                <th className="num">K/D/A</th>
                <th className="num">CS</th>
                <th className="num">Gold</th>
                <th style={{ textAlign: 'center' }}>Matchup</th>
                <th className="num">Gold</th>
                <th className="num">CS</th>
                <th className="num">K/D/A</th>
                <th>Champ</th>
                <th style={{ textAlign: 'right' }}>Red Player</th>
              </tr>
            </thead>
            <tbody>
              {game.blue.players.map((bp: GamePlayerBox, idx: number) => {
                const rp = game.red.players[idx];
                const bMvp = liveFinished && bp.pid === game.mvpPid;
                const rMvp = liveFinished && rp?.pid === game.mvpPid;
                const bNow = live.blue.players[idx];
                const rNow = live.red.players[idx];
                const bGold = liveFinished ? bp.gold : bNow.gold;
                const rGold = liveFinished ? (rp?.gold ?? 0) : (rNow?.gold ?? 0);
                const laneGoldDiff = rp ? bGold - rGold : 0;
                return (
                  <tr key={bp.pid}>
                    <td>
                      <div className="cell-inline" style={{ gap: 5 }}>
                        {renderPlayerName(bp)}
                        {bMvp && (
                          <span title="Game MVP" style={{ display: 'inline-flex', color: '#eab308' }}>
                            <Star size={13} fill="#eab308" />
                          </span>
                        )}
                      </div>
                    </td>
                    <td style={{ fontWeight: 600 }}>{bp.champName}</td>
                    <td className="num" style={{ fontWeight: 700 }}>
                      {kdaText(bp, bNow.kda)}
                    </td>
                    <td className="num">{liveFinished ? bp.cs : bNow.cs}</td>
                    <td className="num">{formatGoldShort(bGold)}</td>

                    <td style={{ textAlign: 'center', background: 'var(--bg-surface-alt)' }}>
                      <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                        <span
                          className="badge role-badge"
                          style={{ background: ROLE_BG[bp.role] }}
                        >
                          {bp.role}
                        </span>
                        <span
                          style={{
                            fontSize: 10,
                            fontWeight: 700,
                            color:
                              laneGoldDiff > 250
                                ? 'var(--accent-blue)'
                                : laneGoldDiff < -250
                                  ? 'var(--accent-red)'
                                  : 'var(--text-muted)',
                          }}
                        >
                          {laneGoldDiff >= 0
                            ? `◀ +${formatGoldShort(laneGoldDiff)}`
                            : `+${formatGoldShort(Math.abs(laneGoldDiff))} ▶`}
                        </span>
                      </div>
                    </td>

                    <td className="num">{rp ? formatGoldShort(rGold) : '—'}</td>
                    <td className="num">{rp ? (liveFinished ? rp.cs : rNow.cs) : '—'}</td>
                    <td className="num" style={{ fontWeight: 700 }}>
                      {rp ? kdaText(rp, rNow.kda) : '—'}
                    </td>
                    <td style={{ fontWeight: 600 }}>{rp?.champName ?? '—'}</td>
                    <td style={{ textAlign: 'right' }}>
                      {rp ? (
                        <div className="cell-inline" style={{ gap: 5, justifyContent: 'flex-end' }}>
                          {rMvp && (
                            <span title="Game MVP" style={{ display: 'inline-flex', color: '#eab308' }}>
                              <Star size={13} fill="#eab308" />
                            </span>
                          )}
                          {renderPlayerName(rp)}
                        </div>
                      ) : (
                        '—'
                      )}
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

  const renderPlayByPlayCard = (focused = false) => (
    <div
      className="card"
      style={
        focused
          ? { borderColor: 'var(--accent-blue)', boxShadow: 'var(--shadow-md)' }
          : undefined
      }
    >
      <div className="card-title">
        <span className="row-wrap" style={{ gap: 6 }}>
          {focused && <Flame size={15} style={{ color: 'var(--accent-amber)' }} />}
          Play-by-Play Log
        </span>
        <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 500 }}>
          {liveFinished ? `${game.playByPlay.length} events` : `${visibleEvents.length} so far`}
        </span>
      </div>

      <div
        ref={logContainerRef}
        onScroll={(e) => {
          const box = e.currentTarget;
          logPinned.current = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
        }}
        style={{
          maxHeight: focused ? 320 : 400,
          overflowY: 'auto',
          border: '1px solid var(--border)',
          borderRadius: 'var(--radius)',
        }}
      >
        {visibleEvents.map((ev, idx) => {
          const meta = EVENT_META[ev.type];
          const evTeam =
            ev.tid === game.blue.tid ? blueTeam : ev.tid === game.red.tid ? redTeam : undefined;
          const isLatestLive = liveMode && idx === visibleEvents.length - 1;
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
                padding: isLatestLive ? '10px 12px' : '7px 10px',
                borderBottom: '1px solid var(--border)',
                background: isLatestLive ? 'var(--row-user)' : undefined,
                borderLeft: isLatestLive ? '3px solid var(--accent-blue)' : undefined,
                fontSize: isLatestLive ? 13 : 12.5,
                fontWeight: isLatestLive ? 600 : 400,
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
                {evTeam && (
                  <span
                    className="team-dot"
                    style={{ background: evTeam.color }}
                    title={evTeam.name}
                  />
                )}
                <span style={{ flex: 1, minWidth: 160 }}>{ev.text}</span>
              </div>

              {ev.score && ev.type !== 'draft' && (
                <span
                  style={{ fontWeight: 700, fontSize: 12, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}
                  title="Kills, blue to red"
                >
                  {ev.score[0]}–{ev.score[1]}
                </span>
              )}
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
  );

  const renderBoxScoreTable = (teamBox: GameTeamBox, team: MatchTeam | undefined, sideLabel: string) => {
    const isBlue = sideLabel === 'BLUE';
    const sideColor = isBlue ? 'var(--accent-blue)' : 'var(--accent-red)';
    const isUser = teamBox.tid === state.userTid;

    return (
      <div className="card">
        <div className="card-title">
          <div className="row-wrap" style={{ gap: 8 }}>
            <span
              className="badge"
              style={{ background: sideColor, color: '#fff', fontSize: 10.5 }}
            >
              {sideLabel}
            </span>
            {team && <span className="team-dot" style={{ background: team.color }} />}
            <span>{team?.name ?? `Team ${teamBox.tid}`}</span>
            {teamBox.won && (
              <span
                className="badge"
                style={{ background: 'var(--row-success)', color: 'var(--accent-green)' }}
              >
                WIN
              </span>
            )}
          </div>
          <span style={{ fontSize: 12.5, color: 'var(--text-muted)', fontWeight: 600 }}>
            {teamBox.kills} / {teamBox.deaths} / {teamBox.assists} · {formatGoldShort(teamBox.gold)}g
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
                const isMvp = pb.pid === game.mvpPid;
                return (
                  <tr key={pb.pid} className={isUser ? 'row-user' : ''}>
                    <td className="sticky-col">
                      <div className="row-wrap" style={{ gap: 5, flexWrap: 'nowrap' }}>
                        {renderPlayerName(pb)}
                        {renderBadgeChips(pb)}
                        {isMvp && (
                          <span title="Game MVP" style={{ display: 'inline-flex', color: '#eab308' }}>
                            <Star size={13} fill="#eab308" />
                          </span>
                        )}
                      </div>
                    </td>
                    <td>
                      <span
                        className="badge role-badge"
                        style={{ background: ROLE_BG[pb.role] }}
                      >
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

  /** Score, gold and objectives so far, while a match is being watched. */
  const renderScoreHeader = () => (
      <div className="card">
        <div
          className="grid-3"
          style={{ alignItems: 'center', textAlign: 'center', gap: 12 }}
        >
          {/* Blue Team */}
          <div style={{ textAlign: 'left' }}>
            <div className="row-wrap" style={{ gap: 8 }}>
              <span className="badge" style={{ background: 'var(--accent-blue)', color: '#fff' }}>
                BLUE SIDE
              </span>
            </div>
            <div className="row-wrap" style={{ gap: 8, marginTop: 6 }}>
              {blueTeam && (
                <span
                  className="team-dot"
                  style={{ background: blueTeam.color, width: 12, height: 12 }}
                />
              )}
              <span style={{ fontSize: 19, fontWeight: 800 }}>
                {blueTeam?.name ?? 'Blue Team'}
              </span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
              Gold: <strong>{formatGoldShort(displayBlue.gold)}</strong> · Towers:{' '}
              <strong>{displayBlue.towers}</strong> · Dragons:{' '}
              <strong>{displayBlue.dragons}</strong> · Heralds:{' '}
              <strong>{displayBlue.heralds}</strong> · Barons:{' '}
              <strong>{displayBlue.barons}</strong>
            </div>
          </div>

          {/* Center Score & Duration */}
          <div>
            <div
              style={{
                fontSize: 30,
                fontWeight: 900,
                fontVariantNumeric: 'tabular-nums',
                letterSpacing: 1,
              }}
            >
              <span style={{ color: 'var(--accent-blue)' }}>{displayBlue.kills}</span>
              <span style={{ margin: '0 10px', color: 'var(--text-muted)', fontSize: 20 }}>
                —
              </span>
              <span style={{ color: 'var(--accent-red)' }}>{displayRed.kills}</span>
            </div>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-muted)' }}>
              In Progress · {clock}
            </div>
            <div
              style={{
                fontSize: 12,
                fontWeight: 700,
                marginTop: 3,
                color:
                  live.goldDiff >= 0
                    ? 'var(--accent-blue)'
                    : 'var(--accent-red)',
              }}
            >
              Gold Diff:{' '}
              {formatGoldDiffShort(live.goldDiff)}
            </div>
          </div>

          {/* Red Team */}
          <div style={{ textAlign: 'right' }}>
            <div className="row-wrap" style={{ gap: 8, justifyContent: 'flex-end' }}>
              <span className="badge" style={{ background: 'var(--accent-red)', color: '#fff' }}>
                RED SIDE
              </span>
            </div>
            <div
              className="row-wrap"
              style={{ gap: 8, marginTop: 6, justifyContent: 'flex-end' }}
            >
              <span style={{ fontSize: 19, fontWeight: 800 }}>
                {redTeam?.name ?? 'Red Team'}
              </span>
              {redTeam && (
                <span
                  className="team-dot"
                  style={{ background: redTeam.color, width: 12, height: 12 }}
                />
              )}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
              Gold: <strong>{formatGoldShort(displayRed.gold)}</strong> · Towers:{' '}
              <strong>{displayRed.towers}</strong> · Dragons:{' '}
              <strong>{displayRed.dragons}</strong> · Heralds:{' '}
              <strong>{displayRed.heralds}</strong> · Barons:{' '}
              <strong>{displayRed.barons}</strong>
            </div>
          </div>
        </div>
      </div>
  );

  const renderDraft = () => (
      <div className="card">
        <div className="card-title">Picks &amp; Bans</div>
        {/* Bans & Picks */}
        <div
          className="grid-2"
          style={{
            fontSize: 12,
          }}
        >
          <div>
            <div>
              <strong style={{ color: 'var(--accent-blue)' }}>{blueTeam?.abbrev ?? 'BLU'} Picks:</strong>{' '}
              {game.blue.picks.join(', ')}
            </div>
            <div style={{ color: 'var(--text-muted)', marginTop: 2 }}>
              <strong>Bans:</strong> {game.blue.bans.join(', ')}
            </div>
          </div>
          <div>
            <div>
              <strong style={{ color: 'var(--accent-red)' }}>{redTeam?.abbrev ?? 'RED'} Picks:</strong>{' '}
              {game.red.picks.join(', ')}
            </div>
            <div style={{ color: 'var(--text-muted)', marginTop: 2 }}>
              <strong>Bans:</strong> {game.red.bans.join(', ')}
            </div>
          </div>
        </div>
      </div>
  );

  const renderWinChart = () => (
    <WinChanceChart
      game={game}
      blueName={blueTeam?.abbrev ?? 'Blue'}
      redName={redTeam?.abbrev ?? 'Red'}
      lastEvent={lastSeenEvent}
      axisMinutes={axisMinutes}
      selectedEvent={selectedEvent}
      onSelectEvent={setSelectedEvent}
    />
  );

  const renderTimeline = () => (
    <MatchTimeline
      game={game}
      lastEvent={lastSeenEvent}
      axisMinutes={axisMinutes}
      selectedEvent={selectedEvent}
    />
  );

  return (
    <div className="stack">
      {/* Top Bar: Back + Game Picker + Live Replay Trigger */}
      <div className="page-header">
        <div className="row-wrap">
          <button type="button" className="btn" onClick={onBack}>
            <ArrowLeft size={14} />
            Back
          </button>
          <div>
            <h1 className="page-title" style={{ fontSize: 19 }}>
              {seriesInfo}
            </h1>
            <p className="page-subtitle">
              {blueTeam?.name ?? 'Blue'} vs {redTeam?.name ?? 'Red'}
            </p>
          </div>
        </div>

        <div className="row-wrap">
          {!isWorldsGame(game) && (
          <select
            className="select"
            value={game.gid}
            onChange={(e) => onSelectGame(Number(e.target.value))}
            aria-label="Select game"
          >
            {recentGames.map((g) => {
              const { blue: b, red: r } = getMatchTeams(state, g);
              const label = g.playoffs
                ? `S${g.season} ${g.roundName ?? 'PO'} G${g.gameNumber ?? 1}`
                : `S${g.season} D${g.day}`;
              const hideScore = g.gid === game.gid && !liveFinished;
              const blueText = `${!hideScore && g.blue.won ? '✓ ' : ''}${b?.abbrev ?? 'BLU'}`;
              const redText = `${r?.abbrev ?? 'RED'}${!hideScore && g.red.won ? ' ✓' : ''}`;
              return (
                <option key={g.gid} value={g.gid}>
                  {label}: {blueText} {hideScore ? 'vs' : `${g.blue.kills}–${g.red.kills}`} {redText}
                </option>
              );
            })}
          </select>
          )}

          {!liveMode && (
            <button type="button" className="btn btn-primary" onClick={startReplay}>
              <RotateCcw size={14} />
              Watch Live Replay
            </button>
          )}
        </div>
      </div>

      {/* Live Play-by-Play Control Bar + Live Win Probability Bar */}
      {liveMode && (
        <div
          className="card"
          style={{
            borderColor: 'var(--accent-blue)',
            background: 'var(--row-user)',
          }}
        >
          <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
            <div className="row-wrap">
              <span
                className="badge"
                style={{
                  background: liveFinished ? 'var(--accent-green)' : 'var(--accent-red)',
                  color: '#fff',
                }}
              >
                {liveFinished ? 'FINAL' : 'LIVE SIM'}
              </span>
              <span style={{ fontSize: 13, fontWeight: 700 }}>
                Game time {clock}
              </span>
            </div>

            <div className="row-wrap">
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => setIsPlaying((p) => !p)}
                disabled={liveFinished}
              >
                {isPlaying ? <Pause size={13} /> : <Play size={13} />}
                {isPlaying ? 'Pause' : 'Play'}
              </button>

              <button
                type="button"
                className="btn btn-sm"
                onClick={stepNext}
                disabled={liveFinished}
              >
                <SkipForward size={13} />
                Next Event
              </button>

              <div className="row-wrap" style={{ gap: 4 }}>
                {LIVE_SPEEDS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    className={`btn btn-sm ${speed === s ? 'btn-primary' : ''}`}
                    aria-pressed={speed === s}
                    onClick={() => changeSpeed(s)}
                  >
                    {s}x
                  </button>
                ))}
              </div>

              <button
                type="button"
                className="btn btn-sm btn-success"
                onClick={skipToFinal}
              >
                <FastForward size={13} />
                Skip to End
              </button>
            </div>
          </div>

        </div>
      )}

      {liveFinished ? (
        <>
          <ResultBanner state={state} game={game} onSelectPlayer={onSelectPlayer} />
          <div className="tabs">
            {([['summary', 'Summary'], ['box', 'Box Score'], ['log', 'Play-by-Play']] as const).map(
              ([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={`tab-btn ${tab === id ? 'active' : ''}`}
                  onClick={() => setTab(id)}
                >
                  {label}
                </button>
              )
            )}
          </div>
        </>
      ) : (
        <>
          {renderScoreHeader()}
          {renderPlayByPlayCard(true)}
          <div className="grid-2">
            {renderTimeline()}
            {renderWinChart()}
          </div>
          {renderSideBySideScoreboard()}
        </>
      )}

      {liveFinished && tab === 'summary' && (
        <div className="grid-2">
          {renderTimeline()}
          {renderWinChart()}
        </div>
      )}

      {liveFinished && tab === 'box' && (
        <div className="stack">
          {renderSideBySideScoreboard()}
          <GameHighlights game={game} abbrevOf={(tid) => (tid === game.blue.tid ? blueTeam : redTeam)?.abbrev ?? ''} renderName={renderPlayerName} />
          {renderBoxScoreTable(game.blue, blueTeam, 'BLUE')}
          {renderBoxScoreTable(game.red, redTeam, 'RED')}
          {renderDraft()}
        </div>
      )}

      {liveFinished && tab === 'log' && renderPlayByPlayCard(false)}
    </div>
  );
};
