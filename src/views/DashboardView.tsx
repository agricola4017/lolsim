import { DiaryCard } from '../components/OriginExtras';
import { BenchCallCard } from '../components/BenchCallCard';
import { BenchDepthCard } from '../components/BenchDepthCard';
import { SeasonCalendar } from '../components/SeasonCalendar';
import { FollowCard } from '../components/FollowCard';
import { RivalWatchCard } from '../components/RivalWatchCard';
import { LastYearReview } from '../components/YearInReview';
import { ClubRivalCard } from '../components/ClubRivalCard';
import { RestPlanCard } from '../components/RestPlanCard';
import React from 'react';
import { ClashResult } from '../components/home/ClashResult';
import { HomeHighlightsCard } from '../components/home/HomeHighlightsCard';
import { HomeStatus } from '../components/home/HomeStatus';
import { MiniStandingsCard } from '../components/home/MiniStandingsCard';
import { NowHero, NowProps } from '../components/home/NowHero';
import { MatchdayWrap } from '../components/MatchdayWrap';
import { QuickCallCard } from '../components/home/QuickCallCard';
import { Questions } from '../components/home/Questions';
import { NewsCard, Recap } from '../components/home/Recap';
import { RiftPulse } from '../components/home/RiftPulse';
import { SeriesCallsCard } from '../components/SeriesCallsCard';
import { StageStrip } from '../components/home/StageStrip';
import { StorylinesCard } from '../components/story/Storylines';
import { homeQuestions, QuestionId } from '../engine/pendingQuestions';
import { getStage } from '../engine/stages';
import { LeagueState } from '../types';

export type DashboardViewProps = NowProps & {
  onSelectTeam: (tid: number) => void;
  playbook: React.ReactNode;
  analyst?: React.ReactNode;
  /** The card that answers each question. */
  questions: Partial<Record<QuestionId, React.ReactNode>>;
  /** Folded lines of what happened, between the club's status and the results. */
  lately: React.ReactNode;
  onChange: (make: (prev: LeagueState) => LeagueState) => void;
};

/**
 * Home is the season in four parts: what to do now, what needs an answer, how the club is doing and
 * what just happened. The right rail keeps four tight blocks: Club Pulse, Around the Rift (tabbed
 * League | World), Quick Call, and Results & News.
 */
export const DashboardView: React.FC<DashboardViewProps> = ({ playbook, analyst, questions, lately, onChange, ...now }) => {
  const { state, onSelectPlayer, onSelectTeam, onSelectGame, onNavigate } = now;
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
          {!fired && (
            <MatchdayWrap
              state={state}
              onSelectGame={onSelectGame}
              onSelectTeam={onSelectTeam}
              onSelectPlayer={onSelectPlayer}
              onNavigate={onNavigate}
            />
          )}
          {!fired && <DiaryCard state={state} onChange={onChange} />}
          {!fired && <SeasonCalendar state={state} />}
          {!fired && <div className="home-slot">{playbook}</div>}
          {!fired && <RestPlanCard state={state} onChange={onChange} />}
          <Questions state={state} asked={homeQuestions(state)} cards={questions} />
          {!fired && ['PLAYOFFS', 'WORLDS_QUALIFIER', 'WORLDS'].includes(state.phase) && (
            <SeriesCallsCard state={state} />
          )}
          {!fired && <BenchDepthCard state={state} onNavigate={onNavigate} />}
          {!fired && <BenchCallCard state={state} onChange={onChange} />}
          {!fired && (
            <StorylinesCard
              state={state}
              onSelectPlayer={onSelectPlayer}
              onSelectTeam={onSelectTeam}
              onSelectGame={onSelectGame}
              onAll={() => onNavigate('stats/storylines')}
            />
          )}
          <LastYearReview state={state} onSelectPlayer={onSelectPlayer} />
          <FollowCard state={state} onSelectPlayer={onSelectPlayer} />
          {!fired && (
            <ClubRivalCard state={state} onSelectPlayer={onSelectPlayer} onSelectTeam={onSelectTeam} onSelectGame={onSelectGame} />
          )}
          {!fired && <RivalWatchCard state={state} onSelectPlayer={onSelectPlayer} />}
          {!fired && <HomeHighlightsCard state={state} onNavigate={onNavigate} />}
          {!fired && analyst}
          <NewsCard state={state} onSelectPlayer={onSelectPlayer} onSelectGame={onSelectGame} />
        </div>
        <div className="stack">
          <HomeStatus state={state} onSelectPlayer={onSelectPlayer} onSelectGame={onSelectGame} onNavigate={onNavigate} />
          <MiniStandingsCard state={state} onNavigate={onNavigate} />
          {!fired && (
            <RiftPulse state={state} onSelectPlayer={onSelectPlayer} onSelectGame={onSelectGame} onNavigate={onNavigate} />
          )}
          <QuickCallCard state={state} onSelectGame={onSelectGame} onNavigate={onNavigate} onChange={onChange} />
          {!fired && lately}
          <Recap showNews={false} state={state} onSelectPlayer={onSelectPlayer} onSelectGame={onSelectGame} onNavigate={onNavigate} />
        </div>
      </div>
    </div>
  );
};
