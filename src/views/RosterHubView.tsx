import React from 'react';
import { AcademyLevel, getAcademy } from '../engine/academy';
import { AcademyPanel } from '../components/AcademyPanel';
import { ClubFile } from '../components/AroundLeague';
import { RaisedRookies } from '../components/RaisedRookies';
import { AcademyMold, LeagueState, Role } from '../types';
import { DevelopmentView } from './DevelopmentView';
import { RosterView } from './RosterView';

export type RosterHubTab = 'lineup' | 'academy' | 'dev';

export interface RosterHubViewProps {
  state: LeagueState;
  selectedTid: number;
  tab: RosterHubTab;
  onTabChange: (tab: RosterHubTab) => void;
  onSelectTid: (tid: number) => void;
  onSelectPlayer: (pid: number) => void;
  onComparePlayer: (pid: number) => void;
  onSwapSlots: (tid: number, pidA: number, pidB: number) => void;
  onReleasePlayer: (pid: number) => void;
  onResignPlayer: (pid: number) => void;
  onAutoSortRoster?: (tid: number) => void;
  onNavigate: (view: string, teamId?: number) => void;
  onChange: (make: (prev: LeagueState) => LeagueState) => void;
  onAcademyLevel: (level: AcademyLevel) => void;
  onScoutRole?: (role?: Role) => void;
  onMold?: (pid: number, mold?: AcademyMold, secondaryRole?: Role) => void;
  onToggleRest?: (pid: number) => void;
  onSetManualBench?: (manual: boolean) => void;
  onSignPro: (pid: number) => void;
  onSendDown: (pid: number) => void;
  onCallUp: (pid: number) => void;
  onReleaseAcademy: (pid: number) => void;
  onSendLoan?: (pid: number, clubId: string) => { ok: boolean; error?: string };
  onRecallLoan?: (pid: number) => void;
}

/** Unified Roster & Dev hub: Lineup, Academy (with Raised Rookies), and Development for your club. */
export const RosterHubView: React.FC<RosterHubViewProps> = ({
  state,
  selectedTid,
  tab,
  onTabChange,
  onSelectTid,
  onSelectPlayer,
  onComparePlayer,
  onSwapSlots,
  onReleasePlayer,
  onResignPlayer,
  onAutoSortRoster,
  onNavigate,
  onChange,
  onAcademyLevel,
  onScoutRole,
  onMold,
  onToggleRest,
  onSetManualBench,
  onSignPro,
  onSendDown,
  onCallUp,
  onReleaseAcademy,
  onSendLoan,
  onRecallLoan,
}) => {
  const isOwn = selectedTid === state.userTid;
  const academyCount = getAcademy(state, state.userTid).length;
  const activeTab: RosterHubTab = isOwn ? tab : 'lineup';

  return (
    <div className="stack">
      {isOwn ? (
        <>
          <div className="page-header">
            <div>
              <h1 className="page-title">Roster &amp; Dev</h1>
              <p className="page-subtitle phone-hide">
                Manage your starting five, academy prospects and player growth.
              </p>
            </div>
            <div className="row-wrap" style={{ gap: 6 }}>
              <button type="button" className="btn btn-sm" onClick={() => onNavigate('club/office')}>
                Club ›
              </button>
              <button type="button" className="btn btn-sm" onClick={() => onNavigate('club/history', state.userTid)}>
                History ›
              </button>
            </div>
          </div>
          <div className="tabs" role="tablist" aria-label="Roster and Development">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'lineup'}
            className={`tab-btn${activeTab === 'lineup' ? ' active' : ''}`}
            onClick={() => onTabChange('lineup')}
          >
            Lineup
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'academy'}
            className={`tab-btn${activeTab === 'academy' ? ' active' : ''}`}
            onClick={() => onTabChange('academy')}
          >
            Academy{academyCount > 0 ? ` (${academyCount})` : ''}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'dev'}
            className={`tab-btn${activeTab === 'dev' ? ' active' : ''}`}
            onClick={() => onTabChange('dev')}
          >
            Development
          </button>
        </div>
        </>
      ) : (
        <ClubFile
          state={state}
          tid={selectedTid}
          onSelectPlayer={onSelectPlayer}
          onChange={onChange}
          onNavigate={onNavigate}
        />
      )}

      {activeTab === 'lineup' && (
        <RosterView
          state={state}
          selectedTid={selectedTid}
          onSelectTid={onSelectTid}
          onSelectPlayer={onSelectPlayer}
          onComparePlayer={onComparePlayer}
          onSwapSlots={onSwapSlots}
          onReleasePlayer={onReleasePlayer}
          onResignPlayer={onResignPlayer}
          onAutoSortRoster={onAutoSortRoster}
          onToggleRest={onToggleRest}
          onSetManualBench={onSetManualBench}
          onNavigate={onNavigate}
          onChange={onChange}
        />
      )}

      {isOwn && activeTab === 'academy' && (
        <div className="stack">
          <RaisedRookies state={state} onSelectPlayer={onSelectPlayer} />
          <AcademyPanel
            state={state}
            onSelectPlayer={onSelectPlayer}
            onLevel={onAcademyLevel}
            onScoutRole={onScoutRole}
            onMold={onMold}
            onSignPro={onSignPro}
            onSendDown={onSendDown}
            onCallUp={onCallUp}
            onRelease={onReleaseAcademy}
            onSendLoan={onSendLoan}
            onRecallLoan={onRecallLoan}
            onChange={onChange}
          />
        </div>
      )}

      {isOwn && activeTab === 'dev' && (
        <DevelopmentView
          state={state}
          hideHeader
          onSelectPlayer={onSelectPlayer}
          onNavigate={onNavigate}
        />
      )}
    </div>
  );
};
