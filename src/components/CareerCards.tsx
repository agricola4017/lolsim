import React from 'react';
import { CHAPTER_NAMES, CHAPTER_QUESTIONS, retirementCards } from '../engine/dynasty';
import { LeagueState } from '../types';
import { Fold } from './Fold';

/** The dynasty banners your club has earned. */
export const Banners: React.FC<{ state: LeagueState }> = ({ state }) => {
  const banners = (state.dynasties ?? []).filter((b) => b.tid === state.userTid);
  if (banners.length === 0) return null;
  return (
    <div className="row-wrap" style={{ gap: 6 }}>
      {banners.map((b) => (
        <span key={`${b.tier}-${b.season}`} className="badge">
          🏆 {b.name} ({b.season})
        </span>
      ))}
    </div>
  );
};

/** The season's career question. */
export const ChapterCard: React.FC<{
  state: LeagueState;
  onAnswer: (choice: 0 | 1) => void;
  onSelectPlayer: (pid: number) => void;
}> = ({ state, onAnswer, onSelectPlayer }) => {
  const question = state.chapterQuestion;
  const player = state.players.find((p) => p.pid === question?.pid && p.tid === state.userTid);
  const asked = question && question.chapter !== 'prospect' ? CHAPTER_QUESTIONS[question.chapter] : undefined;
  if (!player || !asked) return null;
  return (
    <div className="card">
      <div className="card-title">
        A new chapter: {CHAPTER_NAMES[question!.chapter]}
      </div>
      <p style={{ margin: '0 0 8px', fontSize: 13 }}>
        <button type="button" className="player-link" data-pid={player.pid} onClick={() => onSelectPlayer(player.pid)}>
          {player.ign}
        </button>{' '}
        {asked.ask}
      </p>
      <ul className="preview-list">
        {asked.choices.map((choice, i) => (
          <li key={choice.label}>
            <button type="button" className="btn btn-sm" onClick={() => onAnswer(i as 0 | 1)}>
              {choice.label}
            </button>
            <span className="preview-sub">{choice.detail}</span>
          </li>
        ))}
      </ul>
    </div>
  );
};

/** Who retired over the offseason, folded to a line. */
export const Retirements: React.FC<{ state: LeagueState; onSelectPlayer: (pid: number) => void }> = ({ state, onSelectPlayer }) => {
  const retired = state.phase === 'PRESEASON' ? retirementCards(state) : [];
  if (retired.length === 0) return null;
  return (
    <Fold title="Retirements" note={retired.map((r) => r.ign).join(', ')}>
      <ul className="preview-list">
        {retired.map((r) => (
          <li key={r.pid}>
            <button type="button" className="player-link" data-pid={r.pid} onClick={() => onSelectPlayer(r.pid)}>
              {r.ign}
            </button>
            <span className="preview-sub">
              {r.rings} {r.rings === 1 ? 'ring' : 'rings'} · career Impact {r.impact} · {r.allLeague} All-League ·{' '}
              {r.mvps} MVP
            </span>
          </li>
        ))}
      </ul>
    </Fold>
  );
};
