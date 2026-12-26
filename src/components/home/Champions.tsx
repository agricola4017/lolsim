import React from 'react';

const COLORS = ['#2563eb', '#22a055', '#f59e0b', '#a855f7', '#ef4444', '#06b6d4'];

/** A title of your own: team colours, the five who won it and one short burst of confetti. */
export const ChampionBanner: React.FC<{
  title: string;
  color: string;
  secondary?: string;
  children: React.ReactNode;
}> = ({ title, color, secondary, children }) => (
  <div className="home-champion" style={{ borderColor: color, boxShadow: `inset 0 6px 0 ${secondary ?? color}` }}>
    <div className="lolsim-confetti-wrap" aria-hidden="true">
      {Array.from({ length: 18 }, (_, i) => (
        <span
          key={i}
          className="lolsim-confetti-dot"
          style={{
            left: `${5 + ((i * 5.2) % 90)}%`,
            background: COLORS[i % COLORS.length],
            animationDelay: `${(i % 6) * 0.12}s`,
            animationDuration: `${1.4 + (i % 4) * 0.3}s`,
          }}
        />
      ))}
    </div>
    <h2>{title}</h2>
    {children}
  </div>
);
