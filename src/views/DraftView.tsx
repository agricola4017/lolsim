import React from 'react';
import { availableRookies, holdoutChance, isDraftOpen, rookieSalary, userPick } from '../engine/draft';
import { fitsCap } from '../engine/league';
import { LeagueState, ROLES } from '../types';
import { getRatingColor } from '../utils/format';
import { potMid, potText } from '../engine/scouting';
import { isUnseenProspect } from '../engine/origin';

interface Props {
  state: LeagueState;
  onDraft: (pid?: number) => void;
  onSelectPlayer: (pid: number) => void;
}

export const DraftView: React.FC<Props> = ({ state, onDraft, onSelectPlayer }) => {
  const draft = state.draft;
  if (!draft) {
    return (
      <div className="stack">
        <h1 className="page-title">Rookie Draft</h1>
        <div className="card">The draft is held each offseason, when free agency opens.</div>
      </div>
    );
  }

  const open = isDraftOpen(state) && state.phase === 'FREE_AGENCY';
  const myTurn = open ? userPick(state) : undefined;
  const capFull = !fitsCap(state, state.userTid, rookieSalary(state));
  const teamById = new Map(state.teams.map((t) => [t.tid, t]));
  const playerById = new Map(state.players.map((p) => [p.pid, p]));
  // Your own prospect goes on top, with no ratings, so the order gives nothing away
  const rookies = availableRookies(state).sort(
    (a, b) =>
      Number(isUnseenProspect(state, b)) - Number(isUnseenProspect(state, a)) ||
      potMid(state, b) - potMid(state, a) ||
      b.ratings.ovr - a.ratings.ovr
  );

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">Season {draft.season + 1} Rookie Draft</h1>
          <p className="page-subtitle">
            {myTurn
              ? `Your pick: number ${draft.next + 1}, round ${myTurn.round}.${capFull ? ' A rookie salary would break the hard cap, so pass or clear space.' : ''}`
              : open
                ? 'Waiting for the other teams.'
                : 'The draft is over. Undrafted rookies are free agents.'}
          </p>
        </div>
        {myTurn && (
          <div className="row-wrap">
            <button type="button" className="btn btn-primary" disabled={capFull} onClick={() => onDraft((rookies.find((p) => !isUnseenProspect(state, p)) ?? rookies[0])?.pid)}>
              Draft best available
            </button>
            <button type="button" className="btn" onClick={() => onDraft()}>
              Pass
            </button>
          </div>
        )}
      </div>

      {open && (
        <div className="table-wrap">
          <table className="z-table">
            <thead>
              <tr>
                <th className="sticky-col">Rookie</th>
                <th />
                <th>Role</th>
                <th className="num">Age</th>
                <th className="num">OVR</th>
                <th className="num">POT</th>
                <th className="num">Your starter</th>
                <th className="num">May refuse</th>
              </tr>
            </thead>
            <tbody>
              {rookies.map((p) => {
                const starter = state.players.find(
                  (o) => o.tid === state.userTid && o.rosterSlot === ROLES.indexOf(p.role)
                );
                return (
                  <tr key={p.pid}>
                    <td className="sticky-col">
                      <button type="button" className="player-link" data-pid={p.pid} onClick={() => onSelectPlayer(p.pid)}>
                        {p.ign}
                      </button>
                      {isUnseenProspect(state, p) && <span className="preview-sub"> you raised them</span>}
                    </td>
                    <td>
                      {myTurn && (
                        <button type="button" className="btn btn-sm btn-primary" disabled={capFull} onClick={() => onDraft(p.pid)}>
                          Draft
                        </button>
                      )}
                    </td>
                    <td>{p.role}</td>
                    <td className="num">{p.age}</td>
                    {isUnseenProspect(state, p) ? (
                      <>
                        <td className="num">?</td>
                        <td className="num">?</td>
                      </>
                    ) : (
                      <>
                        <td className={`num ${getRatingColor(p.ratings.ovr)}`}>{p.ratings.ovr}</td>
                        <td className={`num ${getRatingColor(Math.round(potMid(state, p)))}`}>{potText(state, p)}</td>
                      </>
                    )}
                    <td className="num">{starter ? starter.ratings.ovr : '—'}</td>
                    <td className="num">{Math.round(holdoutChance(state, state.userTid, p) * 100)}%</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="card">
        <div className="card-title">Picks</div>
        <ul className="preview-list">
          {draft.picks.map((pick, i) => {
            const team = teamById.get(pick.tid);
            const player = pick.pid === undefined ? undefined : playerById.get(pick.pid);
            return (
              <li key={i} style={pick.tid === state.userTid ? { fontWeight: 700 } : undefined}>
                <span className="preview-role">{i + 1}</span>
                <span style={{ width: 42 }}>{team?.abbrev}</span>
                {player ? (
                  <>
                    <button type="button" className="player-link" data-pid={player.pid} onClick={() => onSelectPlayer(player.pid)}>
                      {player.ign}
                    </button>
                    <span className="preview-sub">
                      {player.role} · {player.ratings.ovr} OVR{pick.heldOut ? ' · refused to sign' : ''}
                    </span>
                  </>
                ) : (
                  <span className="preview-sub">
                    {i < draft.next ? 'Passed' : i === draft.next && open ? 'On the clock' : ''}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
};
