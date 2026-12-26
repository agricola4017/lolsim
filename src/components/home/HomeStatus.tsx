import React from 'react';
import { hasBudget, spendable } from '../../engine/budget';
import { choicesOf } from '../../engine/decisions';
import { buyoutWindowOpen } from '../../engine/buyouts';
import { clubGoals, goalsLine } from '../../engine/goals';
import { QUALIFIER_PLACES } from '../../engine/qualifier';
import { getStandings } from '../../engine/league';
import { STYLE_NAMES } from '../../engine/meta';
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

const PLAYOFF_TEAMS = 6;

/** Where you stand against the playoff line, from the middle of the season on. */
function playoffRace(state: LeagueState): string | undefined {
  const last = Math.max(0, ...state.schedule.map((g) => g.day));
  if (state.phase !== 'REGULAR_SEASON' || state.day < last / 2) return undefined;
  const standings = getStandings(state);
  const rank = standings.findIndex((t) => t.tid === state.userTid) + 1;
  const me = standings[rank - 1];
  const inside = rank <= PLAYOFF_TEAMS;
  const rival = standings[inside ? PLAYOFF_TEAMS : PLAYOFF_TEAMS - 1];
  if (!me || !rival) return undefined;
  const left = state.schedule.filter((g) => !g.played && (g.blueTid === me.tid || g.redTid === me.tid)).length;
  const gap = inside ? me.wins - rival.wins : rival.wins - me.wins;
  const wins = gap === 0 ? 'level on wins with' : `${gap} ${gap === 1 ? 'win' : 'wins'} ${inside ? 'ahead of' : 'behind'}`;
  return `${inside ? 'In' : 'Out of'} the top ${PLAYOFF_TEAMS}, ${wins} ${rival.abbrev} in ${ordinal(inside ? PLAYOFF_TEAMS + 1 : PLAYOFF_TEAMS)}. ${left} to play.${!inside && rank <= QUALIFIER_PLACES ? ' You still make the Worlds qualifier.' : ''}`;
}

/** What the staff are working on this season. */
function staffWork(state: LeagueState): string | undefined {
  const choices = choicesOf(state, teamOf(state, state.userTid));
  if (!choices?.staff) return undefined;
  return choices.staff === 'now' ? 'staff: win now' : `staff: growing ${choices.growPids?.length ?? 0}`;
}

/** How the club is doing: one line each, opening the page with the rest. */
export function statusLines(state: LeagueState, onNavigate: HeroProps['onNavigate']): Line[] {
  if (state.settings.spectatorMode || state.owner?.jobOffers) return [];
  const team = teamOf(state, state.userTid);
  const lines: Line[] = [];

  const goals = clubGoals(state);
  if (goals.length > 0) lines.push({ label: 'Goals', text: goalsLine(goals), open: () => openClub(onNavigate, 'club-goals') });

  const race = playoffRace(state);
  if (race) lines.push({ label: 'Race', text: race, open: () => onNavigate('standings') });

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

  lines.push({
    label: 'Club',
    text: [
      hasBudget(state) ? `${formatMoney(spendable(state, team.tid))} to spend` : `${formatMoney(team.cash)} cash`,
      staffWork(state),
      state.growthTokens && `${state.growthTokens} growth token${state.growthTokens > 1 ? 's' : ''} to use`,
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
