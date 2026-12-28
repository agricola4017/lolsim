import React from 'react';
import { Star } from 'lucide-react';
import { GamePlayerBox, GameRecord, GameTeamBox, KillKind, Role, ROLES } from '../types';
import { formatKda, formatPct } from '../utils/format';
import { MatchTeam } from '../utils/matchLookup';
import { TeamLogo } from './TeamLogo';

/**
 * A finished match as a classic box score (a line per team, then a table of players per side), with
 * the advanced stats head to head underneath. Your side comes first. All the text is one size, so
 * the numbers read as easily as the names.
 */

const ROLE_COLORS: Record<Role, string> = {
  TOP: '#d97706',
  JGL: '#059669',
  MID: '#2563eb',
  ADC: '#dc2626',
  SUP: '#7c3aed',
};

const thousands = (v: number) => (Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(Math.round(v)));
const whole = (v: number) => String(Math.round(v));
const signed = (v: number) => (v > 0 ? `+${thousands(v)}` : thousands(v));
const percent = (v: number) => formatPct(v / 100, 0);
const sum = (box: GameTeamBox, of: (p: GamePlayerBox) => number) => box.players.reduce((n, p) => n + of(p), 0);

interface Side {
  box: GameTeamBox;
  team?: MatchTeam;
  side: 'Blue' | 'Red';
}

const sideName = (s: Side) => s.team?.abbrev ?? s.side;

/* The classic box score */

const LINE: { head: string; title: string; of: (t: GameTeamBox) => string }[] = [
  { head: 'K', title: 'Kills', of: (t) => String(t.kills) },
  { head: 'Gold', title: 'Gold', of: (t) => thousands(t.gold) },
  { head: 'Twr', title: 'Towers', of: (t) => String(t.towers) },
  { head: 'Drg', title: 'Dragons', of: (t) => String(t.dragons) },
  { head: 'Hld', title: 'Heralds', of: (t) => String(t.heralds) },
  { head: 'Bar', title: 'Barons', of: (t) => String(t.barons) },
  { head: 'Inh', title: 'Inhibitors', of: (t) => String(t.inhibitors) },
];

const COLUMNS: { head: string; title: string; player: (p: GamePlayerBox) => string; team: (t: GameTeamBox) => string }[] = [
  { head: 'K', title: 'Kills', player: (p) => String(p.kills), team: (t) => String(t.kills) },
  { head: 'D', title: 'Deaths', player: (p) => String(p.deaths), team: (t) => String(t.deaths) },
  { head: 'A', title: 'Assists', player: (p) => String(p.assists), team: (t) => String(t.assists) },
  { head: 'CS', title: 'Creep score', player: (p) => String(p.cs), team: (t) => String(sum(t, (p) => p.cs)) },
  { head: 'Gold', title: 'Gold earned', player: (p) => thousands(p.gold), team: (t) => thousands(t.gold) },
  { head: 'Dmg', title: 'Damage to champions', player: (p) => thousands(p.damage), team: (t) => thousands(t.damage) },
  { head: 'KDA', title: 'Kills and assists per death', player: (p) => formatKda(p.kills, p.deaths, p.assists), team: (t) => formatKda(t.kills, t.deaths, t.assists) },
  { head: 'KP', title: 'Kill participation', player: (p) => formatPct(p.kp, 0), team: () => '' },
  { head: 'GD@15', title: 'Gold lead over the lane opponent at 15 minutes', player: (p) => signed(p.goldDiff15), team: (t) => signed(sum(t, (p) => p.goldDiff15)) },
  { head: 'Vis', title: 'Vision score', player: (p) => String(p.visionScore), team: (t) => String(sum(t, (p) => p.visionScore)) },
  { head: 'MVP', title: 'MVP score', player: (p) => p.mvpScore.toFixed(1), team: () => '' },
];

/* Head to head */

interface Stat<T> {
  label: string;
  of: (side: T) => number;
  show: (v: number) => string;
  /** `of` is already the left side's lead, so there are no two values to set side by side. */
  lead?: boolean;
  /** Neither more nor less is better, as with damage taken. */
  neutral?: boolean;
  /** Leaves the row out when it says no for both sides. */
  when?: (side: T) => boolean;
}

