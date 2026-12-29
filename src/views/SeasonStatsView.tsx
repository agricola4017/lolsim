import React, { useEffect, useMemo, useState } from 'react';
import { getSeasonSummary, listSummarySeasons } from '../engine/seasonSummary';
import { playerLineOp } from '../engine/opggRatings';
import { LeagueState, Role, ROLES, SeasonPlayerLine, SeasonSummary } from '../types';
import { formatSigned, ordinal } from '../utils/format';

interface Props {
  state: LeagueState;
  onSelectPlayer: (pid: number) => void;
  onSelectTeam: (tid: number) => void;
  onSelectGame: (gid: number) => void;
  hideHeader?: boolean;
  initialSeason?: number;
}

const TABS = ['Overview', 'Teams', 'Players', 'Leaders', 'Your roster'] as const;
type Tab = (typeof TABS)[number];

type Stage = keyof SeasonSummary['players'];
const STAGES: [Stage, string][] = [
  ['regular', 'Regular season'],
  ['playoffs', 'Playoffs'],
  ['worlds', 'Worlds'],
];

const kda = (p: SeasonPlayerLine) => (p.kills + p.assists) / Math.max(1, p.deaths);

/** The player stats shown in tables, on leader boards and against the roster. */
const STATS: { key: string; label: string; of: (p: SeasonPlayerLine) => number; show: (v: number) => string }[] = [
  { key: 'kda', label: 'KDA', of: kda, show: (v) => v.toFixed(2) },
  { key: 'dpm', label: 'DPM', of: (p) => p.dpm, show: (v) => String(Math.round(v)) },
  { key: 'csm', label: 'CS/min', of: (p) => p.csm, show: (v) => v.toFixed(1) },
  { key: 'gd15', label: 'Gold diff @15', of: (p) => p.gd15, show: (v) => formatSigned(Math.round(v)) },
  { key: 'kp', label: 'Kill part.', of: (p) => p.kp, show: (v) => `${Math.round(v * 100)}%` },
  { key: 'op', label: 'OP', of: playerLineOp, show: (v) => v.toFixed(1) },
];

