import React from 'react';
import { Region } from '../types';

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

export const RegionPill: React.FC<{ region: Region }> = ({ region }) => {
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