const KILL_KINDS: [KillKind, string][] = [
  ['solo', 'Solo kills'],
  ['gank', 'Ganks'],
  ['dive', 'Tower dives'],
  ['pick', 'Picks'],
  ['teamfight', 'Teamfights'],
];

const TEAM_STATS: Stat<GameTeamBox>[] = [
  { label: 'Gold', of: (t) => t.gold, show: thousands },
  { label: 'Gold at 15', of: (t) => sum(t, (p) => p.goldDiff15), show: thousands, lead: true },
  { label: 'Damage', of: (t) => t.damage, show: thousands },
  { label: 'Dmg taken', of: (t) => sum(t, (p) => p.damageTaken ?? 0), show: thousands, neutral: true, when: (t) => t.players.some((p) => p.damageTaken !== undefined) },
  { label: 'CS', of: (t) => sum(t, (p) => p.cs), show: whole },
  { label: 'Vision', of: (t) => sum(t, (p) => p.visionScore), show: whole },
  { label: 'Wards placed', of: (t) => sum(t, (p) => p.wardsPlaced), show: whole },
  { label: 'Wards cleared', of: (t) => sum(t, (p) => p.wardsCleared), show: whole },
  ...KILL_KINDS.map(([kind, label]): Stat<GameTeamBox> => ({
    label,
    of: (t) => sum(t, (p) => p.killKinds?.[kind] ?? 0),
    show: whole,
    when: (t) => t.players.some((p) => p.killKinds),
  })),
  { label: 'Saves', of: (t) => sum(t, (p) => p.saves ?? 0), show: whole, when: (t) => t.players.some((p) => p.saves !== undefined) },
  { label: 'Steals', of: (t) => sum(t, (p) => p.steals ?? 0), show: whole, when: (t) => t.players.some((p) => p.steals) },
];

const PLAYER_STATS: Stat<GamePlayerBox>[] = [
  { label: 'KDA', of: (p) => (p.kills + p.assists) / Math.max(1, p.deaths), show: (v) => v.toFixed(2) },
  { label: 'Gold', of: (p) => p.gold, show: thousands },
  { label: 'Gold at 15', of: (p) => p.goldDiff15, show: thousands, lead: true },
  { label: 'CS', of: (p) => p.cs, show: whole },
  { label: 'CS at 15', of: (p) => p.csAt15, show: whole },
  { label: 'Damage', of: (p) => p.damage, show: thousands },
  { label: 'DPM', of: (p) => Math.round(p.dpm), show: whole },
  { label: 'Dmg share', of: (p) => Math.round(p.damageShare * 100), show: percent },
  { label: 'Dmg taken', of: (p) => p.damageTaken ?? 0, show: thousands, neutral: true, when: (p) => p.damageTaken !== undefined },
  { label: 'Kill part.', of: (p) => Math.round(p.kp * 100), show: percent },
  { label: 'Solo kills', of: (p) => p.soloKills, show: whole },
  { label: 'Vision', of: (p) => p.visionScore, show: whole },
  { label: 'Wards placed', of: (p) => p.wardsPlaced, show: whole },
  { label: 'Wards cleared', of: (p) => p.wardsCleared, show: whole },
  { label: 'Saves', of: (p) => p.saves ?? 0, show: whole, when: (p) => p.saves !== undefined },
  { label: 'Steals', of: (p) => p.steals ?? 0, show: whole, when: (p) => Boolean(p.steals) },
  { label: 'MVP score', of: (p) => p.mvpScore, show: (v) => v.toFixed(1) },
];

/** The gap between the sides, coloured by whether the left one is ahead. */
const Delta: React.FC<{ value: number; show: (v: number) => string; neutral?: boolean }> = ({ value, show, neutral }) => {
  const size = show(Math.abs(value)).replace('%', '');
  const even = Number(size) === 0;
  return (
    <span className={`box-delta ${even || neutral ? '' : value > 0 ? 'up' : 'down'}`}>
      {even ? '0' : `${value > 0 ? '+' : '−'}${size}`}
    </span>
  );
};

