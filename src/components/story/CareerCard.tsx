import React, { useState } from 'react';
import { careerStory } from '../../engine/story/career';
import { LeagueState, Player } from '../../types';

const SHOWN = 6;

/** The career told as a title and a line a season, newest first. */
export const CareerCard: React.FC<{ state: LeagueState; player: Player }> = ({ state, player }) => {
  const [all, setAll] = useState(false);
  const story = careerStory(state, player);
  if (story.chapters.length === 0) return null;
  const chapters = [...story.chapters].reverse();
  return (
    <div className="card">
      <div className="card-title">{story.title}</div>
      <p className="preview-sub" style={{ margin: '0 0 8px' }}>{story.summary}</p>
      <ul className="career">
        {(all ? chapters : chapters.slice(0, SHOWN)).map((c) => (
          <li key={c.season}>
            <span className="preview-sub">S{c.season}</span>
            <span>{c.text}</span>
          </li>
        ))}
      </ul>
      {chapters.length > SHOWN && (
        <button type="button" className="player-link" style={{ fontSize: 12 }} onClick={() => setAll(!all)}>
          {all ? 'Show less' : `${chapters.length - SHOWN} earlier seasons`}
        </button>
      )}
    </div>
  );
};
