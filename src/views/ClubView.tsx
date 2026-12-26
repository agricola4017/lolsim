import React from 'react';
import { getTeamPayroll } from '../engine/league';
import { calcTeamOvr } from '../engine/ratings';
import { LeagueState } from '../types';
import { formatMoney } from '../utils/format';

export interface ClubViewProps {
  state: LeagueState;
  onNavigate: (view: string, teamId?: number) => void;
  banners: React.ReactNode;
  goals: React.ReactNode;
  owner: React.ReactNode;
  sponsor: React.ReactNode;
  perks: React.ReactNode;
  specialist: React.ReactNode;
  meta: React.ReactNode;
  shelf: React.ReactNode;
  numbers: React.ReactNode;
  /** What came of this season's evenings, trips and riddles. */
  stories: React.ReactNode;
}

/** Everything about running the club that is not its players. */
export const ClubView: React.FC<ClubViewProps> = ({ state, onNavigate, ...cards }) => {
  const team = state.teams.find((t) => t.tid === state.userTid)!;
  if (state.settings.spectatorMode || state.owner?.jobOffers) {
    return (
      <div className="stack">
        <h1 className="page-title">Club</h1>
        <div className="card">
          <p style={{ margin: '0 0 8px', fontSize: 13 }}>
            {state.owner?.jobOffers ? 'You are between jobs. Choose your next club on Home.' : 'Spectators have no club to run.'}
          </p>
          <button type="button" className="btn btn-sm" onClick={() => onNavigate('dashboard')}>
            Go to Home
          </button>
        </div>
        {cards.meta}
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
      <div>
        <h1 className="page-title">{team.name}</h1>
        <p className="preview-sub" style={{ margin: '2px 0 0' }}>
          {facts.join(' · ')}
        </p>
      </div>
      {cards.banners}
      <div className="grid-2" style={{ alignItems: 'start' }}>
        <div className="stack">
          {slot('goals', cards.goals)}
          {slot('owner', cards.owner)}
          {slot('sponsor', cards.sponsor)}
          {slot('perks', cards.perks)}
        </div>
        <div className="stack">
          {slot('specialist', cards.specialist)}
          {slot('meta', cards.meta)}
          {slot('numbers', cards.numbers)}
          {slot('shelf', cards.shelf)}
          {cards.stories}
        </div>
      </div>
    </div>
  );
};
