import React from 'react';
import { seasonsUntilPuzzles } from '../engine/puzzles';
import { LeagueState } from '../types';
import { OtherWorldView } from './OtherWorldView';
import { PuzzlesView } from './PuzzlesView';

export type WhatIfsTab = 'world' | 'puzzles';

export interface WhatIfsViewProps {
  state: LeagueState;
  tab: WhatIfsTab;
  initialWorldId?: string;
  initialSeason?: number;
  onTabChange: (tab: WhatIfsTab) => void;
  onChange: (change: (state: LeagueState) => LeagueState) => void;
  onRecordPuzzleReward: (puzzleId: string, points: number) => void;
  onSelectPlayer: (pid: number) => void;
}

/** Unified What-Ifs & Trivia hub combining The Other World with unlocked History Puzzles. */
export const WhatIfsView: React.FC<WhatIfsViewProps> = ({
  state,
  tab,
  initialWorldId,
  initialSeason,
  onTabChange,
  onChange,
  onRecordPuzzleReward,
  onSelectPlayer,
}) => {
  const puzzlesUnlocked = seasonsUntilPuzzles(state) <= 0;
  const activeTab: WhatIfsTab = puzzlesUnlocked ? tab : 'world';

  return (
    <div className="stack">
      {puzzlesUnlocked && (
        <div className="tabs" role="tablist" aria-label="What-Ifs and Trivia">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'world'}
            className={`tab-btn${activeTab === 'world' ? ' active' : ''}`}
            onClick={() => onTabChange('world')}
          >
            The Other World
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'puzzles'}
            className={`tab-btn${activeTab === 'puzzles' ? ' active' : ''}`}
            onClick={() => onTabChange('puzzles')}
          >
            Puzzles &amp; Trivia
          </button>
        </div>
      )}

      {activeTab === 'world' ? (
        <OtherWorldView
          state={state}
          initialWorldId={initialWorldId}
          initialSeason={initialSeason}
          onChange={onChange}
          onSelectPlayer={onSelectPlayer}
        />
      ) : (
        <PuzzlesView
          state={state}
          onRecordPuzzleReward={onRecordPuzzleReward}
          onSelectPlayer={onSelectPlayer}
        />
      )}
    </div>
  );
};
