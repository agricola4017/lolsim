import React, { useMemo, useState } from 'react';
import { buildChapters, Chapter, finalStakes, sortedChapters } from '../../engine/story/chapters';
import { LeagueState } from '../../types';

const SHOWN = 8;

const span = (c: Chapter) => (c.open ? `S${c.from} to now` : c.from === c.to ? `S${c.from}` : `S${c.from} to S${c.to}`);

/** Stories that run across seasons: the ones still open first. */
export const ChaptersCard: React.FC<{ state: LeagueState }> = ({ state }) => {
  const chapters = useMemo(() => sortedChapters(state), [state]);
  const [all, setAll] = useState(false);
  if (chapters.length === 0) return null;
  const mine = (c: Chapter) => !state.settings.spectatorMode && c.tids.includes(state.userTid);
  return (
    <div className="card">
      <div className="card-title">Chapters</div>
      {(all ? chapters : chapters.slice(0, SHOWN)).map((c, i) => (
        <details key={c.id} className="chronicle" open={i === 0}>
          <summary>
            <span className="preview-sub">{span(c)}</span> <strong>{c.title}</strong>{' '}
            <span className="preview-sub">{c.open ? 'Still open' : c.ending}</span>
            {mine(c) && <span className="player-mark blue">Yours</span>}
          </summary>
          <ul className="career">
            {c.lines.map((line) => (
              <li key={line.season}>
                <span className="preview-sub">S{line.season}</span>
                <span>{line.text}</span>
              </li>
            ))}
          </ul>
        </details>
      ))}
      {chapters.length > SHOWN && (
        <button type="button" className="player-link" style={{ fontSize: 12 }} onClick={() => setAll(!all)}>
          {all ? 'Show less' : `${chapters.length - SHOWN} more chapters`}
        </button>
      )}
    </div>
  );
};

/** The chapters a player was there for, for their career card. */
export const PlayerChapters: React.FC<{ state: LeagueState; pid: number }> = ({ state, pid }) => {
  const chapters = useMemo(() => buildChapters(state).filter((c) => c.pids.includes(pid)), [state, pid]);
  if (chapters.length === 0) return null;
  return (
    <div className="card">
      <div className="card-title">Part of</div>
      <ul className="career">
        {[...chapters].reverse().map((c) => {
          const jump = c.jumps.filter((j) => j.pid === pid).sort((a, b) => b.delta - a.delta)[0];
          return (
            <li key={c.id}>
              <span className="preview-sub">{span(c)}</span>
              <span>
                {c.title}
                {jump ? `. Rose ${jump.delta} OVR during S${jump.season}.` : ''}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

/** One line or two on what a final would settle. */
export const FinalStakes: React.FC<{ state: LeagueState; pair: [number, number]; card?: boolean }> = ({ state, pair, card }) => {
  const lines = useMemo(() => finalStakes(state, pair), [state, pair[0], pair[1]]);
  if (lines.length === 0) return null;
  return (
    <div className={card ? 'card' : undefined}>
      {card && <div className="card-title">What the final would settle</div>}
      {lines.map((line) => (
        <div key={line} className="preview-sub">
          {line}
        </div>
      ))}
    </div>
  );
};
