import React from 'react';
import {
  alumni,
  alumnusLine,
  aroundLeague,
  clubStories,
  nextMeeting,
  record,
} from '../engine/aroundLeague';
import { clubKey, isFollowing, MAX_FOLLOWS, toggleFollow } from '../engine/following';
import { heatToTier, RIVALRY_TIER_LABELS, teamRivalryKey } from '../engine/rivalries';
import { abroadDay, worldRanking } from '../engine/worldLeagues';
import { LeagueState } from '../types';
import { Fold } from './Fold';
import { HeroProps, Logo, PlayerName, teamOf } from './home/shared';

/** The clubs you follow and the best stories elsewhere, with the players you let go folded below. */
export const AroundLeague: React.FC<Pick<HeroProps, 'state' | 'onSelectPlayer' | 'onSelectGame' | 'onNavigate'>> = ({
  state,
  onSelectPlayer,
  onSelectGame,
  onNavigate,
}) => {
  const rows = aroundLeague(state);
  const old = alumni(state);
  if (rows.length === 0) return null;
  return (
    <>
      <div className="card home-lines">
        <strong style={{ fontSize: 13 }}>Clubs to watch</strong>
        {rows.map(({ team, story, followed, last }) => (
          <React.Fragment key={team.tid}>
            <button type="button" className="home-row" onClick={() => onNavigate('roster', team.tid)}>
              <Logo team={team} size={28} />
              <span className="home-row-text">
                <strong>
                  {followed && '★ '}
                  {team.name}
                </strong>{' '}
                <span className="home-mark">{story.tag}</span>
                <span className="preview-sub" style={{ display: 'block' }}>
                  {story.text}
                </span>
              </span>
              <span aria-hidden="true">›</span>
            </button>
            {last && (
              <button type="button" className="home-row" style={{ paddingLeft: 38 }} onClick={() => onSelectGame(last.gid)}>
                <span className="home-row-text preview-sub">
                  <strong style={{ color: last.won ? 'var(--accent-green)' : 'var(--accent-red)' }}>{last.won ? 'W' : 'L'}</strong> {last.text}
                </span>
                <span aria-hidden="true">›</span>
              </button>
            )}
          </React.Fragment>
        ))}
      </div>
      {old.length > 0 && (
        <Fold title="Your old players" note={old.map((a) => a.player.ign).join(', ')}>
          <ul className="preview-list">
            {old.map((a) => (
              <li key={a.player.pid}>
                <PlayerName pid={a.player.pid} ign={a.player.ign} onSelect={onSelectPlayer} />
                <span className="preview-sub">
                  {a.player.role} · {a.team.abbrev}
                </span>
                <span className="preview-sub" style={{ flexBasis: '100%' }}>
                  {alumnusLine(state, a)}
                </span>
              </li>
            ))}
          </ul>
        </Fold>
      )}
    </>
  );
};

/** What makes this club worth watching, above its roster. */
export const ClubFile: React.FC<{
  state: LeagueState;
  tid: number;
  onSelectPlayer: (pid: number) => void;
  onChange: (make: (prev: LeagueState) => LeagueState) => void;
  onNavigate?: (view: string, teamId?: number) => void;
}> = ({ state, tid, onSelectPlayer, onChange, onNavigate }) => {
  const team = teamOf(state, tid);
  const stories = clubStories(state).get(tid)?.slice(0, 3) ?? [];
  if (!team) return null;
  const followed = isFollowing(state, clubKey(tid));
  const spectator = state.settings.spectatorMode;
  const vs = record(state, tid);
  const day = nextMeeting(state, tid);
  const old = alumni(state).filter((a) => a.team.tid === tid);
  const titles = team.history.filter((h) => h.playoffResult === 'Champion').length;
  const worldRank =
    abroadDay(state) > 0 ? worldRanking(state).find((r) => r.club.id === clubKey(tid))?.rank : undefined;
  const rivalry = !spectator ? state.rivalryTracker?.teamRivalries?.[teamRivalryKey(state.userTid, tid)] : undefined;
  const rivalryHot = rivalry && rivalry.heat >= 25 ? rivalry : undefined;
  const activeQuests = !spectator ? (state.quests ?? []).filter((q) => !q.completed && q.targetTid === tid) : [];
  const facts = [
    !spectator && (vs.won + vs.lost > 0 ? `You are ${vs.won}-${vs.lost} against them` : 'You have not played them yet'),
    !spectator && day !== undefined && `Next meeting: day ${day}`,
    titles > 0 && `${titles} ${titles === 1 ? 'title' : 'titles'}`,
  ].filter(Boolean);

  return (
    <div className="card" style={{ marginBottom: 12 }}>
      <div className="row-wrap" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <span className="row-wrap" style={{ alignItems: 'center', gap: 8 }}>
          <Logo team={team} size={28} />
          <strong>{team.name}</strong>
          {worldRank !== undefined &&
            (onNavigate ? (
              <button
                type="button"
                className="world-rank-pill"
                title="Open live World Ranking"
                onClick={() => onNavigate('world/ranking')}
              >
                W#{worldRank}
              </button>
            ) : (
              <span className="world-rank-pill">W#{worldRank}</span>
            ))}
        </span>
        <span className="row-wrap" style={{ gap: 6 }}>
          {onNavigate && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onNavigate('team_history', tid)}
            >
              Franchise History ›
            </button>
          )}
          <button
            type="button"
            className={followed ? 'btn btn-sm btn-primary' : 'btn btn-sm'}
            aria-pressed={followed}
            title={`Follow up to ${MAX_FOLLOWS} clubs to keep their results on Home`}
            onClick={() => onChange((prev) => toggleFollow(prev, clubKey(tid)))}
          >
            {followed ? '★ Following' : '☆ Follow'}
          </button>
        </span>
      </div>
      {facts.length > 0 && <p className="preview-sub">{facts.join(' · ')}</p>}
      {(rivalryHot || activeQuests.length > 0) && onNavigate && (
        <div className="xref-chips">
          {rivalryHot && (
            <button type="button" className="xref-chip hot" onClick={() => onNavigate('quests')}>
              {RIVALRY_TIER_LABELS[heatToTier(rivalryHot.heat)].label} · Heat {Math.round(rivalryHot.heat)} ›
            </button>
          )}
          {activeQuests.slice(0, 2).map((q) => (
            <button key={q.id} type="button" className="xref-chip quest" onClick={() => onNavigate('quests')}>
              Quest: {q.title} ›
            </button>
          ))}
        </div>
      )}
      <ul className="preview-list">
        {stories.map((s) => (
          <li key={s.tag}>
            <span className="home-mark">{s.tag}</span>
            <span style={{ flex: 1, minWidth: 0 }}>{s.text}</span>
          </li>
        ))}
      </ul>
      {old.length > 1 && (
        <p className="preview-sub">
          Also yours once:{' '}
          {old.slice(1).map((a) => (
            <React.Fragment key={a.player.pid}>
              <PlayerName pid={a.player.pid} ign={a.player.ign} onSelect={onSelectPlayer} />{' '}
            </React.Fragment>
          ))}
        </p>
      )}
    </div>
  );
};
