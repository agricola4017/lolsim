import React from 'react';
import { currentRound } from '../engine/worldsFormat';
import { WorldsTournament } from '../types';
import { getRatingColor } from '../utils/format';
import { RegionPill } from './RegionPill';
import { useShowMore } from './ShowMore';
import { TeamLogo } from './TeamLogo';

/** Stops a score such as 3–1 from splitting over two lines. */
const keepScoresTogether = (text: string) => text.replace(/(\d)–(?=\d)/g, '$1\u2060–\u2060');

/** An introduction to each team at Worlds. Tournaments saved before these existed show nothing. */
export const WorldsTeamCards: React.FC<{
  worlds: WorldsTournament;
  userTid: number;
  onSelectTeam: (tid: number) => void;
}> = ({ worlds, userTid, onSelectTeam }) => {
  const mine = worlds.participants.find((p) => p.tid === userTid)?.id;
  const round = currentRound(worlds);
  const match = worlds.series.find((s) => s.round === round && mine && [s.blueId, s.redId].includes(mine));
  // Your club first, then the one you play next
  const order = (id: string) => (id === mine ? 0 : id === match?.blueId || id === match?.redId ? 1 : 2);
  const teams = worlds.participants.filter((p) => p.blurb).sort((a, b) => order(a.id) - order(b.id));
  const { shown, more } = useShowMore(teams, 3);
  if (teams.length === 0) return null;
  return (
    <div className="card">
      <div className="card-title">Meet the teams</div>
      <div className="worlds-intros">
        {shown.map((team) => {
          const blurb = team.blurb!;
          return (
            <article
              key={team.id}
              className={`worlds-intro${team.tid === userTid ? ' user' : ''}`}
              style={{ borderTopColor: team.color }}
            >
              <header>
                <TeamLogo
                  abbrev={team.abbrev}
                  color={team.color}
                  secondaryColor={team.secondaryColor}
                  icon={team.icon}
                  size={30}
                />
                <div>
                  {team.tid !== undefined ? (
                    <button
                      type="button"
                      className="player-link"
                      onClick={() => onSelectTeam(team.tid!)}
                    >
                      {team.name}
                    </button>
                  ) : (
                    <strong>{team.name}</strong>
                  )}
                  <div className="worlds-intro-sub">
                    <RegionPill region={team.region} />
                    {blurb.record} · {blurb.placing}
                  </div>
                </div>
              </header>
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
            </article>
          );
        })}
      </div>
      {more}
    </div>
  );
};
