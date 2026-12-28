import React from 'react';
import { getVisibleHomeHighlights } from '../../engine/homeHighlights';
import { HeroProps } from './shared';

/** Rate-limited cross-page highlights surfacing notable milestones around the user's club. */
export const HomeHighlightsCard: React.FC<Pick<HeroProps, 'state' | 'onNavigate'>> = ({
  state,
  onNavigate,
}) => {
  const items = getVisibleHomeHighlights(state);
  if (items.length === 0) return null;

  return (
    <div className="card home-lines" aria-label="Spotlight">
      <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
        <strong style={{ fontSize: 13 }}>Spotlight</strong>
        <span className="preview-sub" style={{ fontSize: 11.5 }}>
          Around your club
        </span>
      </div>
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          className="home-row"
          data-hover-pid={item.pid}
          onClick={() => onNavigate(item.target)}
        >
          <span className="home-mark">{item.source}</span>
          <span className="home-row-text">{item.text}</span>
          <span aria-hidden="true">›</span>
        </button>
      ))}
    </div>
  );
};
