import React from 'react';
import { academyLevel, getAcademy } from '../../engine/academy';
import { canChooseSponsor, hasBudget } from '../../engine/budget';
import { MAX_PERKS } from '../../engine/frontOffice';
import { getMentorBlockReason } from '../../engine/league';
import { canDare } from '../../engine/numbers';
import { canPromise } from '../../engine/owner';
import { getTeamStarters } from '../../engine/ratings';
import { specialistOf } from '../../engine/specialists';
import { LeagueState, ROLES } from '../../types';
import { Checklist, ChecklistRow, Hero, HeroProps, openAcademy, openClub, PlayNow, showCard, teamOf } from './shared';

/** What can be done before the first match, read from the league. */
export function setupRows(state: LeagueState, onNavigate: HeroProps['onNavigate']): ChecklistRow[] {
  if (state.settings.spectatorMode) return [];
  const team = teamOf(state, state.userTid);
  const rows: ChecklistRow[] = [];
  const meeting = state.owner?.meeting;
  if (meeting?.season === state.season) {
    const asked = canPromise(state) && !meeting.agreed;
    rows.push({
      label: 'Owner promises',
      status: asked ? 'matters' : 'done',
      open: () => (asked ? showCard('q-promises') : openClub(onNavigate, 'club-owner')),
    });
  }
  if (hasBudget(state)) {
    const asked = team.sponsor?.season !== state.season && canChooseSponsor(state);
    rows.push({
      label: 'Sponsor',
      detail: asked ? 'safe money unless you choose' : undefined,
      status: asked ? 'matters' : 'done',
      open: () => (asked ? showCard('q-sponsor') : openClub(onNavigate, 'club-sponsor')),
    });
    rows.push({
      label: 'Specialist',
      status: specialistOf(state, team) ? 'done' : 'optional',
      open: () => openClub(onNavigate, 'club-specialist'),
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
  const kids = getAcademy(state, team.tid).length;
  rows.push({
    label: 'Academy',
    detail: `level ${academyLevel(state, team.tid)}, ${kids === 1 ? '1 kid' : `${kids} kids`}`,
    status: 'optional',
    open: () => openAcademy(onNavigate, team.tid),
  });
  const perks = team.perks?.season === state.season ? team.perks.ids.length : 0;
  rows.push({ label: 'Perks', status: perks >= MAX_PERKS ? 'done' : 'optional', open: () => openClub(onNavigate, 'club-perks') });
  if (canDare(state)) rows.push({ label: 'Retired numbers', status: 'optional', open: () => openClub(onNavigate, 'club-numbers') });
  return rows;
}

export const SetupHero: React.FC<HeroProps> = (props) => (
  <Hero title={`Season ${props.state.season}: get ready`} sub="Everything here can be changed until the first match.">
    <Checklist rows={setupRows(props.state, props.onNavigate)} />
    <PlayNow play={props.play} badge={props.badge} />
  </Hero>
);
