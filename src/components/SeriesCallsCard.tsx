import React, { useState } from 'react';
import { ANALYSTS } from '../engine/analysts';
import { LeagueState, SeriesCall } from '../types';

const score = (bestOf: number, lost: number) => `${Math.ceil(bestOf / 2)}–${lost}`;

/** How the five split, e.g. "3 say T1, 2 say GEN". */
function split(call: SeriesCall): string {
  const votes = call.sides
    .map((side, i) => ({ abbrev: side.abbrev, n: call.picks.filter((p) => p.side === i).length }))
    .sort((a, b) => b.n - a.n);
  const say = (v: (typeof votes)[number]) => `${v.n} ${v.n === 1 ? 'says' : 'say'} ${v.abbrev}`;
  return votes[1].n === 0 ? `All five say ${votes[0].abbrev}` : `${say(votes[0])}, ${say(votes[1])}`;
}

const SeriesCallRow: React.FC<{ call: SeriesCall }> = ({ call }) => {
  const [open, setOpen] = useState(false);
  const result = call.result;
  return (
    <div className="analyst-odds">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {call.roundName}: {call.sides[0].abbrev} vs {call.sides[1].abbrev} · {split(call)}
        {result && ` · ${call.sides[result.side].abbrev} won ${score(call.bestOf, result.lost)}`}
      </button>
      {open && (
        <ul>
          {ANALYSTS.map((analyst, i) => {
            const pick = call.picks[i];
            return (
              <li key={analyst.id}>
                <strong>
                  {analyst.name} · {call.sides[pick.side].abbrev} {score(call.bestOf, pick.lost)}
                  {result && (pick.side !== result.side ? ' ✗' : pick.lost === result.lost ? ' ✓ exact' : ' ✓')}
                </strong>
                <span>{pick.why}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

/** The analysts' winner and score for each series: open ones first, the user's club at the top. */
export const SeriesCallsCard: React.FC<{ state: LeagueState }> = ({ state }) => {
  const [all, setAll] = useState(false);
  const stage = state.worlds?.season === state.season ? 'worlds' : undefined;
  const calls = (state.seriesCalls ?? []).filter(
    (c) => c.season === state.season && (stage ? c.stage === stage : true)
  );
  if (calls.length === 0) return null;

  const userKeys: (number | string)[] = [state.userTid, `reg-${state.userTid}`];
  const mine = (c: SeriesCall) => (c.sides.some((s) => userKeys.includes(s.key)) ? 1 : 0);
  const open = calls.filter((c) => !c.result).sort((a, b) => mine(b) - mine(a));
  const done = calls.filter((c) => c.result).reverse();
  const shown = all ? [...open, ...done] : open.length > 0 ? open : done.slice(0, 1);
  const hidden = calls.length - shown.length;

  return (
    <div className="card">
      <div className="card-title">Analyst series picks</div>
      {shown.map((call) => (
        <SeriesCallRow key={call.id} call={call} />
      ))}
      {(hidden > 0 || all) && (
        <button type="button" className="btn btn-sm" onClick={() => setAll((v) => !v)}>
          {all ? 'Show less' : `Show ${hidden} more`}
        </button>
      )}
    </div>
  );
};
