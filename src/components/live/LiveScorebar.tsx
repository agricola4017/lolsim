import React from 'react';
import { MatchTeam } from '../../utils/matchLookup';
import { LiveGame } from '../../utils/liveGame';
import { TeamLogo } from '../TeamLogo';

const gold = (v: number) => `${(Math.abs(v) / 1000).toFixed(1)}k`;

const Club: React.FC<{ team?: MatchTeam; fallback: string; side: 'blue' | 'red'; mine: boolean; onOpen?: () => void }> = ({ team, fallback, side, mine, onOpen }) => (
  <button type="button" className={`lv-club ${side}${mine ? ' mine' : ''}`} onClick={onOpen} disabled={!onOpen} aria-label={team?.name ?? fallback}>
    {team && <TeamLogo abbrev={team.abbrev} color={team.color} secondaryColor={team.secondaryColor} icon={team.icon} size={28} />}
    <strong>{team?.abbrev ?? fallback}</strong>
  </button>
);

/**
 * Everything about where a match stands, pinned to the top of the screen while it's watched: score,
 * clock, gold, win chance and objectives, with the playback buttons under it.
 */
export const LiveScorebar: React.FC<{
  live: LiveGame;
  blue?: MatchTeam;
  red?: MatchTeam;
  userTid: number;
  clock: React.ReactNode;
  /** Blue's chance of winning, 0 to 100. */
  win?: number;
  openBlue?: () => void;
  openRed?: () => void;
  children: React.ReactNode;
}> = ({ live, blue, red, userTid, clock, win, openBlue, openRed, children }) => {
  const lead = live.goldDiff;
  const counts = (side: 'blue' | 'red') => {
    const t = live[side];
    return (
      <span className={`lv-objectives ${side}`}>
        <span title="Towers"><b>{t.towers}</b> towers</span>
        <span title="Dragons"><b>{t.dragons}</b> drakes</span>
        <span title="Barons"><b>{t.barons}</b> baron</span>
      </span>
    );
  };
  return (
    <div className="card lv-bar">
      <div className="lv-score">
        <Club team={blue} fallback="Blue" side="blue" mine={blue?.tid === userTid} onOpen={openBlue} />
        <span className="lv-kills blue">{live.blue.kills}</span>
        <span className="lv-clock">
          <strong>{clock}</strong>
          <span className={lead > 0 ? 'blue' : lead < 0 ? 'red' : undefined}>
            {lead === 0 ? 'Even' : `${(lead > 0 ? blue?.abbrev : red?.abbrev) ?? ''} +${gold(lead)}`}
          </span>
        </span>
        <span className="lv-kills red">{live.red.kills}</span>
        <Club team={red} fallback="Red" side="red" mine={red?.tid === userTid} onOpen={openRed} />
      </div>
      {win !== undefined && (
        <div className="lv-win" role="img" aria-label={`Win chance: ${blue?.abbrev ?? 'Blue'} ${win}%, ${red?.abbrev ?? 'Red'} ${100 - win}%`}>
          <b className="blue">{win}%</b>
          <span className="lv-win-track">
            <span style={{ width: `${win}%` }} />
          </span>
          <b className="red">{100 - win}%</b>
        </div>
      )}
      <div className="lv-counts">
        {counts('blue')}
        {counts('red')}
      </div>
      <div className="lv-controls">{children}</div>
    </div>
  );
};
