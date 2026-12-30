import { GameHighlights } from '../components/GameHighlights';
import { BoxScore } from '../components/BoxScore';
import { SubMark, SubsLine } from '../components/SubMark';
import { Fold } from '../components/Fold';
import { MatchStory } from '../components/MatchStory';
import { ResultBanner } from '../components/ResultBanner';
import { PressQuoteCard } from '../components/PressQuoteCard';
import { GameTags } from '../components/GameTags';
import { LastSeasonBadge } from '../components/LastSeasonBadge';
import { TeamLogo } from '../components/TeamLogo';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  FastForward,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Star,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { cueForEvent, playSfx } from '../utils/sfx';
import { GamePlayerBox, GameTeamBox, LeagueState, PlayByPlayEvent, Role } from '../types';
import { formatDuration, formatKda, formatPct, formatSigned } from '../utils/format';
import { getLiveGame, scoreAt } from '../utils/liveGame';
import { LiveScorebar } from '../components/live/LiveScorebar';
import { LiveCall } from '../components/live/LiveCall';
import { LiveLanes } from '../components/live/LiveLanes';
import { Elsewhere } from '../components/live/Elsewhere';
import { MatchdayWrap } from '../components/MatchdayWrap';
import { matchdayWrap } from '../engine/matchdayWrap';
import { LiveClock } from '../components/LiveClock';
import { eventDelays, eventSeconds, LIVE_SPEEDS, LiveSpeed, loadLiveSpeed, saveLiveSpeed } from '../utils/livePace';
import { findGame, getMatchTeams, isClashGame, isWorldsGame, MatchTeam, sameDayGames } from '../utils/matchLookup';
import { ANALYSTS, combineOdds, resolveGameAnalystOdds } from '../engine/analysts';
import { listWorldsSeasons } from '../engine/worldsReport';