export const SeasonStatsView: React.FC<Props> = ({ state, onSelectPlayer, onSelectTeam, onSelectGame, hideHeader, initialSeason }) => {
  const seasons = useMemo(() => listSummarySeasons(state), [state]);
  const [picked, setPicked] = useState<number | undefined>(initialSeason);
  useEffect(() => {
    if (initialSeason !== undefined) setPicked(initialSeason);
  }, [initialSeason]);
  const [tab, setTab] = useState<Tab>('Overview');
  // A season that has just begun has nothing in it yet, so the last finished one opens first
  const season = picked ?? seasons[0] ?? state.season;
  const summary = useMemo(() => getSeasonSummary(state, season), [state, season]);

  const playerLink = (p: { pid: number; ign: string }) => (
    <button type="button" className="player-link" data-pid={p.pid} onClick={() => onSelectPlayer(p.pid)}>
      {p.ign}
    </button>
  );
  const gameLink = (gid: number) => (
    <button type="button" className="player-link" onClick={() => onSelectGame(gid)}>
      Match
    </button>
  );

  if (seasons.length === 0) {
    return (
      <div className="stack">
        <h1 className="page-title">Season Stats</h1>
        <div className="card">Stats appear here after the first match.</div>
      </div>
    );
  }

  return (
    <div className="stack">
      {hideHeader ? (
        seasons.length > 1 && (
          <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
            <span className="preview-sub">
              {summary.champion ? `${summary.champion} won the league.` : 'The season is still being played.'}
            </span>
            <select
              className="select"
              aria-label="Season"
              value={season}
              onChange={(e) => setPicked(Number(e.target.value))}
            >
              {seasons.map((s) => (
                <option key={s} value={s}>
                  Season {s}
                </option>
              ))}
            </select>
          </div>
        )
      ) : (
        <div className="page-header">
          <div>
            <h1 className="page-title">Season {season} Stats</h1>
            <p className="page-subtitle">
              {summary.champion ? `${summary.champion} won the league.` : 'The season is still being played.'}
            </p>
          </div>
          {seasons.length > 1 && (
            <select
              className="select"
              aria-label="Season"
              value={season}
              onChange={(e) => setPicked(Number(e.target.value))}
            >
              {seasons.map((s) => (
                <option key={s} value={s}>
                  Season {s}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      <div className="tabs" role="tablist" aria-label="Season stats">
        {TABS.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            className={`tab-btn ${tab === t ? 'active' : ''}`}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === 'Overview' && <Overview summary={summary} playerLink={playerLink} />}
      {tab === 'Teams' && <Teams summary={summary} onSelectTeam={onSelectTeam} />}
      {tab === 'Players' && <Players summary={summary} playerLink={playerLink} />}
      {tab === 'Leaders' && <Leaders summary={summary} playerLink={playerLink} gameLink={gameLink} />}
      {tab === 'Your roster' && <Roster state={state} summary={summary} playerLink={playerLink} />}
    </div>
  );
};

type PlayerLink = (p: { pid: number; ign: string }) => React.ReactNode;

const Overview: React.FC<{ summary: SeasonSummary; playerLink: PlayerLink }> = ({ summary, playerLink }) => {
  const mine = summary.userFinish;
  return (
    <>
      <div className="grid-3">
        <div className="kpi-tile">
          <div className="kpi-label">Champion</div>
          <div className="kpi-val" style={{ fontSize: 17 }}>{summary.champion ?? 'Not decided'}</div>
        </div>
        <div className="kpi-tile">
          <div className="kpi-label">World champion</div>
          <div className="kpi-val" style={{ fontSize: 17 }}>{summary.worldsChampion ?? 'Not decided'}</div>
          <div className="kpi-sub">{summary.worldsResult && `Your team: ${summary.worldsResult}`}</div>
        </div>
        <div className="kpi-tile">
          <div className="kpi-label">Your finish</div>
          <div className="kpi-val" style={{ fontSize: 17 }}>
            {mine ? `${ordinal(mine.place)}, ${mine.wins}–${mine.losses}` : 'No matches'}
          </div>
          <div className="kpi-sub">{mine?.playoffs}</div>
        </div>
      </div>
      <div className="grid-2">
        <div className="card">
          <div className="card-title">Awards</div>
          <ul className="preview-list">
            {summary.awards.length === 0 && <li>Awards are given when the playoffs end.</li>}
            {summary.awards.map((a) => (
              <li key={a.label}>
                <span style={{ minWidth: 130 }}>{a.label}</span>
                {playerLink(a)}
                <span className="preview-sub">{a.team}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="card">
          <div className="card-title">Analyst picks graded</div>
          <ul className="preview-list">
            {!summary.picks && <li>No picks were made for this season.</li>}
            {summary.picks?.map((p) => (
              <li key={p.name}>
                <span style={{ minWidth: 110 }}>{p.name}</span>
                <span>picked {p.champion}</span>
                {p.championRight !== undefined && (
                  <span className={`pick-result ${p.championRight ? 'right' : 'wrong'}`}>
                    {p.championRight ? '✓ Right' : '✗ Wrong'}
                  </span>
                )}
                {p.matchPct !== undefined && <span className="preview-sub">{p.matchPct}% of matches right</span>}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </>
  );
};

const Teams: React.FC<{ summary: SeasonSummary; onSelectTeam: (tid: number) => void }> = ({
  summary,
  onSelectTeam,
}) => (
  <div className="table-wrap">
    <table className="z-table">
      <thead>
        <tr>
          <th className="sticky-col">Team</th>
          <th className="num">Record</th>
          <th className="num">Gold @15</th>
          <th className="num">Dragons</th>
          <th className="num">Heralds</th>
          <th className="num">Barons</th>
          <th className="num">Towers</th>
          <th className="num">Game length</th>
          <th className="num">Blue side</th>
          <th className="num">Red side</th>
          <th>Playoffs</th>
        </tr>
      </thead>
      <tbody>
        {summary.teams.map((t) => (
          <tr key={t.tid} className={t.tid === summary.userTid ? 'row-user' : ''}>
            <td className="sticky-col">
              <span className="team-dot" style={{ background: t.color, marginRight: 6 }} />
              <button type="button" className="player-link" onClick={() => onSelectTeam(t.tid)}>
                {t.abbrev}
              </button>
            </td>
            <td className="num">{t.wins}–{t.losses}</td>
            <td className="num">{formatSigned(t.gold15)}</td>
            <td className="num">{t.dragons.toFixed(1)}</td>
            <td className="num">{t.heralds.toFixed(1)}</td>
            <td className="num">{t.barons.toFixed(1)}</td>
            <td className="num">{t.towers.toFixed(1)}</td>
            <td className="num">{Math.round(t.minutes)} min</td>
            <td className="num">{t.blueWins}–{t.blueGames - t.blueWins}</td>
            <td className="num">{t.redWins}–{t.redGames - t.redWins}</td>
            <td>{t.finish}</td>
          </tr>
        ))}
      </tbody>
    </table>
    <p className="preview-sub" style={{ padding: '0 10px' }}>
      Regular season only. Objectives and gold are averages per game.
    </p>
  </div>
);

const Players: React.FC<{ summary: SeasonSummary; playerLink: PlayerLink }> = ({ summary, playerLink }) => {
  const [stage, setStage] = useState<Stage>('regular');
  const [role, setRole] = useState<Role | 'All'>('All');
  const [sort, setSort] = useState('op');
  const stat = STATS.find((s) => s.key === sort);
  const sortValue = (p: SeasonPlayerLine) => (stat ? stat.of(p) : p.gp);
  const rows = summary.players[stage]
    .filter((p) => role === 'All' || p.role === role)
    .sort((a, b) => sortValue(b) - sortValue(a));

  const header = (key: string, label: string) => (
    <th key={key} className="sortable num" aria-sort={sort === key ? 'descending' : undefined} onClick={() => setSort(key)}>
      {label}
      {sort === key ? ' ▾' : ''}
    </th>
  );

  return (
    <>
      <div className="row-wrap">
        <select className="select" aria-label="Stage" value={stage} onChange={(e) => setStage(e.target.value as Stage)}>
          {STAGES.map(([id, label]) => (
            <option key={id} value={id}>{label}</option>
          ))}
        </select>
        <select className="select" aria-label="Role" value={role} onChange={(e) => setRole(e.target.value as Role | 'All')}>
          <option value="All">All roles</option>
          {ROLES.map((r) => (
            <option key={r} value={r}>{r}</option>
          ))}
        </select>
      </div>
      {rows.length === 0 ? (
        <div className="card">No matches in this stage.</div>
      ) : (
        <div className="table-wrap">
          <table className="z-table">
            <thead>
              <tr>
                <th className="sticky-col">Player</th>
                <th>Role</th>
                <th>Team</th>
                {header('gp', 'Games')}
                <th className="num">K / D / A</th>
                {STATS.map((s) => header(s.key, s.label))}
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.pid} className={p.tid === summary.userTid ? 'row-user' : ''}>
                  <td className="sticky-col">{playerLink(p)}</td>
                  <td>{p.role}</td>
                  <td>{p.team}</td>
                  <td className="num">{p.gp}</td>
                  <td className="num">{p.kills} / {p.deaths} / {p.assists}</td>
                  {STATS.map((s) => (
                    <td key={s.key} className="num">{s.show(s.of(p))}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
};

const Leaders: React.FC<{
  summary: SeasonSummary;
  playerLink: PlayerLink;
  gameLink: (gid: number) => React.ReactNode;
}> = ({ summary, playerLink, gameLink }) => {
  const all = summary.players.regular;
  // A few great games shouldn't top a board
  const minGames = Math.ceil(Math.max(0, ...all.map((p) => p.gp)) * 0.4);
  const qualified = all.filter((p) => p.gp >= minGames);
  return (
    <>
      <div className="preview-grid">
        {STATS.map((s) => (
          <div key={s.key} className="card">
            <div className="card-title">{s.label}</div>
            <ol className="preview-list">
              {[...qualified]
                .sort((a, b) => s.of(b) - s.of(a))
                .slice(0, 5)
                .map((p) => (
                  <li key={p.pid}>
                    {playerLink(p)}
                    <span className="preview-sub">{p.team}</span>
                    <strong style={{ marginLeft: 'auto' }}>{s.show(s.of(p))}</strong>
                  </li>
                ))}
            </ol>
          </div>
        ))}
      </div>
      <p className="preview-sub">Regular season, at least {minGames} games.</p>
      <div className="grid-2">
        <div className="card">
          <div className="card-title">Best single games</div>
          <ul className="preview-list">
            {summary.records.map((r) => (
              <li key={r.label}>
                <span style={{ flexBasis: '100%' }} className="preview-sub">{r.label}</span>
                <strong>{r.label.includes('OP') ? r.value.toFixed(1) : r.value.toLocaleString('en-US')}</strong>
                {playerLink(r)}
                <span className="preview-sub">{r.team} vs {r.opponent}</span>
                {gameLink(r.gid)}
              </li>
            ))}
          </ul>
        </div>
        <div className="card">
          <div className="card-title">Biggest upsets</div>
          <ul className="preview-list">
            {summary.upsets.length === 0 && <li>No match odds were recorded.</li>}
            {summary.upsets.map((u) => (
              <li key={u.gid}>
                <strong>{u.winner} beat {u.loser}</strong>
                <span className="preview-sub">given {u.chance}% · {u.stage}</span>
                {gameLink(u.gid)}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </>
  );
};

const Roster: React.FC<{ state: LeagueState; summary: SeasonSummary; playerLink: PlayerLink }> = ({
  state,
  summary,
  playerLink,
}) => {
  const all = summary.players.regular;
  const before = useMemo(
    () => getSeasonSummary(state, summary.season - 1).players.regular,
    [state, summary.season]
  );
  const mine = all
    .filter((p) => p.tid === summary.userTid)
    .sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role) || b.gp - a.gp);
  if (mine.length === 0) return <div className="card">Your team played no matches this season.</div>;

  return (
    <div className="preview-grid">
      {mine.map((p) => {
        const peers = all.filter((o) => o.role === p.role);
        const last = before.find((o) => o.pid === p.pid);
        return (
          <div key={p.pid} className="card">
            <div className="card-title">
              <span>
                {p.role} · {playerLink(p)}
              </span>
              <span className="preview-sub">{p.gp} games</span>
            </div>
            <table className="z-table" style={{ width: '100%' }}>
              <thead>
                <tr>
                  <th>Stat</th>
                  <th className="num">Season</th>
                  <th className="num">{p.role} average</th>
                  <th className="num">Year before</th>
                </tr>
              </thead>
              <tbody>
                {STATS.map((s) => {
                  const par = peers.reduce((sum, o) => sum + s.of(o), 0) / peers.length;
                  return (
                    <tr key={s.key}>
                      <td>{s.label}</td>
                      <td className="num">
                        <strong>{s.show(s.of(p))}</strong>{' '}
                        <span className={`pick-result ${s.of(p) >= par ? 'right' : 'wrong'}`}>
                          {s.of(p) >= par ? '▲' : '▼'}
                        </span>
                      </td>
                      <td className="num">{s.show(par)}</td>
                      <td className="num">{last ? s.show(s.of(last)) : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
};
