import React, { useState } from 'react';
import { GameRecord } from '../types';
import { useNarrow } from '../utils/useNarrow';

const H = 300;
const PAD = { left: 44, right: 14, top: 14, bottom: 24 };
const PLOT_H = H - PAD.top - PAD.bottom;

interface WinPoint {
  min: number;
  win: number;
  event?: number; // index in the play-by-play
}

/** Blue's chance of winning over the match: one point per event and one per two minutes. */
function getWinPoints(game: GameRecord, lastEvent: number): WinPoint[] {
  const events = game.playByPlay
    .slice(0, lastEvent + 1)
    .flatMap((e, i): WinPoint[] =>
      e.win === undefined ? [] : [{ min: e.minute, win: e.win, event: i }]
    );
  const minute = game.playByPlay[lastEvent]?.minute ?? 0;
  const finished = lastEvent >= game.playByPlay.length - 1;
  const samples = game.goldTimeline.flatMap((p): WinPoint[] =>
    p.win !== undefined && (finished || p.min < minute) ? [{ min: p.min, win: p.win }] : []
  );
  // A sample is taken at the end of its minute, after that minute's events
  return [...events, ...samples].sort(
    (a, b) => a.min - b.min || Number(a.event === undefined) - Number(b.event === undefined)
  );
}

/** The events that moved the win chance most, in the order they happened. */
function getBiggestSwings(points: WinPoint[], count: number): { point: WinPoint; change: number }[] {
  return points
    .map((point, i) => ({ point, change: point.win - (points[i - 1]?.win ?? point.win) }))
    .filter((s) => s.point.event !== undefined && s.point.win > 0 && s.point.win < 100)
    .filter((s) => Math.abs(s.change) >= 6)
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change))
    .slice(0, count)
    .sort((a, b) => a.point.min - b.point.min);
}

/** Win chance beside the match timeline. Selecting a swing highlights the same play on the map. */
export const WinChanceChart: React.FC<{
  game: GameRecord;
  blueName: string;
  redName: string;
  /** Last event to show. Everything after it stays hidden while a match is watched live. */
  lastEvent: number;
  axisMinutes: number;
  selectedEvent: number | null;
  onSelectEvent: (idx: number | null) => void;
}> = ({ game, blueName, redName, lastEvent, axisMinutes, selectedEvent, onSelectEvent }) => {
  const [hoverMin, setHoverMin] = useState<number | null>(null);
  const narrow = useNarrow();
  const W = narrow ? 360 : 640;
  const PLOT_W = W - PAD.left - PAD.right;
  const points = getWinPoints(game, lastEvent);
  if (points.length === 0) return null;

  const x = (min: number) => PAD.left + (min / axisMinutes) * PLOT_W;
  const y = (win: number) => PAD.top + ((100 - win) / 100) * PLOT_H;
  const line = points.map((p) => `${x(p.min).toFixed(1)},${y(p.win).toFixed(1)}`).join(' ');
  const now = points[points.length - 1];
  const area = `${x(points[0].min)},${y(50)} ${line} ${x(now.min)},${y(50)}`;
  const swings = getBiggestSwings(points, 3);
  const hovered =
    hoverMin === null
      ? undefined
      : ([...points].reverse().find((p) => p.min <= hoverMin) ?? points[0]);
  const marked = hovered ?? now;
  const leader = (win: number) => (win >= 50 ? `${blueName} ${win}%` : `${redName} ${100 - win}%`);
  const clip = `win-clip-${game.gid}`;
  const step = narrow ? 10 : 5;
  const ticks = Array.from({ length: Math.floor(axisMinutes / step) + 1 }, (_, i) => i * step);

  return (
    <div className="card">
      <div className="card-title">
        <span>Win Chance</span>
        <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>
          {hovered
            ? `${hovered.min}m · ${leader(hovered.win)}`
            : `Before the game: ${leader(points[0].win)}`}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        style={{ width: '100%', height: 'auto', display: 'block', touchAction: 'pan-y' }}
        role="img"
        aria-label={`Win chance over time, now ${leader(now.win)}`}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const min = (((e.clientX - box.left) / box.width) * W - PAD.left) / PLOT_W;
          setHoverMin(Math.max(0, Math.min(now.min, Math.round(min * axisMinutes))));
        }}
        onPointerLeave={() => setHoverMin(null)}
      >
        <clipPath id={`${clip}-blue`}>
          <rect x={PAD.left} y={PAD.top} width={PLOT_W} height={PLOT_H / 2} />
        </clipPath>
        <clipPath id={`${clip}-red`}>
          <rect x={PAD.left} y={y(50)} width={PLOT_W} height={PLOT_H / 2} />
        </clipPath>
        {[100, 75, 50, 75, 100].map((label, i) => (
          <g key={i}>
            <line
              x1={PAD.left}
              x2={W - PAD.right}
              y1={y(100 - i * 25)}
              y2={y(100 - i * 25)}
              stroke={i === 2 ? 'var(--border-strong)' : 'var(--border)'}
            />
            <text
              x={PAD.left - 6}
              y={y(100 - i * 25) + 4}
              textAnchor="end"
              fontSize="11"
              fill="var(--text-muted)"
            >
              {label}%
            </text>
          </g>
        ))}
        {ticks.map((m) => (
          <text key={m} x={x(m)} y={H - 7} textAnchor="middle" fontSize="11" fill="var(--text-muted)">
            {m}m
          </text>
        ))}
        <polygon
          points={area}
          fill="var(--accent-blue)"
          fillOpacity={0.2}
          clipPath={`url(#${clip}-blue)`}
        />
        <polygon
          points={area}
          fill="var(--accent-red)"
          fillOpacity={0.2}
          clipPath={`url(#${clip}-red)`}
        />
        <polyline
          points={line}
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinejoin="round"
        />
        <text x={PAD.left + 8} y={PAD.top + 16} fontSize="12" fontWeight={700} fill="var(--text-muted)">
          {blueName}
        </text>
        <text
          x={PAD.left + 8}
          y={PAD.top + PLOT_H - 8}
          fontSize="12"
          fontWeight={700}
          fill="var(--text-muted)"
        >
          {redName}
        </text>
        {hovered && (
          <line
            x1={x(hovered.min)}
            x2={x(hovered.min)}
            y1={PAD.top}
            y2={PAD.top + PLOT_H}
            stroke="var(--text-muted)"
          />
        )}
        {swings.map(({ point }) => (
          <circle
            key={point.event}
            cx={x(point.min)}
            cy={y(point.win)}
            r={point.event === selectedEvent ? 8 : 5}
            fill="var(--accent-amber)"
            stroke="var(--bg-surface)"
            strokeWidth={2}
          />
        ))}
        <circle
          cx={x(marked.min)}
          cy={y(marked.win)}
          r={5}
          fill={marked.win >= 50 ? 'var(--accent-blue)' : 'var(--accent-red)'}
          stroke="var(--bg-surface)"
          strokeWidth={2}
        />
      </svg>
      {swings.length > 0 && (
        <div className="row-wrap" style={{ gap: 6, marginTop: 6 }}>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Biggest swings:</span>
          {swings.map(({ point, change }) => (
            <button
              key={point.event}
              type="button"
              className={`btn btn-sm ${point.event === selectedEvent ? 'btn-primary' : ''}`}
              aria-pressed={point.event === selectedEvent}
              onClick={() => onSelectEvent(point.event === selectedEvent ? null : point.event!)}
            >
              {point.min}m · {change > 0 ? blueName : redName} +{Math.abs(change)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
