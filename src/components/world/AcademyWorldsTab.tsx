import React from 'react';
import { ACADEMY_WORLDS_BONUS, OFF_ROLE_COST } from '../../engine/academyWorlds';
import { AcademyWorlds, LeagueState } from '../../types';
import { ordinal } from '../../utils/format';
import { TeamLogo } from '../TeamLogo';
import { Navigate } from './ClubRow';

const ROUNDS = ['Final', 'Third place', 'Semifinal'] as const;

const Rules: React.FC = () => (
  <p className="preview-sub">
    Played when the regular season ends. The kids of every academy are drafted into mixed sides of about the same
    strength. Champions get +{ACADEMY_WORLDS_BONUS[0]} OVR each, 2nd +{ACADEMY_WORLDS_BONUS[1]} and 3rd +
    {ACADEMY_WORLDS_BONUS[2]}, never past their POT. The last side gets nothing.
  </p>
);

export const AcademyWorldsTab: React.FC<{
  state: LeagueState;
  onNavigate: Navigate;
  onSelectPlayer?: (pid: number) => void;
}> = ({ state, onNavigate, onSelectPlayer }) => {
  const worlds = state.academyWorlds;
  if (!worlds) {
    return (
      <div className="card">
        <div className="card-title">Academy Worlds</div>
        <Rules />
        <p>The first one is drafted when this regular season ends.</p>
      </div>
    );
  }
  const mine = state.settings.spectatorMode ? undefined : state.userTid;
  const champions = worlds.sides[worlds.order[0]];
  const known = new Set(state.players.map((p) => p.pid));
  const record = (index: number) => {
    const played = worlds.matches.filter((m) => m.round === 'Group' && (m.a === index || m.b === index));
    const won = played.filter((m) => (m.a === index ? m.aWins > m.bWins : m.bWins > m.aWins)).length;
    return `${won}–${played.length - won}`;
  };
  const line = (m: AcademyWorlds['matches'][number]) => {
    const aWon = m.aWins > m.bWins;
    const [winner, loser] = aWon ? [m.a, m.b] : [m.b, m.a];
    return `${worlds.sides[winner].name} beat ${worlds.sides[loser].name} ${Math.max(m.aWins, m.bWins)}–${Math.min(m.aWins, m.bWins)}`;
  };

  return (
    <>
      <div className="card">
        <div className="card-title">
          Season {worlds.season}: {champions.name} are champions
        </div>
        <Rules />
        <ul className="preview-list">
          {ROUNDS.flatMap((round) =>
            worlds.matches
              .filter((m) => m.round === round)
              .map((m, i) => (
                <li key={`${round}-${i}`}>
                  <strong>{round}</strong>
                  <span className="preview-sub">{line(m)}</span>
                </li>
              ))
          )}
        </ul>
      </div>
      {worlds.order.map((index, place) => {
        const side = worlds.sides[index];
        return (
          <div className="card" key={side.name}>
            <div className="card-title">
              <span>
                {ordinal(place + 1)} · {side.name}
              </span>
              <span className="preview-sub">
                group {record(index)} · {side.strength} strength
              </span>
            </div>
            <ul className="preview-list">
              {side.picks.map((pick) => {
                const club = state.teams.find((t) => t.tid === pick.clubTid);
                return (
                  <li key={pick.pid}>
                    <span className="preview-sub">{pick.role}</span>
                    {onSelectPlayer && known.has(pick.pid) ? (
                      <button type="button" className="player-link" data-pid={pick.pid} onClick={() => onSelectPlayer(pick.pid)}>
                        {pick.ign}
                      </button>
                    ) : (
                      <strong>{pick.ign}</strong>
                    )}
                    {club && (
                      <button type="button" className="btn btn-sm" title={club.name} onClick={() => onNavigate('roster', club.tid)}>
                        <TeamLogo abbrev={club.abbrev} color={club.color} secondaryColor={club.secondaryColor} icon={club.icon} size={16} />{' '}
                        {club.abbrev}
                        {club.tid === mine ? ' (yours)' : ''}
                      </button>
                    )}
                    <span className="preview-sub">
                      pick {pick.pick}
                      {pick.offRole ? ` · out of position (−${OFF_ROLE_COST})` : ''}
                    </span>
                    <span style={{ marginLeft: 'auto' }}>
                      {pick.ovr} OVR
                      {pick.gain > 0 && <strong style={{ color: 'var(--accent-green)' }}> +{pick.gain}</strong>}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </>
  );
};