function StatRows<T>({ stats, left, right }: { stats: Stat<T>[]; left: T; right: T }) {
  return (
    <>
      {stats
        .filter((s) => !s.when || s.when(left) || s.when(right))
        .map((s) => (
          <div key={s.label} className="box-row">
            <span>{s.lead ? '' : s.show(s.of(left))}</span>
            <span className="box-label">{s.label}</span>
            <Delta value={s.lead ? s.of(left) : s.of(left) - s.of(right)} show={s.show} neutral={s.neutral} />
            <span className="box-right">{s.lead ? '' : s.show(s.of(right))}</span>
          </div>
        ))}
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
  const blueSide: Side = { box: game.blue, team: blue, side: 'Blue' };
  const redSide: Side = { box: game.red, team: red, side: 'Red' };
  // Your club reads from the left and comes first, whichever side of the map it had
  const sides = game.red.tid === userTid && userTid >= 0 ? [redSide, blueSide] : [blueSide, redSide];
  const [left, right] = sides;

  const logo = (s: Side) =>
    s.team && (
      <TeamLogo abbrev={s.team.abbrev} color={s.team.color} secondaryColor={s.team.secondaryColor} icon={s.team.icon} size={16} />
    );

  const name = (p: GamePlayerBox) => (
    <span className="box-name">
      {renderName(p)}
      {p.pid === game.mvpPid && (
        <span title="Game MVP" aria-label="Game MVP" style={{ display: 'inline-flex', color: '#eab308' }}>
          <Star size={11} fill="#eab308" />
        </span>
      )}
    </span>
  );

  const player = (p: GamePlayerBox, align: '' | 'box-right') => (
    <span className={`box-player ${align}`}>
      {name(p)}
      <span className="box-muted">{p.champName}</span>
      <span>
        {p.kills}/{p.deaths}/{p.assists}
      </span>
    </span>
  );

  return (
    <div className="stack box-score">
      <div className="table-wrap">
        <table className="z-table box-table">
          <thead>
            <tr>
              <th>Team</th>
              {LINE.map((c) => (
                <th key={c.head} className="num" title={c.title}>
                  {c.head}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sides.map((s) => (
              <tr key={s.side}>
                <td>
                  <span className="box-name">
                    {logo(s)}
                    {sideName(s)}
                    {s.box.won && <span className="box-won">W</span>}
                  </span>
                </td>
                {LINE.map((c) => (
                  <td key={c.head} className="num">
                    {c.of(s.box)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {sides.map((s) => (
        <div key={s.side}>
          <div className="box-title">
            {logo(s)}
            <strong>{s.team?.name ?? s.side}</strong>
            <span className="box-muted">
              {s.side} side{s.box.won ? ' · Won' : ''}
            </span>
          </div>
          <div className="table-wrap">
            <table className="z-table box-table">
              <thead>
                <tr>
                  <th className="sticky-col">Name</th>
                  <th>Pos</th>
                  <th>Champion</th>
                  {COLUMNS.map((c) => (
                    <th key={c.head} className="num" title={c.title}>
                      {c.head}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {s.box.players.map((p) => (
                  <tr key={p.pid}>
                    <td className="sticky-col">{name(p)}</td>
                    <td style={{ color: ROLE_COLORS[p.role], fontWeight: 700 }}>{p.role}</td>
                    <td>{p.champName}</td>
                    {COLUMNS.map((c) => (
                      <td key={c.head} className="num">
                        {c.player(p)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td className="sticky-col">Total</td>
                  <td />
                  <td />
                  {COLUMNS.map((c) => (
                    <td key={c.head} className="num">
                      {c.team(s.box)}
                    </td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      ))}

      <div className="card box-card">
        <div className="box-matchup box-h2h-title">
          <span className="box-team">
            {logo(left)}
            <strong>{sideName(left)}</strong>
          </span>
          <strong>Head to head</strong>
          <span className="box-team box-right">
            <strong>{sideName(right)}</strong>
            {logo(right)}
          </span>
        </div>
        <div className="box-muted box-note">+ means {sideName(left)} ahead</div>

        <StatRows stats={TEAM_STATS} left={left.box} right={right.box} />

        {ROLES.map((role) => {
          const a = left.box.players.find((p) => p.role === role);
          const b = right.box.players.find((p) => p.role === role);
          if (!a || !b) return null;
          return (
            <div key={role} className="box-lane">
              <div className="box-matchup">
                {player(a, '')}
                <strong style={{ color: ROLE_COLORS[role] }}>{role}</strong>
                {player(b, 'box-right')}
              </div>
              <StatRows stats={PLAYER_STATS} left={a} right={b} />
            </div>
          );
        })}
      </div>
    </div>
  );
};
