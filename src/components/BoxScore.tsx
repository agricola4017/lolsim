import React, { useState } from 'react';
import { Star } from 'lucide-react';
import { GamePlayerBox, GameRecord, GameTeamBox, Role } from '../types';
import { formatKda, formatPct, formatSigned } from '../utils/format';
import { MatchTeam } from '../utils/matchLookup';
import { TeamLogo } from './TeamLogo';

/** A finished match as one short table per side, narrow enough to read on a phone without scrolling. */

const ROLE_COLORS: Record<Role, string> = {
  TOP: '#d97706',
  JGL: '#059669',
  MID: '#2563eb',
  ADC: '#dc2626',
  SUP: '#7c3aed',
};

const thousands = (v: number) => (Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(Math.round(v)));
const signedThousands = (v: number) => (v > 0 ? `+${thousands(v)}` : thousands(v));
const sum = (box: GameTeamBox, of: (p: GamePlayerBox) => number) => box.players.reduce((n, p) => n + of(p), 0);

interface Column {
  head: string;
  title: string;
  player: (p: GamePlayerBox) => string;
  team: (t: GameTeamBox) => string;
}

const BASIC: Column[] = [
  { head: 'K/D/A', title: 'Kills, deaths, assists', player: (p) => `${p.kills}/${p.deaths}/${p.assists}`, team: (t) => `${t.kills}/${t.deaths}/${t.assists}` },
  { head: 'CS', title: 'Creep score', player: (p) => String(p.cs), team: (t) => String(sum(t, (p) => p.cs)) },
  { head: 'Gold', title: 'Gold earned', player: (p) => thousands(p.gold), team: (t) => thousands(t.gold) },
  { head: 'Dmg', title: 'Damage to champions', player: (p) => thousands(p.damage), team: (t) => thousands(t.damage) },
];

const MORE: Column[] = [
  { head: 'KDA', title: 'Kills and assists per death', player: (p) => formatKda(p.kills, p.deaths, p.assists), team: (t) => formatKda(t.kills, t.deaths, t.assists) },
  { head: 'GD@15', title: 'Gold lead over the lane opponent at 15 minutes', player: (p) => signedThousands(p.goldDiff15), team: (t) => signedThousands(sum(t, (p) => p.goldDiff15)) },
  { head: 'KP', title: 'Kill participation', player: (p) => formatPct(p.kp, 0), team: () => '' },
  { head: 'Vis', title: 'Vision score', player: (p) => String(p.visionScore), team: (t) => String(sum(t, (p) => p.visionScore)) },
];

export const BoxScore: React.FC<{
  game: GameRecord;
  blue?: MatchTeam;
  red?: MatchTeam;
  userTid: number;
  renderName: (p: GamePlayerBox) => React.ReactNode;
}> = ({ game, blue, red, userTid, renderName }) => {
  const [more, setMore] = useState(false);
  const columns = more ? MORE : BASIC;
  const blueSide = { box: game.blue, team: blue, side: 'Blue' };
  const redSide = { box: game.red, team: red, side: 'Red' };
  // Your club comes first, whichever side of the map it had
  const sides = game.red.tid === userTid && userTid >= 0 ? [redSide, blueSide] : [blueSide, redSide];

  return (
    <div className="stack">
      <div className="box-switch">
        {([['Basics', false], ['More stats', true]] as const).map(([label, value]) => (
          <button
            key={label}
            type="button"
            className={`btn btn-sm ${more === value ? 'btn-primary' : ''}`}
            aria-pressed={more === value}
            onClick={() => setMore(value)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="box-sides">
        {sides.map(({ box, team, side }) => (
          <div key={side} className="card box-card">
            <div className="box-head">
              {team && (
                <TeamLogo abbrev={team.abbrev} color={team.color} secondaryColor={team.secondaryColor} icon={team.icon} size={22} />
              )}
              <strong>{team?.abbrev ?? side}</strong>
              <span className="preview-sub">
                {side} side{box.won ? ' · Won' : ''}
              </span>
              <span className="preview-sub box-objectives">
                Towers {box.towers} · Dragons {box.dragons} · Barons {box.barons}
              </span>
            </div>
            <table className="box-table">
              <thead>
                <tr>
                  <th>Player</th>
                  {columns.map((c) => (
                    <th key={c.head} title={c.title}>
                      {c.head}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {box.players.map((p) => (
                  <tr key={p.pid}>
                    <td>
                      <span className="box-name">
                        {renderName(p)}
                        {p.pid === game.mvpPid && (
                          <span title="Game MVP" aria-label="Game MVP" style={{ display: 'inline-flex', color: '#eab308' }}>
                            <Star size={12} fill="#eab308" />
                          </span>
                        )}
                      </span>
                      <span className="box-champ">
                        <b style={{ color: ROLE_COLORS[p.role] }}>{p.role}</b> {p.champName}
                      </span>
                    </td>
                    {columns.map((c) => (
                      <td key={c.head}>{c.player(p)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td>Team</td>
                  {columns.map((c) => (
                    <td key={c.head}>{c.team(box)}</td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
        ))}
      </div>
    </div>
  );
};
