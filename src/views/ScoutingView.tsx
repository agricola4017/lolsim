import React from 'react';
import { LeagueState } from '../types';
import { WatchListPanel } from '../components/WatchListPanel';
import { CompareView } from './CompareView';

export type ScoutingTab = 'compare' | 'watch';

export interface ScoutingViewProps {
  state: LeagueState;
  tab: ScoutingTab;
  onTabChange: (tab: ScoutingTab) => void;
  comparePids: number[];
  onUpdatePids: (pids: number[]) => void;
  onSelectPlayer: (pid: number) => void;
  onComparePlayer: (pid: number) => void;
  onToggleWatch: (pid: number) => void;
}

/** Unified Scouting hub combining Player Comparison with the extracted Watch List. */
export const ScoutingView: React.FC<ScoutingViewProps> = ({
  state,
  tab,
  onTabChange,
  comparePids,
  onUpdatePids,
  onSelectPlayer,
  onComparePlayer,
  onToggleWatch,
}) => {
  const watchCount = state.players.filter((p) => p.watch).length;

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">Scouting</h1>
          <p className="page-subtitle">
            {tab === 'compare'
              ? 'Compare ratings, contracts, production and impact side by side.'
              : 'Track prospects, free agents and trade targets across the league.'}
          </p>
        </div>
      </div>

      <div className="tabs" role="tablist" aria-label="Scouting">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'compare'}
          className={`tab-btn${tab === 'compare' ? ' active' : ''}`}
          onClick={() => onTabChange('compare')}
        >
          Compare
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'watch'}
          className={`tab-btn${tab === 'watch' ? ' active' : ''}`}
          onClick={() => onTabChange('watch')}
        >
          Watch List{watchCount > 0 ? ` (${watchCount})` : ''}
        </button>
      </div>

      {tab === 'compare' ? (
        <CompareView
          state={state}
          initialPids={comparePids}
          onUpdatePids={onUpdatePids}
          onSelectPlayer={onSelectPlayer}
        />
      ) : (
        <WatchListPanel
          state={state}
          onSelectPlayer={onSelectPlayer}
          onComparePlayer={onComparePlayer}
          onToggleWatch={onToggleWatch}
        />
      )}
    </div>
  );
};
