import React from 'react';
import { clashEffects, clashGrudge } from '../engine/clash';
import { grudgeLine, starLine } from '../engine/worldsStory';
import { InternationalTeam, LeagueState, WorldsAward, WorldsAwards, WorldsTournament } from '../types';
import { formatWorldsSeed, getWorldsKnockoutMvps, resolveWorldsPlayerPid, WorldsKnockoutMvp } from '../utils/worldsDisplay';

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

/** Who stood out over the whole of Worlds, including Semifinals MVPs and Finals MVP. */
export const WorldsAwardsCard: React.FC<{
  awards?: WorldsAwards;
  worlds?: WorldsTournament;
  state?: LeagueState;
  onSelectPlayer?: (pid: number) => void;
}> = ({ awards, worlds, state, onSelectPlayer }) => {
  const knockout = worlds ? getWorldsKnockoutMvps(worlds) : undefined;
  const hasKnockout = Boolean(knockout && (knockout.finals || knockout.semifinals.length > 0));
  if (!awards && !hasKnockout) return null;

  const renderName = (ign: string, club?: InternationalTeam) => {
    const pid = resolveWorldsPlayerPid(state, ign, club);
    if (onSelectPlayer && pid !== undefined) {
      return (
        <button type="button" className="player-link" data-pid={pid} onClick={() => onSelectPlayer(pid)}>
          <strong>{ign}</strong>
        </button>
      );
    }
    return <strong>{ign}</strong>;
  };

  const clubById = new Map((worlds?.participants ?? []).map((p) => [p.id, p]));

  const row = (label: string, a: WorldsAward) => {
    const club = clubById.get(a.clubId);
    return (
      <li key={label}>
        <span className="preview-sub" style={{ width: 92, flexShrink: 0 }}>
          {label}
        </span>
        <span>
          {renderName(a.ign, club)} ({a.abbrev}
          {club ? ` · ${formatWorldsSeed(club)}` : ''}) <span className="preview-sub">{a.line}</span>
        </span>
      </li>
    );
  };

  const renderMvpTile = (m: WorldsKnockoutMvp, gold = false) => (
    <div key={m.seriesId} className={`kpi-tile${gold ? ' retirement-hof' : ''}`} style={{ padding: '8px 10px' }}>
      <div className="kpi-label" style={gold ? { color: 'var(--accent-amber)' } : undefined}>
        {m.label}
      </div>
      <div style={{ fontSize: 15, marginTop: 3, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        {renderName(m.ign, m.club)}
        {m.club && (
          <span className="worlds-seed-tag">
            {m.club.abbrev} · {formatWorldsSeed(m.club)}
          </span>
        )}
      </div>
      {m.score && <div className="kpi-sub">Series {m.score}</div>}
    </div>
  );

  return (
    <div className="card stack" style={{ gap: 10 }}>
      <div className="card-title" style={{ marginBottom: 0 }}>
        Worlds Awards &amp; Knockout MVPs
      </div>
      {hasKnockout && knockout && (
        <div className="worlds-mvp-grid">
          {knockout.finals ? (
            renderMvpTile(knockout.finals, true)
          ) : (
            <div className="kpi-tile" style={{ padding: '8px 10px' }}>
              <div className="kpi-label" style={{ color: 'var(--accent-amber)' }}>
                Finals MVP
              </div>
              <div className="kpi-sub" style={{ marginTop: 4 }}>
                Awarded after the Grand Final
              </div>
            </div>
          )}
          {knockout.semifinals.map((sf) => renderMvpTile(sf, false))}
        </div>
      )}
      {awards && (
        <ul className="preview-list">
          {row('Worlds MVP', awards.mvp)}
          {awards.breakout && row('Breakout', awards.breakout)}
          {awards.five.map((a) => row(`Best ${a.role}`, a))}
        </ul>
      )}
    </div>
  );
};
