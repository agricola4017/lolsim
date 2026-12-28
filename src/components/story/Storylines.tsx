import React, { useMemo, useState } from 'react';
import { seasonStories } from '../../engine/story/seasonStory';
import { LeagueState, Storyline } from '../../types';

interface Props {
  state: LeagueState;
  onSelectPlayer: (pid: number) => void;
  onSelectTeam: (tid: number) => void;
  onSelectGame: (gid: number) => void;
}

type Open = Omit<Props, 'state'>;

const opener = (s: Pick<Storyline, 'gid' | 'pids' | 'tids'>, on: Open) =>
  s.gid !== undefined
    ? () => on.onSelectGame(s.gid!)
    : s.pids?.length
      ? () => on.onSelectPlayer(s.pids![0])
      : s.tids?.length
        ? () => on.onSelectTeam(s.tids![0])
        : undefined;

export const StoryRow: React.FC<{ story: Omit<Storyline, 'id'>; mine: boolean; on: Open }> = ({ story, mine, on }) => {
  const open = opener(story, on);
  const body = (
    <>
      <strong>{story.headline}</strong>
      <span className="preview-sub">{story.line}</span>
    </>
  );
  const className = `story-row${mine ? ' mine' : ''}`;
  return open ? (
    <button type="button" className={className} onClick={open}>
      {body}
    </button>
  ) : (
    <div className={className}>{body}</div>
  );
};

const isMine = (state: LeagueState, s: Pick<Storyline, 'tids'>) =>
  !state.settings.spectatorMode && Boolean(s.tids?.includes(state.userTid));

/** The biggest stories right now, a few at a time. */
export const StorylinesCard: React.FC<Props & { onAll: () => void }> = ({ state, onAll, ...on }) => {
  const [more, setMore] = useState(false);
  const stories = useMemo(() => seasonStories(state, 9), [state]);
  if (stories.length === 0) return null;
  return (
    <div className="card">
      <div className="card-title">
        <span>Storylines</span>
        <button type="button" className="player-link" style={{ fontSize: 12 }} onClick={onAll}>
          All ›
        </button>
      </div>
      <div className="story-list">
        {stories.slice(0, more ? 9 : 3).map((s) => (
          <StoryRow key={s.id} story={s} mine={isMine(state, s)} on={on} />
        ))}
      </div>
      {stories.length > 3 && (
        <button type="button" className="player-link" style={{ fontSize: 12, marginTop: 8 }} onClick={() => setMore(!more)}>
          {more ? 'Show less' : `${stories.length - 3} more`}
        </button>
      )}
    </div>
  );
};
