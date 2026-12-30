import React, { useMemo } from 'react';
import { matchdayWrap } from '../engine/matchdayWrap';
import { LeagueState } from '../types';
import { ordinal } from '../utils/format';
import { TeamLogo } from './TeamLogo';

interface Props {
  state: LeagueState;
  onSelectGame: (gid: number) => void;
  onSelectTeam?: (tid: number) => void;
  onSelectPlayer: (pid: number) => void;
  onNavigate?: (target: string) => void;
}

/** The last match day around the league, small enough to take in at a glance. */
export const MatchdayWrap: React.FC<Props> = ({ state, onSelectGame, onSelectTeam, onSelectPlayer, onNavigate }) => {
  const wrap = useMemo(() => matchdayWrap(state), [state]);
  if (!wrap) return null;
  const team = (tid: number) => state.teams.find((t) => t.tid === tid)!;
  const mineTid = state.settings.spectatorMode ? undefined : state.userTid;
  const crest = (tid: number, size = 15) => {
    const t = team(tid);
    return <TeamLogo abbrev={t.abbrev} color={t.color} secondaryColor={t.secondaryColor} icon={t.icon} size={size} />;
  };
  const club = (tid: number, extra?: string) => (
    <button type="button" className={`md-club${tid === mineTid ? ' mine' : ''}`} onClick={() => onSelectTeam?.(tid)} disabled={!onSelectTeam}>
      {crest(tid)}
      <b>{team(tid).abbrev}</b>
      {extra && <span>{extra}</span>}
    </button>
  );
  const moves = wrap.moves.slice(0, 6);

  return (
    <div className="card md-wrap" aria-label="Match day round-up">
      <div className="md-head">
        <strong>Day {wrap.day} around the league</strong>
        {onNavigate && (
          <button type="button" className="player-link" onClick={() => onNavigate('standings')}>
            Table
          </button>
        )}
      </div>

      <div className="md-results">
        {wrap.games.map((g) => {
          const side = (tid: number, kills: number) => (
            <span className={`md-side${g.winnerTid === tid ? ' won' : ''}`}>
              {crest(tid)}
              <span>{team(tid).abbrev}</span>
              <span className="md-place">{ordinal(wrap.places.get(tid)!)}</span>
              <b>{kills}</b>
            </span>
          );
          return (
            <button key={g.gid} type="button" className={`md-game${g.mine ? ' mine' : ''}`} onClick={() => onSelectGame(g.gid)}>
              {side(g.blueTid, g.blueKills)}
              {side(g.redTid, g.redKills)}
              {g.tag && (
                <span className={`md-tag${g.tag === 'Upset' ? ' upset' : ''}`}>
                  {g.tag === 'Upset' ? `Upset · ${g.winnerOdds !== undefined ? `${Math.round(g.winnerOdds)}% shot` : ''}` : g.tag}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {wrap.you && (
        <p className="md-line">
          <span className="md-label">You</span>
          <span>
            <b>{ordinal(wrap.you.place)}</b>, {wrap.you.line}
          </span>
        </p>
      )}
      {moves.length > 0 && (
        <div className="md-line">
          <span className="md-label">Moves</span>
          <span className="md-chips">
            {moves.map((m) => (
              <span key={m.tid} className="md-move">
                {club(m.tid)}
                <span className={m.to < m.from ? 'ovr-up' : 'ovr-down'}>
                  {m.to < m.from ? '▲' : '▼'}
                  {Math.abs(m.from - m.to)}
                </span>
                {wrap.into.includes(m.tid) && <span className="md-tag in">into top 6</span>}
                {wrap.out.includes(m.tid) && <span className="md-tag upset">out of top 6</span>}
              </span>
            ))}
          </span>
        </div>
      )}
      {wrap.runs.length > 0 && (
        <div className="md-line">
          <span className="md-label">Runs</span>
          <span className="md-chips">
            {wrap.runs.slice(0, 4).map((r) => (
              <span key={r.tid} className="md-move">
                {club(r.tid)}
                <span className={r.length > 0 ? 'ovr-up' : 'ovr-down'}>
                  {r.ended !== undefined
                    ? r.ended > 0
                      ? `${r.ended}-win run ended`
                      : `first win after ${-r.ended} losses`
                    : r.length > 0
                      ? `${r.length} wins straight`
                      : `${-r.length} losses straight`}
                </span>
              </span>
            ))}
          </span>
        </div>
      )}
      {wrap.star && (
        <p className="md-line">
          <span className="md-label">Star</span>
          <span>
            <button type="button" className="player-link" data-pid={wrap.star.pid} onClick={() => onSelectPlayer(wrap.star!.pid)}>
              {wrap.star.ign}
            </button>{' '}
            {team(wrap.star.tid).abbrev} · {wrap.star.kda} on {wrap.star.champ} · <b>{wrap.star.score.toFixed(1)}</b> rating
          </span>
        </p>
      )}
      {wrap.next && (
        <p className="md-line">
          <span className="md-label">Day {wrap.next.day}</span>
          <span>
            {wrap.next.watch && (
              <>
                Watch {team(wrap.next.watch.blueTid).abbrev} ({ordinal(wrap.places.get(wrap.next.watch.blueTid)!)}) v{' '}
                {team(wrap.next.watch.redTid).abbrev} ({ordinal(wrap.places.get(wrap.next.watch.redTid)!)})
              </>
            )}
            {wrap.next.watch && wrap.next.mine && ' · '}
            {wrap.next.mine && (
              <>
                You play {team(wrap.next.mine.tid).abbrev} ({ordinal(wrap.next.mine.place)})
              </>
            )}
          </span>
        </p>
      )}
    </div>
  );
};
