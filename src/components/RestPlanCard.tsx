import React, { useState } from 'react';
import { expectedFive, firstFive } from '../engine/expectedFive';
import { coachesOff, isAway, Level, restCall, restPlan, setRestCall } from '../engine/restPlan';
import { wearPercent, workload } from '../engine/workload';
import { LeagueState, Player, ROLES } from '../types';

const LEVEL_TEXT: Record<Level, string> = { strong: 'Strong', even: 'Even', weak: 'Weak' };
const SHOWN = 3;
const MORE = 8;

/** Home page card: who rests in the coming matches, and the user's say in it. */
export const RestPlanCard: React.FC<{
  state: LeagueState;
  onChange: (make: (prev: LeagueState) => LeagueState) => void;
}> = ({ state, onChange }) => {
  const [all, setAll] = useState(false);
  if (state.phase !== 'REGULAR_SEASON' || state.settings.spectatorMode) return null;

  const tid = state.userTid;
  const five = firstFive(state, tid);
  if (five.length < 5 || state.players.filter((p) => p.tid === tid).length <= 5) return null;

  const plan = restPlan(state, tid, five);
  if (plan.fixtures.length === 0) return null;
  const nextFive = expectedFive(state, tid);
  const bySeat = new Map(state.players.map((p) => [p.pid, p]));
  const count = (level: Level) => plan.fixtures.slice(0, 5).filter((f) => f.level === level).length;
  const called = five.some((p) => p.restNextGame || Object.keys(p.restCalls ?? {}).length > 0);

  /** Who is sitting a match, and who is on for them. The next match shows the lineup as it stands. */
  const sitting = (day: number, index: number): Map<number, Player | undefined> => {
    if (index > 0) {
      return new Map([...(plan.rests.get(day) ?? [])].map(([pid, sub]) => [pid, sub === undefined ? undefined : bySeat.get(sub)]));
    }
    const playing = new Set(nextFive.map((p) => p.pid));
    return new Map(five.flatMap((p, i) => (playing.has(p.pid) ? [] : [[p.pid, nextFive[i]] as const])));
  };

  const resetAll = () =>
    onChange((prev) =>
      five.reduce(
        (s, p) =>
          [...Object.keys(p.restCalls ?? {}).map(Number), ...(p.restNextGame ? [plan.fixtures[0].day] : [])].reduce(
            (next, day) => setRestCall(next, p.pid, day, undefined),
            s
          ),
        prev
      )
    );

  return (
    <div className="card">
      <div className="card-title">Rest days</div>
      <p className="preview-sub">
        Next {Math.min(5, plan.fixtures.length)}: {count('strong')} strong, {count('even')} even, {count('weak')} weak.{' '}
        {coachesOff(state, tid)
          ? 'You have taken over the bench, so only your taps rest anyone.'
          : 'Coaches rest people together in the most one-sided matches. Tap a player to change it.'}
      </p>
      {plan.fixtures.slice(0, all ? MORE : SHOWN).map((f, index) => {
        const out = sitting(f.day, index);
        const opponent = state.teams.find((t) => t.tid === f.opponent)?.abbrev ?? '???';
        return (
          <div key={f.day} className="rest-row">
            <div className="rest-head">
              <strong>
                {index === 0 ? 'Next: ' : ''}vs {opponent}
              </strong>
              <span className="preview-sub">Day {f.day}</span>
              <span className={`player-mark ${f.level === 'strong' ? 'red' : f.level === 'weak' ? 'green' : ''}`}>
                {LEVEL_TEXT[f.level]}
              </span>
            </div>
            <div className="rest-chips">
              {five.map((p, i) => {
                const away = isAway(state, p.pid, f.day);
                const call = restCall(p, f.day, index === 0);
                const rests = out.has(p.pid);
                const sub = out.get(p.pid);
                const noSub = call === true && !sub;
                const tired = index === 0 && (p.fatigue ?? 0) >= 40;
                const worn = wearPercent(workload(state, p).wear);
                const note = away
                  ? 'Out'
                  : rests && sub
                    ? `${sub.ign} on`
                    : noSub
                      ? 'No sub free'
                      : worn > 0
                        ? `Worn −${worn}%`
                        : tired
                        ? `${Math.round(p.fatigue!)}% tired`
                        : 'Plays';
                return (
                  <button
                    key={p.pid}
                    type="button"
                    className={`rest-chip${rests ? ' resting' : ''}${noSub ? ' stuck' : ''}`}
                    aria-pressed={rests}
                    aria-label={`${ROLES[i]} ${p.ign} against ${opponent}: ${rests ? 'resting' : 'playing'}${call === undefined ? '' : ', your call'}`}
                    disabled={away}
                    onClick={() => onChange((prev) => setRestCall(prev, p.pid, f.day, !(rests || noSub)))}
                  >
                    <span className="rest-role">
                      {ROLES[i]}
                      {call !== undefined && ' •'}
                    </span>
                    <strong>{p.ign}</strong>
                    <span className="rest-note">{note}</span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
      <div className="row-wrap" style={{ gap: 6 }}>
        {plan.fixtures.length > SHOWN && (
          <button type="button" className="btn btn-sm" onClick={() => setAll((v) => !v)}>
            {all ? 'Fewer matches' : 'More matches'}
          </button>
        )}
        {called && (
          <button type="button" className="btn btn-sm" onClick={resetAll}>
            Leave it to the coaches
          </button>
        )}
        {called && <span className="preview-sub">• your call</span>}
      </div>
    </div>
  );
};
