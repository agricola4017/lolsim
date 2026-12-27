import React, { useEffect, useRef } from 'react';
import { Trophy } from 'lucide-react';
import { userWorldsRun } from '../engine/worldsFinish';
import { LeagueState, ROLES } from '../types';
import { formatMoney } from '../utils/format';
import { PlayerAvatar } from './PlayerAvatar';
import { TeamLogo } from './TeamLogo';
import { WorldsAwardsLine } from './WorldsAwardsCard';

/** The whole screen, once, for winning Worlds. Contracts wait until you continue. */
export const WorldsTrophy: React.FC<{
  state: LeagueState;
  onClose: () => void;
  onShareWorlds?: () => void;
}> = ({ state, onClose, onShareWorlds }) => {
  const button = useRef<HTMLButtonElement>(null);
  const run = userWorldsRun(state);
  useEffect(() => button.current?.focus({ preventScroll: true }), []);
  if (!run || run.place !== 1) return null;
  const { club, series, prize } = run;
  const final = series[series.length - 1];

  return (
    <div
      className="worlds-trophy"
      role="dialog"
      aria-modal="true"
      aria-labelledby="worlds-trophy-title"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
    >
      <div className="worlds-trophy-inner">
        <div className="lolsim-confetti-wrap" aria-hidden="true">
          {Array.from({ length: 30 }, (_, i) => (
            <span
              key={i}
              className="lolsim-confetti-dot"
              style={{
                left: `${(i * 37) % 100}%`,
                background: [club.color, club.secondaryColor, '#ffd35a'][i % 3],
                animationDelay: `${(i % 8) * 0.15}s`,
              }}
            />
          ))}
        </div>
        <Trophy className="worlds-trophy-cup" size={84} strokeWidth={1.4} aria-hidden="true" />
        <div>
          <p className="worlds-trophy-note">Season {state.season} Worlds</p>
          <h2 id="worlds-trophy-title">World champions!</h2>
        </div>
        <p className="row-wrap" style={{ justifyContent: 'center', gap: 8, fontSize: 17 }}>
          <TeamLogo abbrev={club.abbrev} color={club.color} secondaryColor={club.secondaryColor} icon={club.icon} size={32} />
          <strong>{club.name}</strong>
        </p>
        <p>
          Beat {final.foe} {final.score} in the final. Finals MVP: <strong>{state.worlds?.finalsMvpIgn}</strong>
        </p>
        <div className="worlds-trophy-five">
          {club.starters.map((p, slot) => (
            <div key={p.pid}>
              <PlayerAvatar avatar={p.avatar} primaryColor={club.color} secondaryColor={club.secondaryColor} size={48} />
              <strong>{p.ign}</strong>
              <span className="worlds-trophy-note">{ROLES[slot]}</span>
            </div>
          ))}
        </div>
        <ul className="worlds-trophy-path" aria-label="Your run">
          {series.map((s) => (
            <li key={s.id}>
              <span>
                {s.name} <span className="worlds-trophy-note">v {s.foe}</span>
              </span>
              <strong>
                {s.won ? 'Won' : 'Lost'} {s.score}
              </strong>
            </li>
          ))}
        </ul>
        {state.worlds?.awards && <WorldsAwardsLine awards={state.worlds.awards} clubId={club.id} />}
        {prize > 0 && (
          <p>
            <strong>+{formatMoney(prize)}</strong> prize money, and more fans
          </p>
        )}
        {onShareWorlds && (
          <button
            type="button"
            className="btn"
            style={{ width: '100%', minHeight: 44 }}
            onClick={onShareWorlds}
          >
            Share Champion Card
          </button>
        )}
        <button ref={button} type="button" className="btn btn-success home-play" onClick={onClose}>
          Continue
        </button>
      </div>
    </div>
  );
};
