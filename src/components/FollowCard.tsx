import React from 'react';
import { nextBeat } from '../engine/story/spot';
import { LeagueState } from '../types';
import { PlayerWheel } from './StatWheel';
import { StoryTag } from './StoryTag';
import { Nick } from './story/Nick';
import { useShowMore } from './ShowMore';

/** The next beat for every player you follow. */
export const FollowCard: React.FC<{ state: LeagueState; onSelectPlayer: (pid: number) => void }> = ({ state, onSelectPlayer }) => {
  const followed = state.players.filter((p) => p.watch && p.tid !== -2);
  const { shown, more } = useShowMore(followed, 5);
  if (followed.length === 0) return null;
  return (
    <div className="card">
      <div className="card-title">Following</div>
      {shown.map((p) => (
        <div key={p.pid} className="follow-row">
          <PlayerWheel player={p} size={32} />
          <div className="follow-text">
            <div className="row-wrap" style={{ gap: 6 }}>
              <button type="button" className="player-link" data-pid={p.pid} onClick={() => onSelectPlayer(p.pid)}>
                {p.ign}
              </button>
              <Nick player={p} />
              <StoryTag pid={p.pid} />
            </div>
            <span className="preview-sub">{nextBeat(state, p).text}</span>
          </div>
        </div>
      ))}
      {more}
    </div>
  );
};
