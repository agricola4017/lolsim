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
  Trophy,
} from 'lucide-react';
import { GamePlayerBox, GameRecord, GameTeamBox, LeagueState, PlayByPlayEvent, Role, Team } from '../types';
import { formatDuration, formatKda, formatPct, formatSigned } from '../utils/format';

export interface GameViewProps {
  state: LeagueState;
  gid: number | null;
  autoPlayLive?: boolean;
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

interface LiveStatsSnapshot {
  minute: number;
  goldDiff: number;
  blueKills: number;
  redKills: number;
  blueGold: number;
  redGold: number;
  blueTowers: number;
  redTowers: number;
  blueDragons: number;
  redDragons: number;
  blueHeralds: number;
  redHeralds: number;
  blueBarons: number;
  redBarons: number;
}

function computeLiveSnapshot(game: GameRecord, eventIdx: number): LiveStatsSnapshot {
  const events = game.playByPlay;
  const clampedIdx = Math.max(0, Math.min(eventIdx, events.length - 1));
  const slice = events.slice(0, clampedIdx + 1);
  const current = slice[slice.length - 1];
  const blueTid = game.blue.tid;

  let blueKills = 0;
  let redKills = 0;
  let blueTowers = 0;
  let redTowers = 0;
  let blueDragons = 0;
  let redDragons = 0;
  let blueHeralds = 0;
  let redHeralds = 0;
  let blueBarons = 0;
  let redBarons = 0;

  for (const ev of slice) {
    const isBlue = ev.tid === blueTid;
    if (ev.type === 'first_blood' || ev.type === 'kill') {
      if (isBlue) blueKills += 1;
      else if (ev.tid >= 0) redKills += 1;
    } else if (ev.type === 'teamfight') {
      const match = ev.text.match(/\((\d+)-(\d+)\)/);
      const winK = match ? Number(match[1]) : 2;
      const loseK = match ? Number(match[2]) : 0;
      if (isBlue) {
        blueKills += winK;
        redKills += loseK;
      } else {
        redKills += winK;
        blueKills += loseK;
      }
    } else if (ev.type === 'tower') {
      if (isBlue) blueTowers += 1;
      else redTowers += 1;
    } else if (ev.type === 'dragon') {
      if (isBlue) blueDragons += 1;
      else redDragons += 1;
    } else if (ev.type === 'herald') {
      if (isBlue) blueHeralds += 1;
      else redHeralds += 1;
    } else if (ev.type === 'baron') {
      if (isBlue) blueBarons += 1;
      else redBarons += 1;
    }
  }

  const minute = current ? current.minute : 0;
  const goldDiff = current ? current.goldDiff : 0;
  const progress = game.durationMin > 0 ? Math.min(1, minute / game.durationMin) : 0;
  const totalFinalGold = game.blue.gold + game.red.gold;
  const estTotalGold = Math.max(5000, 5000 + (totalFinalGold - 5000) * progress);
  const blueGold = Math.max(2500, Math.round((estTotalGold + goldDiff) / 2));
  const redGold = Math.max(2500, Math.round((estTotalGold - goldDiff) / 2));

  return {
    minute,
    goldDiff,
    blueKills,
    redKills,
    blueGold,
    redGold,
    blueTowers,
    redTowers,
    blueDragons,
    redDragons,
    blueHeralds,
    redHeralds,
    blueBarons,
    redBarons,
  };
}

export const GameView: React.FC<GameViewProps> = ({
  state,
  gid,
  autoPlayLive = false,
  onSelectGame,
  onSelectPlayer,
  onBack,
}) => {
  const teamMap = useMemo(() => {
    const map = new Map<number, Team>();
    for (const t of state.teams) map.set(t.tid, t);
    return map;
  }, [state.teams]);

  const game = useMemo(() => {
    if (state.games.length === 0) return undefined;
    if (gid !== null) {
      const found = state.games.find((g) => g.gid === gid);
      if (found) return found;
    }
    return state.games[state.games.length - 1];
  }, [state.games, gid]);

  const [liveMode, setLiveMode] = useState<boolean>(Boolean(autoPlayLive));
  const [eventIdx, setEventIdx] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(Boolean(autoPlayLive));
  const [speedMs, setSpeedMs] = useState<900 | 350 | 120>(900);
  const logContainerRef = useRef<HTMLDivElement | null>(null);

  // Sync live mode state when selected game or autoPlayLive changes
  useEffect(() => {
    if (!game) return;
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

  // Step through play-by-play events in live mode
  useEffect(() => {
    if (!game || !liveMode || !isPlaying) return;
    const lastIdx = Math.max(0, game.playByPlay.length - 1);
    if (eventIdx >= lastIdx) {
      setIsPlaying(false);
      return;
    }
    const timer = window.setInterval(() => {
      setEventIdx((prev) => {
        if (prev >= lastIdx) {
          setIsPlaying(false);
          return lastIdx;
        }
        const next = prev + 1;
        if (next >= lastIdx) {
          setIsPlaying(false);
        }
        return next;
      });
    }, speedMs);

    return () => window.clearInterval(timer);
  }, [game, liveMode, isPlaying, speedMs, eventIdx]);

  // Auto-scroll play-by-play log in live mode
  useEffect(() => {
    if (!liveMode || !logContainerRef.current) return;
    logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
  }, [eventIdx, liveMode]);

  const recentGames = useMemo(() => {
    return [...state.games].reverse().slice(0, 60);
  }, [state.games]);

  const lastEventIdx = game ? Math.max(0, game.playByPlay.length - 1) : 0;
  const liveFinished = !liveMode || eventIdx >= lastEventIdx;
  const liveSnap = useMemo(
    () => (game ? computeLiveSnapshot(game, eventIdx) : null),
    [game, eventIdx]
  );

  // Gold Differential Timeline SVG geometry (must stay above early return per Rules of Hooks)
  const timelineData = useMemo(() => {
    if (!game) return [{ min: 0, diff: 0 }];
    const raw = game.goldTimeline.length > 0 ? game.goldTimeline : [{ min: 0, diff: 0 }];
    if (liveFinished || !liveSnap) return raw;
    const filtered = raw.filter((pt) => pt.min <= liveSnap.minute);
    if (filtered.length === 0) return [{ min: 0, diff: 0 }];
    const lastPt = filtered[filtered.length - 1];
    if (lastPt.min < liveSnap.minute) {
      return [...filtered, { min: liveSnap.minute, diff: liveSnap.goldDiff }];
    }
    return filtered;
  }, [game, liveFinished, liveSnap]);

  if (!game || !liveSnap) {
    return (
      <div className="stack">
        <div className="page-header">
          <button type="button" className="btn" onClick={onBack}>
            <ArrowLeft size={14} />
            Back
          </button>
        </div>
        <div className="card">
          <div className="card-title">No Games Played Yet</div>
          <p style={{ margin: 0, color: 'var(--text-muted)' }}>
            Simulate a day or series to view box scores, gold charts, and live play-by-play broadcasts.
          </p>
        </div>
      </div>
    );
  }

  const blueTeam = teamMap.get(game.blue.tid);
  const redTeam = teamMap.get(game.red.tid);
  const visibleEvents = liveMode
    ? game.playByPlay.slice(0, eventIdx + 1)
    : game.playByPlay;

  const displayBlue = liveFinished
    ? {
        kills: game.blue.kills,
        gold: game.blue.gold,
        towers: game.blue.towers,
        dragons: game.blue.dragons,
        heralds: game.blue.heralds,
        barons: game.blue.barons,
      }
    : {
        kills: liveSnap.blueKills,
        gold: liveSnap.blueGold,
        towers: liveSnap.blueTowers,
        dragons: liveSnap.blueDragons,
        heralds: liveSnap.blueHeralds,
        barons: liveSnap.blueBarons,
      };

  const displayRed = liveFinished
    ? {
        kills: game.red.kills,
        gold: game.red.gold,
        towers: game.red.towers,
        dragons: game.red.dragons,
        heralds: game.red.heralds,
        barons: game.red.barons,
      }
    : {
        kills: liveSnap.redKills,
        gold: liveSnap.redGold,
        towers: liveSnap.redTowers,
        dragons: liveSnap.redDragons,
        heralds: liveSnap.redHeralds,
        barons: liveSnap.redBarons,
      };

  const startReplay = () => {
    setLiveMode(true);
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

  const svgW = 640;
  const svgH = 200;
  const padL = 52;
  const padR = 16;
  const padT = 18;
  const padB = 26;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;
  const maxMin = Math.max(1, game.durationMin, ...game.goldTimeline.map((p) => p.min));
  const rawMaxAbs = Math.max(
    1500,
    ...game.goldTimeline.map((p) => Math.abs(p.diff)),
    Math.abs(liveSnap.goldDiff)
  );
  const yBound = Math.ceil(rawMaxAbs / 500) * 500;

  const toX = (m: number) => padL + (m / maxMin) * plotW;
  const toY = (d: number) => padT + ((yBound - d) / (2 * yBound)) * plotH;
  const zeroY = toY(0);

  const linePoints = timelineData.map((pt) => `${toX(pt.min).toFixed(1)},${toY(pt.diff).toFixed(1)}`).join(' ');
  const firstX = toX(timelineData[0].min).toFixed(1);
  const lastX = toX(timelineData[timelineData.length - 1].min).toFixed(1);
  const areaPoints = `${firstX},${zeroY.toFixed(1)} ${linePoints} ${lastX},${zeroY.toFixed(1)}`;
  const clipIdPrefix = `gold-clip-${game.gid}`;

  const renderSideBySideScoreboard = () => {
    return (
      <div className="card">
        <div className="card-title">
          <div className="row-wrap" style={{ gap: 8 }}>
            <span className="badge" style={{ background: 'var(--accent-blue)', color: '#fff', fontSize: 10.5 }}>
              BLUE
            </span>
            {blueTeam && <span className="team-dot" style={{ background: blueTeam.color }} />}
            <span>{blueTeam?.abbrev ?? 'BLU'}</span>
            {game.blue.won && (
              <span className="badge" style={{ background: 'var(--row-success)', color: 'var(--accent-green)' }}>
                WIN
              </span>
            )}
            <span style={{ color: 'var(--text-muted)', fontWeight: 700, fontSize: 13 }}>
              {game.blue.kills} – {game.red.kills}
            </span>
            {game.red.won && (
              <span className="badge" style={{ background: 'var(--row-success)', color: 'var(--accent-green)' }}>
                WIN
              </span>
            )}
            <span>{redTeam?.abbrev ?? 'RED'}</span>
            {redTeam && <span className="team-dot" style={{ background: redTeam.color }} />}
            <span className="badge" style={{ background: 'var(--accent-red)', color: '#fff', fontSize: 10.5 }}>
              RED
            </span>
          </div>
          <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>
            {formatGoldShort(game.blue.gold)}g vs {formatGoldShort(game.red.gold)}g · {formatDuration(game.durationMin)}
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
                const bMvp = bp.pid === game.mvpPid;
                const rMvp = rp?.pid === game.mvpPid;
                const laneGoldDiff = rp ? bp.gold - rp.gold : 0;
                return (
                  <tr key={bp.pid}>
                    <td>
                      <div className="cell-inline" style={{ gap: 5 }}>
                        <button
                          type="button"
                          className="player-link"
                          onClick={() => onSelectPlayer(bp.pid)}
                        >
                          {bp.ign}
                        </button>
                        {bMvp && (
                          <span title="Game MVP" style={{ display: 'inline-flex', color: '#eab308' }}>
                            <Star size={13} fill="#eab308" />
                          </span>
                        )}
                      </div>
                    </td>
                    <td style={{ fontWeight: 600 }}>{bp.champName}</td>
                    <td className="num" style={{ fontWeight: 700 }}>
                      {bp.kills}/{bp.deaths}/{bp.assists}
                    </td>
                    <td className="num">{bp.cs}</td>
                    <td className="num">{formatGoldShort(bp.gold)}</td>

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

                    <td className="num">{rp ? formatGoldShort(rp.gold) : '—'}</td>
                    <td className="num">{rp ? rp.cs : '—'}</td>
                    <td className="num" style={{ fontWeight: 700 }}>
                      {rp ? `${rp.kills}/${rp.deaths}/${rp.assists}` : '—'}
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
                          <button
                            type="button"
                            className="player-link"
                            onClick={() => onSelectPlayer(rp.pid)}
                          >
                            {rp.ign}
                          </button>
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

  const renderBoxScoreTable = (teamBox: GameTeamBox, team: Team | undefined, sideLabel: string) => {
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
                        <button
                          type="button"
                          className="player-link"
                          onClick={() => onSelectPlayer(pb.pid)}
                        >
                          {pb.ign}
                        </button>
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
              {game.playoffs
                ? `${game.roundName ?? 'Playoffs'} · Game ${game.gameNumber ?? ''}`
                : `Season ${game.season} · Day ${game.day}`}
            </h1>
            <p className="page-subtitle">
              {blueTeam?.name ?? 'Blue'} vs {redTeam?.name ?? 'Red'}
            </p>
          </div>
        </div>

        <div className="row-wrap">
          <select
            className="select"
            value={game.gid}
            onChange={(e) => onSelectGame(Number(e.target.value))}
            aria-label="Select game"
          >
            {recentGames.map((g) => {
              const b = teamMap.get(g.blue.tid);
              const r = teamMap.get(g.red.tid);
              const label = g.playoffs
                ? `S${g.season} ${g.roundName ?? 'PO'} G${g.gameNumber ?? 1}`
                : `S${g.season} D${g.day}`;
              return (
                <option key={g.gid} value={g.gid}>
                  {label}: {b?.abbrev ?? 'BLU'} vs {r?.abbrev ?? 'RED'} ({formatDuration(g.durationMin)})
                </option>
              );
            })}
          </select>

          {!liveMode && (
            <button type="button" className="btn btn-primary" onClick={startReplay}>
              <RotateCcw size={14} />
              Watch Live Replay
            </button>
          )}
        </div>
      </div>

      {/* Live Play-by-Play Control Bar */}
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
                {liveFinished ? 'FINAL' : 'LIVE SPECTATOR'}
              </span>
              <span style={{ fontSize: 13, fontWeight: 700 }}>
                Minute {liveSnap.minute}:00
              </span>
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Event {Math.min(eventIdx + 1, game.playByPlay.length)} / {game.playByPlay.length}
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
                {([
                  { label: '1x', ms: 900 },
                  { label: '3x', ms: 350 },
                  { label: '8x', ms: 120 },
                ] as const).map((sp) => (
                  <button
                    key={sp.label}
                    type="button"
                    className={`btn btn-sm ${speedMs === sp.ms ? 'btn-primary' : ''}`}
                    onClick={() => setSpeedMs(sp.ms)}
                  >
                    {sp.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                className="btn btn-sm btn-success"
                onClick={skipToFinal}
              >
                <FastForward size={13} />
                Skip to Final Box Score
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Scoreboard Card */}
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
              {liveFinished && game.blue.won && (
                <span
                  className="badge"
                  style={{ background: 'var(--row-success)', color: 'var(--accent-green)' }}
                >
                  <Trophy size={11} style={{ marginRight: 3 }} />
                  WINNER
                </span>
              )}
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
              {liveFinished
                ? `Final · ${formatDuration(game.durationMin)}`
                : `In Progress · ${liveSnap.minute}:00`}
            </div>
            <div
              style={{
                fontSize: 12,
                fontWeight: 700,
                marginTop: 3,
                color:
                  (liveFinished ? game.blue.gold - game.red.gold : liveSnap.goldDiff) >= 0
                    ? 'var(--accent-blue)'
                    : 'var(--accent-red)',
              }}
            >
              Gold Diff:{' '}
              {formatGoldDiffShort(
                liveFinished ? game.blue.gold - game.red.gold : liveSnap.goldDiff
              )}
            </div>
          </div>

          {/* Red Team */}
          <div style={{ textAlign: 'right' }}>
            <div className="row-wrap" style={{ gap: 8, justifyContent: 'flex-end' }}>
              {liveFinished && game.red.won && (
                <span
                  className="badge"
                  style={{ background: 'var(--row-success)', color: 'var(--accent-green)' }}
                >
                  <Trophy size={11} style={{ marginRight: 3 }} />
                  WINNER
                </span>
              )}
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

        {/* Bans & Picks */}
        <div
          className="grid-2"
          style={{
            marginTop: 14,
            paddingTop: 12,
            borderTop: '1px solid var(--border)',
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

      {/* Gold Differential Timeline SVG Chart */}
      <div className="card">
        <div className="card-title">
          <span>Gold Differential Timeline</span>
          <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 500 }}>
            Blue Above Zero · Red Below Zero
          </span>
        </div>

        <svg
          viewBox={`0 0 ${svgW} ${svgH}`}
          style={{ width: '100%', height: 'auto', maxHeight: 220, display: 'block' }}
          role="img"
          aria-label="Gold differential timeline chart"
        >
          <defs>
            <clipPath id={`${clipIdPrefix}-above`}>
              <rect x={padL} y={padT} width={plotW} height={Math.max(0, zeroY - padT)} />
            </clipPath>
            <clipPath id={`${clipIdPrefix}-below`}>
              <rect
                x={padL}
                y={zeroY}
                width={plotW}
                height={Math.max(0, padT + plotH - zeroY)}
              />
            </clipPath>
          </defs>

          {/* Horizontal Grid Lines */}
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
          {/* Zero Midline */}
          <line
            x1={padL}
            y1={zeroY}
            x2={svgW - padR}
            y2={zeroY}
            stroke="var(--border-strong)"
            strokeWidth={1.5}
          />

          {/* Y-Axis Labels */}
          <text
            x={padL - 6}
            y={padT + 4}
            textAnchor="end"
            fontSize="10.5"
            fill="var(--accent-blue)"
            fontWeight="700"
          >
            +{formatGoldShort(yBound)}
          </text>
          <text
            x={padL - 6}
            y={zeroY + 4}
            textAnchor="end"
            fontSize="10.5"
            fill="var(--text-muted)"
          >
            0
          </text>
          <text
            x={padL - 6}
            y={padT + plotH + 3}
            textAnchor="end"
            fontSize="10.5"
            fill="var(--accent-red)"
            fontWeight="700"
          >
            -{formatGoldShort(yBound)}
          </text>

          {/* X-Axis Labels */}
          <text
            x={padL}
            y={svgH - 6}
            textAnchor="start"
            fontSize="10.5"
            fill="var(--text-muted)"
          >
            0m
          </text>
          <text
            x={padL + plotW / 2}
            y={svgH - 6}
            textAnchor="middle"
            fontSize="10.5"
            fill="var(--text-muted)"
          >
            {Math.round(maxMin / 2)}m
          </text>
          <text
            x={svgW - padR}
            y={svgH - 6}
            textAnchor="end"
            fontSize="10.5"
            fill="var(--text-muted)"
          >
            {maxMin}m
          </text>

          {/* Blue Area & Stroke Above Zero */}
          {timelineData.length > 1 && (
            <>
              <polygon
                points={areaPoints}
                fill="var(--accent-blue)"
                fillOpacity={0.22}
                clipPath={`url(#${clipIdPrefix}-above)`}
              />
              <polyline
                points={linePoints}
                fill="none"
                stroke="var(--accent-blue)"
                strokeWidth={2.2}
                clipPath={`url(#${clipIdPrefix}-above)`}
              />
              {/* Red Area & Stroke Below Zero */}
              <polygon
                points={areaPoints}
                fill="var(--accent-red)"
                fillOpacity={0.22}
                clipPath={`url(#${clipIdPrefix}-below)`}
              />
              <polyline
                points={linePoints}
                fill="none"
                stroke="var(--accent-red)"
                strokeWidth={2.2}
                clipPath={`url(#${clipIdPrefix}-below)`}
              />
            </>
          )}

          {/* Latest Point Marker */}
          {timelineData.length > 0 && (() => {
            const lastPt = timelineData[timelineData.length - 1];
            const cx = toX(lastPt.min);
            const cy = toY(lastPt.diff);
            const col = lastPt.diff >= 0 ? 'var(--accent-blue)' : 'var(--accent-red)';
            return <circle cx={cx} cy={cy} r={4} fill={col} stroke="#fff" strokeWidth={1.5} />;
          })()}
        </svg>
      </div>

      {/* Left-to-Right Basic Scoreboard + Detailed Advanced Box Scores Below */}
      {liveFinished ? (
        <div className="stack">
          {renderSideBySideScoreboard()}
          <div style={{ marginTop: 4 }}>
            <h2 style={{ margin: '0 0 10px', fontSize: 15, fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
              Advanced Match Stats
            </h2>
            <div className="stack">
              {renderBoxScoreTable(game.blue, blueTeam, 'BLUE')}
              {renderBoxScoreTable(game.red, redTeam, 'RED')}
            </div>
          </div>
        </div>
      ) : (
        <div className="card">
          <div className="card-title">
            <span className="row-wrap" style={{ gap: 6 }}>
              <Flame size={15} style={{ color: 'var(--accent-amber)' }} />
              Live Match Lineups (Box Score Unlocks at Nexus Fall)
            </span>
            <button type="button" className="btn btn-sm btn-success" onClick={skipToFinal}>
              Reveal Final Box Score
            </button>
          </div>
          <div className="grid-2">
            {[
              { box: game.blue, team: blueTeam, label: 'Blue Side' },
              { box: game.red, team: redTeam, label: 'Red Side' },
            ].map((side) => (
              <div key={side.label} className="table-wrap">
                <table className="z-table">
                  <thead>
                    <tr>
                      <th>Role</th>
                      <th>Player</th>
                      <th>Champion</th>
                    </tr>
                  </thead>
                  <tbody>
                    {side.box.players.map((pb) => (
                      <tr key={pb.pid}>
                        <td>
                          <span className="badge role-badge" style={{ background: ROLE_BG[pb.role] }}>
                            {pb.role}
                          </span>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="player-link"
                            onClick={() => onSelectPlayer(pb.pid)}
                          >
                            {pb.ign}
                          </button>
                        </td>
                        <td>{pb.champName}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Chronological Play-by-Play Log */}
      <div className="card">
        <div className="card-title">
          <span>Chronological Play-by-Play Log</span>
          <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 500 }}>
            {visibleEvents.length} events
          </span>
        </div>

        <div
          ref={logContainerRef}
          style={{
            maxHeight: 400,
            overflowY: 'auto',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius)',
          }}
        >
          {visibleEvents.map((ev, idx) => {
            const meta = EVENT_META[ev.type];
            const evTeam = ev.tid >= 0 ? teamMap.get(ev.tid) : undefined;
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
                  padding: '8px 10px',
                  borderBottom: '1px solid var(--border)',
                  background: isLatestLive ? 'var(--row-user)' : undefined,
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
  );
};
