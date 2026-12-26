import React from 'react';
import { finishingOrder, QUALIFIER_PLACES, qualifierPath, worldsBound } from '../engine/qualifier';
import { LeagueState } from '../types';
import { getRatingColor, ordinal } from '../utils/format';
import { TeamLogo } from './TeamLogo';
import { abroadQualified, HOME_LEAGUE, HOME_PLACES, leagueOfClub, placesFor, worldTable } from '../engine/worldLeagues';
import { avgStarterOvr, ERA_TEXT } from './ClubForm';

/** Before Worlds: how the league's clubs stand to get there, and who is waiting for them. */
export const WorldsPreview: React.FC<{
  state: LeagueState;
  onSelectTeam: (tid: number) => void;
  onNavigate: (view: string) => void;
}> = ({ state, onSelectTeam, onNavigate }) => {
  const playing = state.abroad?.season === state.season;
  const waiting = playing ? abroadQualified(state).map((id) => state.internationalRivals!.find((r) => r.id === id)!) : [];
  const extra = placesFor(state, HOME_LEAGUE) > HOME_PLACES;
  // The other leagues finish with the regular season
  const decided = state.phase !== 'REGULAR_SEASON';
  const bound = worldsBound(state);
  const order = finishingOrder(state).slice(0, QUALIFIER_PLACES);
  // Until the final is played nobody has a place, and the table is only a guide
  const settled = bound.length > 0;
  return (
    <div className="card">
      <div className="card-title">{settled ? 'The way to Worlds' : 'The way to Worlds, if it ended today'}</div>
      <p className="preview-sub">
        The champion goes straight there. Places 2 to 8 play a qualifier for {extra ? 'three' : 'two'} more. Sixteen clubs meet there.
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
                  {ordinal(i + 1)} · {bound.includes(tid) ? 'going to Worlds' : qualifierPath(i + 1, extra)}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <div className="bracket-round-title" style={{ margin: '14px 0 6px' }}>
        {decided ? 'Waiting at Worlds' : 'Holding a Worlds place abroad'}
      </div>
      {!playing && <p className="preview-sub">The other leagues start with yours.</p>}
      <div className="table-wrap">
        <table className="z-table">
          <thead>
            <tr>
              <th className="sticky-col">Team</th>
              <th>League</th>
              <th>Record</th>
              <th>Form</th>
              <th className="num">OVR</th>
              <th className="num">Titles</th>
            </tr>
          </thead>
          <tbody>
            {waiting
              .sort((a, b) => avgStarterOvr(b) - avgStarterOvr(a))
              .map((r) => {
                const ovr = avgStarterOvr(r);
                const league = leagueOfClub(r.id);
                const row = worldTable(state, league).find((x) => x.id === r.id)!;
                return (
                  <tr key={r.id}>
                    <td className="sticky-col">
                      <div className="row-wrap" style={{ gap: 6, flexWrap: 'nowrap' }}>
                        <TeamLogo abbrev={r.abbrev} color={r.color} secondaryColor={r.secondaryColor} icon={r.icon} size={19} />
                        <button type="button" className="player-link" onClick={() => onNavigate(`world/${r.id}`)}>
                          {r.name}
                        </button>
                      </div>
                    </td>
                    <td>{league}</td>
                    <td>
                      {row.wins}–{row.losses}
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
