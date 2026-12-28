import React from 'react';
import { GamePlayerBox, Role } from '../types';
import { formatPct } from '../utils/format';

/** The stats and formatting shared by the box score and the lane cards. */

export const ROLE_COLORS: Record<Role, string> = {
  TOP: '#d97706',
  JGL: '#059669',
  MID: '#2563eb',
  ADC: '#dc2626',
  SUP: '#7c3aed',
};

export const thousands = (v: number) => (Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(Math.round(v)));
export const whole = (v: number) => String(Math.round(v));
export const signed = (v: number) => (v > 0 ? `+${thousands(v)}` : thousands(v));
export const percent = (v: number) => formatPct(v / 100, 0);
export const kdaRatio = (s: { kills: number; deaths: number; assists: number }) => (s.kills + s.assists) / Math.max(1, s.deaths);

export interface Stat<T> {
  label: string;
  of: (side: T) => number;
  show: (v: number) => string;
  /** `of` is already the left side's lead, so there are no two values to set side by side. */
  lead?: boolean;
  /** Fewer is better, as with deaths. */
  low?: boolean;
  /** Neither more nor less is better, as with damage taken. */
  neutral?: boolean;
  /** Leaves the stat out when it says no for both sides. */
  when?: (side: T) => boolean;
}

/** A gap with its sign, and whether it is good for the left side. */
export function gapOf(value: number, show: (v: number) => string, low = false) {
  const size = show(Math.abs(value)).replace('%', '');
  if (Number.parseFloat(size) === 0) return { text: '0', way: '' };
  return { text: `${value > 0 ? '+' : '−'}${size}`, way: value > 0 !== low ? 'up' : 'down' };
}

/** The background of a gap: green or red, stronger the bigger it is. `heat` runs from 0 to 1. */
export function shade(way: string, heat: number): React.CSSProperties | undefined {
  if (!way) return undefined;
  const tint = way === 'up' ? '34, 160, 85' : '220, 53, 69';
  return { background: `rgba(${tint}, ${(0.08 + Math.min(1, heat) * 0.28).toFixed(2)})` };
}

export const PLAYER_STATS: Stat<GamePlayerBox>[] = [
  { label: 'Kills', of: (p) => p.kills, show: whole },
  { label: 'Deaths', of: (p) => p.deaths, show: whole, low: true },
  { label: 'Assists', of: (p) => p.assists, show: whole },
  { label: 'KDA', of: kdaRatio, show: (v) => v.toFixed(1) },
  { label: 'Damage', of: (p) => p.damage, show: thousands },
  { label: 'DPM', of: (p) => Math.round(p.dpm), show: whole },
  { label: 'Dmg share', of: (p) => Math.round(p.damageShare * 100), show: percent },
  { label: 'Dmg taken', of: (p) => p.damageTaken ?? 0, show: thousands, neutral: true, when: (p) => p.damageTaken !== undefined },
  { label: 'Kill part.', of: (p) => Math.round(p.kp * 100), show: percent },
  { label: 'Gold', of: (p) => p.gold, show: thousands },
  { label: 'Gold at 15', of: (p) => p.goldDiff15, show: thousands, lead: true },
  { label: 'CS', of: (p) => p.cs, show: whole },
  { label: 'CS at 15', of: (p) => p.csAt15, show: whole },
  { label: 'Solo kills', of: (p) => p.soloKills, show: whole },
  { label: 'Vision', of: (p) => p.visionScore, show: whole },
  { label: 'Wards put', of: (p) => p.wardsPlaced, show: whole },
  { label: 'Wards cleared', of: (p) => p.wardsCleared, show: whole },
  { label: 'Saves', of: (p) => p.saves ?? 0, show: whole, when: (p) => p.saves !== undefined },
  { label: 'Steals', of: (p) => p.steals ?? 0, show: whole, when: (p) => Boolean(p.steals) },
  { label: 'MVP score', of: (p) => p.mvpScore, show: (v) => v.toFixed(1) },
];
