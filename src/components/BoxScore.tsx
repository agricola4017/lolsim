import React, { useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import { GamePlayerBox, GameRecord, GameTeamBox, KillKind, ROLES } from '../types';
import { formatKda, formatPct } from '../utils/format';
import { MatchTeam } from '../utils/matchLookup';
import { TeamLogo } from './TeamLogo';
import { LaneCard } from './LaneCard';
import { gapOf, kdaRatio, PLAYER_STATS, ROLE_COLORS, shade, signed, Stat, thousands, whole } from './matchStats';

/**
 * A finished match as a classic box score (a line per team, then a table of players per side), with
 * a grid of gaps underneath: stats down the side, lanes across. Wide screens have room for one
 * lane in full beside the grid. Your side comes first. All the text is one size, so the numbers read
 * as easily as the names.
 */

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

/* The grid of gaps */

/** A row of the grid. Rows with no team figure leave the last column empty. */
interface Row {
  label: string;
  player: Stat<GamePlayerBox>;
  team?: (t: GameTeamBox) => number;
  group?: string;
}

const teamSum = (of: (p: GamePlayerBox) => number) => (t: GameTeamBox) => sum(t, of);
const stat = (label: string) => PLAYER_STATS.find((s) => s.label === label)!;
const row = (label: string, team?: (t: GameTeamBox) => number, group?: string): Row => ({ label, player: stat(label), team, group });

const ROWS: Row[] = [
  row('Kills', (t) => t.kills, 'Fight'),
  row('Deaths', (t) => t.deaths),
  row('Assists', (t) => t.assists),
  row('KDA', kdaRatio),
  row('Damage', (t) => t.damage),
  row('DPM', teamSum((p) => Math.round(p.dpm))),
  row('Kill part.'),
  row('Dmg taken', teamSum((p) => p.damageTaken ?? 0)),
  row('Gold', (t) => t.gold, 'Economy'),
  row('Gold at 15', teamSum((p) => p.goldDiff15)),
  row('CS', teamSum((p) => p.cs)),
  row('CS at 15', teamSum((p) => p.csAt15)),
  row('Vision', teamSum((p) => p.visionScore), 'Vision'),
  row('Wards put', teamSum((p) => p.wardsPlaced)),
  row('Wards cleared', teamSum((p) => p.wardsCleared)),
];

const KILL_KINDS: [KillKind, string][] = [
  ['gank', 'Ganks'],
  ['dive', 'Tower dives'],
  ['pick', 'Picks'],
  ['teamfight', 'Teamfights'],
];

const MORE_ROWS: Row[] = [
  { ...row('Dmg share'), group: 'More' },
  row('Solo kills', teamSum((p) => p.soloKills)),
  ...KILL_KINDS.map(([kind, label]): Row => {
    const of = (p: GamePlayerBox) => p.killKinds?.[kind] ?? 0;
    return { label, player: { label, of, show: whole, when: (p) => p.killKinds !== undefined }, team: teamSum(of) };
  }),
  row('Saves', teamSum((p) => p.saves ?? 0)),
  row('Steals', teamSum((p) => p.steals ?? 0)),
  row('MVP score'),
];

/** One square: the gap, how to shade it, and both figures for the line under the grid. */
function cellOf<T>(stat: Stat<T>, left: T, right: T, leadScale: number) {
  const a = stat.of(left);
  const b = stat.of(right);
  const value = stat.lead ? a : a - b;
  const { text, way } = gapOf(value, stat.show, stat.low);
  const scale = stat.lead ? leadScale : (Math.abs(a) + Math.abs(b)) / 2;
  return {
    // Squares are narrow, so large figures drop their decimal
    text: text.length > 5 ? text.replace(/\.\dk$/, 'k') : text,
    full: text,
    way: stat.neutral ? '' : way,
    heat: Math.abs(value) / Math.max(1, scale) / 0.6,
    values: stat.lead ? null : [stat.show(a), stat.show(b)],
  };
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
  const [more, setMore] = useState(false);
  const [picked, setPicked] = useState<{ row: string; col: number } | null>(null);
  const [chosenLane, setChosenLane] = useState<number | null>(null);
  useEffect(() => {
    setPicked(null);
    setChosenLane(null);
  }, [game.gid]);

  const lanes = ROLES.map((role) => ({
    role,
    a: left.box.players.find((p) => p.role === role),
    b: right.box.players.find((p) => p.role === role),
  })).filter((l): l is { role: (typeof ROLES)[number]; a: GamePlayerBox; b: GamePlayerBox } => Boolean(l.a && l.b));
  const rows = more ? [...ROWS, ...MORE_ROWS] : ROWS;
  // Until one is chosen, the panel shows the lane with the biggest gold gap
  const goldGaps = lanes.map(({ a, b }) => Math.abs(a.gold - b.gold));
  const shownIdx = chosenLane ?? goldGaps.indexOf(Math.max(...goldGaps));
  const shown = lanes[shownIdx];

  /** The squares of one row: a lane each, then the teams. */
  const cells = (r: Row) => [
    ...lanes.map(({ a, b }) =>
      r.player.when && !r.player.when(a) && !r.player.when(b) ? null : cellOf(r.player, a, b, a.gold * 0.15)
    ),
    r.team ? cellOf<GameTeamBox>({ ...r.player, of: r.team, when: undefined }, left.box, right.box, left.box.gold * 0.08) : null,
  ];

  const pickedRow = picked && rows.find((r) => r.label === picked.row);
  const pickedCell = pickedRow ? cells(pickedRow)[picked!.col] : null;
  const pickedNames = picked && picked.col < lanes.length
    ? [lanes[picked.col].a.ign, lanes[picked.col].b.ign]
    : [sideName(left), sideName(right)];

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

      <div className="box-gaps">
      <div className="card box-grid-card">
        <div className="box-muted box-note">Head to head · + means {sideName(left)} has more</div>
        <div className="box-key">
          {lanes.map(({ role, a, b }) => (
            <React.Fragment key={role}>
              <span>
                <strong>{a.ign}</strong> <span className="box-muted">{a.champName}</span>
              </span>
              <strong className="box-key-role" style={{ color: ROLE_COLORS[role] }}>
                {role}
              </strong>
              <span className="box-right">
                <span className="box-muted">{b.champName}</span> <strong>{b.ign}</strong>
              </span>
            </React.Fragment>
          ))}
        </div>

        <table className="box-grid">
          <thead>
            <tr>
              <th>{sideName(left)} gap</th>
              {lanes.map(({ role }) => (
                <th key={role} style={{ color: ROLE_COLORS[role] }}>
                  {role}
                </th>
              ))}
              <th>Team</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <React.Fragment key={r.label}>
                {r.group && (
                  <tr className="box-group">
                    <td colSpan={lanes.length + 2}>{r.group}</td>
                  </tr>
                )}
                <tr>
                  <td>{r.label}</td>
                  {cells(r).map((c, col) => (
                    <td key={col}>
                      {c && (
                        <button
                          type="button"
                          className={`box-cell box-delta ${c.way} ${picked?.row === r.label && picked.col === col ? 'picked' : ''}`}
                          style={shade(c.way, c.heat)}
                          onClick={() => {
                            setPicked({ row: r.label, col });
                            if (col < lanes.length) setChosenLane(col);
                          }}
                        >
                          {c.text}
                        </button>
                      )}
                    </td>
                  ))}
                </tr>
              </React.Fragment>
            ))}
          </tbody>
        </table>

        <button type="button" className="btn btn-sm box-more-btn" aria-expanded={more} onClick={() => setMore((m) => !m)}>
          {more ? 'Fewer stats' : 'More stats'}
        </button>

        <div className="box-detail" aria-live="polite">
          {pickedRow && pickedCell ? (
            <>
              <strong>{pickedRow.label}</strong>
              {pickedCell.values
                ? ` · ${pickedNames[0]} ${pickedCell.values[0]} vs ${pickedNames[1]} ${pickedCell.values[1]} · `
                : ` · ${pickedNames[0]} against ${pickedNames[1]} · `}
              <span className={`box-delta ${pickedCell.way}`}>{pickedCell.full}</span>
            </>
          ) : (
            <span className="box-muted">Tap any square to see both numbers.</span>
          )}
        </div>
      </div>

      {shown && (
        <div className="box-side lane-list">
          <div className="box-side-picks">
            {lanes.map(({ role }, i) => (
              <button
                key={role}
                type="button"
                className={`btn btn-sm ${i === shownIdx ? 'btn-primary' : ''}`}
                aria-pressed={i === shownIdx}
                onClick={() => setChosenLane(i)}
              >
                {role}
              </button>
            ))}
          </div>
          <LaneCard
            key={`${game.gid}-${shown.role}`}
            left={shown.a}
            right={shown.b}
            middle={<strong style={{ color: ROLE_COLORS[shown.role] }}>{shown.role}</strong>}
            rightTeam={sideName(right)}
            mvpPid={game.mvpPid}
            startOpen
          />
        </div>
      )}
      </div>
    </div>
  );
};
