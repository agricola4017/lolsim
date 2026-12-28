import React from 'react';
import { isYouthRound, userPick } from '../../engine/draft';
import { isMultiDayFaActive } from '../../engine/freeAgency';
import { ROLES } from '../../types';
import { formatMoney } from '../../utils/format';
import { Checklist, ChecklistRow, Hero, HeroProps, PlayNow, teamOf } from './shared';

/** The draft and free agency, as a short list. */
export const MarketHero: React.FC<HeroProps> = ({ state, play, badge, onNavigate }) => {
  const roster = state.players.filter((p) => p.tid === state.userTid);
  const holes = ROLES.filter((role) => !roster.some((p) => p.role === role || p.secondaryRole === role));
  const rows: ChecklistRow[] = [];
  const fa = isMultiDayFaActive(state) ? state.freeAgency! : undefined;
  if (!state.settings.spectatorMode) {
    if (state.draft) {
      const pick = userPick(state);
      rows.push({
        label: 'Draft',
        detail: pick ? (isYouthRound(pick) ? 'pick a kid for your academy' : 'your pick is waiting') : undefined,
        status: pick ? 'matters' : 'done',
        open: () => onNavigate('draft'),
      });
    }
    rows.push({
      label: 'Roster holes',
      detail: holes.length ? `no ${holes.join(', ')}` : roster.length < 5 ? `${roster.length} players` : 'every role covered',
      status: holes.length || roster.length < 5 ? 'matters' : 'done',
      open: () => onNavigate('roster', state.userTid),
    });
    const faDetail = fa
      ? `${fa.signedToday ? "Today's signing used" : '1 signing available today'}${fa.promises.length > 0 ? ` · ${fa.promises.length} promise${fa.promises.length === 1 ? '' : 's'}` : ''}`
      : undefined;
    rows.push({
      label: fa ? `Free agency (Day ${fa.day}/${fa.totalDays})` : 'Sign free agents',
      detail: faDetail,
      status: fa && !fa.signedToday ? 'matters' : 'optional',
      open: () => onNavigate('free_agents'),
    });
    const team = teamOf(state, state.userTid);
    rows.push({
      label: 'Cross-region transfers',
      detail: team.intlBuyoutSeason === state.season ? 'winter buyout used' : 'buyouts & international FAs',
      status: 'optional',
      open: () => onNavigate('world/transfers'),
    });
  }
  const subParts = [
    ...(fa ? [`FA Day ${fa.day}/${fa.totalDays}`] : []),
    `${roster.length} players signed`,
    `${formatMoney(teamOf(state, state.userTid).cash)} cash`,
  ];
  return (
    <Hero title="Draft and free agency" sub={subParts.join(' · ')}>
      <Checklist rows={rows} />
      <PlayNow play={play} badge={badge} />
    </Hero>
  );
};
