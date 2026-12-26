import React, { useState } from 'react';
import { hasBudget } from '../../engine/budget';
import { STYLE_NAMES, styleOf } from '../../engine/meta';
import { qualifierPath } from '../../engine/qualifier';
import { potText } from '../../engine/scouting';
import {
  CAMP_PLACES, campCandidates, campGain, campOf, signingProblem, styleChoices, userPlace, windowCash, windowTargets,
} from '../../engine/worldsPrep';
import { GamePlan, ROLES } from '../../types';
import { formatMoney } from '../../utils/format';
import { Hero, HeroProps, PlayNow, PlayerName, teamOf } from './shared';

export interface PrepActions {
  onWindowSign: (pid: number) => void;
  onCamp: (pid: number) => void;
  onWorldsStyle: (style: GamePlan) => void;
  onCoachesPicks: () => void;
}

const TARGETS = 4;
const MORE_TARGETS = 14;
const CAMPERS = 5;

const points = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(1)}`;

/** The window before the Worlds qualifier: one signing, a camp for two and a style for the patch. */
export const PrepHero: React.FC<HeroProps & PrepActions> = (props) => {
  const { state, play, badge, onSelectPlayer, onWindowSign, onCamp, onWorldsStyle, onCoachesPicks } = props;
  const [all, setAll] = useState(false);
  const tid = state.userTid;
  const team = teamOf(state, tid);
  const mine = styleOf(team);
  const signed = state.prep!.signed.find((s) => s.tid === tid);
  const newcomer = state.players.find((p) => p.pid === signed?.pid);
  const others = state.prep!.signed.filter((s) => s.tid !== tid);
  const camp = campOf(state, tid);
  const going = camp.flatMap((c) => state.players.find((p) => p.pid === c.pid) ?? []);
  const free = campCandidates(state, tid).filter((p) => !going.includes(p));
  const targets = signed ? [] : windowTargets(state, all ? MORE_TARGETS : TARGETS);

  return (
    <Hero title="Get ready for Worlds" sub={`You are ${qualifierPath(userPlace(state) ?? 0)}. Rosters lock when you move on.`}>
      <button type="button" className="btn btn-sm" onClick={onCoachesPicks}>
        Use the coach’s style and camp picks
      </button>

      {state.meta && (
        <section className="home-plan" aria-label="Style">
          <strong>Worlds patch</strong>
          <p>
            {STYLE_NAMES[state.meta.strong]} is now strong and {STYLE_NAMES[state.meta.weak]} is weak, at Worlds and all next
            season. Changing style leaves your practice behind.
          </p>
          <div className="row-wrap" style={{ gap: 4 }} role="group" aria-label="Your style at Worlds">
            {styleChoices(state, tid).map(({ style, edge }) => (
              <button
                key={style}
                type="button"
                className={`btn btn-sm ${style === mine ? 'btn-primary' : ''}`}
                aria-pressed={style === mine}
                onClick={() => onWorldsStyle(style)}
              >
                {STYLE_NAMES[style]} {points(edge)}
              </button>
            ))}
          </div>
          <p className="preview-sub">The number is what the style adds to your win chance in each game.</p>
        </section>
      )}

      <section className="home-plan" aria-label="Signing">
        <strong>Sign one free agent</strong>
        {signed && newcomer ? (
          <p>
            Signed <PlayerName pid={newcomer.pid} ign={newcomer.ign} onSelect={onSelectPlayer} />
            {signed.started ? `, who starts at ${signed.started} in place of ${signed.benched}` : ', who starts on the bench'}.
          </p>
        ) : (
          <>
            <p className="preview-sub">
              Optional. They stay through next season.
              {hasBudget(state) &&
                ` You have ${formatMoney(team.cash)}, of which ${formatMoney(Math.max(0, windowCash(state, tid)))} is free after next season’s contracts.`}
            </p>
            {targets.map(({ player: p, slot, gain, amount, fee }) => {
              const problem = signingProblem(state, tid, p);
              return (
                <div key={p.pid} className="home-row">
                  <span className="home-row-text">
                    <PlayerName pid={p.pid} ign={p.ign} onSelect={onSelectPlayer} />{' '}
                    <span className="preview-sub">
                      {p.role} · {p.age} · {p.ratings.ovr}/{potText(state, p)} ·{' '}
                      {gain > 0 ? <strong>+{gain} at {ROLES[slot]}</strong> : 'bench cover'} · {fee > 0 && `${formatMoney(fee)} now, `}
                      {formatMoney(amount)} next season
                      {problem && ` · ${problem}`}
                    </span>
                  </span>
                  <button type="button" className="btn btn-sm" disabled={Boolean(problem)} onClick={() => onWindowSign(p.pid)}>
                    Sign
                  </button>
                </div>
              );
            })}
            <button type="button" className="btn btn-sm" onClick={() => setAll(!all)}>
              {all ? 'Show fewer' : 'Show more free agents'}
            </button>
          </>
        )}
        {others.length > 0 && (
          <p className="preview-sub">
            Already signed elsewhere:{' '}
            {others
              .map((s) => `${state.players.find((p) => p.pid === s.pid)?.ign} (${teamOf(state, s.tid).abbrev})`)
              .join(', ')}
            .
          </p>
        )}
      </section>

      <section className="home-plan" aria-label="Camp">
        <strong>
          Send two players to camp ({camp.length}/{CAMP_PLACES})
        </strong>
        <p className="preview-sub">
          They play Worlds at a higher rating. It is an advance: the gain is taken back before this offseason’s growth. Empty places go to
          the coach’s picks.
        </p>
        {[...going, ...free.slice(0, CAMPERS)].map((p) => {
          const pick = camp.find((c) => c.pid === p.pid);
          return (
            <div key={p.pid} className="home-row">
              <span className="home-row-text">
                <PlayerName pid={p.pid} ign={p.ign} onSelect={onSelectPlayer} />{' '}
                <span className="preview-sub">
                  {p.rosterSlot < 5 ? ROLES[p.rosterSlot] : 'Bench'} · {p.age} · {p.ratings.ovr}/{potText(state, p)}
                </span>
              </span>
              <button
                type="button"
                className={`btn btn-sm ${pick ? 'btn-primary' : ''}`}
                aria-pressed={Boolean(pick)}
                disabled={!pick && camp.length >= CAMP_PLACES}
                onClick={() => onCamp(p.pid)}
              >
                {pick ? `Going, +${pick.gain}` : `+${campGain(p)}`}
              </button>
            </div>
          );
        })}
        {going.length + free.length === 0 && <p>Everyone is already at their potential.</p>}
      </section>
      <PlayNow play={play} badge={badge} />
    </Hero>
  );
};
