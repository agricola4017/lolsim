import React from 'react';
import { Trophy } from 'lucide-react';
import { grudgeLine, starLine, yearLines } from '../engine/worldsStory';
import { InternationalTeam, LeagueState, RivalPhase, Role, ROLES } from '../types';
import { getRatingColor } from '../utils/format';
import { RegionPill } from './RegionPill';

const ROLE_BG: Record<Role, string> = {
  TOP: '#d97706',
  JGL: '#059669',
  MID: '#2563eb',
  ADC: '#dc2626',
  SUP: '#7c3aed',
};

/** Where a club is in its rise and fall. */
export const ERA_TEXT: Record<RivalPhase, string> = {
  rise: 'On the rise',
  peak: 'At its peak',
  fade: 'Fading',
  rebuild: 'Rebuilding',
};

export function avgStarterOvr(team: InternationalTeam): number {
  if (team.starters.length === 0) return 0;
  const total = team.starters.reduce((acc, p) => acc + p.ratings.ovr, 0);
  return Math.round(total / team.starters.length);
}

/** How far a club's rating has moved since last year, when that is worth a look. */
export const OvrChange: React.FC<{ club: InternationalTeam }> = ({ club }) => {
  const change = club.year ? avgStarterOvr(club) - Math.round(club.year.was) : 0;
  if (change === 0) return null;
  return (
    <span className={change > 0 ? 'ovr-up' : 'ovr-down'} title="Since last year">
      {change > 0 ? `+${change}` : `−${-change}`}
    </span>
  );
};

/** The clubs of other leagues, with rosters and Worlds titles. */
export const WorldsRivals: React.FC<{ state: LeagueState; rivals: InternationalTeam[] }> = ({ state, rivals }) => (
  <div className="stack">
    <div className="card">
      <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
        <div>
          <div style={{ fontWeight: 800, fontSize: 15 }}>
            The clubs of other leagues
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
            These twelve are at every Worlds. Every winter the ones on the way up buy from the ones on the way down. A wildcard from another region joins them.
          </div>
        </div>
        <span className="badge" style={{ background: 'var(--bg-surface-alt)', border: '1px solid var(--border)' }}>
          {rivals.length} clubs
        </span>
      </div>
    </div>

    <div className="grid-2">
      {rivals.map((team) => {
        const teamOvr = avgStarterOvr(team);
        const lines = [starLine(state, team), state.settings.spectatorMode ? undefined : grudgeLine(state, team.id, 'past'), ...yearLines(team)].filter(Boolean);
        return (
          <div
            key={team.id}
            className="card"
            style={{
              borderTop: `3px solid ${team.color}`,
              padding: 14,
            }}
          >
            <div
              className="row-wrap"
              style={{ justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 }}
            >
              <div>
                <div className="row-wrap" style={{ gap: 6 }}>
                  <RegionPill region={team.region} />
                  <span
                    className="badge"
                    style={{
                      background: 'var(--bg-surface-alt)',
                      border: '1px solid var(--border)',
                      color: 'var(--text-main)',
                    }}
                  >
                    {team.seedLabel}
                  </span>
                  {team.era && (
                    <span className="badge" style={{ background: 'var(--bg-surface-alt)', border: '1px solid var(--border)' }}>
                      {ERA_TEXT[team.era.phase]}
                    </span>
                  )}
                  <span className="badge" style={{ background: 'var(--bg-surface-alt)', border: '1px solid var(--border)' }}>
                    OVR <strong style={{ marginLeft: 4 }} className={getRatingColor(teamOvr)}>{teamOvr}</strong>&nbsp;<OvrChange club={team} />
                  </span>
                </div>
                <div className="row-wrap" style={{ gap: 7, marginTop: 6 }}>
                  <span className="team-dot" style={{ background: team.color, width: 11, height: 11 }} />
                  <span style={{ fontSize: 17, fontWeight: 800 }}>{team.name}</span>
                  <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 700 }}>
                    ({team.abbrev})
                  </span>
                </div>
              </div>

              <div
                className="badge"
                style={{
                  background: team.worldsTitles > 0 ? 'var(--row-warning)' : 'var(--bg-surface-alt)',
                  color: team.worldsTitles > 0 ? 'var(--accent-amber)' : 'var(--text-muted)',
                  border: `1px solid ${team.worldsTitles > 0 ? 'var(--accent-amber)' : 'var(--border)'}`,
                  padding: '4px 9px',
                  fontSize: 12,
                  gap: 5,
                }}
              >
                <Trophy size={13} />
                {team.worldsTitles} {team.worldsTitles === 1 ? 'Worlds Title' : 'Worlds Titles'}
              </div>
            </div>

            {lines.length > 0 && <p style={{ margin: '0 0 10px', fontSize: 13 }}>{lines.join(' ')}</p>}

            <div className="table-wrap">
              <table className="z-table">
                <thead>
                  <tr>
                    <th>Role</th>
                    <th className="sticky-col">IGN</th>
                    <th className="num">Age</th>
                    <th className="num">OVR</th>
                    <th className="num">POT</th>
                  </tr>
                </thead>
                <tbody>
                  {team.starters.map((p, idx) => {
                    const slotRole = ROLES[idx] ?? p.role;
                    return (
                      <tr key={p.pid}>
                        <td>
                          <span
                            className="badge role-badge"
                            style={{ background: ROLE_BG[slotRole] }}
                          >
                            {slotRole}
                          </span>
                        </td>
                        <td className="sticky-col" style={{ fontWeight: 700 }}>
                          {p.ign}
                          {team.star?.pid === p.pid && <span title="The club’s star"> ★</span>}
                        </td>
                        <td className="num">{p.age}</td>
                        <td className="num">
                          <span className={getRatingColor(p.ratings.ovr)} style={{ fontWeight: 800 }}>
                            {p.ratings.ovr}
                          </span>
                        </td>
                        <td className="num">
                          <span className={getRatingColor(p.ratings.pot)} style={{ fontWeight: 700 }}>
                            {p.ratings.pot}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
    </div>
  </div>
);
