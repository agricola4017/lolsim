import React, { useState } from 'react';
import { CHAPTER_NAMES, CHAPTER_QUESTIONS, previewChapterChoice } from '../engine/dynasty';
import { getSeasonRetirements, RetirementEntry } from '../engine/retirements';
import { LeagueState } from '../types';
import { formatMoney } from '../utils/format';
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
  const chapter = question && question.chapter !== 'prospect' ? question.chapter : undefined;
  const asked = chapter ? CHAPTER_QUESTIONS[chapter] : undefined;
  if (!player || !chapter || !asked) return null;
  return (
    <div className="card">
      <div className="card-title">
        A new chapter: {CHAPTER_NAMES[chapter]}
      </div>
      <p style={{ margin: '0 0 4px', fontSize: 13 }}>
        <button type="button" className="player-link" data-pid={player.pid} onClick={() => onSelectPlayer(player.pid)}>
          {player.ign}
        </button>{' '}
        {asked.ask}
      </p>
      <p className="preview-sub" style={{ margin: '0 0 8px' }}>
        Current deal: {formatMoney(player.contract.amount)} through S{player.contract.exp} · Mood{' '}
        {Math.round(player.happiness ?? 65)}
      </p>
      <ul className="preview-list">
        {asked.choices.map((choice, i) => {
          const prev = previewChapterChoice(state, player, chapter, i as 0 | 1);
          const contractText = prev.givesExtension
            ? `${formatMoney(prev.newAmount)}/yr through S${prev.newExp}${prev.addedYears > 0 ? ` (+${prev.addedYears} yr${prev.addedYears > 1 ? 's' : ''})` : ''}${prev.salaryDelta !== 0 ? ` · ${prev.salaryDelta > 0 ? '+' : '−'}${formatMoney(Math.abs(prev.salaryDelta))}/yr` : ''}`
            : `Keep ${formatMoney(player.contract.amount)} through S${player.contract.exp}`;
          const moodText =
            prev.moodDelta > 0
              ? `+${prev.moodDelta} mood · Loyalty memory (cheaper & easier future re-signs)`
              : prev.moodDelta < 0
                ? `${prev.moodDelta} mood · ${prev.memoryWeight >= 3 ? 'Lasting grudge (pricier re-signs, risk they walk)' : 'Negative memory (harder future re-signs)'}`
                : 'No mood hit';
          return (
            <li key={choice.label} style={{ alignItems: 'flex-start' }}>
              <button type="button" className="btn btn-sm" onClick={() => onAnswer(i as 0 | 1)}>
                {choice.label}
              </button>
              <span className="preview-sub" style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                <strong style={{ color: 'var(--text-main)', fontSize: 12 }}>{contractText}</strong>
                <span>{moodText}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

/** Who retired over the offseason — prominent card when Hall of Famers or notable players hung it up. */
export const Retirements: React.FC<{
  state: LeagueState;
  onSelectPlayer: (pid: number) => void;
  onNavigate?: (view: string) => void;
}> = ({ state, onSelectPlayer, onNavigate }) => {
  const [showAll, setShowAll] = useState(false);
  if (state.phase !== 'PRESEASON') return null;
  const { hofClass, notable, others, total } = getSeasonRetirements(state, state.season - 1);
  if (total === 0) return null;

  const featured: RetirementEntry[] = [...hofClass, ...notable];
  if (featured.length === 0) {
    return (
      <Fold title={`Season ${state.season - 1} Retirements`} note={others.map((r) => r.ign).join(', ')}>
        <ul className="preview-list">
          {others.map((r) => (
            <li key={r.pid}>
              <button type="button" className="player-link" data-pid={r.pid} onClick={() => onSelectPlayer(r.pid)}>
                {r.ign}
              </button>
              <span className="preview-sub">
                {r.role} · Age {r.age} · {r.gp} GP
              </span>
            </li>
          ))}
        </ul>
      </Fold>
    );
  }

  const visible = showAll ? featured : featured.slice(0, 4);
  return (
    <div className="card stack" style={{ gap: 8 }}>
      <div className="card-title" style={{ marginBottom: 0 }}>
        <span>Season {state.season - 1} Retirements</span>
        {onNavigate && (
          <button type="button" className="player-link" style={{ fontSize: 12 }} onClick={() => onNavigate('awards/hof')}>
            Awards &amp; HoF ›
          </button>
        )}
      </div>
      <div className="stack" style={{ gap: 6 }}>
        {visible.map((r) => (
          <div key={r.pid} className={`retirement-card${r.hof ? ' retirement-hof' : ''}`}>
            <div className="row-wrap" style={{ justifyContent: 'space-between', gap: 6 }}>
              <span className="row-wrap" style={{ gap: 6 }}>
                <button type="button" className="player-link" data-pid={r.pid} onClick={() => onSelectPlayer(r.pid)}>
                  <strong>{r.ign}</strong>
                </button>
                <span className="preview-sub">
                  {r.role} · Age {r.age}
                </span>
                {r.hof && (
                  <span
                    className="badge"
                    style={{ background: 'rgba(245, 158, 11, 0.2)', color: 'var(--accent-amber)', fontSize: 10 }}
                  >
                    HALL OF FAME · {r.hofScore.toFixed(1)}
                  </span>
                )}
              </span>
              <span className="preview-sub">
                {r.gp} GP · Impact {r.impact}
              </span>
            </div>
            {r.blurb && <p className="retirement-blurb">{r.blurb}</p>}
          </div>
        ))}
      </div>
      {featured.length > 4 && (
        <button type="button" className="player-link" style={{ alignSelf: 'flex-start', fontSize: 12 }} onClick={() => setShowAll((v) => !v)}>
          {showAll ? 'Show fewer' : `Show all ${featured.length} notable retirements`}
        </button>
      )}
      {others.length > 0 && (
        <span className="preview-sub" style={{ fontSize: 11.5 }}>
          Also retired:{' '}
          {others.map((r, i) => (
            <React.Fragment key={r.pid}>
              {i > 0 && ', '}
              <button type="button" className="player-link" data-pid={r.pid} onClick={() => onSelectPlayer(r.pid)}>
                {r.ign}
              </button>
            </React.Fragment>
          ))}
        </span>
      )}
    </div>
  );
};
