import React from 'react';
import { finishingOrder, QUALIFIER_PLACES, qualifierPath, worldsBound } from '../engine/qualifier';
import { InternationalTeam, LeagueState } from '../types';
import { getRatingColor, ordinal } from '../utils/format';
import { RegionPill } from './RegionPill';
import { TeamLogo } from './TeamLogo';
import { avgStarterOvr, ERA_TEXT } from './WorldsRivals';

/** Before Worlds: how the league's clubs stand to get there, and who is waiting for them. */
export const WorldsPreview: React.FC<{
  state: LeagueState;
  rivals: InternationalTeam[];
  onSelectTeam: (tid: number) => void;
}> = ({ state, rivals, onSelectTeam }) => {
  const bound = worldsBound(state);
  const order = finishingOrder(state).slice(0, QUALIFIER_PLACES);
  // Until the final is played nobody has a place, and the table is only a guide
  const settled = bound.length > 0;
  return (
    <div className="card">
      <div className="card-title">{settled ? 'The way to Worlds' : 'The way to Worlds, if it ended today'}</div>
      <p className="preview-sub">
        The champion goes straight there. Places 2 to 8 play a qualifier for two more. Sixteen clubs meet there.
      </p>
      <div className="grid-3">
        {order.map((tid, i) => {
          const team = state.teams.find((t) => t.tid === tid)!;
          return (
            <div key={tid} className="worlds-course">
              <TeamLogo abbrev={team.abbrev} color={team.color} secondaryColor={team.secondaryColor} icon={team.icon} size={26} />
              <div>
                <button type="button" className="player-link" onClick={() => onSelectTeam(tid)}>
                  {team.name}
                </button>
                <div className="worlds-intro-sub">
                  {ordinal(i + 1)} · {bound.includes(tid) ? 'going to Worlds' : qualifierPath(i + 1)}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <div className="bracket-round-title" style={{ margin: '14px 0 6px' }}>
        Waiting at Worlds
      </div>
      <div className="table-wrap">
        <table className="z-table">
          <thead>
            <tr>
              <th className="sticky-col">Team</th>
              <th>Region</th>
              <th>Form</th>
              <th className="num">Team OVR</th>
              <th className="num">Worlds titles</th>
            </tr>
          </thead>
          <tbody>
            {[...rivals]
              .sort((a, b) => avgStarterOvr(b) - avgStarterOvr(a))
              .map((r) => {
                const ovr = avgStarterOvr(r);
                return (
                  <tr key={r.id}>
                    <td className="sticky-col">
                      <div className="row-wrap" style={{ gap: 6, flexWrap: 'nowrap' }}>
                        <TeamLogo abbrev={r.abbrev} color={r.color} secondaryColor={r.secondaryColor} icon={r.icon} size={19} />
                        <strong>{r.name}</strong>
                      </div>
                    </td>
                    <td>
                      <RegionPill region={r.region} />
                    </td>
                    <td>{r.era && ERA_TEXT[r.era.phase]}</td>
                    <td className="num">
                      <strong className={getRatingColor(ovr)}>{ovr}</strong>
                    </td>
                    <td className="num">{r.worldsTitles}</td>
                  </tr>
                );
              })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
