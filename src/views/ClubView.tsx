import React from 'react';
import { getTeamPayroll } from '../engine/league';
import { calcTeamOvr } from '../engine/ratings';
import { LeagueState } from '../types';
import { formatMoney } from '../utils/format';

export type ClubTab = 'office' | 'stories' | 'trophies' | 'history' | 'museum';

export interface ClubViewProps {
  state: LeagueState;
  tab?: ClubTab;
  onTabChange?: (tab: ClubTab) => void;
  onNavigate: (view: string, teamId?: number) => void;
  banners: React.ReactNode;
  goals: React.ReactNode;
  owner: React.ReactNode;
  analyst?: React.ReactNode;
  staff: React.ReactNode;
  /** What last season's choices did. */
  review: React.ReactNode;
  meta: React.ReactNode;
  shelf: React.ReactNode;
  numbers: React.ReactNode;
  /** What came of this season's evenings, trips and riddles. */
  stories: React.ReactNode;
  hasStories?: boolean;
  history?: React.ReactNode;
  museum?: React.ReactNode;
  onShareDynasty?: () => void;
}

const TABS: { id: ClubTab; label: string }[] = [
  { id: 'office', label: 'Front Office' },
  { id: 'stories', label: 'Stories & Decisions' },
  { id: 'trophies', label: 'Trophy Room' },
  { id: 'history', label: 'Team History' },
  { id: 'museum', label: 'Museum' },
];

/** Everything about running the club that is not its players, organized into 3 route-synced tabs. */
export const ClubView: React.FC<ClubViewProps> = ({
  state,
  tab = 'office',
  onTabChange,
  onNavigate,
  ...cards
}) => {
  const [internalTab, setInternalTab] = React.useState<ClubTab>(tab);
  const activeTab: ClubTab = onTabChange ? tab : internalTab;
  const setTab = (next: ClubTab) => {
    setInternalTab(next);
    onTabChange?.(next);
  };

  const team = state.teams.find((t) => t.tid === state.userTid)!;
  if (state.settings.spectatorMode || state.owner?.jobOffers) {
    const restrictedTab: ClubTab = activeTab === 'history' ? 'history' : 'office';
    return (
      <div className="stack">
        <h1 className="page-title">Club</h1>
        <div className="tabs" role="tablist" aria-label="Club">
          <button
            type="button"
            role="tab"
            aria-selected={restrictedTab === 'office'}
            className={`tab-btn${restrictedTab === 'office' ? ' active' : ''}`}
            onClick={() => setTab('office')}
          >
            Front Office
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={restrictedTab === 'history'}
            className={`tab-btn${restrictedTab === 'history' ? ' active' : ''}`}
            onClick={() => setTab('history')}
          >
            Team History
          </button>
        </div>
        {restrictedTab === 'history' ? (
          cards.history
        ) : (
          <>
            <div className="card">
              <p style={{ margin: '0 0 8px', fontSize: 13 }}>
                {state.owner?.jobOffers ? 'You are between jobs. Choose your next club on Home.' : 'Spectators have no club to run.'}
              </p>
              <button type="button" className="btn btn-sm" onClick={() => onNavigate('dashboard')}>
                Go to Home
              </button>
            </div>
            {cards.meta}
          </>
        )}
      </div>
    );
  }

  const { salaryCap, capType } = state.settings;
  const payroll = getTeamPayroll(state, team.tid);
  const room = salaryCap - payroll;
  const facts = [
    `OVR ${calcTeamOvr(state.players, team.tid)}`,
    `Payroll ${formatMoney(payroll)}`,
    capType === 'none' ? 'no salary cap' : `${formatMoney(Math.abs(room))} ${room >= 0 ? 'under' : 'over'} the ${capType} cap`,
  ];
  const slot = (id: string, card: React.ReactNode) => (
    <div id={`club-${id}`} className="home-slot">
      {card}
    </div>
  );

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">{team.name}</h1>
          <p className="preview-sub" style={{ margin: '2px 0 0' }}>
            {facts.join(' · ')}
          </p>
        </div>
        {cards.onShareDynasty && (
          <button type="button" className="btn btn-sm" onClick={cards.onShareDynasty}>
            Share Poster
          </button>
        )}
      </div>

      <div className="tabs" role="tablist" aria-label="Club">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={activeTab === t.id}
            className={`tab-btn${activeTab === t.id ? ' active' : ''}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {activeTab === 'office' && (
        <div className="stack">
          {cards.banners}
          <div className="grid-2" style={{ alignItems: 'start' }}>
            <div className="stack">
              {slot('goals', cards.goals)}
              {slot('owner', cards.owner)}
              {cards.analyst && slot('analyst', cards.analyst)}
            </div>
            <div className="stack">
              {slot('staff', cards.staff)}
              {slot('meta', cards.meta)}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'stories' && (
        <div className="stack">
          {cards.hasStories === false ? (
            <div className="card">
              <p style={{ margin: 0, fontSize: 13 }}>
                No team stories, decisions, or season review recaps yet. Play through match days to unlock evenings, mysteries, season events and end-of-year reviews.
              </p>
            </div>
          ) : (
            <>
              {slot('review', cards.review)}
              {cards.stories}
            </>
          )}
        </div>
      )}

      {activeTab === 'trophies' && (
        <div className="stack">
          <div className="grid-2" style={{ alignItems: 'start' }}>
            {slot('numbers', cards.numbers)}
            {slot('shelf', cards.shelf)}
          </div>
          <div className="card staff-link-row">
            <span style={{ fontSize: 13 }}>
              <strong>Franchise Museum &amp; Legends</strong>
              <span className="preview-sub"> · Exhibits, eras and visiting friend clubs</span>
            </span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setTab('museum')}
            >
              Open Museum ›
            </button>
          </div>
        </div>
      )}

      {activeTab === 'history' && cards.history}
      {activeTab === 'museum' && cards.museum}
    </div>
  );
};
