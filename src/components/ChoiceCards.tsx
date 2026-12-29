import React, { useState } from 'react';
import { evaluateMentorCompatibility } from '../engine/archetypes';
import { chooseLesson, getLessonOptions } from '../engine/mentoring';
import { staffDifference } from '../engine/progression';
import {
  boldStakes,
  canPlanSeason,
  choicesOf,
  coachesPair,
  coachesStaffPlan,
  GROW_PICKS,
  growable,
  GROW_SHIFT,
  HOLD_EDGE,
  latestReview,
  mentees,
  mentorsFor,
  NOW_EDGE,
  planChance,
  SAFE_EDGE,
  seriesPlanOf,
  TOKEN_MAX_AGE,
  tokenPids,
  tokenTargets,
} from '../engine/decisions';
import { coachLine } from '../engine/round2/playbook';
import { scoutingLines, userSeries, usualStyle } from '../engine/elimination';
import { STYLE_NAMES } from '../engine/meta';
import { potText } from '../engine/scouting';
import { LeagueState, MentorLesson, Player, SeriesPlan, StaffFocus } from '../types';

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

/** The season's one mentor pair and what it works on. */
const MentorPicker: React.FC<{
  state: LeagueState;
  growPids: number[];
  onMentor: (mentee?: number, mentor?: number, lesson?: MentorLesson) => void;
}> = ({ state, growPids, onMentor }) => {
  const team = state.teams.find((t) => t.tid === state.userTid)!;
  const byPid = (pid?: number) => state.players.find((p) => p.pid === pid);
  const open = canPlanSeason(state);
  const chosen = team.mentorPairs[0];
  const coach = open && !chosen ? coachesPair(state, team, growPids) : undefined;
  const mentee = byPid(chosen?.menteePid) ?? coach?.mentee;
  const mentor = byPid(chosen?.mentorPid) ?? coach?.mentor;
  if (!mentee || !mentor) {
    return open ? (
      <p className="preview-sub">A mentor has to be five years older than the player they teach, and you have no such pair.</p>
    ) : null;
  }
  const lesson = chooseLesson(mentor, mentee, chosen?.lesson);
  const options = getLessonOptions(mentor, mentee);
  const doing = options.find((o) => o.lesson === lesson);
  const lift = Math.round(evaluateMentorCompatibility(mentor, mentee).gainLift * 100);
  const label = (p: Player) => `${p.ign} (${p.role}, ${p.age})`;
  return (
    <div style={{ marginTop: 12 }}>
      <strong style={{ fontSize: 13 }}>Mentor pair</strong>
      {open ? (
        <div className="mentor-picks">
          <label>
            Learns
            <select className="select" value={mentee.pid} onChange={(e) => onMentor(Number(e.target.value))}>
              {mentees(state, team.tid).map((p) => (
                <option key={p.pid} value={p.pid}>
                  {label(p)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Mentor
            <select className="select" value={mentor.pid} onChange={(e) => onMentor(mentee.pid, Number(e.target.value))}>
              {mentorsFor(state, mentee).map((p) => (
                <option key={p.pid} value={p.pid}>
                  {label(p)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Lesson
            <select
              className="select"
              value={lesson ?? ''}
              disabled={!lesson}
              onChange={(e) => onMentor(mentee.pid, mentor.pid, e.target.value as MentorLesson)}
            >
              {!lesson && <option value="">None</option>}
              {options
                .filter((o) => o.available)
                .map((o) => (
                  <option key={o.lesson} value={o.lesson}>
                    {o.name} ({Math.round(o.chance * 100)}%)
                  </option>
                ))}
            </select>
          </label>
        </div>
      ) : (
        <p style={{ margin: '2px 0 0', fontSize: 13 }}>
          {mentor.ign} is mentoring {mentee.ign}.
        </p>
      )}
      <p className="preview-sub" style={{ margin: '4px 0 0' }}>
        {doing ? `${doing.detail}: ${Math.round(doing.chance * 100)}% chance. ` : 'Nothing left to teach. '}
        {mentee.ign} is also {lift} points more likely to grow.
        {coach && ' This is your coach’s pick, unless you change it.'}
      </p>
    </div>
  );
};

/** Growth tokens the user holds and the players they are used on. */
const TokenPicker: React.FC<{ state: LeagueState; onToken: (pid: number) => void }> = ({ state, onToken }) => {
  const held = state.growthTokens ?? 0;
  const targets = tokenTargets(state);
  const used = tokenPids(state).flatMap((pid) => state.players.find((p) => p.pid === pid) ?? []);
  return (
    <div style={{ marginTop: 12 }}>
      <strong style={{ fontSize: 13 }}>Growth tokens: {held}</strong>
      <p className="preview-sub" style={{ margin: '2px 0 4px' }}>
        One player of {TOKEN_MAX_AGE} or under is sure to have a breakout this offseason: usually 5 or more OVR, even if they have reached their POT.{state.settings.toughRivals && ' One of the six best other clubs gets one each season too.'}{held === 0 && ' Your harder quests pay them.'}
      </p>
      {used.map((p) => (
        <div key={p.pid} className="row-wrap" style={{ fontSize: 13, marginBottom: 4 }}>
          <span>{p.ign} will have a breakout.</span>
          <button type="button" className="btn btn-sm" onClick={() => onToken(p.pid)}>
            Take back
          </button>
        </div>
      ))}
      {held > 0 && targets.length > 0 && (
        <select className="select" value="" aria-label="Use a growth token on" onChange={(e) => onToken(Number(e.target.value))}>
          <option value="">Use a token on…</option>
          {targets.map((p) => (
            <option key={p.pid} value={p.pid}>
              {p.ign} ({p.role}, {p.age}) {p.ratings.ovr}/{potText(state, p)}
            </option>
          ))}
        </select>
      )}
    </div>
  );
};

/** What Win now is worth over a regular season of 22 matches. */
const EXTRA_WINS = Math.round((NOW_EDGE * 22) / 100);

/** Win now, or bring on up to three players. With either comes a mentor pair, and any growth tokens. */
export const StaffCard: React.FC<{
  state: LeagueState;
  onChoose: (staff: StaffFocus, growPids: number[]) => void;
  onMentor: (mentee?: number, mentor?: number, lesson?: MentorLesson) => void;
  onToken: (pid: number) => void;
  onSelectPlayer: (pid: number) => void;
}> = ({ state, onChoose, onMentor, onToken, onSelectPlayer }) => {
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

  const extras = (
    <>
      <MentorPicker state={state} growPids={chosen?.growPids ?? []} onMentor={onMentor} />
      <TokenPicker state={state} onToken={onToken} />
    </>
  );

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
        {extras}
      </div>
    );
  }

  const toggle = (pid: number) =>
    setPicks((now) => (now.includes(pid) ? now.filter((x) => x !== pid) : now.length < GROW_PICKS ? [...now, pid] : now));
  const same = chosen?.staff === 'grow' && [...picks].sort().join() === [...(chosen.growPids ?? [])].sort().join();
  const activePromises = (state.promises ?? []).filter(
    (pr) => pr.tid === state.userTid && pr.season === state.season && (pr.kind === 'growth_team' || pr.kind === 'combo_sign')
  );

  return (
    <div className="card">
      <div className="card-title">What should your staff work on?</div>
      {activePromises.length > 0 && (
        <div
          style={{
            marginBottom: 10,
            padding: '8px 10px',
            borderRadius: 'var(--radius)',
            background: 'var(--row-warning)',
            border: '1px solid var(--accent-amber)',
            fontSize: 12.5,
          }}
        >
          <strong>Active contract promises:</strong>{' '}
          {activePromises.map((pr, idx) => {
            const pl = state.players.find((x) => x.pid === pr.pid);
            const label =
              pr.kind === 'growth_team'
                ? 'Build aim or Staff Growth focus'
                : `signing ${pr.partnerIgn ?? 'combo partner'}`;
            return (
              <span key={`${pr.pid}-${pr.kind}`}>
                {idx > 0 ? '; ' : ''}
                {pl?.ign ?? 'Player'} ({label})
              </span>
            );
          })}
        </div>
      )}
      <Option
        name="Win now"
        gives={`About ${NOW_EDGE} points more win chance in every match this season. That is ${EXTRA_WINS} more wins, and it counts in the playoffs and Worlds too.`}
        costs="Your staff don’t help anyone grow."
        picked={chosen?.staff === 'now'}
        onPick={() => {
          setGrowing(false);
          onChoose('now', []);
        }}
      />
      <Option
        name="Grow"
        gives={`Up to ${GROW_PICKS} players are far more likely to grow this offseason (+${Math.round(GROW_SHIFT * 100)} points).`}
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
                  <button type="button" className="player-link" data-pid={p.pid} onClick={() => onSelectPlayer(p.pid)}>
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
      {extras}
      <p className="preview-sub" style={{ margin: '12px 0 0' }}>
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
export const SeriesPlanCard: React.FC<{ state: LeagueState; onPlan: (plan: SeriesPlan) => void }> = ({ state, onPlan }) => {
  const series = userSeries(state);
  if (!series) return null;
  const chosen = state.decisions?.season === state.season && state.decisions.series.some((s) => s.id === series.id);
  const plan = seriesPlanOf(state, series.id);
  const usual = STYLE_NAMES[usualStyle(series.them)];
  const calls = (['bold', 'surprise'] as const).map((id) => {
    const chance = planChance(state, series, id);
    return { id, chance: Math.round(chance * 100), ...boldStakes(chance) };
  });
  const names = { bold: `Bold: they open with ${usual}`, surprise: 'Bold: they open with something new' };
  const called = calls.find((c) => c.id === plan);
  const right = state.decisions?.series.find((s) => s.id === series.id)?.right;
  if (series.started) {
    return (
      <div className="card">
        <div className="card-title">Your plan against {series.them.abbrev}</div>
        <p style={{ margin: 0, fontSize: 13 }}>
          {plan === 'safe'
            ? `Safe: ${SAFE_EDGE} points of win chance in every game.`
            : `${names[plan]}. ${
                right
                  ? `You were right, so you have ${called!.gain} points of win chance in every game.`
                  : `You were wrong, so it costs you ${called!.cost} points in every game.`
              }`}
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
      <p style={{ margin: '0 0 4px', fontSize: 12.5 }}>{coachLine(state, series)}</p>
      <Option
        name="Safe"
        gives={`Prepare for everything: about ${SAFE_EDGE} points more win chance in every game.`}
        costs="They prepare the same way, so it evens out."
        picked={plan === 'safe'}
        onPick={() => onPlan('safe')}
      />
      {calls.map((c) => (
        <Option
          key={c.id}
          name={names[c.id]}
          gives={`Right: ${c.gain} points more in every game. They do it ${c.chance}% of the time.`}
          costs={`Wrong: ${c.cost} points less in every game.`}
          picked={plan === c.id}
          onPick={() => onPlan(c.id)}
        />
      ))}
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
