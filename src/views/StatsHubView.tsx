import React from 'react';
import { LeagueState } from '../types';
import { SeasonReportView } from './SeasonReportView';
import { SeasonStatsView } from './SeasonStatsView';
import { StandingsView } from './StandingsView';
import { StoriesPage } from '../components/story/StoriesPage';

export type StatsHubTab = 'players' | 'ratings' | 'archive' | 'review' | 'storylines';

export interface StatsHubViewProps {
  state: LeagueState;
  tab: StatsHubTab;
  onTabChange: (tab: StatsHubTab) => void;
  onSelectTeam: (tid: number) => void;
  onSelectPlayer: (pid: number) => void;
  onSelectGame: (gid: number) => void;
  onComparePlayer: (pid: number) => void;
  onToggleWatch?: (pid: number) => void;
  onQuickScoutPlayer?: (pid: number) => void;
  onNavigate: (view: string) => void;
  initialSeason?: number;
}

const TABS: { id: StatsHubTab; label: string }[] = [
  { id: 'players', label: 'Player Stats' },
  { id: 'ratings', label: 'Player Ratings' },
  { id: 'archive', label: 'Season Archive' },
  { id: 'review', label: 'Season Review' },
  { id: 'storylines', label: 'Storylines' },
];

const SUBTITLES: Record<StatsHubTab, string> = {
  players: 'Current season player box scores and advanced metrics.',
  ratings: 'League-wide skill ratings, archetypes, OVR/POT and contracts.',
  archive: 'Year-by-year leaders, team totals and comparisons across every season.',
  review: 'The narrative recap of how each season unfolded.',
  storylines: 'What the league is talking about, and what it remembers.',
};

/** Unified Stats & Reviews hub replacing separate Standings stats, Season Stats, and Season Review pages. */
export const StatsHubView: React.FC<StatsHubViewProps> = ({
  state,
  tab,
  onTabChange,
  onSelectTeam,
  onSelectPlayer,
  onSelectGame,
  onComparePlayer,
  onToggleWatch,
  onQuickScoutPlayer,
  onNavigate,
  initialSeason,
}) => (
  <div className="stack">
    <div className="page-header">
      <div>
        <h1 className="page-title">Stats &amp; Reviews</h1>
        <p className="page-subtitle phone-hide">
          Season {state.season} · {SUBTITLES[tab]}
        </p>
      </div>
    </div>

    <div className="tabs" role="tablist" aria-label="Stats and Reviews">
      {TABS.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={tab === t.id}
          className={`tab-btn${tab === t.id ? ' active' : ''}`}
          onClick={() => onTabChange(t.id)}
        >
          {t.label}
        </button>
      ))}
    </div>

    {tab === 'storylines' && (
      <StoriesPage state={state} onSelectPlayer={onSelectPlayer} onSelectTeam={onSelectTeam} onSelectGame={onSelectGame} />
    )}
    {tab === 'players' && (
      <StandingsView
        state={state}
        forcedTab="stats"
        hideHeader
        onSelectTeam={onSelectTeam}
        onSelectPlayer={onSelectPlayer}
        onComparePlayer={onComparePlayer}
        onToggleWatch={onToggleWatch}
        onQuickScoutPlayer={onQuickScoutPlayer}
        onNavigate={onNavigate}
      />
    )}
    {tab === 'ratings' && (
      <StandingsView
        state={state}
        forcedTab="ratings"
        hideHeader
        onSelectTeam={onSelectTeam}
        onSelectPlayer={onSelectPlayer}
        onComparePlayer={onComparePlayer}
        onToggleWatch={onToggleWatch}
        onQuickScoutPlayer={onQuickScoutPlayer}
        onNavigate={onNavigate}
      />
    )}
    {tab === 'archive' && (
      <SeasonStatsView
        state={state}
        hideHeader
        initialSeason={initialSeason}
        onSelectPlayer={onSelectPlayer}
        onSelectTeam={onSelectTeam}
        onSelectGame={onSelectGame}
      />
    )}
    {tab === 'review' && (
      <SeasonReportView
        state={state}
        hideHeader
        initialSeason={initialSeason}
        onSelectPlayer={onSelectPlayer}
        onSelectGame={onSelectGame}
        onNavigate={onNavigate}
      />
    )}
  </div>
);
