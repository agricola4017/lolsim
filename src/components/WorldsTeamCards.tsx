import React from 'react';
import { clashGrudge } from '../engine/clash';
import { currentRound } from '../engine/worldsFormat';
import { grudgeLine, starLine, yearLines } from '../engine/worldsStory';
import { InternationalTeam, LeagueState, WorldsTournament } from '../types';
import { getRatingColor } from '../utils/format';
import { avgStarterOvr, OvrChange } from './ClubForm';
import { TeamLogo } from './TeamLogo';

/** Stops a score such as 3–1 from splitting over two lines. */
const keepScoresTogether = (text: string) => text.replace(/(\d)–(?=\d)/g, '$1\u2060–\u2060');

const LEAGUES: Record<string, string> = {
  PRL: 'Your league',
  LCK: 'LCK, Korea',
  LPL: 'LPL, China',
  LEC: 'LEC, Europe',
  PCS: 'PCS, Pacific',
};

/** "LCK #2" is in the LCK. The wildcard and a friend's visiting club have no league of their own here. */
const leagueOf = (club: InternationalTeam) => {
  const league = club.tid !== undefined ? 'PRL' : club.seedLabel.split(' ')[0];
  return LEAGUES[league] ?? (league === 'Guest' ? 'Guest' : 'Wildcard');
};

/** An introduction to each team at Worlds, league by league. Tournaments saved before these existed show nothing. */
export const WorldsTeamCards: React.FC<{
  state: LeagueState;
  worlds: WorldsTournament;
  userTid: number;
  onSelectTeam: (tid: number) => void;
  onNavigate?: (view: string) => void;
}> = ({ state, worlds, userTid, onSelectTeam, onNavigate }) => {
  const mine = worlds.participants.find((p) => p.tid === userTid)?.id;
  const round = currentRound(worlds);
  const match = worlds.series.find((s) => s.round === round && !s.winnerId && mine && [s.blueId, s.redId].includes(mine));
  const next = match && (match.blueId === mine ? match.redId : match.blueId);
  if (!worlds.participants.some((p) => p.blurb)) return null;
  // Old Worlds have moved on: only this season's clubs still have a history to read out
  const current = worlds.season === state.season;
  const leagues = [...new Set([...Object.values(LEAGUES), ...worlds.participants.map(leagueOf)])]
    .map((name) => ({
      name,
      clubs: worlds.participants.filter((p) => leagueOf(p) === name).sort((a, b) => avgStarterOvr(b) - avgStarterOvr(a)),
    }))
    .filter((l) => l.clubs.length > 0);

  return (
    <div className="card">
      <div className="card-title">Meet the teams</div>
      <div className="worlds-leagues">
      {leagues.map(({ name, clubs }) => (
        <section key={name} className="worlds-league" aria-label={name}>
          <h3 className="bracket-round-title">{name}</h3>
          {clubs.map((team) => {
            const { blurb } = team;
            const ovr = avgStarterOvr(team);
            const notes = current
              ? [team.id === mine ? undefined : clashGrudge(state, team.id), team.id === mine ? undefined : grudgeLine(state, team.id, 'past'), starLine(state, team), ...yearLines(team)].filter(Boolean)
              : [];
            return (
              <details
                key={`${team.id}-${team.id === next}`}
                className={`worlds-intro${team.id === mine ? ' user' : ''}`}
                style={{ borderLeftColor: team.color }}
                open={team.id === next}
              >
                <summary>
                  <TeamLogo abbrev={team.abbrev} color={team.color} secondaryColor={team.secondaryColor} icon={team.icon} size={26} />
                  <span className="worlds-intro-name">
                    <strong>{team.name}</strong>
                    <span className="worlds-intro-sub">
                      {worlds.topSeed === team.id && 'Top seed · '}
                      {team.id === next ? 'Your next opponent' : blurb && `${blurb.record} · ${blurb.placing}`}
                    </span>
                  </span>
                  <span className="worlds-intro-ovr">
                    <strong className={getRatingColor(ovr)}>{ovr}</strong> <OvrChange club={team} />
                  </span>
                </summary>
                {notes.map((line) => (
                  <p key={line}>{line}</p>
                ))}
                {blurb && (
                  <>
                    <p>{keepScoresTogether(blurb.journey)}</p>
                    <p>{blurb.playstyle}</p>
                    <ul>
                      {blurb.stars.map((star) => (
                        <li key={star.pid}>
                          <span className={getRatingColor(star.ovr)}>{star.ovr}</span>
                          <strong>{star.ign}</strong>
                          <span className="worlds-intro-line">
                            {star.role} · {star.line}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                {team.tid !== undefined ? (
                  <button type="button" className="btn btn-sm" onClick={() => onSelectTeam(team.tid!)}>
                    See the club
                  </button>
                ) : (
                  onNavigate &&
                  team.id.startsWith('intl-') &&
                  state.internationalRivals?.some((r) => r.id === team.id) && (
                    <button type="button" className="btn btn-sm" onClick={() => onNavigate(`world/${team.id}`)}>
                      See the club
                    </button>
                  )
                )}
              </details>
            );
          })}
        </section>
      ))}
      </div>
    </div>
  );
};
