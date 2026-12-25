import React from 'react';
import { Trophy } from 'lucide-react';
import { getWorldsFinal } from '../engine/international';
import { WorldsTournament } from '../types';
import { RegionPill } from './RegionPill';

export const WorldsChampionBanner: React.FC<{
  worlds: WorldsTournament;
  onSelectGame: (gid: number) => void;
}> = ({ worlds, onSelectGame }) => {
  const byId = (id?: string) => worlds.participants.find((p) => p.id === id);
  const champion = byId(worlds.championId);
  const final = getWorldsFinal(worlds);
  if (!champion) return null;
  const runnerUp = final && byId(final.winnerId === final.blueId ? final.redId : final.blueId);
  const score =
    final && `${Math.max(final.blueWins, final.redWins)}-${Math.min(final.blueWins, final.redWins)}`;

  return (
    <div
      className="card"
      style={{
        borderColor: 'var(--accent-amber)',
        background: 'var(--row-warning)',
      }}
    >
      <div
        className="row-wrap"
        style={{ justifyContent: 'space-between', alignItems: 'center', gap: 12 }}
      >
        <div className="row-wrap" style={{ gap: 12 }}>
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: '50%',
              background: champion.color,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#fff',
              flexShrink: 0,
              boxShadow: 'var(--shadow-sm)',
            }}
          >
            <Trophy size={22} />
          </div>
          <div>
            <div
              className="row-wrap"
              style={{
                gap: 6,
                fontSize: 11,
                fontWeight: 800,
                textTransform: 'uppercase',
                letterSpacing: 0.6,
                color: 'var(--accent-amber)',
              }}
            >
              <span>Season {worlds.season} Worlds Champions</span>
              <RegionPill region={champion.region} />
            </div>
            <div style={{ fontSize: 20, fontWeight: 800 }}>
              {champion.name}{' '}
              {runnerUp && score && (
                <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-muted)' }}>
                  def. {runnerUp.name} ({score})
                </span>
              )}
            </div>
            {worlds.finalsMvpIgn && (
              <div style={{ fontSize: 13, marginTop: 2 }}>
                Worlds Finals MVP: <strong>{worlds.finalsMvpIgn}</strong>
              </div>
            )}
          </div>
        </div>

        {final && final.gids.length > 0 && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() =>
              onSelectGame(final.gids[final.gids.length - 1])
            }
          >
            Finals Box Score
          </button>
        )}
      </div>
    </div>
  );
};
