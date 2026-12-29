import React from 'react';
import { academyLevel, getAcademy } from '../../engine/academy';
import { choicesOf } from '../../engine/decisions';
import { canDare } from '../../engine/numbers';
import { AIMS, canChooseAim } from '../../engine/owner';
import { lineupSlots } from '../../engine/ratings';
import { LeagueState, ROLES } from '../../types';
import { Checklist, ChecklistRow, Hero, HeroProps, openAcademy, openClub, PlayNow, showCard, teamOf } from './shared';

/** What can be done before the first match, read from the league. */
export function setupRows(state: LeagueState, onNavigate: HeroProps['onNavigate']): ChecklistRow[] {
  if (state.settings.spectatorMode) return [];
  const team = teamOf(state, state.userTid);
  const rows: ChecklistRow[] = [];
  const meeting = state.owner?.meeting;
  if (meeting?.season === state.season) {
    const asked = canChooseAim(state);
    rows.push({
      label: 'Season aim',
      detail: meeting.aim ? AIMS[meeting.aim].name : asked ? 'Compete unless you choose' : undefined,
      status: asked ? 'matters' : 'done',
      open: () => (asked ? showCard('q-aim') : openClub(onNavigate, 'club-owner')),
    });
  }
  const staff = choicesOf(state, team)?.staff;
  rows.push({
    label: 'Staff',
    detail: staff ? (staff === 'now' ? 'Win now' : 'Grow') : 'your coach picks unless you do',
    status: staff ? 'done' : 'matters',
    open: () => (staff ? openClub(onNavigate, 'club-staff') : showCard('q-staff')),
  });
  const lineup = lineupSlots(state.players.filter((p) => p.tid === team.tid));
  const open = ROLES.filter((_, i) => !lineup[i]);
  const offRole = lineup.filter((p, i) => p && p.role !== ROLES[i] && p.secondaryRole !== ROLES[i]).length;
  rows.push({
    label: 'Lineup',
    detail: open.length ? `${open.join(', ')} open` : offRole ? `${offRole} out of role` : undefined,
    status: open.length || offRole ? 'matters' : 'done',
    open: () => onNavigate('roster', team.tid),
  });
  const kids = getAcademy(state, team.tid).length;
  rows.push({
    label: 'Academy',
    detail: `level ${academyLevel(state, team.tid)}, ${kids === 1 ? '1 kid' : `${kids} kids`}`,
    status: 'optional',
    open: () => openAcademy(onNavigate, team.tid),
  });
  if (canDare(state)) rows.push({ label: 'Retired numbers', status: 'optional', open: () => openClub(onNavigate, 'club-numbers') });
  return rows;
}

export const SetupHero: React.FC<HeroProps> = (props) => (
  <Hero title={`Season ${props.state.season}: get ready`} sub="Two choices shape the season. Set them before the first match.">
    <Checklist rows={setupRows(props.state, props.onNavigate)} />
    <PlayNow play={props.play} badge={props.badge} />
  </Hero>
);
