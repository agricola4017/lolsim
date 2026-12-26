import React, { useMemo, useState } from 'react';
import { GameRecord, PlayByPlayEvent } from '../types';
import { useNarrow } from '../utils/useNarrow';

type EvType = 'kill' | 'teamfight' | 'tower' | 'dragon' | 'herald' | 'baron' | 'inhibitor';

const FILTERS: { id: EvType; label: string }[] = [
  { id: 'kill', label: 'Kills' },
  { id: 'teamfight', label: 'Teamfights' },
  { id: 'tower', label: 'Towers' },
  { id: 'dragon', label: 'Dragons' },
  { id: 'herald', label: 'Herald' },
  { id: 'baron', label: 'Baron' },
  { id: 'inhibitor', label: 'Inhibitors' },
];

/**
 * Each event has its own outline, so they can be told apart on a phone without colour: a dot, a
 * cross, a turret, a flame, an eye, a crown and a ring. Drawn around 0,0.
 */
const GLYPHS: Record<EvType, string> = {
  kill: 'M-3.5 0a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0z',
  teamfight: 'M-7-4.5L-4.5-7L0-2.5L4.5-7L7-4.5L2.5 0L7 4.5L4.5 7L0 2.5L-4.5 7L-7 4.5L-2.5 0z',
  tower: 'M-5 8V-8h2.5v3h1.5v-3h2v3h1.5v-3H5V8z',
  dragon: 'M0-9C1-4 7-2 7 3a7 6 0 0 1-14 0c0-3 2-4 3-6c1 2 1 3 2 3C-1-3-1-6 0-9z',
  herald: 'M-9 0Q0-10 9 0Q0 10-9 0zM-2.8 0a2.8 2.8 0 1 0 5.6 0a2.8 2.8 0 1 0 -5.6 0z',
  baron: 'M-10 7V-6L-5-1L0-9L5-1L10-6V7z',
  inhibitor: 'M-7 0a7 7 0 1 0 14 0a7 7 0 1 0 -14 0zM-3.5 0a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0z',
};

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
    // An event goes on the first row where it has room, so no two shapes cover each other
    const rows: Record<'blue' | 'red', number[]> = { blue: [], red: [] };
    const gap = narrow ? 18 : 19;
    return evs.map(({ e, i, t }) => {
      const side: 'blue' | 'red' = e.tid === game.blue.tid ? 'blue' : 'red';
      const x = toX(e.minute);
      const free = rows[side].findIndex((last) => x - last >= gap);
      const stack = free < 0 ? rows[side].length : free;
      rows[side][stack] = x;
      return { e, i, t, side, stack };
    });
  }, [game, lastEvent, narrow, maxMin]);

  const shown = placed.filter((p) => active[p.t]);
  const counts = (side: 'blue' | 'red', t: EvType) => placed.filter((p) => p.side === side && p.t === t).length;

  const marker = (t: EvType, x: number, y: number, color: string, key: string, title: string) => (
    <path
      key={key}
      d={GLYPHS[t]}
      transform={`translate(${x} ${y})`}
      fill={color}
      fillRule="evenodd"
      stroke="var(--bg-surface)"
      strokeWidth={1}
      onMouseEnter={() => setHover(title)}
      onMouseLeave={() => setHover(null)}
      onClick={() => setHover(title)}
    >
      <title>{title}</title>
    </path>
  );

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
              <svg width="13" height="13" viewBox="-10 -10 20 20" aria-hidden="true" style={{ verticalAlign: -2, marginRight: 4 }}>
                <path d={GLYPHS[f.id]} fill="currentColor" fillRule="evenodd" />
              </svg>
              {f.label} <span style={{ opacity: 0.85 }}>(<span style={{ color: active[f.id] ? '#bfdbfe' : BLUE }}>{b}</span>–<span style={{ color: active[f.id] ? '#fecaca' : RED }}>{r}</span>)</span>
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
          const off = 16 + stack * 16;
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
