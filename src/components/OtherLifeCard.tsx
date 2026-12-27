import React from 'react';
import { otherLife } from '../engine/otherWorld';
import { LeagueState, Player } from '../types';

/** A player's career in the user's world beside the one they had in the other. */
export const OtherLifeCard: React.FC<{ state: LeagueState; player: Player }> = ({ state, player }) => {
  const life = otherLife(state, player);
  if (!life) return null;
  const club = (tid: number) => state.teams.find((t) => t.tid === tid)?.name ?? (tid === -2 ? 'Retired' : 'No club');
  const side = (title: string, line: typeof life.here, awards: string[]) => (
    <div>
      <div className="kpi-label">{title}</div>
      <div className="kpi-val">{line.ovr} OVR</div>
      <div>{club(line.tid)}</div>
      <div className="preview-sub">{line.gp > 0 ? `${line.kda.toFixed(1)} KDA in ${line.gp} matches` : 'Didn’t play'}</div>
      <div className="preview-sub">
        {awards.length > 0
          ? [...new Set(awards)].map((a) => (awards.filter((x) => x === a).length > 1 ? `${awards.filter((x) => x === a).length}× ${a}` : a)).join(', ')
          : 'No awards since'}
      </div>
    </div>
  );
  return (
    <div className="card">
      <div className="card-title">
        <span>Their other life</span>
        <a
          className="player-link"
          href={`#/other-world?world=${encodeURIComponent(life.world.id)}&season=${life.season}`}
        >
          Visit that world
        </a>
      </div>
      <p className="preview-sub" style={{ marginTop: 0 }}>
        After season {life.season}. In the other world, {life.world.kind === 'draft' ? life.world.label.replace('You', 'you') : life.world.label}.
      </p>
      <div className="mirror-sides">
        {side('Your world', life.here, life.hereAwards)}
        {side('Other world', life.there, life.thereAwards)}
      </div>
    </div>
  );
};
