import React, { useContext, useState } from 'react';
import { createPortal } from 'react-dom';
import { storyTags } from '../engine/story/spot';
import { useOverlayBack } from '../utils/overlayBack';
import { LeagueContext } from './StatWheel';

/** A player's or team's biggest story as a word beside their name. Tap it for the story so far. */
export const StoryTag: React.FC<{ tid?: number; pid?: number }> = ({ tid, pid }) => {
  const state = useContext(LeagueContext);
  const [open, setOpen] = useState(false);
  useOverlayBack(open, () => setOpen(false));
  if (!state) return null;
  const tags = storyTags(state);
  const tag = pid !== undefined ? tags.player.get(pid) : tags.team.get(tid ?? -1);
  if (!tag) return null;
  const show = (on: boolean) => (e: React.MouseEvent) => {
    // These sit inside rows and summaries that do something of their own when clicked
    e.stopPropagation();
    e.preventDefault();
    setOpen(on);
  };
  return (
    <>
      <button type="button" className={`story-tag ${tag.tone}`} title={tag.headline} onClick={show(true)}>
        {tag.label}
      </button>
      {open &&
        createPortal(
          <div className="lolsim-modal-backdrop peek-backdrop" onClick={show(false)}>
            <div className="lolsim-modal-card peek-card story-peek" style={{ maxWidth: 420, animation: 'none' }} onClick={(e) => e.stopPropagation()}>
              <strong>{tag.headline}</strong>
              <p>{tag.line}</p>
              <button type="button" className="btn btn-sm" onClick={show(false)}>
                Close
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
