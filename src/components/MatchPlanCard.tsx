import { Hint } from './Hint';
import React from 'react';
import { evaluateMatchStakes } from '../engine/rivalries';
import { getTeamStarters } from '../engine/ratings';
import { COUNTER_EDGE, habitOf, planOdds } from '../engine/matchPlans';
import { bigStageLine, STYLE_NAMES, styleOf, STYLES, teamEdge } from '../engine/meta';
import { freshness, matchesInSeries, regularFreshness } from '../engine/benchCalls';
import { playoffWear } from '../engine/workload';
import { restingNext } from '../engine/restPlan';
import { GamePlan, LeagueState } from '../types';

interface Props {
  state: LeagueState;
  onChoose: (plan: GamePlan | undefined) => void;
  onSetManualBench: (manual: boolean) => void;
}

/** A compact row for Home's main card: the choice, without the surrounding card. */

const PLANS: [GamePlan | undefined, string, string][] = [
  [undefined, 'Coach’s call', 'Plays your own style, and gives rivals nothing to read.'],
  ['lane', 'Lane', 'Beats Objectives, loses to Teamfights.'],
  ['fight', 'Teamfights', 'Beats Lane, loses to Objectives.'],
  ['objectives', 'Objectives', 'Beats Teamfights, loses to Lane.'],
];

/** The next match, what is riding on it, and how to play it. */
export const GamePlanRow: React.FC<Props> = ({ state, onChoose, onSetManualBench }) => {
  const team = state.teams.find((t) => t.tid === state.userTid);
  if (!team || state.settings.spectatorMode) return null;

  if (state.phase === 'WORLDS') {
    return (
      <div className="home-plan">
        <div className="preview-sub">
          You bring your {bigStageLine(teamEdge(state, team.tid))}. Lineup changes count from the next game, for players who were
          here when Worlds began.
        </div>
      </div>
    );
  }

  const mine = (a: number, b: number) => a === state.userTid || b === state.userTid;
  const game = state.schedule.find((g) => !g.played && mine(g.blueTid, g.redTid));
  const knockout = state.phase === 'PLAYOFFS' || state.phase === 'WORLDS_QUALIFIER';
  const series = (state.phase === 'WORLDS_QUALIFIER' ? state.qualifier!.series : state.playoffs).find((s) => s.winnerTid === undefined && mine(s.highSeedTid, s.lowSeedTid));
  const pair =
    knockout
      ? series && [series.highSeedTid, series.lowSeedTid]
      : state.phase === 'REGULAR_SEASON' || state.phase === 'PRESEASON'
        ? game && [game.blueTid, game.redTid]
        : undefined;
  if (!pair || pair.some((tid) => tid < 0)) return null;

  const [blue, red] = pair;
  const rival = state.teams.find((t) => t.tid === (blue === state.userTid ? red : blue));
  const stakes = evaluateMatchStakes(
    state,
    blue,
    red,
    getTeamStarters(state.players, blue),
    getTeamStarters(state.players, red)
  );
  const grudges = stakes.revengePlayers.map((p) => p.ign).join(', ');
  const chosen = PLANS.find(([id]) => id === team.gamePlan) ?? PLANS[0];

  const note = [
    stakes.heat >= 60 ? 'Heated rivalry' : stakes.heat >= 30 ? 'A rivalry is brewing' : '',
    grudges ? `${grudges} against a former team` : '',
  ].filter(Boolean).join(' · ');

  if (knockout) {
    return series ? (
      <div className="home-plan">
        {state.phase === 'WORLDS_QUALIFIER' ? (
          <div className="preview-sub">Qualifier: your first five play every game.</div>
        ) : (
          <label className="row-wrap" style={{ gap: 6, fontSize: 13 }}>
            <input type="checkbox" checked={!team.manualBench} onChange={(e) => onSetManualBench(!e.target.checked)} />
            Coaches substitute tired players
          </label>
        )}
        <div className="preview-sub">
          Freshness:{' '}
          {getTeamStarters(state.players, team.tid)
            .map((p) => `${p.ign} ${Math.round(freshness(p, matchesInSeries(state, series, p.pid)) * (1 - playoffWear(state, p)) * 100)}%`)
            .join(' · ')}
        </div>
      </div>
    ) : null;
  }

  const odds = rival && planOdds(state, rival, team);
  const habit = habitOf(state, team);
  return (
    <div className="home-plan">
      {odds && (
        <div style={{ fontSize: 13, marginBottom: 4 }}>
          {rival.abbrev} may play {STYLES.map((s) => `${STYLE_NAMES[s]} ${Math.round(odds[s] * 100)}%`).join(', ')}.
          {habit && habit.times > 1 && ` They have seen your ${STYLE_NAMES[habit.plan]} plan ${habit.times} matches running.`}
        </div>
      )}
      <div className="row-wrap" style={{ gap: 4 }} role="group" aria-label={`Game plan vs ${rival?.abbrev}`}>
        {PLANS.map(([id, label]) => (
          <button
            key={label}
            type="button"
            className={`btn btn-sm ${team.gamePlan === id ? 'btn-primary' : ''}`}
            aria-pressed={team.gamePlan === id}
            onClick={() => onChoose(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <Hint short={chosen[0] ? `Beat their plan for +${COUNTER_EDGE}.` : `Your style: ${STYLE_NAMES[styleOf(team)]}.`}>
        {chosen[2]} {chosen[0] ? `Beating their plan adds ${COUNTER_EDGE} points of win chance.` : ''}
      </Hint>
      {note && <div className="preview-sub">{note}.</div>}
      {state.phase === 'REGULAR_SEASON' && (
        <div className="row-wrap" style={{ gap: 10, marginTop: 6, alignItems: 'center' }}>
          <label className="row-wrap" style={{ gap: 6, fontSize: 12.5 }}>
            <input
              type="checkbox"
              checked={!team.manualBench}
              onChange={(e) => onSetManualBench(!e.target.checked)}
            />
            Coaches rest tired starters
          </label>
          <span className="preview-sub" style={{ fontSize: 11.5 }}>
            Energy:{' '}
            {getTeamStarters(state.players, team.tid)
              .map((p) => {
                const pct = Math.round(regularFreshness(p) * 100);
                return `${p.ign} ${pct}%${restingNext(state, p) ? ' (resting)' : ''}`;
              })
              .join(' · ')}
          </span>
        </div>
      )}
    </div>
  );
};
