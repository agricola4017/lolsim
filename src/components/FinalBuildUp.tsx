import React from 'react';
import { currentBook, handOf, nextPlay } from '../engine/round2/playbook';
import { userSeries } from '../engine/elimination';
import { grudgeLine, pathTo, starOf, worldsHonours } from '../engine/worldsStory';
import { InternationalTeam, LeagueState } from '../types';

/** Before the Worlds final: both roads here, star against star, and what you have left to call. */
export const FinalBuildUp: React.FC<{ state: LeagueState; foe: InternationalTeam }> = ({ state, foe }) => {
  const worlds = state.worlds!;
  const me = worlds.participants.find((p) => p.tid === state.userTid)!;
  const series = userSeries(state);
  const spent = series && currentBook(state, series.id)?.spent;
  const calls = series ? handOf(state, series).filter((id) => !spent?.includes(id)).length : 0;
  const next = series && nextPlay(state, series);
  const side = (club: InternationalTeam) => {
    const star = starOf(club);
    const honours = star && worldsHonours(state, star.pid);
    return (
      <div key={club.id}>
        <strong>{club.abbrev}</strong>
        <span>{pathTo(worlds, club.id)}</span>
        {star && (
          <span>
            <strong>{star.ign}</strong> {star.role}, {star.ratings.ovr} OVR{honours && `, ${honours}`}
          </span>
        )}
      </div>
    );
  };
  const grudge = grudgeLine(state, foe.id);
  return (
    <section className="final-buildup" aria-label="The road to the final">
      <div className="final-buildup-sides">{[me, foe].map(side)}</div>
      {grudge && (
        <p>
          <strong>{grudge}</strong>
        </p>
      )}
      <p>
        {calls} {calls === 1 ? 'Playbook call' : 'Playbook calls'} left{next && `, ${next.name} next`}.
      </p>
    </section>
  );
};
