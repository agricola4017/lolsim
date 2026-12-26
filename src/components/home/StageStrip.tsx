import React, { useState } from 'react';
import { groupLabel, sightsOf, unseen } from '../../engine/explore';
import { getSeasonGuide, SeasonGroup, stageDef, whatsNext } from '../../engine/stages';
import { LeagueState } from '../../types';

/** Where the year stands, at the top of Home. Tap a part to see what it holds and what to look at. */
export const StageStrip: React.FC<{ state: LeagueState; onNavigate: (view: string) => void }> = ({ state, onNavigate }) => {
  const [open, setOpen] = useState<SeasonGroup>();
  const now = stageDef(state).group;
  const fresh = unseen(state, now).length;
  const toggle = (id: SeasonGroup) => setOpen(open === id ? undefined : id);
  const news = open ? unseen(state, open) : [];
  return (
    <div className="home-strip">
      <div className="home-segments">
        {getSeasonGuide(state).map((g) => (
          <button
            key={g.id}
            type="button"
            className={`${g.status}${open === g.id ? ' open' : ''}`}
            aria-current={g.status === 'now' ? 'step' : undefined}
            aria-expanded={open === g.id}
            onClick={() => toggle(g.id)}
          >
            {g.label}
          </button>
        ))}
      </div>
      <div className="preview-sub">
        S{state.season} · <strong>{stageDef(state).label}</strong> · Next: {whatsNext(state)}
        {fresh > 0 && (
          <>
            {' · '}
            <button type="button" className="player-link" onClick={() => toggle(now)}>
              {fresh} to explore
            </button>
          </>
        )}
      </div>
      {open && (
        <div className="card home-lines home-sights">
          <div className="preview-sub">
            <strong>{groupLabel(open)}</strong> · {sightsOf(state, open).about}
          </div>
          {sightsOf(state, open).sights.map((s) => (
            <button key={s.view} type="button" className="home-row" onClick={() => onNavigate(s.view)}>
              <span className="home-row-text">
                <strong>{s.title}</strong>
                <span className="preview-sub"> · {s.why}</span>
              </span>
              {open === now && news.includes(s) && <span className="player-mark blue">new</span>}
              <span aria-hidden="true">›</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

/** The same groups as a thin line under the top bar, for every other page. */
export const StageLine: React.FC<{ state: LeagueState }> = ({ state }) => (
  <div className="stage-line" aria-hidden="true">
    {getSeasonGuide(state).map((g) => (
      <span key={g.id} className={g.status} />
    ))}
  </div>
);
