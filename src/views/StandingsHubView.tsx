import React from 'react';
import { LeagueState } from '../types';
import { PowerRankingsView } from './PowerRankingsView';
import { StandingsView } from './StandingsView';

export type StandingsHubTab = 'table' | 'rankings' | 'preview' | 'analysts';

export interface StandingsHubViewProps {
  state: LeagueState;
  tab: StandingsHubTab;
  onTabChange: (tab: StandingsHubTab) => void;
  onSelectTeam: (tid: number) => void;
  onSelectPlayer: (pid: number) => void;
  onComparePlayer: (pid: number) => void;
  onToggleWatch?: (pid: number) => void;
  onQuickScoutPlayer?: (pid: number) => void;
  onNavigate?: (view: string) => void;
  onChange?: (change: (state: LeagueState) => LeagueState) => void;
}

const TABS: { id: StandingsHubTab; label: string }[] = [
  { id: 'table', label: 'Standings' },
  { id: 'rankings', label: 'Power Rankings' },
  { id: 'preview', label: 'Season Preview' },
  { id: 'analysts', label: 'Analysts' },
];

const SUBTITLES: Record<StandingsHubTab, string> = {
  table: 'Top 6 qualify for Best-of-5 Playoffs (Top 2 earn byes). Live World Rank shown as W#.',
  rankings: 'Strength ratings from rosters, form and early leads, with odds from 1,000 simulated seasons.',
  preview: 'Preseason projections, storylines and clubs to watch.',
  analysts: 'Analyst predictions, picks and disagreements across the season.',
};

/** Unified Standings & Rankings hub: Standings, Power Rankings, Season Preview, and Analysts. */
export const StandingsHubView: React.FC<StandingsHubViewProps> = ({
  state,
  tab,
  onTabChange,
  onSelectTeam,
  onSelectPlayer,
  onComparePlayer,
  onToggleWatch,
  onQuickScoutPlayer,
  onNavigate,
  onChange,
}) => (
  <div className="stack">
    <div className="page-header">
      <div>
        <h1 className="page-title">Standings &amp; Rankings</h1>
        <p className="page-subtitle">
          Season {state.season} · {SUBTITLES[tab]}
        </p>
      </div>
    </div>

    <div className="tabs" role="tablist" aria-label="Standings and Rankings">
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

    {tab === 'table' ? (
      <StandingsView
        state={state}
        forcedTab="standings"
        hideHeader
        onSelectTeam={onSelectTeam}
        onSelectPlayer={onSelectPlayer}
        onComparePlayer={onComparePlayer}
        onToggleWatch={onToggleWatch}
        onQuickScoutPlayer={onQuickScoutPlayer}
        onNavigate={onNavigate}
      />
    ) : (
      <PowerRankingsView
        state={state}
        forcedTab={tab}
        hideHeader
        onSelectPlayer={onSelectPlayer}
        onSelectTeam={onSelectTeam}
        onChange={onChange}
      />
    )}
  </div>
);