export interface GameViewProps {
  state: LeagueState;
  gid: number | null;
  autoPlayLive?: boolean;
  /** Called when a game opened live reaches its end, so its result can be shown elsewhere. */
  onLiveFinished?: (gid: number) => void;
  onSelectGame: (gid: number) => void;
  onSelectPlayer: (pid: number) => void;
  onSelectTeam?: (tid: number) => void;
  onNavigate?: (target: string) => void;
  onBack: () => void;
  onChange?: (make: (prev: LeagueState) => LeagueState) => void;
  sfxEnabled?: boolean;
  onToggleSfx?: () => void;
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
  story: { label: 'Story', bg: 'var(--bg-surface-alt)', color: 'var(--accent-amber)' },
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
  onSelectTeam,
  onNavigate,
  onBack,
  onChange,
  sfxEnabled = false,
  onToggleSfx,
}) => {
  const openClub = (team?: MatchTeam) => {
    if (!team) return undefined;
    if (team.tid !== undefined && onSelectTeam) return () => onSelectTeam(team.tid!);
    if (team.id && onNavigate && state.internationalRivals?.some((r) => r.id === team.id)) {
      return () => onNavigate(`world/${team.id}`);
    }
    return undefined;
  };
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
  const [tab, setTab] = useState<'box' | 'log'>('box');
  const [selectedEvent, setSelectedEvent] = useState<number | null>(null);
  const lastPlayedEventRef = useRef<{ gid: number; idx: number } | null>(null);
  const lastGame5GidRef = useRef<number | null>(null);

  // Sync live mode state when selected game or autoPlayLive changes
  useEffect(() => {
    if (!game) return;
    setLiveGid(autoPlayLive ? game.gid : null);
    setTab('box');
    setSelectedEvent(null);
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

  // Game 5 "Silver Scrapes" anthem & live event WebAudio SFX (guarded against StrictMode double-fire)
  useEffect(() => {
    if (!game || !liveMode || !isPlaying) return;
    if (game.playoffs && game.gameNumber === 5 && lastGame5GidRef.current !== game.gid) {
      lastGame5GidRef.current = game.gid;
      playSfx('game5');
    }
    if (eventIdx <= 0 || eventIdx >= game.playByPlay.length) return;
    const prev = lastPlayedEventRef.current;
    if (prev && prev.gid === game.gid && prev.idx === eventIdx) return;
    lastPlayedEventRef.current = { gid: game.gid, idx: eventIdx };
    const cue = cueForEvent(game.playByPlay[eventIdx], game, state.userTid);
    if (cue) playSfx(cue);
  }, [game, liveMode, isPlaying, eventIdx, state.userTid]);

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
  const analystOdds = useMemo(
    () => (game ? resolveGameAnalystOdds(state, game) : undefined),
    [state, game]
  );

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

  const sameDay = sameDayGames(state, game);
  // The round-up belongs under your own match from the latest league day
  const isLatestOwnGame =
    liveFinished && [game.blue.tid, game.red.tid].includes(state.userTid) && !game.playoffs && !game.seriesId &&
    game.season === state.season && matchdayWrap(state)?.day === game.day;
  const displayBlue = liveFinished ? game.blue : live.blue;
  const displayRed = liveFinished ? game.red : live.red;

  const renderPlayerName = (p: GamePlayerBox) => (
    <>
      {renderPlayerLink(p)}
      <SubMark line={p} />
    </>
  );

  const renderPlayerLink = (p: GamePlayerBox) =>
    leaguePids.has(p.pid) ? (
      <button type="button" className="player-link" data-pid={p.pid} onClick={() => onSelectPlayer(p.pid)}>
        {p.ign}
      </button>
    ) : (
      <span data-hover-pid={p.pid} style={{ fontWeight: 600 }}>{p.ign}</span>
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

  const renderPlayByPlayCard = () => (
    <div className="card">
      <div className="card-title">
        <span className="row-wrap" style={{ gap: 6 }}>
          Play-by-Play Log
        </span>
        <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 500 }}>
          {liveFinished ? `${game.playByPlay.length} events` : `${visibleEvents.length} so far`}
        </span>
      </div>

      <SubsLine game={game} names={[blueTeam?.abbrev ?? 'BLU', redTeam?.abbrev ?? 'RED']} />

      <div
        style={{
          maxHeight: 400,
          overflowY: 'auto',
          border: '1px solid var(--border)',
          borderRadius: 'var(--radius)',
        }}
      >
        {visibleEvents.map((ev, idx) => {
          const meta = EVENT_META[ev.type];
          const evTeam =
            ev.tid === game.blue.tid ? blueTeam : ev.tid === game.red.tid ? redTeam : undefined;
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

  /** Where the match stands, pinned above the plays, with the playback buttons. */
  const renderScorebar = () => (
    <LiveScorebar
      live={live}
      blue={blueTeam}
      red={redTeam}
      userTid={state.userTid}
      clock={clock}
      win={live.win}
      openBlue={openClub(blueTeam)}
      openRed={openClub(redTeam)}
    >
      <button
        type="button"
        className="btn btn-sm btn-primary"
        onClick={() => setIsPlaying((p) => !p)}
        aria-label={isPlaying ? 'Pause' : 'Play'}
      >
        {isPlaying ? <Pause size={15} /> : <Play size={15} />}
      </button>
      <button type="button" className="btn btn-sm" onClick={stepNext} aria-label="Next play">
        <SkipForward size={15} />
      </button>
      <button
        type="button"
        className="btn btn-sm"
        onClick={() => changeSpeed(LIVE_SPEEDS[(LIVE_SPEEDS.indexOf(speed) + 1) % LIVE_SPEEDS.length])}
        aria-label={`Speed ${speed}x, tap to change`}
      >
        {speed}x
      </button>
      {onToggleSfx && (
        <button
          type="button"
          className={`btn btn-sm ${sfxEnabled ? 'btn-primary' : ''}`}
          aria-pressed={sfxEnabled}
          aria-label={sfxEnabled ? 'Mute match SFX' : 'Enable match SFX'}
          title={sfxEnabled ? 'Match SFX On' : 'Match SFX Off'}
          onClick={onToggleSfx}
        >
          {sfxEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
        </button>
      )}
      <button type="button" className="btn btn-sm btn-success" onClick={skipToFinal}>
        <FastForward size={15} />
        Skip to end
      </button>
      {game.playoffs && game.gameNumber === 5 && <span className="game5-badge">GAME 5</span>}
    </LiveScorebar>
  );

  const renderDraft = () => (
      <Fold title="Picks &amp; bans">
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
      </Fold>
  );

  const renderStory = () => (
    <MatchStory
      game={game}
      blueName={blueTeam?.abbrev ?? 'Blue'}
      redName={redTeam?.abbrev ?? 'Red'}
      lastEvent={lastSeenEvent}
      axisMinutes={axisMinutes}
      selectedEvent={selectedEvent}
      onSelectEvent={setSelectedEvent}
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
          {onNavigate &&
            (isWorldsGame(game) ? (
              <>
                <button type="button" className="btn btn-sm" onClick={() => onNavigate(`playoffs?season=${game.season}`)}>
                  Worlds Bracket ›
                </button>
                {listWorldsSeasons(state).includes(game.season) && (
                  <button type="button" className="btn btn-sm" onClick={() => onNavigate(`playoffs/review?season=${game.season}`)}>
                    Worlds Review ›
                  </button>
                )}
              </>
            ) : isClashGame(game) ? (
              <button type="button" className="btn btn-sm" onClick={() => onNavigate('world/clash')}>
                Clash Bracket ›
              </button>
            ) : game.playoffs ? (
              <button type="button" className="btn btn-sm" onClick={() => onNavigate(`playoffs?season=${game.season}`)}>
                Playoffs Bracket ›
              </button>
            ) : (
              <button type="button" className="btn btn-sm" onClick={() => onNavigate('schedule')}>
                Schedule ›
              </button>
            ))}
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
          {liveFinished && !isWorldsGame(game) && !isClashGame(game) && (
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
              const hideScore = !liveFinished && (g.gid === game.gid || sameDay.some((o) => o.gid === g.gid));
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

          {liveFinished && (
            <button type="button" className="btn btn-primary" onClick={startReplay}>
              <RotateCcw size={14} />
              Watch Live Replay
            </button>
          )}
        </div>
      </div>

      {liveFinished ? (
        <>
          <ResultBanner
            state={state}
            game={game}
            onSelectPlayer={onSelectPlayer}
            onSelectTeam={onSelectTeam}
            onNavigate={onNavigate}
          />
          {onChange && <PressQuoteCard state={state} gid={game.gid} onChange={onChange} />}
          {isLatestOwnGame && (
            <MatchdayWrap
              state={state}
              onSelectGame={onSelectGame}
              onSelectTeam={onSelectTeam}
              onSelectPlayer={onSelectPlayer}
              onNavigate={onNavigate}
            />
          )}
          <div className="tabs">
            {([['box', 'Box score'], ['log', 'Play-by-Play']] as const).map(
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
          {renderScorebar()}
          <LiveCall key={game.gid} game={game} idx={lastSeenEvent} blue={blueTeam} red={redTeam} />
          <LiveLanes game={game} live={live} />
          <Elsewhere state={state} scores={sameDay.map((g) => scoreAt(g, live.minute))} />
          {renderStory()}
          {renderSideBySideScoreboard()}
        </>
      )}

      {liveFinished && tab === 'box' && (
        <div className="stack">
          <BoxScore game={game} blue={blueTeam} red={redTeam} userTid={state.userTid} renderName={renderPlayerName} />
          {renderStory()}
          <GameHighlights game={game} abbrevOf={(tid) => (tid === game.blue.tid ? blueTeam : redTeam)?.abbrev ?? ''} renderName={renderPlayerName} />
          {renderDraft()}
        </div>
      )}

      {liveFinished && tab === 'log' && renderPlayByPlayCard()}
    </div>
  );
};
