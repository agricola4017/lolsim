import React from 'react';
import { hasBudget, spendable, sponsorOffers } from '../../engine/budget';
import { buyoutWindowOpen } from '../../engine/buyouts';
import { getStandings } from '../../engine/league';
import { STYLE_NAMES } from '../../engine/meta';
import { canPromise, describeGoal, goalMet, promiseKept } from '../../engine/owner';
import { weather } from '../../engine/round2/extras';
import { LeagueState } from '../../types';
import { formatMoney, ordinal } from '../../utils/format';
import { HeroProps, Logo, openClub, teamOf } from './shared';

const UNHAPPY = 42;

interface Line {
  label: string;
  text: string;
  open: () => void;
}

/** How the club is doing: one line each, opening the page with the rest. */
export function statusLines(state: LeagueState, onNavigate: HeroProps['onNavigate']): Line[] {
  if (state.settings.spectatorMode || state.owner?.jobOffers) return [];
  const team = teamOf(state, state.userTid);
  const lines: Line[] = [];

  const meeting = state.owner?.meeting;
  if (meeting?.season === state.season) {
    const must = goalMet(state, meeting, meeting.imperative);
    const others = [
      goalMet(state, meeting, meeting.teamGoal),
      goalMet(state, meeting, meeting.playerGoal),
      ...meeting.promises.map((p) => promiseKept(state, p)),
    ];
    lines.push({
      label: 'Owner',
      text:
        canPromise(state) || state.day === 0
          ? `A must: ${describeGoal(state, meeting.imperative)}`
          : `Must ${must === undefined ? 'open' : must ? 'on track' : 'behind'} · other goals ${others.filter(Boolean).length} of ${others.length}`,
      open: () => openClub(onNavigate, 'club-owner'),
    });
  }

  const quest = (state.quests ?? [])
    .filter((q) => !q.completed && q.goal > 0)
    .sort((a, b) => b.progress / b.goal - a.progress / a.goal)[0];
  if (quest) lines.push({ label: 'Quest', text: `${quest.title}, ${quest.progress}/${quest.goal}`, open: () => onNavigate('quests') });

  const sky = weather(state);
  if (sky) {
    const roster = state.players.filter((p) => p.tid === team.tid);
    const leaving = roster.filter((p) => p.tradeRequested);
    const lowest = roster.sort((a, b) => (a.happiness ?? 65) - (b.happiness ?? 65))[0];
    const worry = leaving.length
      ? ` Wants a trade: ${leaving.map((p) => p.ign).join(', ')}.`
      : (lowest.happiness ?? 65) < UNHAPPY && !sky.line.includes(lowest.ign)
        ? ` ${lowest.ign} is unhappy.`
        : '';
    lines.push({ label: 'Mood', text: sky.line + worry, open: () => onNavigate('roster', team.tid) });
  }

  const sponsor =
    hasBudget(state) && team.sponsor?.season === state.season
      ? sponsorOffers(state, team.tid).find((o) => o.id === team.sponsor!.id)?.name
      : undefined;
  lines.push({
    label: 'Club',
    text: [
      hasBudget(state) ? `${formatMoney(spendable(state, team.tid))} to spend` : `${formatMoney(team.cash)} cash`,
      sponsor,
      state.meta && `${STYLE_NAMES[state.meta.strong]} is strong`,
    ]
      .filter(Boolean)
      .join(' · '),
    open: () => onNavigate('club'),
  });
  if (buyoutWindowOpen(state)) {
    lines.push({ label: 'Buyouts', text: 'The window is open', open: () => onNavigate('trade') });
  }
  return lines;
}

export const HomeStatus: React.FC<Pick<HeroProps, 'state' | 'onNavigate'>> = ({ state, onNavigate }) => {
  const team = teamOf(state, state.userTid);
  const standings = getStandings(state);
  const rank = standings.findIndex((t) => t.tid === team.tid) + 1;
  const predicted = state.seasonPreviews?.find((p) => p.season === state.season && p.user.tid === team.tid)?.user.rank;
  const days = state.schedule.reduce((m, g) => (g.playoffs ? m : Math.max(m, g.day)), 0) - state.day;
  const started = team.wins + team.losses > 0;
  const facts = [
    started && `${team.wins}-${team.losses}, ${ordinal(rank)}`,
    started && `Streak ${standings[rank - 1]?.streak ?? '-'}`,
    predicted && `Predicted ${ordinal(predicted)}`,
    state.phase === 'REGULAR_SEASON' && `${days} ${days === 1 ? 'day' : 'days'} to playoffs`,
  ].filter(Boolean);

  return (
    <div className="card home-lines">
      <button type="button" className="home-row" onClick={() => onNavigate('standings')}>
        <Logo team={team} size={28} />
        <span className="home-row-text">
          <h1 className="page-title" style={{ fontSize: 15 }}>
            {team.name}
          </h1>
          <span className="preview-sub">{facts.join(' · ') || `Season ${state.season}`}</span>
        </span>
        <span aria-hidden="true">›</span>
      </button>
      {statusLines(state, onNavigate).map((line) => (
        <button key={line.label} type="button" className="home-row" onClick={line.open}>
          <span className="home-mark">{line.label}</span>
          <span className="home-row-text">{line.text}</span>
          <span aria-hidden="true">›</span>
        </button>
      ))}
    </div>
  );
};
