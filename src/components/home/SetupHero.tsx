import React from 'react';
import { canChooseSponsor, hasBudget } from '../../engine/budget';
import { MAX_PERKS } from '../../engine/frontOffice';
import { getMentorBlockReason } from '../../engine/league';
import { canPromise } from '../../engine/owner';
import { getTeamStarters } from '../../engine/ratings';
import { specialistOf } from '../../engine/specialists';
import { LeagueState, ROLES } from '../../types';
import { Checklist, ChecklistRow, Hero, HeroProps, PlayNow, showCard, teamOf } from './shared';

/** What can be done before the first match, read from the league. */
export function setupRows(state: LeagueState, onNavigate: HeroProps['onNavigate']): ChecklistRow[] {
  if (state.settings.spectatorMode) return [];
  const team = teamOf(state, state.userTid);
  const rows: ChecklistRow[] = [];
  const meeting = state.owner?.meeting;
  if (meeting?.season === state.season) {
    rows.push({
      label: 'Owner promises',
      status: canPromise(state) && !meeting.agreed ? 'matters' : 'done',
      open: () => showCard('home-owner'),
    });
  }
  if (hasBudget(state)) {
    const chosen = team.sponsor?.season === state.season;
    rows.push({
      label: 'Sponsor',
      detail: !chosen && canChooseSponsor(state) ? 'safe money unless you choose' : undefined,
      status: !chosen && canChooseSponsor(state) ? 'matters' : 'done',
      open: () => showCard('home-office'),
    });
    rows.push({
      label: 'Specialist',
      status: specialistOf(state, team) ? 'done' : 'optional',
      open: () => showCard('home-specialist'),
    });
  }
  const starters = getTeamStarters(state.players, team.tid);
  const offRole = starters.filter((p, i) => p.role !== ROLES[i] && p.secondaryRole !== ROLES[i]).length;
  rows.push({
    label: 'Lineup',
    detail: starters.length < 5 ? `${starters.length} of 5 starters` : offRole ? `${offRole} out of role` : undefined,
    status: starters.length < 5 || offRole ? 'matters' : 'done',
    open: () => onNavigate('roster', team.tid),
  });
  if (team.mentorPairs.length > 0 || !getMentorBlockReason(state, team.tid)) {
    rows.push({
      label: 'Mentoring',
      status: team.mentorPairs.length > 0 ? 'done' : 'optional',
      open: () => onNavigate('development'),
    });
  }
  const perks = team.perks?.season === state.season ? team.perks.ids.length : 0;
  rows.push({ label: 'Perks', status: perks >= MAX_PERKS ? 'done' : 'optional', open: () => showCard('home-office') });
  return rows;
}

export const SetupHero: React.FC<HeroProps> = (props) => (
  <Hero title={`Season ${props.state.season}: get ready`} sub="Everything here can be changed until the first match.">
    <Checklist rows={setupRows(props.state, props.onNavigate)} />
    <PlayNow play={props.play} badge={props.badge} />
  </Hero>
);
