import React from 'react';
import { getStandings, getWorldsPlaces } from '../engine/league';
import { InternationalTeam, LeagueState } from '../types';
import { getRatingColor } from '../utils/format';
import { RegionPill } from './RegionPill';
import { TeamLogo } from './TeamLogo';
import { avgStarterOvr } from './WorldsRivals';

/** Before Worlds: the league teams on course to qualify, and the five teams waiting for them. */
export const WorldsPreview: React.FC<{
  state: LeagueState;
  rivals: InternationalTeam[];
  onSelectTeam: (tid: number) => void;
}> = ({ state, rivals, onSelectTeam }) => {
  const standings = getStandings(state);
  const places = getWorldsPlaces(state);
  const sure = [...places.finalists, places.third].filter((tid) => tid !== undefined);
  const out = new Set(
    state.playoffs
      .filter((s) => s.winnerTid !== undefined && (s.round === 0 || places.third !== undefined))
      .map((s) => (s.winnerTid === s.highSeedTid ? s.lowSeedTid : s.highSeedTid))
      .filter((tid) => !sure.includes(tid))
  );
  const inPlayoffs = standings.slice(0, 6).filter((t) => !out.has(t.tid) && !sure.includes(t.tid));
  const teams = [
    ...sure.flatMap((tid) => standings.find((t) => t.tid === tid) ?? []),
    ...inPlayoffs,
  ].slice(0, 3);

  return (
    <div className="card">
      <div className="card-title">On course for Worlds</div>
      <div className="grid-3">
        {teams.map((team) => (
          <div key={team.tid} className="worlds-course">
            <TeamLogo
              abbrev={team.abbrev}
              color={team.color}
              secondaryColor={team.secondaryColor}
              icon={team.icon}
              size={26}
            />
            <div>
              <button type="button" className="player-link" onClick={() => onSelectTeam(team.tid)}>
                {team.name}
              </button>
              <div className="worlds-intro-sub">
                {team.wins}–{team.losses} · {sure.includes(team.tid) ? 'Qualified' : 'Projected'}
              </div>
            </div>
          </div>
        ))}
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
              <th>Seed</th>
              <th className="num">Team OVR</th>
              <th className="num">Worlds titles</th>
            </tr>
          </thead>
          <tbody>
            {rivals.map((r) => {
              const ovr = avgStarterOvr(r);
              return (
                <tr key={r.id}>
                  <td className="sticky-col">
                    <div className="row-wrap" style={{ gap: 6, flexWrap: 'nowrap' }}>
                      <TeamLogo
                        abbrev={r.abbrev}
                        color={r.color}
                        secondaryColor={r.secondaryColor}
                        icon={r.icon}
                        size={19}
                      />
                      <strong>{r.name}</strong>
                    </div>
                  </td>
                  <td>
                    <RegionPill region={r.region} />
                  </td>
                  <td>{r.seedLabel}</td>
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
