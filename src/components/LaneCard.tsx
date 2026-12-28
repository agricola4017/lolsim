import React, { useState } from 'react';
import { Star } from 'lucide-react';
import { GamePlayerBox } from '../types';
import { gapOf, kdaRatio, PLAYER_STATS, shade, thousands, whole } from './matchStats';

/** One lane matchup: five gaps at a glance, and every stat once tapped. A plus means the left player has more. */

const TILES: { label: string; of: (p: GamePlayerBox) => number; show: (v: number) => string }[] = [
  { label: 'Gold', of: (p) => p.gold, show: thousands },
  { label: 'Dmg', of: (p) => p.damage, show: thousands },
  { label: 'CS', of: (p) => p.cs, show: whole },
  { label: 'KDA', of: kdaRatio, show: (v) => v.toFixed(1) },
  { label: 'Vis', of: (p) => p.visionScore, show: whole },
];

const Summary: React.FC<{ player: GamePlayerBox; sub: string; mvp: boolean; right?: boolean }> = ({ player: p, sub, mvp, right }) => {
  const kda = <span>{`${p.kills}/${p.deaths}/${p.assists}`}</span>;
  return (
    <span className={`box-player ${right ? 'box-right' : ''}`}>
      <span className="box-name">
        {right && kda}
        {p.ign}
        {mvp && <Star size={11} fill="#eab308" color="#eab308" aria-label="Game MVP" />}
        {!right && kda}
      </span>
      <span className="box-muted">{sub}</span>
    </span>
  );
};

export const LaneCard: React.FC<{
  left: GamePlayerBox;
  right: GamePlayerBox;
  /** Between the two names, such as the result. */
  middle: React.ReactNode;
  rightTeam: string;
  mvpPid: number;
  /** Shown under the stats once the card is open. */
  footer?: React.ReactNode;
  startOpen?: boolean;
}> = ({ left, right, middle, rightTeam, mvpPid, footer, startOpen = false }) => {
  const [open, setOpen] = useState(startOpen);
  const goldGap = left.gold - right.gold;
  return (
    <div className={`card lane-card ${goldGap > 0 ? 'up' : goldGap < 0 ? 'down' : ''}`}>
      <button type="button" className="lane-toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="lane-matchup">
          <Summary player={left} sub={left.champName} mvp={left.pid === mvpPid} />
          <span className="lane-middle">{middle}</span>
          <Summary player={right} sub={`${right.champName} · ${rightTeam}`} mvp={right.pid === mvpPid} right />
        </span>
        <span className="lane-tiles">
          {TILES.map((t) => {
            const a = t.of(left);
            const b = t.of(right);
            const { text, way } = gapOf(a - b, t.show);
            const heat = Math.abs(a - b) / Math.max(1, (Math.abs(a) + Math.abs(b)) / 2) / 0.6;
            return (
              <span key={t.label} className="lane-tile" style={shade(way, heat)}>
                <span className={`box-delta ${way}`}>{text}</span>
                <span className="box-muted">{t.label}</span>
              </span>
            );
          })}
        </span>
      </button>
      {open && (
        <div className="lane-more">
          {PLAYER_STATS.filter((s) => !s.when || s.when(left) || s.when(right)).map((s) => {
            const { text, way } = gapOf(s.lead ? s.of(left) : s.of(left) - s.of(right), s.show, s.low);
            return (
              <div key={s.label} className="lane-row">
                <span>{s.lead ? '' : s.show(s.of(left))}</span>
                <span className="box-muted">{s.label}</span>
                <span className={`box-delta ${s.neutral ? '' : way}`}>{text}</span>
                <span className="box-right">{s.lead ? '' : s.show(s.of(right))}</span>
              </div>
            );
          })}
          {footer}
        </div>
      )}
    </div>
  );
};
