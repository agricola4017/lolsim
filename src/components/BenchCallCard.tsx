import React from 'react';
import { LOSS_TEXT, POCKET_MASTERY, seriesOptions, setBenchCall } from '../engine/benchLife';
import { LeagueState } from '../types';

/** Before the next game of your series: swap someone in, or spring a pocket pick. */
export const BenchCallCard: React.FC<{ state: LeagueState; onChange: (make: (prev: LeagueState) => LeagueState) => void }> = ({
  state,
  onChange,
}) => {
  const options = seriesOptions(state);
  if (!options || (!options.swap && options.pockets.length === 0 && !state.benchCall)) return null;
  const { swap, pockets, gameNumber, series } = options;
  const call = state.benchCall?.seriesId === series.id && state.benchCall.gameNumber === gameNumber ? state.benchCall : undefined;
  const calledIn = call && state.players.find((p) => p.pid === call.pid);
  const calledOut = call && state.players.find((p) => p.pid === call.forPid);

  return (
    <div className="card">
      <div className="card-title">Bench call for game {gameNumber}</div>
      {call && calledIn && calledOut ? (
        <>
          <p style={{ margin: '0 0 8px' }}>
            {calledIn.ign} plays for {calledOut.ign}
            {call.kind === 'pocket' && ` on ${state.champions.find((c) => c.id === call.champId)?.name}`}.
          </p>
          <button type="button" className="btn btn-sm" onClick={() => onChange((s) => setBenchCall(s, undefined))}>
            Call it off
          </button>
        </>
      ) : (
        <>
          {swap && (
            <div className="bench-option">
              <span>
                {LOSS_TEXT[swap.reason].why}. {swap.sub.ign} has better {LOSS_TEXT[swap.reason].strength} than {swap.starter.ign}.
              </span>
              <button type="button" className="btn btn-sm btn-primary" onClick={() => onChange((s) => setBenchCall(s, 'swap', swap.sub.pid))}>
                Swap in {swap.sub.ign}
              </button>
            </div>
          )}
          {pockets.map((pick) => (
            <div key={pick.sub.pid} className="bench-option">
              <span>
                Pocket pick: {pick.sub.ign} on {pick.champ} ({pick.mastery} mastery
                {pick.mastery >= POCKET_MASTERY ? ', an edge' : ''}), for {pick.starter.ign}.
              </span>
              <button type="button" className="btn btn-sm" onClick={() => onChange((s) => setBenchCall(s, 'pocket', pick.sub.pid))}>
                Spring it
              </button>
            </div>
          ))}
          {pockets.length > 0 && <p className="preview-sub">One pocket pick a series.</p>}
        </>
      )}
    </div>
  );
};
