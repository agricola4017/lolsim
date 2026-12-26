import React from 'react';
import { Star } from 'lucide-react';
import { getGameBadges } from '../engine/playerGameBadges';
import { GamePlayerBox, GameRecord, GameTeamBox, KillKind, ROLES } from '../types';
import { formatKda, formatPct, formatSigned } from '../utils/format';
import { MatchTeam } from '../utils/matchLookup';
import { TeamLogo } from './TeamLogo';

/** A finished match as two sides facing each other: team against team, then lane against lane. */

const thousands = (v: number) => (Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(Math.round(v)));

interface Row<T> {
  label: string;
  of: (side: T) => number;
  show?: (side: T) => string;
  /** Fewer is better, as with deaths. */
  low?: boolean;
  /** Neither more nor less is better, as with damage taken. */
  neutral?: boolean;
  /** Leaves the row out when it says no for both sides. */
  when?: (side: T) => boolean;
}

const sum = (box: GameTeamBox, of: (p: GamePlayerBox) => number) => box.players.reduce((n, p) => n + of(p), 0);

const KILL_KINDS: { kind: KillKind; label: string; word: string }[] = [
  { kind: 'solo', label: 'Solo kills', word: 'solo' },
  { kind: 'gank', label: 'Ganks', word: 'gank' },
  { kind: 'dive', label: 'Tower dives', word: 'dive' },
  { kind: 'pick', label: 'Picks', word: 'pick' },
  { kind: 'teamfight', label: 'Teamfights', word: 'teamfight' },
];

/** How each side's kills came about. Matches saved before this was recorded have none. */
const KILL_ROWS = KILL_KINDS.map(
  ({ kind, label }): Row<GameTeamBox> => ({ label, of: (t) => sum(t, (p) => p.killKinds?.[kind] ?? 0) })
);

const killsByKind = (p: GamePlayerBox) =>
  KILL_KINDS.flatMap(({ kind, word }) => (p.killKinds?.[kind] ? [`${p.killKinds[kind]} ${word}`] : [])).join(' · ');

const TEAM_ROWS: Row<GameTeamBox>[] = [
  { label: 'Kills', of: (t) => t.kills },
  { label: 'Deaths', of: (t) => t.deaths, low: true },
  { label: 'Assists', of: (t) => t.assists },
  { label: 'Gold', of: (t) => t.gold, show: (t) => thousands(t.gold) },
  {
    label: 'Gold lead @15',
    of: (t) => sum(t, (p) => p.goldDiff15),
    show: (t) => formatSigned(sum(t, (p) => p.goldDiff15)),
  },
  { label: 'Damage', of: (t) => t.damage, show: (t) => thousands(t.damage) },
  { label: 'CS', of: (t) => sum(t, (p) => p.cs) },
  { label: 'Towers', of: (t) => t.towers },
  { label: 'Dragons', of: (t) => t.dragons },
  { label: 'Heralds', of: (t) => t.heralds },
  { label: 'Barons', of: (t) => t.barons },
  { label: 'Inhibitors', of: (t) => t.inhibitors },
  { label: 'Objectives stolen', of: (t) => sum(t, (p) => p.steals ?? 0), when: (t) => t.players.some((p) => p.steals) },
  { label: 'Teammates saved', of: (t) => sum(t, (p) => p.saves ?? 0), when: (t) => t.players.some((p) => p.saves !== undefined) },
  { label: 'Vision score', of: (t) => sum(t, (p) => p.visionScore) },
  { label: 'Wards cleared', of: (t) => sum(t, (p) => p.wardsCleared) },
];

const PLAYER_ROWS: Row<GamePlayerBox>[] = [
  {
    label: 'KDA',
    of: (p) => (p.kills + p.assists) / Math.max(1, p.deaths),
    show: (p) => formatKda(p.kills, p.deaths, p.assists),
  },
  { label: 'CS', of: (p) => p.cs },
  { label: 'Gold', of: (p) => p.gold, show: (p) => thousands(p.gold) },
  { label: 'Gold diff @15', of: (p) => p.goldDiff15, show: (p) => formatSigned(p.goldDiff15) },
  { label: 'CS diff @15', of: (p) => p.csDiff15, show: (p) => formatSigned(p.csDiff15) },
  { label: 'Damage', of: (p) => p.damage, show: (p) => thousands(p.damage) },
  { label: 'DPM', of: (p) => p.dpm, show: (p) => String(Math.round(p.dpm)) },
  { label: 'Damage share', of: (p) => p.damageShare, show: (p) => formatPct(p.damageShare) },
  {
    label: 'Damage taken',
    of: (p) => p.damageTaken ?? 0,
    show: (p) => thousands(p.damageTaken ?? 0),
    neutral: true,
    when: (p) => p.damageTaken !== undefined,
  },
  { label: 'Teammates saved', of: (p) => p.saves ?? 0, when: (p) => p.saves !== undefined },
  { label: 'Objectives stolen', of: (p) => p.steals ?? 0, when: (p) => Boolean(p.steals) },
  { label: 'Kill participation', of: (p) => p.kp, show: (p) => formatPct(p.kp) },
  { label: 'Solo kills', of: (p) => p.soloKills },
  { label: 'Vision score', of: (p) => p.visionScore },
  { label: 'MVP score', of: (p) => p.mvpScore, show: (p) => p.mvpScore.toFixed(1) },
];

