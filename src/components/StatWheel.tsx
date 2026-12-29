import React, { createContext, useContext } from 'react';
import { isUnseenProspect } from '../engine/origin';
import { playerWheel, Wheel } from '../engine/wheel';
import { LeagueState, Player } from '../types';

/** The league, for the small wheels that sit on rows deep inside lists. */
export const LeagueContext = createContext<LeagueState | null>(null);

interface Props {
  wheel: Wheel;
  size: number;
  /** A second player's numbers, drawn as an outline over the first. */
  compare?: number[];
  /** Name and number of each part around the edge. */
  labels?: boolean;
  /** Short text in the middle, such as a role or a rating. */
  mid?: React.ReactNode;
  midColor?: string;
}

/** A ring of wedges: the longer the wedge, the better. Ratings are drawn hollow, a season filled. */
export const StatWheel: React.FC<Props> = ({ wheel, size, compare, labels, mid, midColor }) => {
  const c = size / 2;
  const pad = labels ? 34 : 1;
  const outer = c - pad;
  // Small wheels keep a wider hole, so the role in the middle stays clear of the wedges
  const inner = outer * (mid !== undefined && size <= 60 ? 0.56 : 0.36);
  const n = wheel.values.length;
  const at = (angle: number, r: number) =>
    `${(c + r * Math.cos(angle)).toFixed(1)} ${(c + r * Math.sin(angle)).toFixed(1)}`;
  const wedge = (i: number, value: number) => {
    const gap = size > 60 ? 0.025 : 0.05;
    const a = (i / n) * 2 * Math.PI - Math.PI / 2 + gap;
    const b = ((i + 1) / n) * 2 * Math.PI - Math.PI / 2 - gap;
    const r = inner + ((outer - inner) * Math.max(6, Math.min(100, value))) / 100;
    return `M${at(a, inner)}L${at(a, r)}A${r} ${r} 0 0 1 ${at(b, r)}L${at(b, inner)}A${inner} ${inner} 0 0 0 ${at(a, inner)}Z`;
  };
  const filled = wheel.mode === 'season';
  return (
    <svg
      className="stat-wheel"
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={`${filled ? 'Season, against the same role' : 'Ratings'}: ${wheel.values
        .map((v, i) => `${wheel.axes[i]} ${v}`)
        .join(', ')}`}
    >
      {wheel.values.map((v, i) => (
        <g key={wheel.axes[i]}>
          <path d={wedge(i, 100)} fill="var(--bg-surface-alt)" />
          <path
            d={wedge(i, v)}
            fill="var(--accent-blue)"
            fillOpacity={filled ? (v >= 50 ? 0.95 : 0.55) : 0.18}
            stroke={filled ? 'none' : 'var(--accent-blue)'}
            strokeWidth={filled ? 0 : 1}
          />
        </g>
      ))}
      {compare?.map((v, i) => (
        <path key={i} d={wedge(i, v)} fill="none" stroke="var(--accent-amber)" strokeWidth={1.8} />
      ))}
      {labels &&
        wheel.axes.map((label, i) => {
          const a = ((i + 0.5) / n) * 2 * Math.PI - Math.PI / 2;
          const x = c + (outer + 17) * Math.cos(a);
          const y = c + (outer + 14) * Math.sin(a);
          return (
            <text key={label} x={x} y={y} textAnchor="middle" fontSize="9.5" fill="var(--text-muted)">
              {label}
              <tspan x={x} dy="11" fontWeight={800} fill="var(--text-main)">
                {wheel.values[i]}
              </tspan>
            </text>
          );
        })}
      {mid !== undefined && (
        <text
          x={c}
          y={c}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={size > 90 ? 19 : size > 44 ? 9 : 8}
          fontWeight={800}
          fill={midColor ?? 'var(--text-main)'}
        >
          {mid}
        </text>
      )}
    </svg>
  );
};

export const ROLE_INK: Record<Player['role'], string> = {
  TOP: '#d97706',
  JGL: '#059669',
  MID: '#2563eb',
  ADC: '#dc2626',
  SUP: '#7c3aed',
};

/** A row-sized wheel for any player, with their role in the middle. */
export const PlayerWheel: React.FC<{ player: Player; size?: number; role?: string }> = ({ player, size = 40, role }) => {
  const state = useContext(LeagueContext);
  if (state && isUnseenProspect(state, player)) {
    return (
      <span className="badge archetype-badge" style={{ minWidth: size, justifyContent: 'center' }}>
        {role ?? player.role}
      </span>
    );
  }
  return (
    <StatWheel
      wheel={playerWheel(state, player)}
      size={size}
      mid={role ?? player.role}
      midColor={ROLE_INK[(role ?? player.role) as Player['role']] ?? 'var(--text-muted)'}
    />
  );
};
