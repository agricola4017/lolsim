import React from 'react';
import { LeagueState } from '../types';

interface Props {
  state: LeagueState;
  name: string | null;
  onClose: () => void;
  onPlayer: (pid: number) => void;
}

/** A champion at a glance: how it has done this season and who on your club can play it. */
export const ChampionPeek: React.FC<Props> = ({ state, name, onClose, onPlayer }) => {
  const champ = name === null ? undefined : state.champions.find((c) => c.name === name);
  if (!champ) return null;
  let picks = 0;
  let wins = 0;
  let games = 0;
  for (const g of state.games) {
    if (g.season !== state.season) continue;
    games++;
    for (const box of [g.blue, g.red]) {
      if (!box.players.some((p) => p.champId === champ.id)) continue;
      picks++;
      if (g.winnerTid === box.tid) wins++;
    }
  }
  const yours = state.players
    .filter((p) => p.tid === state.userTid && champ.roles.includes(p.role))
    .sort((a, b) => (b.champMastery[champ.id] ?? 0) - (a.champMastery[champ.id] ?? 0))
    .slice(0, 4);
  const phases: [string, number][] = [['Early', champ.early], ['Mid', champ.mid], ['Late', champ.late]];

  return (
    <div className="lolsim-modal-backdrop peek-backdrop" onClick={onClose}>
      <div className="lolsim-modal-card peek-card" style={{ maxWidth: 420, animation: 'none' }} onClick={(e) => e.stopPropagation()} role="dialog" aria-label={champ.name}>
        <div className="peek-head">
          <div className="peek-head-text">
            <strong>{champ.name}</strong>
            <span className="preview-sub">
              {champ.champClass} · {champ.roles.join(' / ')}
            </span>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        {phases.map(([label, value]) => (
          <div key={label} className="champ-phase">
            <span>{label}</span>
            <i>
              <b style={{ width: `${Math.min(100, value)}%` }} />
            </i>
            <span>{value}</span>
          </div>
        ))}
        <p className="peek-story">
          {picks > 0
            ? `Picked ${picks} time${picks === 1 ? '' : 's'} in ${games} matches this season, winning ${Math.round((wins / picks) * 100)}%.`
            : 'Nobody has picked it this season.'}
        </p>
        {yours.length > 0 && (
          <>
            <strong style={{ fontSize: 13 }}>On your club</strong>
            {yours.map((p) => (
              <div key={p.pid} className="champ-player">
                <button type="button" className="player-link" onClick={() => onPlayer(p.pid)}>
                  {p.ign}
                </button>
                <span className="preview-sub">{p.champMastery[champ.id] ?? 0} mastery</span>
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
};
