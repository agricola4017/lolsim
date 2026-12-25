import React, { useMemo, useState } from 'react';
import { GameRecord, PlayByPlayEvent } from '../types';
import { useNarrow } from '../utils/useNarrow';

type EvType = 'kill' | 'teamfight' | 'tower' | 'dragon' | 'herald' | 'baron' | 'inhibitor';

const FILTERS: { id: EvType; label: string; shape: string }[] = [
  { id: 'kill', label: 'Kills', shape: '●' },
  { id: 'teamfight', label: 'Teamfights', shape: '◆' },
  { id: 'tower', label: 'Towers', shape: '▲' },
  { id: 'dragon', label: 'Dragons', shape: '■' },
  { id: 'herald', label: 'Herald', shape: '★' },
  { id: 'baron', label: 'Baron', shape: '⬢' },
  { id: 'inhibitor', label: 'Inhibitors', shape: '✚' },
];

const BLUE = '#3b82f6';
const RED = '#ef4444';

function normType(t: PlayByPlayEvent['type']): EvType | null {
  if (t === 'first_blood') return 'kill';
  if (t === 'kill' || t === 'teamfight' || t === 'tower' || t === 'dragon' || t === 'herald' || t === 'baron' || t === 'inhibitor') return t;
  return null;
}

/** Readable event timeline: blue events above the gold line, red events below, with filter toggles. */
export const MatchTimeline: React.FC<{
  game: GameRecord;
  /** Last event to show. Everything after it stays hidden while a match is watched live. */
  lastEvent?: number;
  axisMinutes?: number;
  selectedEvent?: number | null;
}> = ({ game, lastEvent = Infinity, axisMinutes, selectedEvent = null }) => {
  const finished = lastEvent >= game.playByPlay.length - 1;
  const goldLine = useMemo(() => {
    if (finished) return game.goldTimeline;
    const now = game.playByPlay[lastEvent];
    const past = game.goldTimeline.filter((p) => p.min < now.minute);
    return [...past, { min: now.minute, diff: now.goldDiff }];
  }, [game, lastEvent, finished]);
  const [active, setActive] = useState<Record<EvType, boolean>>({
    kill: true, teamfight: true, tower: true, dragon: true, herald: true, baron: true, inhibitor: true,
  });
  const [hover, setHover] = useState<string | null>(null);

  const narrow = useNarrow();
  const W = narrow ? 400 : 900;
  const H = narrow ? 340 : 300;
  const padL = 40;
  const padR = 14;
  const padT = 14;
  const padB = 24;
  const plotW = W - padL - padR;
  const midY = padT + (H - padT - padB) / 2;
  const half = (H - padT - padB) / 2;
  const maxMin = axisMinutes ?? Math.max(1, game.durationMin);
  const toX = (m: number) => padL + (m / maxMin) * plotW;

  const maxAbs = Math.max(finished ? 2000 : 8000, ...goldLine.map((p) => Math.abs(p.diff)));
  const goldY = (d: number) => midY - (d / maxAbs) * (half * 0.55);

  const placed = useMemo(() => {
    const evs = game.playByPlay
      .map((e, i) => ({ e, i, t: normType(e.type) }))
      .filter((x): x is { e: PlayByPlayEvent; i: number; t: EvType } => x.t !== null && x.e.tid >= 0 && x.i <= lastEvent);
    // stack events that land on nearly the same x so none overlap
    const slots = new Map<string, number>();
    return evs.map(({ e, i, t }) => {
      const side = e.tid === game.blue.tid ? 'blue' : 'red';
      const bucket = `${side}-${Math.round(e.minute * (narrow ? 0.8 : 1.6))}`;
      const n = slots.get(bucket) ?? 0;
      slots.set(bucket, n + 1);
      return { e, i, t, side, stack: n };
    });
  }, [game, lastEvent, narrow]);

  const shown = placed.filter((p) => active[p.t]);
  const counts = (side: 'blue' | 'red', t: EvType) => placed.filter((p) => p.side === side && p.t === t).length;

  const marker = (t: EvType, x: number, y: number, color: string, key: string, title: string) => {
    const common = { fill: color, stroke: 'var(--bg-surface)', strokeWidth: 1, onMouseEnter: () => setHover(title), onMouseLeave: () => setHover(null) };
    const tip = <title>{title}</title>;
    switch (t) {
      case 'kill':
        return <circle key={key} cx={x} cy={y} r={4.2} {...common}>{tip}</circle>;
      case 'teamfight':
        return <rect key={key} x={x - 5} y={y - 5} width={10} height={10} transform={`rotate(45 ${x} ${y})`} {...common}>{tip}</rect>;
      case 'tower':
        return <polygon key={key} points={`${x},${y - 6} ${x + 5.5},${y + 4} ${x - 5.5},${y + 4}`} {...common}>{tip}</polygon>;
      case 'dragon':
        return <rect key={key} x={x - 5} y={y - 5} width={10} height={10} {...common}>{tip}</rect>;
      case 'herald':
        return <polygon key={key} points={`${x},${y - 7} ${x + 2},${y - 2} ${x + 7},${y - 2} ${x + 3},${y + 1.5} ${x + 4.5},${y + 6.5} ${x},${y + 3.5} ${x - 4.5},${y + 6.5} ${x - 3},${y + 1.5} ${x - 7},${y - 2} ${x - 2},${y - 2}`} {...common}>{tip}</polygon>;
      case 'baron':
        return <polygon key={key} points={`${x - 4},${y - 7} ${x + 4},${y - 7} ${x + 8},${y} ${x + 4},${y + 7} ${x - 4},${y + 7} ${x - 8},${y}`} {...common}>{tip}</polygon>;
      case 'inhibitor':
        return <path key={key} d={`M${x - 2.5},${y - 7} h5 v4.5 h4.5 v5 h-4.5 v4.5 h-5 v-4.5 h-4.5 v-5 h4.5 z`} {...common}>{tip}</path>;
    }
  };

  const selected = selectedEvent === null ? undefined : game.playByPlay[selectedEvent];
  const goldPts = goldLine.map((p) => `${toX(p.min).toFixed(1)},${goldY(p.diff).toFixed(1)}`).join(' ');
  const step = narrow ? 10 : 5;
  const ticks = Array.from({ length: Math.floor(maxMin / step) + 1 }, (_, i) => i * step);

  return (
    <div className="card">
      <div className="card-title">
        <span>Match Timeline</span>
        <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 500 }}>
          Blue events above · Red events below · line = gold diff
        </span>
      </div>

      <div className="row-wrap" style={{ gap: 6, marginBottom: 8 }}>
        {FILTERS.map((f) => {
          const b = counts('blue', f.id);
          const r = counts('red', f.id);
          if (b + r === 0) return null;
          return (
            <button
              key={f.id}
              type="button"
              className={`btn btn-sm ${active[f.id] ? 'btn-primary' : ''}`}
              onClick={() => setActive((a) => ({ ...a, [f.id]: !a[f.id] }))}
              style={{ borderRadius: 999, fontSize: 11.5 }}
              title={`Toggle ${f.label}`}
            >
              {f.shape} {f.label} <span style={{ opacity: 0.85 }}>(<span style={{ color: active[f.id] ? '#bfdbfe' : BLUE }}>{b}</span>–<span style={{ color: active[f.id] ? '#fecaca' : RED }}>{r}</span>)</span>
            </button>
          );
        })}
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }} role="img" aria-label="Match event timeline">
        <rect x={padL} y={padT} width={plotW} height={half} fill={BLUE} fillOpacity={0.05} />
        <rect x={padL} y={midY} width={plotW} height={half} fill={RED} fillOpacity={0.05} />
        {ticks.map((m) => (
          <g key={m}>
            <line x1={toX(m)} x2={toX(m)} y1={padT} y2={H - padB} stroke="var(--border)" strokeDasharray="2 4" />
            <text x={toX(m)} y={H - 8} textAnchor="middle" fontSize="10.5" fill="var(--text-muted)">{m}m</text>
          </g>
        ))}
        <line x1={padL} x2={W - padR} y1={midY} y2={midY} stroke="var(--border-strong)" strokeWidth={1.2} />
        <text x={padL - 6} y={padT + 10} textAnchor="end" fontSize="10.5" fontWeight={700} fill={BLUE}>BLU</text>
        <text x={padL - 6} y={H - padB - 2} textAnchor="end" fontSize="10.5" fontWeight={700} fill={RED}>RED</text>

        {goldPts && <polyline points={goldPts} fill="none" stroke="var(--text-muted)" strokeOpacity={0.7} strokeWidth={1.6} />}

        {shown.map(({ e, i, t, side, stack }) => {
          const x = toX(e.minute);
          const off = 16 + stack * 13;
          const y = side === 'blue' ? midY - Math.min(off, half - 8) - 14 : midY + Math.min(off, half - 8) + 14;
          const col = side === 'blue' ? BLUE : RED;
          const mark = marker(t, x, y, col, `${i}`, `${e.minute}m · ${e.text}`);
          if (i !== selectedEvent) return mark;
          return (
            <g key={i}>
              <circle cx={x} cy={y} r={13} fill="none" stroke="var(--accent-amber)" strokeWidth={3} />
              {mark}
            </g>
          );
        })}
      </svg>

      <div style={{ minHeight: 20, fontSize: 12.5, color: 'var(--text-muted)', marginTop: 4 }}>
        {hover ?? (selected && `${selected.minute}m · ${selected.text}`) ?? (
          <>
            <span className="hint-mouse">Hover</span>
            <span className="hint-touch">Tap</span> an icon for details. Use the toggles to declutter.
          </>
        )}
      </div>
    </div>
  );
};