interface Side {
  box: GameTeamBox;
  team?: MatchTeam;
  color: string;
}

function Rows<T>({ rows, left, right, colors }: { rows: Row<T>[]; left: T; right: T; colors: [string, string] }) {
  return (
    <div className="h2h-rows">
      {rows.filter((row) => !row.when || row.when(left) || row.when(right)).map((row) => {
        const a = row.of(left);
        const b = row.of(right);
        const aWins = !row.neutral && (row.low ? a < b : a > b);
        const bWins = !row.neutral && (row.low ? b < a : b > a);
        // Lengths compare the two sides; a stat that can be negative is measured from the lower one
        const floor = Math.min(0, a, b);
        const total = a - floor + (b - floor);
        const share = total > 0 ? ((a - floor) / total) * 100 : 50;
        return (
          <div key={row.label} className="h2h-row">
            <span className={`h2h-val ${aWins ? 'best' : ''}`}>{row.show ? row.show(left) : a}</span>
            <span className="h2h-label">{row.label}</span>
            <span className={`h2h-val right ${bWins ? 'best' : ''}`}>{row.show ? row.show(right) : b}</span>
            <span className="h2h-bar" aria-hidden="true">
              <span style={{ width: `${share}%`, background: colors[0] }} />
              <span style={{ width: `${100 - share}%`, background: colors[1] }} />
            </span>
          </div>
        );
      })}
    </div>
  );
}

export const HeadToHead: React.FC<{
  game: GameRecord;
  blue?: MatchTeam;
  red?: MatchTeam;
  userTid: number;
  renderName: (p: GamePlayerBox) => React.ReactNode;
}> = ({ game, blue, red, userTid, renderName }) => {
  const badges = getGameBadges(game);
  const blueSide: Side = { box: game.blue, team: blue, color: 'var(--accent-blue)' };
  const redSide: Side = { box: game.red, team: red, color: 'var(--accent-red)' };
  // Your club reads from the left, whichever side of the map it had
  const [left, right] = game.red.tid === userTid && userTid >= 0 ? [redSide, blueSide] : [blueSide, redSide];
  const colors: [string, string] = [left.color, right.color];

  const teamHead = (side: Side, align: 'left' | 'right') => (
    <div className={`h2h-head-side ${align}`}>
      {side.team && (
        <TeamLogo
          abbrev={side.team.abbrev}
          color={side.team.color}
          secondaryColor={side.team.secondaryColor}
          icon={side.team.icon}
          size={28}
        />
      )}
      <strong>{side.team?.abbrev ?? (side === blueSide ? 'BLU' : 'RED')}</strong>
      <span className="preview-sub" style={{ color: side.color }}>
        {side === blueSide ? 'Blue' : 'Red'} side{side.box.won ? ' · Won' : ''}
      </span>
    </div>
  );

  const player = (p: GamePlayerBox, align: 'left' | 'right') => (
    <div className={`h2h-player ${align}`}>
      <span className="h2h-name">
        {renderName(p)}
        {p.pid === game.mvpPid && (
          <span title="Game MVP" aria-label="Game MVP" style={{ display: 'inline-flex', color: '#eab308' }}>
            <Star size={13} fill="#eab308" />
          </span>
        )}
        {p.firstBlood && (
          <span title="Drew first blood" aria-label="First blood">
            🩸
          </span>
        )}
      </span>
      <span className="preview-sub">{p.champName}</span>
      <strong className="h2h-kda">
        {p.kills}/{p.deaths}/{p.assists}
      </strong>
      {p.kills > 0 && p.killKinds && (
        <span className="preview-sub" title="How the kills came about">
          {killsByKind(p)}
        </span>
      )}
      <span className="h2h-badges">
        {badges.get(p.pid)?.badges.map((b) => (
          <span key={b.id} title={`${b.label}: ${b.desc}`} className="h2h-badge">
            {b.icon} {b.label}
          </span>
        ))}
      </span>
    </div>
  );

  return (
    <>
      <div className="card">
        <div className="card-title">Team against team</div>
        <div className="h2h-head">
          {teamHead(left, 'left')}
          <span className="h2h-score">
            {left.box.kills}–{right.box.kills}
          </span>
          {teamHead(right, 'right')}
        </div>
        <Rows rows={TEAM_ROWS} left={left.box} right={right.box} colors={colors} />
        {left.box.players.some((p) => p.killKinds) && (
          <>
            <div className="card-title" style={{ marginTop: 14 }}>How the kills came about</div>
            <Rows rows={KILL_ROWS} left={left.box} right={right.box} colors={colors} />
          </>
        )}
      </div>

      <div className="h2h-lanes">
        {ROLES.map((role) => {
          const a = left.box.players.find((p) => p.role === role);
          const b = right.box.players.find((p) => p.role === role);
          if (!a || !b) return null;
          const lead = a.goldDiff15 - b.goldDiff15;
          return (
            <div key={role} className="card">
              <div className="h2h-head">
                {player(a, 'left')}
                <span className="h2h-lane">
                  <span className="badge">{role}</span>
                  <span className="preview-sub">
                    {lead === 0 ? 'Even at 15' : `${lead > 0 ? left.team?.abbrev : right.team?.abbrev} ahead at 15`}
                  </span>
                </span>
                {player(b, 'right')}
              </div>
              <Rows rows={PLAYER_ROWS} left={a} right={b} colors={colors} />
            </div>
          );
        })}
      </div>
    </>
  );
};
