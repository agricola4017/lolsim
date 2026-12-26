import React from 'react';
import { getSeasonGuide, stageDef, whatsNext } from '../../engine/stages';
import { LeagueState } from '../../types';

/** Where the year stands, at the top of Home. */
export const StageStrip: React.FC<{ state: LeagueState }> = ({ state }) => (
  <div className="home-strip">
    <div className="home-segments">
      {getSeasonGuide(state).map((g) => (
        <span key={g.id} className={g.status} aria-current={g.status === 'now' ? 'step' : undefined}>
          {g.label}
        </span>
      ))}
    </div>
    <div className="preview-sub">
      S{state.season} · <strong>{stageDef(state).label}</strong> · Next: {whatsNext(state)}
    </div>
  </div>
);

/** The same five groups as a thin line under the top bar, for every other page. */
export const StageLine: React.FC<{ state: LeagueState }> = ({ state }) => (
  <div className="stage-line" aria-hidden="true">
    {getSeasonGuide(state).map((g) => (
      <span key={g.id} className={g.status} />
    ))}
  </div>
);
