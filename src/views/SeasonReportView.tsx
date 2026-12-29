import React, { useEffect, useMemo, useState } from 'react';
import { GameLink, Jumps, SeasonPicker, Section, Table, Tiles } from '../components/report/parts';
import { getSeasonRetirements } from '../engine/retirements';
import { ChampionLine, MIN_JUDGED_GAMES, Record2, ReportPlayer, SeasonReport, SeriesLine, buildSeasonReport } from '../engine/seasonReport';
import { getSeasonSummary, listSummarySeasons } from '../engine/seasonSummary';
import { playerLineOp } from '../engine/opggRatings';
import { listOtherWorlds, seenYears } from '../engine/otherWorld';
import { LeagueState, SeasonPlayerLine, SeasonSummary } from '../types';
import { formatSigned, ordinal } from '../utils/format';

interface Props {
  state: LeagueState;
  onSelectPlayer: (pid: number) => void;
  onSelectGame: (gid: number) => void;
  onNavigate: (view: string) => void;
  hideHeader?: boolean;
  initialSeason?: number;
}

const rec = (r: Record2) => `${r.wins}–${r.losses}`;
const kda = (p: SeasonPlayerLine) => (p.kills + p.assists) / Math.max(1, p.deaths);

export const SeasonReportView: React.FC<Props> = ({ state, onSelectPlayer, onSelectGame, onNavigate, hideHeader, initialSeason }) => {
  const seasons = useMemo(() => listSummarySeasons(state), [state]);
  const [picked, setPicked] = useState<number | undefined>(initialSeason);
  useEffect(() => {
    if (initialSeason !== undefined) setPicked(initialSeason);
  }, [initialSeason]);
  const season = picked ?? seasons[0];
  const data = useMemo(
    () => (season === undefined ? undefined : { report: buildSeasonReport(state, season), summary: getSeasonSummary(state, season) }),
    [state, season]
  );

  if (!data) {
    return (
      <div className="stack">
        <h1 className="page-title">Season review</h1>
        <div className="card">The review appears here after your first match.</div>
      </div>
    );
  }
  const { report, summary } = data;
  const awards = state.awards.find((a) => a.season === season);
  const choices = state.seasonReviews?.find((r) => r.season === season && r.tid === summary.userTid);
  const judged = report.bench.filter((b) => b.games >= MIN_JUDGED_GAMES);
  const hasWorlds = Boolean(state.worldsReports?.some((r) => r.season === season)) || [state.worlds, ...(state.worldsHistory ?? [])].some((w) => w?.season === season && w.completed);
  const otherWorldMatch = listOtherWorlds(state).find((w) => seenYears(state, w).some((y) => y.season === season));
  const player = (p: { pid: number; ign: string }) => (
    <button type="button" className="player-link" data-pid={p.pid} onClick={() => onSelectPlayer(p.pid)}>
      {p.ign}
    </button>
  );

  return (
    <div className="stack report">
      {hideHeader ? (
        <div className="row-wrap" style={{ justifyContent: 'space-between', gap: 8 }}>
          <span className="preview-sub">
            Season {season} · {summary.champion ? `${summary.champion} won the league.` : 'The story so far.'}
          </span>
          <div className="row-wrap" style={{ gap: 8 }}>
            <SeasonPicker seasons={seasons} season={season} onPick={setPicked} />
            {hasWorlds && (
              <button type="button" className="btn btn-sm btn-primary" onClick={() => onNavigate(`playoffs/review?season=${season}`)}>
                Worlds review
              </button>
            )}
            {otherWorldMatch && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onNavigate(`other_world?world=${encodeURIComponent(otherWorldMatch.id)}&season=${season}`)}
              >
                Other world ›
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="page-header">
          <div>
            <h1 className="page-title">Season {season} review</h1>
            <p className="page-subtitle">
              {summary.champion ? `${summary.champion} won the league.` : 'The season is still being played, so this is the story so far.'}
            </p>
          </div>
          <div className="row-wrap" style={{ gap: 8 }}>
            <SeasonPicker seasons={seasons} season={season} onPick={setPicked} />
            {hasWorlds && (
              <button type="button" className="btn btn-primary" onClick={() => onNavigate(`playoffs/review?season=${season}`)}>
                Worlds review
              </button>
            )}
            {otherWorldMatch && (
              <button
                type="button"
                className="btn"
                onClick={() => onNavigate(`other_world?world=${encodeURIComponent(otherWorldMatch.id)}&season=${season}`)}
              >
                Other world ›
              </button>
            )}
          </div>
        </div>
      )}

      <Jumps
        to={[
          ['sr-story', 'Story'],
          ['sr-moments', 'Moments'],
          ['sr-players', 'Players'],
          ['sr-bench', 'Bench'],
          ['sr-team', 'Team'],
          ['sr-playoffs', 'Playoffs'],
          ['sr-league', 'League'],
        ]}
      />

      <Section id="sr-story" title="How it went">
        <Tiles
          tiles={[
            ['Finish', report.place ? `${ordinal(report.place)} of ${report.teams}` : '—', report.predicted && `Predicted ${ordinal(report.predicted)}`],
            ['Record', rec(report.record), report.lastRecord && `Year before ${rec(report.lastRecord)}`],
            ['Halves', `${rec(report.firstHalf)} · ${rec(report.secondHalf)}`, 'First and second'],
            ['Streaks', `W${report.winStreak} · L${report.lossStreak}`, 'Longest runs'],
            ['Blue side', rec(report.blue)],
            ['Red side', rec(report.red)],
          ]}
        />
        <div className={report.form.length > 1 ? 'report-pair-grid' : 'stack'}>
          <div className="card report-story">
            {report.story.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
          {report.form.length > 1 && <FormChart form={report.form} onSelectGame={onSelectGame} />}
        </div>
        {choices && (
          <div className="card">
            <div className="card-title">What your choices did</div>
            <ul className="preview-list">
              {choices.lines.map((line, i) => (
                <li key={i} style={{ flexWrap: 'wrap' }}>
                  <strong style={{ flex: '0 0 100px', color: line.good === undefined ? undefined : line.good ? 'var(--accent-green)' : 'var(--accent-red)' }}>
                    {line.choice}
                  </strong>
                  <span style={{ flex: '1 1 200px' }}>{line.text}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Section>

      <Section id="sr-moments" title="Matches that mattered">
        {report.moments.length === 0 && <div className="card">No matches yet.</div>}
        <div className="preview-grid">
          {report.moments.map((m) => (
            <div key={m.label} className="card">
              <div className="card-title">
                <span>{m.label}</span>
                <span className="preview-sub">{m.stage}</span>
              </div>
              <p>
                <strong className={`pick-result ${m.won ? 'right' : 'wrong'}`}>{m.won ? 'Won' : 'Lost'}</strong> vs {m.opponent},{' '}
                {m.kills}–{m.foeKills}
              </p>
              <p className="preview-sub">{m.note}</p>
              <GameLink gid={m.gid} onSelect={onSelectGame} />
            </div>
          ))}
        </div>
      </Section>

      <Section id="sr-players" title="Your players" sub="Regular season, with the role average beside each number.">
        <div className="report-player-grid">
          {report.players.map((p) => (
            <PlayerReportCard key={p.line.pid} p={p} name={player(p.line)} onSelectGame={onSelectGame} />
          ))}
        </div>
      </Section>

      <Section id="sr-bench" title="Off the bench" sub="Your substitutes in the regular season, best first.">
        {report.bench.length === 0 && <div className="card">Nobody came off your bench.</div>}
        {report.bench.length > 0 && (
          <div className="card">
            <Table
              head={['Substitute', 'Games', 'W–L', 'KDA', 'Impact']}
              rows={report.bench.map((b) => ({
                key: b.pid,
                cells: [
                  <>
                    {player(b)} <span className="preview-sub">{b.role}</span>
                    {judged.length > 1 && b.pid === judged[0].pid && <strong style={{ color: 'var(--accent-green)' }}> Best</strong>}
                    {judged.length > 1 && b.pid === judged[judged.length - 1].pid && <strong style={{ color: 'var(--accent-red)' }}> Worst</strong>}
                  </>,
                  b.games,
                  `${b.wins}–${b.games - b.wins}`,
                  b.kda.toFixed(2),
                  b.impact === undefined ? '—' : Math.round(b.impact),
                ],
              }))}
            />
          </div>
        )}
        {report.worn.length > 0 && (
          <div className="card">
            <div className="card-title">Worn for the playoffs</div>
            <ul className="preview-list">
              {report.worn.map((w) => (
                <li key={w.pid}>
                  {player(w)}: played {w.played} of {w.total}, −{w.percent}% in the playoffs
                </li>
              ))}
            </ul>
          </div>
        )}
      </Section>

      <Section id="sr-team" title="Your team">
        <div className="report-team-grid">
          {report.ranks.length > 0 && (
            <div className="card">
              <div className="card-title">Team profile</div>
              <Table
                head={['Strength', 'You', 'League', 'Rank']}
                rows={report.ranks.map((r) => {
                  const show = (v: number) => (r.signed ? formatSigned(Math.round(v)) : v.toFixed(r.digits));
                  return {
                    key: r.label,
                    cells: [
                      r.label,
                      show(r.value),
                      show(r.average),
                      <strong style={{ color: r.rank <= 3 ? 'var(--accent-green)' : r.rank > r.of - 3 ? 'var(--accent-red)' : undefined }}>
                        {ordinal(r.rank)}
                      </strong>,
                    ],
                  };
                })}
              />
            </div>
          )}
          <div className="card">
            <div className="card-title">Head-to-head</div>
            <Table
              head={['Against', 'W–L', 'GD@15']}
              rows={report.opponents.map((o) => ({ key: o.team, cells: [o.team, rec(o), formatSigned(o.gold15)] }))}
            />
          </div>
          <Champions title="Champions your team played" lines={report.clubChampions.slice(0, 10)} />
        </div>
        {report.news.length > 0 && (
          <div className="card">
            <div className="card-title">Club news</div>
            <ul className="preview-list">
              {report.news.map((text, i) => (
                <li key={i}>{text}</li>
              ))}
            </ul>
          </div>
        )}
      </Section>

      <Section id="sr-playoffs" title="Playoffs and qualifier">
        {report.playoffs.length === 0 && <div className="card">The playoffs haven’t been played yet.</div>}
        <div className={report.playoffs.length > 0 && report.qualifier.length > 0 ? 'report-pair-grid' : 'stack'}>
          <SeriesList title="Playoffs" series={report.playoffs} onSelectGame={onSelectGame} />
          <SeriesList title="Worlds qualifier" series={report.qualifier} onSelectGame={onSelectGame} />
        </div>
      </Section>

      <League report={report} summary={summary} state={state} season={season} awards={awards} player={player} onSelectGame={onSelectGame} onNavigate={onNavigate} />
    </div>
  );
};

/** Compact wins-minus-losses sparkline with peak/low, midpoint divider, and clickable match-by-match strip. */
const FormChart: React.FC<{ form: SeasonReport['form']; onSelectGame: (gid: number) => void }> = ({ form, onSelectGame }) => {
  if (form.length === 0) return null;
  const W = 520;
  const H = 92;
  const LEFT = 28;
  const RIGHT = 10;
  const TOP = 10;
  const BOT = 12;
  const top = Math.max(1, ...form.map((f) => f.net));
  const bottom = Math.min(-1, ...form.map((f) => f.net));
  const span = Math.max(1, top - bottom);
  const x = (i: number) => LEFT + (i / Math.max(1, form.length - 1)) * (W - LEFT - RIGHT);
  const y = (v: number) => TOP + ((top - v) / span) * (H - TOP - BOT);
  const last = form[form.length - 1].net;
  const peak = form.reduce((best, f) => (f.net > best.net ? f : best), form[0]);
  const low = form.reduce((worst, f) => (f.net < worst.net ? f : worst), form[0]);
  const midIdx = form.length >= 6 ? Math.floor(form.length / 2) : -1;
  const midX = midIdx > 0 ? (x(midIdx - 1) + x(midIdx)) / 2 : -1;
  const zeroY = y(0);
  const linePts = form.map((f, i) => `${x(i)},${y(f.net)}`).join(' ');
  const areaPts = `${x(0)},${zeroY} ${linePts} ${x(form.length - 1)},${zeroY}`;
  const ticks = [top, ...(bottom < 0 && top > 0 ? [0] : []), bottom];

  return (
    <div className="card">
      <div className="card-title" style={{ marginBottom: 4, flexWrap: 'wrap', gap: 4 }}>
        <span>Form through the season</span>
        <span className="preview-sub">
          Peak {formatSigned(peak.net)} (D{peak.day}) · Low {formatSigned(low.net)} (D{low.day}) · End {formatSigned(last)}
        </span>
      </div>
      <svg
        className="report-form-svg"
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`Wins minus losses over ${form.length} matches, peak ${peak.net}, low ${low.net}, ending at ${last}`}
      >
        {ticks.map((t) => (
          <g key={t}>
            <text
              x={LEFT - 4}
              y={y(t) + 3}
              textAnchor="end"
              fontSize={9}
              fill="var(--text-muted)"
            >
              {t === 0 ? '0' : formatSigned(t)}
            </text>
          </g>
        ))}
        <line x1={LEFT} x2={W - RIGHT} y1={zeroY} y2={zeroY} stroke="var(--border-strong)" strokeDasharray="4 3" />
        {midX > 0 && (
          <g>
            <line x1={midX} x2={midX} y1={TOP - 2} y2={H - BOT + 2} stroke="var(--border-strong)" strokeDasharray="2 3" opacity={0.8} />
            <text x={midX + 3} y={TOP + 6} fontSize={8} fontWeight={700} fill="var(--text-muted)">
              H2
            </text>
          </g>
        )}
        <polygon points={areaPts} fill="var(--accent-blue)" opacity={0.09} />
        <polyline points={linePts} fill="none" stroke="var(--accent-blue)" strokeWidth={1.8} />
        {form.map((f, i) => {
          const isExtreme = f.gid === peak.gid || f.gid === low.gid;
          return (
            <circle
              key={f.gid}
              cx={x(i)}
              cy={y(f.net)}
              r={isExtreme ? 3.8 : 2.8}
              fill={f.won ? 'var(--accent-green)' : 'var(--accent-red)'}
              stroke={isExtreme ? 'var(--bg-surface)' : 'none'}
              strokeWidth={isExtreme ? 1.2 : 0}
              style={{ cursor: 'pointer' }}
              onClick={() => onSelectGame(f.gid)}
            >
              <title>{`Day ${f.day}: ${f.won ? 'Won' : 'Lost'} vs ${f.opponent} (${formatSigned(f.net)})`}</title>
            </circle>
          );
        })}
      </svg>
      <div className="report-form-strip" aria-label="Match-by-match results">
        {form.map((f) => (
          <button
            key={f.gid}
            type="button"
            className={`form-chip ${f.won ? 'win' : 'loss'}`}
            title={`Day ${f.day}: ${f.won ? 'Won' : 'Lost'} vs ${f.opponent} (net ${formatSigned(f.net)}) — open box score`}
            onClick={() => onSelectGame(f.gid)}
          >
            {f.won ? 'W' : 'L'} {f.opponent}
          </button>
        ))}
      </div>
    </div>
  );
};

const PlayerReportCard: React.FC<{ p: ReportPlayer; name: React.ReactNode; onSelectGame: (gid: number) => void }> = ({
  p,
  name,
  onSelectGame,
}) => {
  const { line, rolePar } = p;
  const stat = (label: string, value: number, par: number, show: (v: number) => string, playoffs?: number) => (
    <tr>
      <td>{label}</td>
      <td className="num">
        <strong className={`pick-result ${value >= par ? 'right' : 'wrong'}`}>{show(value)}</strong>
      </td>
      <td className="num">{show(par)}</td>
      <td className="num">{playoffs === undefined ? '—' : show(playoffs)}</td>
    </tr>
  );
  const po = p.playoffs;
  return (
    <div className="card">
      <div className="card-title">
        <span>
          {line.role} · {name}
        </span>
        <span className="preview-sub">{p.rank ? `${ordinal(p.rank)} of ${p.of} at ${line.role}` : `${line.gp} ${line.gp === 1 ? 'game' : 'games'}`}</span>
      </div>
      <p>
        {line.wins}–{line.gp - line.wins} in {line.gp} {line.gp === 1 ? 'game' : 'games'} · {line.kills}/{line.deaths}/{line.assists}
      </p>
      {p.awards.length > 0 && <p style={{ color: 'var(--accent-amber)', fontWeight: 700 }}>{p.awards.join(' · ')}</p>}
      <div className="table-wrap" style={{ marginBottom: 8 }}>
        <table className="z-table" style={{ width: '100%' }}>
          <thead>
            <tr>
              <th>Stat</th>
              <th className="num">Season</th>
              <th className="num">Role avg</th>
              <th className="num">Playoffs</th>
            </tr>
          </thead>
          <tbody>
            {stat('KDA', kda(line), rolePar.kda, (v) => v.toFixed(2), po && kda(po))}
            {stat('DPM', line.dpm, rolePar.dpm, (v) => String(Math.round(v)), po?.dpm)}
            {stat('Gold diff @15', line.gd15, rolePar.gd15, (v) => formatSigned(Math.round(v)), po?.gd15)}
            {stat('Kill part.', line.kp, rolePar.kp, (v) => `${Math.round(v * 100)}%`, po?.kp)}
          </tbody>
        </table>
      </div>
      <p className="preview-sub">
        Most played: {p.champions.map((c) => `${c.name} ${c.wins}–${c.games - c.wins}`).join(', ')}
      </p>
      {p.best && (
        <p className="preview-sub">
          Best game: {p.best.k}/{p.best.d}/{p.best.a} vs {p.best.opponent} ({p.best.stage}){' '}
          <GameLink gid={p.best.gid} onSelect={onSelectGame} />
        </p>
      )}
      {p.change && (
        <p className="preview-sub">
          After the season: <strong>{p.change.from} → {p.change.to} OVR</strong>. {p.change.note}
        </p>
      )}
    </div>
  );
};

const Champions: React.FC<{ title: string; lines: ChampionLine[]; bans?: boolean }> = ({ title, lines, bans }) =>
  lines.length === 0 ? null : (
    <div className="card">
      <div className="card-title">{title}</div>
      <Table
        head={bans ? ['Champion', 'Games', 'Win %', 'Bans'] : ['Champion', 'Games', 'Win %']}
        rows={lines.map((c) => ({
          key: c.name,
          cells: [c.name, c.games, c.games ? `${Math.round((c.wins / c.games) * 100)}%` : '—', ...(bans ? [c.bans] : [])],
        }))}
      />
    </div>
  );

const SeriesList: React.FC<{ title: string; series: SeriesLine[]; onSelectGame: (gid: number) => void }> = ({
  title,
  series,
  onSelectGame,
}) =>
  series.length === 0 ? null : (
    <div className="card">
      <div className="card-title">{title}</div>
      {series.map((s) => (
        <details key={s.id} className="report-series" open={s.yours}>
          <summary>
            <span className="preview-sub">{s.round}</span>
            <strong>
              {s.home} {s.score} {s.away}
            </strong>
          </summary>
          {s.games.map((g, i) => (
            <p key={g.gid}>
              Game {i + 1}: {g.won ? s.home : s.away} won · kills {g.kills}–{g.foeKills} · {Math.round(g.minutes)} min{' '}
              <GameLink gid={g.gid} onSelect={onSelectGame} />
            </p>
          ))}
        </details>
      ))}
    </div>
  );

const League: React.FC<{
  report: SeasonReport;
  summary: SeasonSummary;
  state: LeagueState;
  season: number;
  awards: LeagueState['awards'][number] | undefined;
  player: (p: { pid: number; ign: string }) => React.ReactNode;
  onSelectGame: (gid: number) => void;
  onNavigate: (view: string) => void;
}> = ({ report, summary, state, season, awards, player, onSelectGame, onNavigate }) => {
  const abbrev = (tid: number) => state.teams.find((t) => t.tid === tid)?.abbrev ?? '???';
  const retirements = getSeasonRetirements(state, season);
  const featuredRet = [...retirements.hofClass, ...retirements.notable];
  const all = summary.players.regular;
  const minGames = Math.ceil(Math.max(0, ...all.map((p) => p.gp)) * 0.4);
  const qualified = all.filter((p) => p.gp >= minGames);
  const leaders: [string, (p: SeasonPlayerLine) => number, (v: number) => string][] = [
    ['KDA', kda, (v) => v.toFixed(2)],
    ['DPM', (p) => p.dpm, (v) => String(Math.round(v))],
    ['CS/min', (p) => p.csm, (v) => v.toFixed(1)],
    ['Gold diff @15', (p) => p.gd15, (v) => formatSigned(Math.round(v))],
    ['Kills', (p) => p.kills, String],
    ['OP', playerLineOp, (v) => v.toFixed(1)],
  ];
  return (
    <Section id="sr-league" title="Around the league">
      <div className="report-pair-grid">
        <div className="card">
          <div className="card-title">Standings</div>
          <Table
            head={['Team', 'Record', 'Gold @15', 'Playoffs']}
            text={[3]}
            rows={summary.teams.map((t, i) => ({
              key: t.tid,
              mine: t.tid === summary.userTid,
              cells: [`${i + 1}. ${t.abbrev}`, `${t.wins}–${t.losses}`, formatSigned(t.gold15), t.finish],
            }))}
          />
        </div>
        <div className="stack">
          {awards && (
            <div className="card">
              <div className="card-title">Awards</div>
              {summary.awards.map((a) => (
                <div key={a.label} className="home-award">
                  <span className="preview-sub">{a.label}</span>
                  <span>
                    {player(a)} <span className="preview-sub">{a.team}</span>
                  </span>
                </div>
              ))}
              {([['1st team', awards.allLeagueFirst], ['2nd team', awards.allLeagueSecond], ['3rd team', awards.allLeagueThird]] as const).map(
                ([label, list]) => (
                  <div key={label} className="home-award">
                    <span className="preview-sub">{label}</span>
                    <span>
                      {list.map((r, i) => (
                        <React.Fragment key={r.pid}>
                          {i > 0 && ', '}
                          {player(r)} <span className="preview-sub">{abbrev(r.tid)}</span>
                        </React.Fragment>
                      ))}
                    </span>
                  </div>
                )
              )}
            </div>
          )}
          {retirements.total > 0 && (
            <div className="card stack" style={{ gap: 6 }}>
              <div className="card-title" style={{ marginBottom: 0 }}>
                <span>Retirements &amp; Hall of Fame</span>
                <button type="button" className="player-link" style={{ fontSize: 12 }} onClick={() => onNavigate('awards/hof')}>
                  Awards &amp; HOF ›
                </button>
              </div>
              {featuredRet.length === 0 ? (
                <p className="preview-sub">
                  {retirements.others.map((r, i) => (
                    <React.Fragment key={r.pid}>
                      {i > 0 && ', '}
                      {player(r)} ({r.role}, {r.age})
                    </React.Fragment>
                  ))}
                </p>
              ) : (
                featuredRet.slice(0, 6).map((r) => (
                  <div key={r.pid} className={`retirement-card${r.hof ? ' retirement-hof' : ''}`}>
                    <div className="row-wrap" style={{ justifyContent: 'space-between', gap: 6 }}>
                      <span className="row-wrap" style={{ gap: 6 }}>
                        {player(r)}
                        <span className="preview-sub">
                          {r.role} · Age {r.age}
                        </span>
                        {r.hof && (
                          <span className="badge" style={{ background: 'rgba(245, 158, 11, 0.2)', color: 'var(--accent-amber)', fontSize: 10 }}>
                            HOF {r.hofScore.toFixed(1)}
                          </span>
                        )}
                      </span>
                      <span className="preview-sub">{r.gp} GP</span>
                    </div>
                    {r.blurb && <p className="retirement-blurb">{r.blurb}</p>}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
      <div className="preview-grid">
        {leaders.map(([label, of, show]) => (
          <div key={label} className="card">
            <div className="card-title">{label}</div>
            <ol className="preview-list">
              {[...qualified]
                .sort((a, b) => of(b) - of(a))
                .slice(0, 5)
                .map((p) => (
                  <li key={p.pid}>
                    {player(p)}
                    <span className="preview-sub">{p.team}</span>
                    <strong style={{ marginLeft: 'auto' }}>{show(of(p))}</strong>
                  </li>
                ))}
            </ol>
          </div>
        ))}
      </div>
      <div className="grid-2">
        <div className="card">
          <div className="card-title">Best single games</div>
          <ul className="preview-list">
            {summary.records.map((r) => (
              <li key={r.label}>
                <span style={{ flexBasis: '100%' }} className="preview-sub">{r.label}</span>
                <strong>{r.label.includes('OP') ? r.value.toFixed(1) : r.value.toLocaleString('en-US')}</strong>
                {player(r)}
                <span className="preview-sub">{r.team} vs {r.opponent}</span>
                <GameLink gid={r.gid} onSelect={onSelectGame} />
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
                <GameLink gid={u.gid} onSelect={onSelectGame} />
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className={summary.picks ? 'report-pair-grid' : 'stack'}>
        <Champions title="The meta: most picked champions" lines={report.leagueChampions.slice(0, 12)} bans />
        {summary.picks && (
          <div className="card">
            <div className="card-title">How the analysts did</div>
            <ul className="preview-list">
              {summary.picks.map((p) => (
                <li key={p.name}>
                  <span style={{ minWidth: 100 }}>{p.name}</span>
                  <span>picked {p.champion}</span>
                  {p.championRight !== undefined && (
                    <span className={`pick-result ${p.championRight ? 'right' : 'wrong'}`}>{p.championRight ? '✓ Right' : '✗ Wrong'}</span>
                  )}
                  {p.matchPct !== undefined && <span className="preview-sub">{p.matchPct}% of matches</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Section>
  );
};
