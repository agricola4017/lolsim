import React from 'react';
import { AroundLeague } from '../components/AroundLeague';
import { AroundTheWorld } from '../components/home/AroundTheWorld';
import { ClashResult } from '../components/home/ClashResult';
import { HomeStatus } from '../components/home/HomeStatus';
import { NowHero, NowProps } from '../components/home/NowHero';
import { QuickCallCard } from '../components/home/QuickCallCard';
import { Questions } from '../components/home/Questions';
import { Recap } from '../components/home/Recap';
import { StageStrip } from '../components/home/StageStrip';
import { homeQuestions, QuestionId } from '../engine/pendingQuestions';
import { getStage } from '../engine/stages';
import { LeagueState } from '../types';

export type DashboardViewProps = NowProps & {
  playbook: React.ReactNode;
  /** The card that answers each question. */
  questions: Partial<Record<QuestionId, React.ReactNode>>;
  /** Folded lines of what happened, between the club's status and the results. */
  lately: React.ReactNode;
  onChange: (make: (prev: LeagueState) => LeagueState) => void;
};

/**
 * Home is the season in four parts: what to do now, what needs an answer, how the club is doing and
 * what just happened. A feature gets space here only while it needs an answer; the rest of the time
 * it lives on its own page or on the Club page.
 */
export const DashboardView: React.FC<DashboardViewProps> = ({ playbook, questions, lately, onChange, ...now }) => {
  const { state, onSelectPlayer, onSelectGame, onNavigate } = now;
  const fired = getStage(state) === 'fired';

  return (
    <div className="stack">
      <StageStrip state={state} onNavigate={onNavigate} />
      <div className="home-grid">
        <div className="stack">
          <div id="home-now" className="home-slot">
            <NowHero {...now} />
          </div>
          <ClashResult state={state} onNavigate={onNavigate} />
          {!fired && <div className="home-slot">{playbook}</div>}
          <Questions state={state} asked={homeQuestions(state)} cards={questions} />
        </div>
        <div className="stack">
          <QuickCallCard state={state} onSelectGame={onSelectGame} onNavigate={onNavigate} onChange={onChange} />
          <AroundTheWorld state={state} onNavigate={onNavigate} />
          <HomeStatus state={state} onSelectPlayer={onSelectPlayer} onSelectGame={onSelectGame} onNavigate={onNavigate} />
          {!fired && <AroundLeague state={state} onSelectPlayer={onSelectPlayer} onSelectGame={onSelectGame} onNavigate={onNavigate} />}
          {!fired && lately}
          <Recap state={state} onSelectPlayer={onSelectPlayer} onSelectGame={onSelectGame} onNavigate={onNavigate} />
        </div>
      </div>
    </div>
  );
};
