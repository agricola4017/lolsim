import React from 'react';
import { isDraftOpen } from '../engine/draft';
import { listLookBacks } from '../engine/draftLookBack';
import { LeagueState } from '../types';
import { DraftLookBackView } from './DraftLookBackView';
import { DraftView } from './DraftView';

export type DraftHubTab = 'room' | 'lookback';

export interface DraftHubViewProps {
  state: LeagueState;
  tab?: DraftHubTab;
  initialSeason?: number;
  onTabChange: (tab: DraftHubTab) => void;
  onDraft: (pid?: number) => void;
  onReleaseKid: (pid: number) => void;
  onSelectPlayer: (pid: number) => void;
}

/** Unified Draft hub pairing the live Draft Room with multi-season Draft Look-Back analysis. */
export const DraftHubView: React.FC<DraftHubViewProps> = ({
  state,
  tab,
  initialSeason,
  onTabChange,
  onDraft,
  onReleaseKid,
  onSelectPlayer,
}) => {
  const live = state.phase === 'FREE_AGENCY' && isDraftOpen(state);
  const lookBacks = listLookBacks(state);
  const activeTab: DraftHubTab = tab ?? (live || lookBacks.length === 0 ? 'room' : 'lookback');

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">Draft</h1>
          <p className="page-subtitle">
            {activeTab === 'room'
              ? live
                ? 'The draft is live — pick rookies for your roster and academy.'
                : 'Offseason rookie draft room and class look-backs.'
              : 'Revisit past draft classes and see who panned out.'}
          </p>
        </div>
      </div>

      <div className="tabs" role="tablist" aria-label="Draft">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'room'}
          className={`tab-btn${activeTab === 'room' ? ' active' : ''}`}
          onClick={() => onTabChange('room')}
        >
          Draft Room
          {live && (
            <span
              className="badge"
              style={{ marginLeft: 6, background: 'var(--accent-green)', color: '#fff', fontSize: 10 }}
            >
              LIVE
            </span>
          )}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'lookback'}
          className={`tab-btn${activeTab === 'lookback' ? ' active' : ''}`}
          onClick={() => onTabChange('lookback')}
        >
          Draft Look-Back{lookBacks.length > 0 ? ` (${lookBacks.length})` : ''}
        </button>
      </div>

      {activeTab === 'room' ? (
        <DraftView
          state={state}
          onDraft={onDraft}
          onReleaseKid={onReleaseKid}
          onSelectPlayer={onSelectPlayer}
        />
      ) : (
        <DraftLookBackView state={state} initialSeason={initialSeason} onSelectPlayer={onSelectPlayer} />
      )}
    </div>
  );
};
