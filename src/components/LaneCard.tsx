import React, { useState } from 'react';
import { Star } from 'lucide-react';
import { opScoreTone, PlayerOpggRating } from '../engine/opggRatings';
import { GamePlayerBox } from '../types';
import { ordinal } from '../utils/format';
import { gapOf, kdaRatio, PLAYER_STATS, shade, thousands, whole } from './matchStats';

/** One lane matchup: five gaps at a glance, and every stat once tapped. A plus means the left player has more. */

const TILES: { label: string; of: (p: GamePlayerBox) => number; show: (v: number) => string }[] = [
  { label: 'Gold', of: (p) => p.gold, show: thousands },
  { label: 'Dmg', of: (p) => p.damage, show: thousands },
  { label: 'CS', of: (p) => p.cs, show: whole },
  { label: 'KDA', of: kdaRatio, show: (v) => v.toFixed(1) },
  { label: 'Vis', of: (p) => p.visionScore, show: whole },
];

const Summary: React.FC<{
  player: GamePlayerBox;
  sub: string;
  mvp: boolean;
  rating?: PlayerOpggRating;
  right?: boolean;
}> = ({ player: p, sub, mvp, rating, right }) => {
  const kda = <span>{`${p.kills}/${p.deaths}/${p.assists}`}</span>;
  const opChip = rating && (
    <span
      className="lane-op-chip"
      title={`OP Score ${rating.score.toFixed(1)} (${ordinal(rating.rank)} of 10) · Lane ${Math.round(rating.breakdown.laning)} · Fight ${Math.round(rating.breakdown.fighting)} · Vision ${Math.round(rating.breakdown.vision)} · Impact ${Math.round(rating.breakdown.impact)}`}
    >
      <span className={`op-score op-score-${opScoreTone(rating.score)}`}>{rating.score.toFixed(1)}</span>
      {rating.badge === 'mvp' ? (
        <span className="op-badge op-badge-mvp">MVP</span>
      ) : rating.badge === 'ace' ? (
        <span className="op-badge op-badge-ace">ACE</span>
      ) : rating.struggled ? (
        <span className="op-badge op-badge-struggled">Struggled</span>
      ) : (
        <span className="op-badge op-badge-rank">{rating.rankLabel}</span>
      )}
    </span>
  );
  return (
    <span className={`box-player ${right ? 'box-right' : ''}`}>
      <span className="box-name" data-hover-pid={p.pid}>
        {right && kda}
        {p.ign}
        {mvp && !rating && <Star size={11} fill="#eab308" color="#eab308" aria-label="Game MVP" />}
        {!right && kda}
      </span>
      <span className="box-muted lane-sub-row">
        {right && opChip}
        <span>{sub}</span>
        {!right && opChip}
      </span>
    </span>
  );
};

export const LaneCard: React.FC<{
  left: GamePlayerBox;
  right: GamePlayerBox;
  leftRating?: PlayerOpggRating;
  rightRating?: PlayerOpggRating;
  /** Between the two names, such as the result. */
  middle: React.ReactNode;
  rightTeam: string;
  mvpPid: number;
  /** Shown under the stats once the card is open. */
  footer?: React.ReactNode;
  startOpen?: boolean;
}> = ({ left, right, leftRating, rightRating, middle, rightTeam, mvpPid, footer, startOpen = false }) => {
  const [open, setOpen] = useState(startOpen);
  const goldGap = left.gold - right.gold;
  return (
    <div className={`card lane-card ${goldGap > 0 ? 'up' : goldGap < 0 ? 'down' : ''}`}>
      <button type="button" className="lane-toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="lane-matchup">
          <Summary player={left} sub={left.champName} mvp={left.pid === mvpPid} rating={leftRating} />
          <span className="lane-middle">{middle}</span>
          <Summary player={right} sub={`${right.champName} · ${rightTeam}`} mvp={right.pid === mvpPid} rating={rightRating} right />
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
          {leftRating && rightRating && (() => {
            const { text, way } = gapOf(leftRating.score - rightRating.score, (v) => v.toFixed(1));
            return (
              <div className="lane-row">
                <span>{leftRating.score.toFixed(1)}</span>
                <span className="box-muted">OP score</span>
                <span className={`box-delta ${way}`}>{text}</span>
                <span className="box-right">{rightRating.score.toFixed(1)}</span>
              </div>
            );
          })()}
          {footer}
        </div>
      )}
    </div>
  );
};
