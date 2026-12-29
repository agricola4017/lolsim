import React from 'react';
import { answerDiary, dueDiary, friendRecord } from '../engine/originLife';
import { LeagueState, Player } from '../types';
import { PlayerWheel } from './StatWheel';

/** A page from the child you raised, in their first season. */
export const DiaryCard: React.FC<{ state: LeagueState; onChange: (make: (prev: LeagueState) => LeagueState) => void }> = ({
  state,
  onChange,
}) => {
  const due = dueDiary(state);
  if (!due) return null;
  const { player, card, veteran } = due;
  return (
    <div className="card">
      <div className="card-title">Rookie diary · {card.time}</div>
      <p style={{ margin: '0 0 10px' }}>{card.scene(player.ign, veteran)}</p>
      <div className="row-wrap" style={{ gap: 8 }}>
        {card.choices.map((c, i) => (
          <button key={c.label} type="button" className="btn" style={{ minHeight: 44 }} onClick={() => onChange((s) => answerDiary(s, i as 0 | 1))}>
            {c.label}
          </button>
        ))}
      </div>
    </div>
  );
};

/** Two careers that started on the same street, side by side. */
export const FriendThread: React.FC<{ state: LeagueState; player: Player; onSelectPlayer: (pid: number) => void }> = ({
  state,
  player,
  onSelectPlayer,
}) => {
  const record = friendRecord(state, player);
  if (!record) return null;
  const { friend, wins, losses, together } = record;
  const side = (p: Player) => {
    const gp = p.stats.reduce((n, s) => n + s.gp, 0);
    const [k, d, a] = p.stats.reduce((t, s) => [t[0] + s.kills, t[1] + s.deaths, t[2] + s.assists], [0, 0, 0]);
    const titles = p.awards.filter((x) => x.type === 'Champion').length;
    const club = p.tid >= 0 ? state.teams.find((t) => t.tid === p.tid)?.abbrev : p.tid === -2 ? 'Retired' : 'No club';
    return (
      <div className="friend-side">
        <PlayerWheel player={p} size={40} />
        <button type="button" className="player-link" data-pid={p.pid} onClick={() => onSelectPlayer(p.pid)}>
          {p.ign}
        </button>
        <span className="preview-sub">
          {club} · {p.ratings.ovr} OVR
        </span>
        <span className="preview-sub">
          {gp} matches{gp > 0 && ` · ${((k + a) / Math.max(1, d)).toFixed(1)} KDA`}
        </span>
        <span className="preview-sub">
          {titles} title{titles === 1 ? '' : 's'}
        </span>
      </div>
    );
  };
  return (
    <div style={{ marginTop: 10 }}>
      <strong style={{ fontSize: 13 }}>Grew up together</strong>
      <div className="friend-pair">
        {side(player)}
        {side(friend)}
      </div>
      <p className="preview-sub">
        {wins + losses > 0 ? `Head to head: ${wins}-${losses}` : 'They have not faced each other yet'}
        {together > 0 && ` · ${together} matches as teammates`}
      </p>
    </div>
  );
};
