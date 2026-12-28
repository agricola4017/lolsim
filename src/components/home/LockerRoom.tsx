import React, { useState } from 'react';
import { Lead, starters, talksOf } from '../../engine/lockerRoom';
import { moodOf } from '../../engine/mood';
import { weather } from '../../engine/round2/extras';
import { PlayerAvatar } from '../PlayerAvatar';
import { HeroProps, teamOf } from './shared';

const MOOD_COLORS: Record<string, string> = {
  Happy: 'var(--accent-green)',
  Settled: 'var(--accent-blue)',
  Uneasy: 'var(--accent-amber)',
  Unhappy: 'var(--accent-red)',
};

/** Early in the season the row says that it can be tapped. */
const HINT_DAYS = 3;

/** Your five in a row. Tap one to hear what is on their mind, and tap again for the next thing. */
export const LockerRoom: React.FC<Pick<HeroProps, 'state' | 'onSelectPlayer' | 'onSelectGame' | 'onNavigate'>> = ({
  state,
  onSelectPlayer,
  onSelectGame,
  onNavigate,
}) => {
  const [open, setOpen] = useState<{ pid: number; at: number }>();
  const five = starters(state);
  const sky = weather(state);
  if (!sky) return null;
  const team = teamOf(state, state.userTid);
  const speaker = five.find((p) => p.pid === open?.pid);
  const talks = speaker ? talksOf(state, speaker) : [];
  const at = open ? open.at % Math.max(1, talks.length) : 0;
  const talk = talks[at];

  const follow = (lead: Lead) => {
    if (lead.to === 'player') onSelectPlayer(lead.pid);
    else if (lead.to === 'game') onSelectGame(lead.gid);
    else onNavigate(lead.view);
  };

  return (
    <div className="locker">
      <div className="preview-sub">
        <strong>Locker room</strong> · {sky.line}
        {!speaker && state.day <= HINT_DAYS && ' Tap a player to talk.'}
      </div>
      <div className="locker-five">
        {five.map((p) => {
          const word = moodOf(state, p)?.word ?? 'Settled';
          const on = p.pid === speaker?.pid;
          return (
            <button
              key={p.pid}
              type="button"
              data-hover-pid={p.pid}
              className={on ? 'on' : undefined}
              aria-pressed={on}
              aria-label={`Talk to ${p.ign}, ${word.toLowerCase()}`}
              onClick={() => setOpen({ pid: p.pid, at: on ? at + 1 : 0 })}
            >
              <span className="locker-face" style={{ borderColor: MOOD_COLORS[word] }}>
                <PlayerAvatar avatar={p.avatar} primaryColor={team.color} secondaryColor={team.secondaryColor} size={40} />
              </span>
              <span className="locker-name">{p.ign}</span>
            </button>
          );
        })}
      </div>
      {speaker && talk && (
        <div className="locker-talk" aria-live="polite">
          <p>“{talk.text}”</p>
          <div className="row-wrap">
            <button type="button" className="btn btn-sm" onClick={() => follow(talk.lead)}>
              {talk.lead.label}
            </button>
            {talks.length > 1 && (
              <button type="button" className="player-link" onClick={() => setOpen({ pid: speaker.pid, at: at + 1 })}>
                What else? {at + 1}/{talks.length}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
