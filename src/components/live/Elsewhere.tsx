import React from 'react';
import { LeagueState } from '../../types';
import { OtherScore } from '../../utils/liveGame';
import { TeamLogo } from '../TeamLogo';

/** The rest of the match day, running on the same clock as the match being watched. */
export const Elsewhere: React.FC<{ state: LeagueState; scores: OtherScore[] }> = ({ state, scores }) => {
  if (scores.length === 0) return null;
  const team = (tid: number) => state.teams.find((t) => t.tid === tid);
  return (
    <div className="card lv-else" aria-label="Elsewhere right now">
      <strong className="lv-else-head">Elsewhere right now</strong>
      <div className="lv-else-grid">
        {scores.map((s) => {
          const side = (which: 'blue' | 'red') => {
            const t = team(s[which].tid);
            const ahead = s.final ? s.winnerTid === s[which].tid : which === 'blue' ? s.goldDiff > 1500 : s.goldDiff < -1500;
            return (
              <span className={`lv-else-side${ahead ? ' ahead' : ''}`}>
                {t && <TeamLogo abbrev={t.abbrev} color={t.color} secondaryColor={t.secondaryColor} icon={t.icon} size={15} />}
                <span>{t?.abbrev}</span>
                <b>{s[which].kills}</b>
              </span>
            );
          };
          return (
            <div key={s.gid} className={`lv-else-game${s.final ? ' final' : ''}`}>
              {side('blue')}
              {side('red')}
              <span className="lv-else-state">{s.final ? 'Final' : 'Live'}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
