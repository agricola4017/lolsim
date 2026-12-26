import React from 'react';
import { clashEffects, clashGrudge } from '../engine/clash';
import { grudgeLine, starLine } from '../engine/worldsStory';
import { InternationalTeam, LeagueState, WorldsAward, WorldsAwards } from '../types';

/** Your history with a club at Worlds and at the Midseason Clash, and the player to watch, when there is any. */
export const FoeLines: React.FC<{ state: LeagueState; foe: InternationalTeam }> = ({ state, foe }) => {
  const grudge = [clashGrudge(state, foe.id), grudgeLine(state, foe.id)].filter(Boolean).join(' ');
  // Only visiting clubs were studying the user
  const carried = foe.tid === undefined ? clashEffects(state, foe.id) : [];
  const star = starLine(state, foe);
  return (
    <>
      {grudge && (
        <p>
          <strong>{grudge}</strong>
        </p>
      )}
      {star && <p className="preview-sub">{star}</p>}
      {carried.map((e) => (
        <p key={e.text} className="preview-sub">
          <strong className={e.points > 0 ? 'ovr-up' : 'ovr-down'}>{e.points > 0 ? `+${e.points}` : `−${-e.points}`}</strong> {e.text}
        </p>
      ))}
    </>
  );
};

/** The awards in a sentence or two. With a club, only the ones it won. */
export const WorldsAwardsLine: React.FC<{ awards: WorldsAwards; clubId?: string }> = ({ awards, clubId }) => {
  const shown = (a: WorldsAward | undefined) => a && (!clubId || a.clubId === clubId);
  const name = (a: WorldsAward) => (clubId ? a.ign : `${a.ign} (${a.abbrev})`);
  const five = awards.five.filter(shown);
  const parts = [
    shown(awards.mvp) && `Worlds MVP ${name(awards.mvp)}`,
    five.length > 0 && `All-Worlds ${five.map(name).join(', ')}`,
    shown(awards.breakout) && `Breakout ${name(awards.breakout!)}`,
  ].filter(Boolean);
  return parts.length > 0 ? <p className={clubId ? 'worlds-trophy-note' : 'preview-sub'}>{parts.join(' · ')}</p> : null;
};

/** Who stood out over the whole of Worlds. */
export const WorldsAwardsCard: React.FC<{ awards: WorldsAwards }> = ({ awards }) => {
  const row = (label: string, a: WorldsAward) => (
    <li key={label}>
      <span className="preview-sub" style={{ width: 92, flexShrink: 0 }}>
        {label}
      </span>
      <span>
        <strong>{a.ign}</strong> ({a.abbrev}) <span className="preview-sub">{a.line}</span>
      </span>
    </li>
  );
  return (
    <div className="card">
      <div className="card-title">Worlds awards</div>
      <ul className="preview-list">
        {row('Worlds MVP', awards.mvp)}
        {awards.breakout && row('Breakout', awards.breakout)}
        {awards.five.map((a) => row(`Best ${a.role}`, a))}
      </ul>
    </div>
  );
};
