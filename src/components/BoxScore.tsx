import React, { useState } from 'react';
import { Star } from 'lucide-react';
import { GamePlayerBox, GameRecord, GameTeamBox, ROLES } from '../types';
import { formatPct } from '../utils/format';
import { MatchTeam } from '../utils/matchLookup';
import { TeamLogo } from './TeamLogo';

/**
 * A finished match head to head: your side on the left, theirs on the right, and the gap between
 * them down the middle. A plus means the left side has more.
 */

const thousands = (v: number) => (Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(Math.round(v)));
const whole = (v: number) => String(Math.round(v));
const sum = (box: GameTeamBox, of: (p: GamePlayerBox) => number) => box.players.reduce((n, p) => n + of(p), 0);

interface Stat<T> {
  label: string;
  of: (side: T) => number;
  show: (v: number) => string;
}

const TEAM_STATS: Stat<GameTeamBox>[] = [
  { label: 'Gold', of: (t) => t.gold, show: thousands },
  { label: 'Damage', of: (t) => t.damage, show: thousands },
  { label: 'CS', of: (t) => sum(t, (p) => p.cs), show: whole },
  { label: 'Towers', of: (t) => t.towers, show: whole },
  { label: 'Dragons', of: (t) => t.dragons, show: whole },
  { label: 'Barons', of: (t) => t.barons, show: whole },
];

const PLAYER_STATS: Stat<GamePlayerBox>[] = [
  { label: 'Gold', of: (p) => p.gold, show: thousands },
  { label: 'Damage', of: (p) => p.damage, show: thousands },
  { label: 'CS', of: (p) => p.cs, show: whole },
];

const MORE_STATS: Stat<GamePlayerBox>[] = [
  { label: 'Kill part.', of: (p) => Math.round(p.kp * 100), show: (v) => formatPct(v / 100, 0) },
  { label: 'Vision', of: (p) => p.visionScore, show: whole },
];

/** The gap between the sides, coloured by whether the left one is ahead. */
const Delta: React.FC<{ value: number; show: (v: number) => string }> = ({ value, show }) => (
  <span className={`box-delta ${value > 0 ? 'up' : value < 0 ? 'down' : ''}`}>
    {value === 0 ? '0' : `${value > 0 ? '+' : '−'}${show(Math.abs(value)).replace('%', '')}`}
  </span>
);

function StatRows<T>({ stats, left, right }: { stats: Stat<T>[]; left: T; right: T }) {
  return (
    <>
      {stats.map((s) => {
        const a = s.of(left);
        const b = s.of(right);
        return (
          <div key={s.label} className="box-row">
            <span>{s.show(a)}</span>
            <span className="box-label">{s.label}</span>
            <Delta value={a - b} show={s.show} />
            <span className="box-right">{s.show(b)}</span>
          </div>
        );
      })}
    </>
  );
}

export const BoxScore: React.FC<{
  game: GameRecord;
  blue?: MatchTeam;
  red?: MatchTeam;
  userTid: number;
  renderName: (p: GamePlayerBox) => React.ReactNode;
}> = ({ game, blue, red, userTid, renderName }) => {
  const [more, setMore] = useState(false);
  const blueSide = { box: game.blue, team: blue, side: 'Blue' };
  const redSide = { box: game.red, team: red, side: 'Red' };
  // Your club reads from the left, whichever side of the map it had
  const [left, right] = game.red.tid === userTid && userTid >= 0 ? [redSide, blueSide] : [blueSide, redSide];
  const leftName = left.team?.abbrev ?? left.side;

  const teamHead = (s: typeof left, align: '' | 'box-right') => (
    <span className={`box-team ${align}`}>
      {s.team && (
        <TeamLogo abbrev={s.team.abbrev} color={s.team.color} secondaryColor={s.team.secondaryColor} icon={s.team.icon} size={22} />
      )}
      <strong>{s.team?.abbrev ?? s.side}</strong>
      {s.box.won && <span className="preview-sub">Won</span>}
    </span>
  );

  const player = (p: GamePlayerBox, align: '' | 'box-right') => (
    <span className={`box-player ${align}`}>
      <span className="box-name">
        {renderName(p)}
        {p.pid === game.mvpPid && (
          <span title="Game MVP" aria-label="Game MVP" style={{ display: 'inline-flex', color: '#eab308' }}>
            <Star size={12} fill="#eab308" />
          </span>
        )}
      </span>
      <span className="preview-sub">{p.champName}</span>
      <strong className="box-kda">
        {p.kills}/{p.deaths}/{p.assists}
      </strong>
    </span>
  );

  return (
    <div className="card box-card">
      <div className="box-head">
        {teamHead(left, '')}
        <strong className="box-score">
          {left.box.kills}–{right.box.kills}
        </strong>
        {teamHead(right, 'box-right')}
      </div>
      <div className="box-note">
        <span className="preview-sub">+ means {leftName} ahead</span>
        <button type="button" className={`btn btn-sm ${more ? 'btn-primary' : ''}`} aria-pressed={more} onClick={() => setMore((m) => !m)}>
          More stats
        </button>
      </div>

      <StatRows stats={TEAM_STATS} left={left.box} right={right.box} />

      {ROLES.map((role) => {
        const a = left.box.players.find((p) => p.role === role);
        const b = right.box.players.find((p) => p.role === role);
        if (!a || !b) return null;
        return (
          <div key={role} className="box-lane">
            <div className="box-matchup">
              {player(a, '')}
              <span className="badge">{role}</span>
              {player(b, 'box-right')}
            </div>
            <StatRows stats={PLAYER_STATS} left={a} right={b} />
            {more && (
              <>
                <StatRows stats={MORE_STATS} left={a} right={b} />
                <div className="box-row">
                  <span />
                  <span className="box-label">Gold at 15</span>
                  {/* One side's lead is the other's deficit, so only the gap is shown */}
                  <Delta value={a.goldDiff15} show={thousands} />
                  <span />
                </div>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
};
