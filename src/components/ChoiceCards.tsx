import React, { useState } from 'react';
import { staffDifference } from '../engine/progression';
import {
  BOLD_EDGE,
  boldChance,
  canPlanSeason,
  choicesOf,
  coachesStaffPlan,
  GROW_PICKS,
  growable,
  GROW_SHIFT,
  HOLD_EDGE,
  latestReview,
  NOW_EDGE,
  SAFE_EDGE,
  seriesPlanOf,
} from '../engine/decisions';
import { scoutingLines, userSeries, usualStyle } from '../engine/elimination';
import { STYLE_NAMES } from '../engine/meta';
import { potText } from '../engine/scouting';
import { LeagueState, StaffFocus } from '../types';

/** The season's big choices. Each option says what it gives and what it costs. */

export const Option: React.FC<{
  name: string;
  gives: string;
  costs?: string;
  picked?: boolean;
  problem?: string;
  onPick: () => void;
}> = ({ name, gives, costs, picked, problem, onPick }) => (
  <button type="button" className={`choice ${picked ? 'picked' : ''}`} aria-pressed={picked} disabled={Boolean(problem)} onClick={onPick}>
    <strong>{name}</strong>
    <span>{gives}</span>
    {costs && <span className="preview-sub">{costs}</span>}
    {problem && <span className="preview-sub">{problem}</span>}
  </button>
);

