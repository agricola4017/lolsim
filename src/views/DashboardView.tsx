import React from 'react';
import { ClubCards } from '../components/home/ClubCards';
import { HomeStatus } from '../components/home/HomeStatus';
import { NewsCards } from '../components/home/NewsCards';
import { NowHero, NowProps } from '../components/home/NowHero';
import { Questions } from '../components/home/Questions';
import { RecentGames } from '../components/home/RecentGames';
import { StageStrip } from '../components/home/StageStrip';
import { PendingQuestion, QuestionId } from '../engine/pendingQuestions';
import { getStage } from '../engine/stages';

/** The cards App wires up, so Home can put them where the stage wants them. */
export interface HomeCards {
  playbook: React.ReactNode;
  /** Cards that can be a waiting question. Each shows nothing when it has nothing to ask. */
  trade: React.ReactNode;
  seasonQuestion: React.ReactNode;
  buyout: React.ReactNode;
  evening: React.ReactNode;
  mystery: React.ReactNode;
  /** Every story card except the evening and the mystery. */
  stories: React.ReactNode;
  career: React.ReactNode;
  round2: React.ReactNode;
  seasonEvents: React.ReactNode;
  meta: React.ReactNode;
  owner: React.ReactNode;
  specialist: React.ReactNode;
  office: React.ReactNode;
  /** One-time league changes on offer. */
  upgrades: React.ReactNode;
}

export type DashboardViewProps = NowProps & { pending: PendingQuestion[]; cards: HomeCards };

/** Home is the season: the stage, what to do now, what is waiting, then everything else. */
export const DashboardView: React.FC<DashboardViewProps> = ({ pending, cards, ...now }) => {
  const { state, onSelectPlayer, onSelectGame, onNavigate } = now;
  const stage = getStage(state);
  const fired = stage === 'fired';
  // Before the first match the club's decisions come right under the checklist
  const settingUp = stage === 'setup' || stage === 'opening';

  const asked = (id: QuestionId) => pending.some((q) => q.id === id);
  const hasBid = Boolean(state.buyoutBid);
  const decisions = (
    <>
      <div className="home-slot" id="home-owner">{cards.owner}</div>
      <div className="home-slot" id="home-office">{cards.office}</div>
      <div className="home-slot" id="home-specialist">{cards.specialist}</div>
    </>
  );

  return (
    <div className="stack">
      <StageStrip state={state} />
      <div id="home-now" className="home-slot">
        <NowHero {...now} />
      </div>

      {!fired && (
        <>
          <div className="home-slot">{cards.playbook}</div>
          <Questions
            pending={pending}
            cards={{
              bid: hasBid && cards.buyout,
              trade: asked('trade') && cards.trade,
              question: asked('question') && cards.seasonQuestion,
              evening: asked('evening') && cards.evening,
              mystery: asked('mystery') && cards.mystery,
            }}
          />
          {/* What came of them */}
          {!asked('evening') && cards.evening}
          {!asked('mystery') && cards.mystery}
        </>
      )}
      <div className="home-slot">{cards.upgrades}</div>

      <HomeStatus state={state} onNavigate={onNavigate} />
      {settingUp && decisions}
      <RecentGames state={state} onSelectGame={onSelectGame} />

      {!fired && (
        <>
          <div className="home-slot stack" id="home-stories">
            {cards.stories}
          </div>
          {cards.career}
          {cards.round2}
          {cards.seasonEvents}
          {!hasBid && cards.buyout}
          {cards.meta}
          {!settingUp && decisions}
        </>
      )}

      <ClubCards state={state} onSelectPlayer={onSelectPlayer} onNavigate={onNavigate} />
      <NewsCards state={state} onSelectPlayer={onSelectPlayer} onSelectGame={onSelectGame} onNavigate={onNavigate} />
    </div>
  );
};
