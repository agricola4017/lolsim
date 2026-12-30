import React, { useState } from 'react';
import { GameRecord, PlayByPlayEvent } from '../../types';
import { MatchTeam } from '../../utils/matchLookup';
import { TeamLogo } from '../TeamLogo';
import { momentOf, swingOf } from './moments';

const RECENT = 4;

/**
 * The play that just happened, large enough to follow at a glance, with the ones before it under it,
 * newest first.
 */
export const LiveCall: React.FC<{
  game: GameRecord;
  /** The last event shown so far. */
  idx: number;
  blue?: MatchTeam;
  red?: MatchTeam;
}> = ({ game, idx, blue, red }) => {
  const [all, setAll] = useState(false);
  const event = game.playByPlay[idx];
  if (!event) return null;
  const sideOf = (e: PlayByPlayEvent) => (e.tid === game.blue.tid ? 'blue' : e.tid === game.red.tid ? 'red' : 'none');
  const teamFor = (e: PlayByPlayEvent) => (sideOf(e) === 'blue' ? blue : sideOf(e) === 'red' ? red : undefined);
  const fighter = (i: number) => (i < 5 ? game.blue.players[i] : game.red.players[i - 5]);
  const team = teamFor(event);
  const moment = momentOf(event);
  const swing = swingOf(game, idx);
  const towards = swing > 0 ? blue?.abbrev : red?.abbrev;
  const earlier = game.playByPlay.slice(0, idx).map((e, i) => ({ e, i })).filter((x) => x.e.type !== 'draft').reverse();

  return (
    <div className="card lv-call-card">
      <div key={idx} className={`lv-call ${sideOf(event)}${moment.big ? ' big' : ''}`} aria-live="polite">
        <div className="lv-call-head">
          {team && <TeamLogo abbrev={team.abbrev} color={team.color} secondaryColor={team.secondaryColor} icon={team.icon} size={moment.big ? 26 : 20} />}
          <strong className="lv-call-label">{moment.label}</strong>
          {team && <span className="lv-call-team">{team.abbrev}</span>}
          <span className="lv-call-minute">{event.minute}m</span>
        </div>
        <p className="lv-call-text">{event.type === 'draft' ? 'Champions are locked in. Here we go.' : event.text}</p>
        {event.kills && event.kills.length > 0 && (
          <div className="lv-kill-list">
            {event.kills.map(([killer, victim], k) => (
              <span key={k} className="lv-kill">
                <b className={killer < 5 ? 'blue' : 'red'} data-hover-pid={fighter(killer)?.pid}>{fighter(killer)?.ign}</b>
                <span aria-label="killed">⚔</span>
                <s className={victim < 5 ? 'blue' : 'red'} data-hover-pid={fighter(victim)?.pid}>{fighter(victim)?.ign}</s>
              </span>
            ))}
          </div>
        )}
        {Math.abs(swing) >= 5 && event.type !== 'nexus' && (
          <span className={`lv-swing ${swing > 0 ? 'blue' : 'red'}`}>
            {towards} win chance +{Math.abs(swing)}
          </span>
        )}
      </div>
      {earlier.length > 0 && (
        <ol className="lv-feed">
          {(all ? earlier : earlier.slice(0, RECENT)).map(({ e, i }) => (
            <li key={i} className={`${sideOf(e)}${momentOf(e).big ? ' big' : ''}`}>
              <span className="lv-feed-minute">{e.minute}m</span>
              <span className="lv-feed-text">
                <b>{momentOf(e).label}</b> {e.text}
              </span>
              {e.score && <span className="lv-feed-score">{e.score[0]}–{e.score[1]}</span>}
            </li>
          ))}
        </ol>
      )}
      {earlier.length > RECENT && (
        <button type="button" className="player-link lv-more" onClick={() => setAll(!all)}>
          {all ? 'Show less' : `All ${earlier.length} earlier plays`}
        </button>
      )}
    </div>
  );
};