/** Win now, or bring on up to three players. */
export const StaffCard: React.FC<{
  state: LeagueState;
  onChoose: (staff: StaffFocus, growPids: number[]) => void;
  onSelectPlayer: (pid: number) => void;
}> = ({ state, onChoose, onSelectPlayer }) => {
  const team = state.teams.find((t) => t.tid === state.userTid)!;
  const chosen = choicesOf(state, team);
  const coach = coachesStaffPlan(state, team);
  const candidates = growable(state, team.tid);
  const open = canPlanSeason(state);
  const [picks, setPicks] = useState<number[]>(chosen?.growPids?.length ? chosen.growPids : candidates.slice(0, GROW_PICKS).map((p) => p.pid));
  const [growing, setGrowing] = useState(chosen?.staff === 'grow');
  if (state.settings.spectatorMode || state.owner?.jobOffers) return null;

  const nameOf = (pid: number) => state.players.find((p) => p.pid === pid)?.ign;
  const growNames = (chosen?.growPids ?? []).map(nameOf).filter(Boolean).join(', ');

  if (!open) {
    return (
      <div className="card">
        <div className="card-title">Your staff</div>
        <p style={{ margin: 0, fontSize: 13 }}>
          {!chosen?.staff
            ? 'Your staff’s work is chosen before each season’s first match.'
            : chosen.staff === 'now'
              ? `Win now: ${NOW_EDGE} points of win chance in every match this season.`
              : `Grow: working on ${growNames}.`}
          {chosen?.byCoach && ' Your coach chose this.'}
        </p>
      </div>
    );
  }

  const toggle = (pid: number) =>
    setPicks((now) => (now.includes(pid) ? now.filter((x) => x !== pid) : now.length < GROW_PICKS ? [...now, pid] : now));
  const same = chosen?.staff === 'grow' && [...picks].sort().join() === [...(chosen.growPids ?? [])].sort().join();

  return (
    <div className="card">
      <div className="card-title">What should your staff work on?</div>
      <Option
        name="Win now"
        gives={`About ${NOW_EDGE} points more win chance in every match this season.`}
        costs="Nobody gets extra help to grow."
        picked={chosen?.staff === 'now'}
        onPick={() => {
          setGrowing(false);
          onChoose('now', []);
        }}
      />
      <Option
        name="Grow"
        gives={`Up to ${GROW_PICKS} players are far more likely to grow this offseason (+${Math.round(GROW_SHIFT * 100)} points). A veteran mentors one of them if you have one.`}
        costs="No help in this season’s matches."
        picked={chosen?.staff === 'grow'}
        problem={candidates.length === 0 ? 'You have nobody of 25 or under with room to grow.' : undefined}
        onPick={() => setGrowing(true)}
      />
      {growing && (
        <>
          <p style={{ margin: '8px 0 2px', fontSize: 13 }}>
            Pick up to {GROW_PICKS}. {picks.length} picked.
          </p>
          <ul className="preview-list">
            {candidates.slice(0, 8).map((p) => {
              const on = picks.includes(p.pid);
              const [without, withIt] = staffDifference(state, p).map((n) => Math.round(n * 100));
              return (
                <li key={p.pid}>
                  <button
                    type="button"
                    className={`btn btn-sm ${on ? 'btn-primary' : ''}`}
                    aria-pressed={on}
                    disabled={!on && picks.length >= GROW_PICKS}
                    onClick={() => toggle(p.pid)}
                  >
                    {on ? 'Picked' : 'Pick'}
                  </button>
                  <button type="button" className="player-link" onClick={() => onSelectPlayer(p.pid)}>
                    {p.ign}
                  </button>
                  <span className="preview-sub">
                    {p.role} · {p.age} · {p.ratings.ovr}/{potText(state, p)}
                    {p.tid < 0 && ' · academy'}
                  </span>
                  <span className="preview-sub" style={{ marginLeft: 'auto' }}>
                    grows {without}% → <strong>{withIt}%</strong>
                  </span>
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            style={{ marginTop: 6 }}
            disabled={picks.length === 0 || same}
            onClick={() => onChoose('grow', picks)}
          >
            {same ? 'Set' : `Work on ${picks.length === 1 ? 'this player' : `these ${picks.length}`}`}
          </button>
        </>
      )}
      <p className="preview-sub" style={{ margin: '8px 0 0' }}>
        You can change this until the first match. If you leave it, your coach will{' '}
        {coach.staff === 'now' ? 'choose Win now' : `work on ${coach.growPids.map(nameOf).join(', ')}`}. Rival clubs make the
        same choice.
      </p>
    </div>
  );
};

/** Buy, sell or keep the squad together. */
export const MidseasonCard: React.FC<{ state: LeagueState; onAnswer: (answer: 'buy' | 'sell' | 'hold') => void }> = ({ state, onAnswer }) => {
  const team = state.teams.find((t) => t.tid === state.userTid)!;
  const above = state.teams.filter((t) => t.wins > team.wins).length;
  return (
    <div className="card">
      <div className="card-title">Midseason: buy, sell or hold?</div>
      <p style={{ margin: '0 0 6px', fontSize: 13 }}>
        You are {team.wins}-{team.losses} and {above === 0 ? 'nobody has' : `${above} ${above === 1 ? 'club has' : 'clubs have'}`} more wins.
        Your squad hasn’t changed since opening day.
      </p>
      <Option
        name="Hold"
        gives={`Keep everyone together: about ${HOLD_EDGE} points more win chance in every match for the rest of the season.`}
        costs="Any signing, trade, release, buyout or call-up before the playoffs ends it."
        onPick={() => onAnswer('hold')}
      />
      <Option
        name="Buy"
        gives="Clubs offer you players who are better today."
        costs="They want youth or potential in return. Taking a deal ends the Hold bonus."
        onPick={() => onAnswer('buy')}
      />
      <Option
        name="Sell"
        gives="Contenders offer younger players with more potential for your better ones."
        costs="Your team is weaker this season. Taking a deal ends the Hold bonus."
        onPick={() => onAnswer('sell')}
      />
    </div>
  );
};

/** Play the next series safe, or bet on how they open. */
export const SeriesPlanCard: React.FC<{ state: LeagueState; onPlan: (plan: 'safe' | 'bold') => void }> = ({ state, onPlan }) => {
  const series = userSeries(state);
  if (!series) return null;
  const chance = Math.round(boldChance(state, series) * 100);
  const chosen = state.decisions?.season === state.season && state.decisions.series.some((s) => s.id === series.id);
  const plan = seriesPlanOf(state, series.id);
  const usual = STYLE_NAMES[usualStyle(series.them)];
  if (series.started) {
    return (
      <div className="card">
        <div className="card-title">Your plan against {series.them.abbrev}</div>
        <p style={{ margin: 0, fontSize: 13 }}>
          {plan === 'bold'
            ? `Bold: you prepared for ${usual}. ${
                state.decisions?.series.find((s) => s.id === series.id)?.right
                  ? `They opened with it, so you have ${BOLD_EDGE} points of win chance in every game.`
                  : `They opened with something else, so it costs you ${BOLD_EDGE} points in every game.`
              }`
            : `Safe: ${SAFE_EDGE} points of win chance in every game.`}
        </p>
      </div>
    );
  }
  return (
    <div className="card">
      <div className="card-title">
        {series.name} vs {series.them.abbrev}: safe or bold?
      </div>
      {scoutingLines(state, series).map((line) => (
        <p key={line} style={{ margin: '0 0 4px', fontSize: 12.5 }}>
          {line}
        </p>
      ))}
      <Option
        name="Safe"
        gives={`Prepare for everything: about ${SAFE_EDGE} points more win chance in every game.`}
        costs="They prepare the same way, so it evens out."
        picked={plan === 'safe'}
        onPick={() => onPlan('safe')}
      />
      <Option
        name={`Bold: prepare for ${usual}`}
        gives={`${chance}% chance they open with it. Then you have ${BOLD_EDGE} points more in every game.`}
        costs={`${100 - chance}% chance they don’t. Then you have ${BOLD_EDGE} points less in every game.`}
        picked={plan === 'bold'}
        onPick={() => onPlan('bold')}
      />
      <p className="preview-sub" style={{ margin: '8px 0 0' }}>
        {chosen ? 'You can change this until the first game.' : 'You play it safe unless you choose.'}
      </p>
    </div>
  );
};

/** What last season's choices did. */
export const SeasonReviewCard: React.FC<{ state: LeagueState }> = ({ state }) => {
  const review = latestReview(state);
  if (!review) return null;
  return (
    <div className="card">
      <div className="card-title">What your season {review.season} choices did</div>
      <ul className="preview-list">
        {review.lines.map((line, i) => (
          <li key={i} style={{ flexWrap: 'wrap' }}>
            <strong style={{ flex: '0 0 100px', color: line.good === undefined ? undefined : line.good ? 'var(--accent-green)' : 'var(--accent-red)' }}>
              {line.choice}
            </strong>
            <span style={{ flex: '1 1 200px' }}>{line.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
};
