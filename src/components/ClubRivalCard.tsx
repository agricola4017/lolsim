import React from 'react';
import { clubRivals, rivalDossier } from '../engine/clubRivals';
import { RIVALRY_TIER_LABELS } from '../engine/rivalries';
import { LeagueState } from '../types';
import { ordinal } from '../utils/format';

interface Props {
  state: LeagueState;
  onSelectPlayer: (pid: number) => void;
  onSelectTeam: (tid: number) => void;
  onSelectGame: (gid: number) => void;
}

/** The club the user has the most history with, followed all season. */
export const ClubRivalCard: React.FC<Props> = ({ state, onSelectPlayer, onSelectTeam, onSelectGame }) => {
  const [first, ...others] = clubRivals(state);
  if (!first) return null;
  const r = rivalDossier(state, first);
  const team = (tid: number) => state.teams.find((t) => t.tid === tid)!;
  const club = (tid: number, label: string) => (
    <button type="button" className="player-link" onClick={() => onSelectTeam(tid)}>
      {label}
    </button>
  );
  const player = (pid: number, ign: string) => (
    <button type="button" className="player-link" data-pid={pid} onClick={() => onSelectPlayer(pid)}>
      {ign}
    </button>
  );

  return (
    <div className="card">
      <div className="card-title">
        <span>Your rival: {club(r.tid, team(r.tid).name)}</span>
        <span className="preview-sub" style={{ color: RIVALRY_TIER_LABELS[r.tier].color }}>
          Heat {Math.round(r.heat)}
        </span>
      </div>
      <p style={{ margin: 0 }}>
        <strong>
          You {r.wins}–{r.losses}
        </strong>
        <span className="preview-sub">
          {r.seriesWon + r.seriesLost > 0 && ` · series ${r.seriesWon}–${r.seriesLost}`}
          {` · they sit ${ordinal(r.place)} at ${r.seasonWins}–${r.seasonLosses}`}
          {r.nextDay !== undefined && ` · next meeting day ${r.nextDay + 1}`}
        </span>
      </p>
      {r.last && (
        <button type="button" className="player-link" onClick={() => onSelectGame(r.last!.gid)}>
          Last time: {r.last.won ? 'won' : 'lost'} {r.last.kills}–{r.last.against}
        </button>
      )}
      <ul className="preview-list">
        {r.lanes.map((l) => (
          <li key={l.role}>
            <span className="preview-sub">{l.role}</span>
            {player(l.mine.pid, l.mine.ign)}
            <strong>{l.wins + l.losses > 0 ? `${l.wins}–${l.losses}` : 'vs'}</strong>
            {player(l.theirs.pid, l.theirs.ign)}
          </li>
        ))}
      </ul>
      {r.news.map((n) => (
        <p key={n.id} className="preview-sub" style={{ margin: '4px 0 0' }}>
          {n.text}
        </p>
      ))}
      {others.length > 0 && (
        <p className="preview-sub" style={{ margin: '8px 0 0' }}>
          Also:{' '}
          {others.map((o, i) => (
            <React.Fragment key={o.tid}>
              {i > 0 && ', '}
              {club(o.tid, team(o.tid).abbrev)} {o.wins}–{o.losses}
            </React.Fragment>
          ))}
        </p>
      )}
    </div>
  );
};
