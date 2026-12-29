import React, { useEffect, useMemo, useState } from 'react';
import { GameLink, Jumps, SeasonPicker, Section, Table, Tiles } from '../components/report/parts';
import { Record2 } from '../engine/seasonReport';
import { playerLineOp } from '../engine/opggRatings';
import { worldsPlace, worldsReward } from '../engine/worldsFinish';
import { isSwiss } from '../engine/worldsFormat';
import { getWorldsReport, listWorldsSeasons, WorldsReport, WorldsRunSeries } from '../engine/worldsReport';
import { LeagueState, SeasonPlayerLine } from '../types';
import { formatSigned, ordinal } from '../utils/format';
import { findGame } from '../utils/matchLookup';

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

export const WorldsReportView: React.FC<Props> = ({ state, onSelectPlayer, onSelectGame, onNavigate, hideHeader, initialSeason }) => {
  const seasons = useMemo(() => listWorldsSeasons(state), [state]);
  const [picked, setPicked] = useState<number | undefined>(initialSeason);
  useEffect(() => {
    if (initialSeason !== undefined) setPicked(initialSeason);
  }, [initialSeason]);
  const season = picked ?? seasons[0];
  const report = useMemo(() => (season === undefined ? undefined : getWorldsReport(state, season)), [state, season]);

  if (!report) {
    return (
      <div className="stack">
        <h1 className="page-title">Worlds review</h1>
        <div className="card">The review appears here once a World Championship has finished.</div>
      </div>
    );
  }

  const leaguePids = new Set(state.players.map((p) => p.pid));
  // International players have no page of their own
  const name = (p: { pid: number; ign: string }) =>
    leaguePids.has(p.pid) ? (
      <button type="button" className="player-link" data-pid={p.pid} onClick={() => onSelectPlayer(p.pid)}>
        {p.ign}
      </button>
    ) : (
      <strong data-hover-pid={p.pid}>{p.ign}</strong>
    );
  // Old matches are dropped to keep saves small, so only link the ones still here
  const link = (gid: number) => (findGame(state, gid) ? <GameLink gid={gid} onSelect={onSelectGame} /> : null);
  const you = report.you;

  return (
    <div className="stack report">
      {hideHeader ? (
        <div className="row-wrap" style={{ justifyContent: 'space-between', gap: 8 }}>
          <span className="preview-sub">
            Worlds {report.season} · {report.champion} are world champions.
          </span>
          <div className="row-wrap" style={{ gap: 8 }}>
            <SeasonPicker seasons={seasons} season={season} onPick={setPicked} />
            <button type="button" className="btn btn-sm" onClick={() => onNavigate(`stats/review?season=${season}`)}>
              Season review
            </button>
          </div>
        </div>
      ) : (
        <div className="page-header">
          <div>
            <h1 className="page-title">Worlds {report.season} review</h1>
            <p className="page-subtitle">{report.champion} are world champions.</p>
          </div>
          <div className="row-wrap" style={{ gap: 8 }}>
            <SeasonPicker seasons={seasons} season={season} onPick={setPicked} />
            <button type="button" className="btn" onClick={() => onNavigate(`stats/review?season=${season}`)}>
              Season review
            </button>
          </div>
        </div>
      )}

      <Jumps
        to={[
          ['wr-story', 'Story'],
          ...(you ? ([['wr-run', 'Your run'], ['wr-players', 'Players']] as [string, string][]) : []),
          ['wr-final', 'Final'],
          ['wr-field', 'Field'],
          ['wr-stats', 'Stats'],
          ['wr-history', 'History'],
        ]}
      />

      <Section id="wr-story" title="The story">
        <div className="card report-story">
          {report.story.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
        <Tiles
          tiles={[
            ['Champions', report.champion, report.championRegion],
            ['Finals MVP', report.finalsMvp ?? '—'],
            ['Your finish', you ? (you.place === 1 ? 'Champions' : you.label) : 'Did not qualify', you && `${ordinal(you.place)} of ${report.field.length}`],
            ...(you
              ? ([
                  ['Your series', rec(you.series), `Games ${rec(you.games)}`],
                  ['Your five', `${you.ovr} OVR`, `Field best ${Math.max(...report.field.map((t) => t.ovr))}`],
                ] as [string, React.ReactNode, React.ReactNode][])
              : []),
          ]}
        />
        {report.partial && (
          <p className="preview-sub">Some matches from this Worlds are no longer saved, so game and player numbers cover only the ones that are.</p>
        )}
      </Section>

      {you && (
        <Section id="wr-run" title="Your run" sub="Every series, game by game. Gold is your lead at 15 minutes.">
          {report.run.map((s) => (
            <RunCard key={s.id} s={s} link={link} />
          ))}
        </Section>
      )}

      {you && report.players.length > 0 && (
        <Section id="wr-players" title="Your players at Worlds" sub="Against their own regular season.">
          <div className="report-player-grid">
            {report.players.map(({ worlds: w, season: s }) => (
              <PlayerCompare key={w.pid} w={w} s={s} name={name(w)} />
            ))}
          </div>
        </Section>
      )}

      <Section id="wr-final" title="The final">
        {report.final ? <RunCard s={report.final} link={link} neutral /> : <div className="card">No final on record.</div>}
        <div className="card">
          <div className="card-title">The champions’ five</div>
          {report.championFive.map((p) => (
            <div key={p.pid} className="home-award">
              <span className="preview-sub">{p.role}</span>
              <span>
                {name(p)} <span className="preview-sub">{p.ovr} OVR</span>
              </span>
            </div>
          ))}
        </div>
        {report.awards && (
          <div className="card">
            <div className="card-title">Worlds awards</div>
            {[
              ['MVP', report.awards.mvp] as const,
              ...(report.awards.breakout ? [['Breakout', report.awards.breakout] as const] : []),
              ...report.awards.five.map((a) => [`All-Worlds ${a.role}`, a] as const),
            ].map(([label, a]) => (
              <div key={label} className="home-award">
                <span className="preview-sub">{label}</span>
                <span>
                  {name(a)} <span className="preview-sub">{a.abbrev} · {a.line}</span>
                </span>
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section id="wr-field" title="The whole field">
        <Table
          head={['Club', 'Place', 'Region', 'OVR', 'Series', 'Games', ...(report.field[0]?.swiss ? ['Swiss'] : [])]}
          text={[2]}
          rows={report.field.map((t) => ({
            key: t.id,
            mine: t.yours,
            cells: [t.abbrev, ordinal(t.place), t.region, t.ovr, rec(t.series), rec(t.games), ...(t.swiss ? [rec(t.swiss)] : [])],
          }))}
        />
        <div className="card">
          <div className="card-title">
            <span>Regions</span>
            <span className="preview-sub">Against other regions only</span>
          </div>
          <Table
            head={['Region', 'Clubs', 'Best', 'Series', 'Games']}
            rows={report.regions.map((r) => ({
              key: r.region,
              cells: [r.region, r.clubs, ordinal(r.best), rec(r.series), rec(r.games)],
            }))}
          />
        </div>
        {report.winter && (
          <div className="card">
            <div className="card-title">
              <span>What the visitors changed over the winter</span>
              <span className="preview-sub">Rating of their five</span>
            </div>
            {report.winter.map((t) => (
              <div key={t.abbrev} className="report-game">
                <p>
                  <strong>{t.name}</strong> {t.was} → <strong className={`pick-result ${t.now > t.was ? 'right' : t.now < t.was ? 'wrong' : ''}`}>{t.now}</strong>
                </p>
                <p className="preview-sub">{t.lines.join(' ') || 'Same five as before.'}</p>
              </div>
            ))}
          </div>
        )}
        <Results report={report} />
        {report.upsets.length > 0 && (
          <div className="card">
            <div className="card-title">Upsets</div>
            <ul className="preview-list">
              {report.upsets.map((u) => (
                <li key={`${u.round}-${u.winner}`}>
                  <strong>
                    {u.winner} beat {u.loser} {u.score}
                  </strong>
                  <span className="preview-sub">
                    {u.round} · {u.gap} OVR weaker
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Section>

      <Section id="wr-stats" title="Tournament numbers">
        <div className="preview-grid">
          {report.leaders.map((l) => (
            <div key={l.label} className="card">
              <div className="card-title">{l.label}</div>
              <ol className="preview-list">
                {l.rows.map((r) => (
                  <li key={r.pid}>
                    {name(r)}
                    <span className="preview-sub">{r.team}</span>
                    <strong style={{ marginLeft: 'auto' }}>{r.value}</strong>
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
        <div className="card">
          <div className="card-title">Best single games</div>
          <ul className="preview-list">
            {report.records.map((r) => (
              <li key={r.label}>
                <span style={{ flexBasis: '100%' }} className="preview-sub">{r.label}</span>
                <strong>{r.value.toLocaleString('en-US')}</strong>
                <span>{r.ign}</span>
                <span className="preview-sub">{r.team} vs {r.opponent}</span>
                {link(r.gid)}
              </li>
            ))}
          </ul>
        </div>
        {report.champions.length > 0 && (
          <div className="card">
            <div className="card-title">Champions picked and banned</div>
            <Table
              head={['Champion', 'Games', 'Win %', 'Bans']}
              rows={report.champions.slice(0, 15).map((c) => ({
                key: c.name,
                cells: [c.name, c.games, c.games ? `${Math.round((c.wins / c.games) * 100)}%` : '—', c.bans],
              }))}
            />
          </div>
        )}
      </Section>

      <History state={state} upTo={report.season} />
    </div>
  );
};

const RunCard: React.FC<{ s: WorldsRunSeries; link: (gid: number) => React.ReactNode; neutral?: boolean }> = ({ s, link, neutral }) => (
  <div className="card">
    <div className="card-title">
      <span>{s.round}</span>
      <strong className={neutral ? undefined : `pick-result ${s.won ? 'right' : 'wrong'}`}>
        {neutral ? '' : s.won ? 'Won ' : 'Lost '}
        {s.score[0]}–{s.score[1]}
      </strong>
    </div>
    <p>
      {s.a} against <strong>{s.foeName}</strong>{' '}
      <span className="preview-sub">
        {s.foeRegion} · {s.foeOvr} OVR{s.mvp ? ` · series MVP ${s.mvp}` : ''}
      </span>
    </p>
    {s.history && <p className="preview-sub">{s.history}</p>}
    {s.games.map((g, i) => (
      <div key={g.gid} className="report-game">
        <p>
          <span className={`pick-result ${g.won ? 'right' : 'wrong'}`}>{g.won ? 'W' : 'L'}</span> Game {i + 1 + s.missing} · kills {g.kills}–
          {g.foeKills} · gold {formatSigned(g.gold15)} · {Math.round(g.minutes)} min · MVP {g.mvp} {link(g.gid)}
        </p>
        <p className="preview-sub">
          {s.a} picked {g.picks.join(', ')}
        </p>
      </div>
    ))}
    {s.missing > 0 && <p className="preview-sub">{s.missing} games of this series are no longer saved.</p>}
  </div>
);

const PlayerCompare: React.FC<{ w: SeasonPlayerLine; s?: SeasonPlayerLine; name: React.ReactNode }> = ({ w, s, name }) => {
  const rows: [string, (p: SeasonPlayerLine) => number, (v: number) => string][] = [
    ['KDA', kda, (v) => v.toFixed(2)],
    ['DPM', (p) => p.dpm, (v) => String(Math.round(v))],
    ['CS/min', (p) => p.csm, (v) => v.toFixed(1)],
    ['Gold @15', (p) => p.gd15, (v) => formatSigned(Math.round(v))],
    ['Kill part.', (p) => p.kp, (v) => `${Math.round(v * 100)}%`],
    ['OP', playerLineOp, (v) => v.toFixed(1)],
  ];
  const better = s ? rows.filter(([, of]) => of(w) > of(s)).length : 0;
  return (
    <div className="card">
      <div className="card-title" style={{ flexWrap: 'wrap', gap: 6 }}>
        <span>
          {w.role} · {name}
        </span>
        {s && (
          <span
            className={`pick-result ${better >= 4 ? 'right' : better <= 2 ? 'wrong' : ''}`}
            style={{ whiteSpace: 'nowrap' }}
          >
            {better >= 4 ? 'Stepped up' : better <= 2 ? 'Fell off' : 'Held level'}
          </span>
        )}
      </div>
      <p>
        {w.wins}–{w.gp - w.wins} in {w.gp} games · {w.kills}/{w.deaths}/{w.assists}
      </p>
      <div className="table-wrap">
        <table className="z-table" style={{ width: '100%' }}>
          <thead>
            <tr>
              <th>Stat</th>
              <th className="num">Worlds</th>
              <th className="num">Season</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, of, show]) => (
              <tr key={label}>
                <td>{label}</td>
                <td className="num">
                  <strong className={s ? `pick-result ${of(w) >= of(s) ? 'right' : 'wrong'}` : undefined}>{show(of(w))}</strong>
                </td>
                <td className="num">{s ? show(of(s)) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/** Every series of the tournament, knockout first. */
const Results: React.FC<{ report: WorldsReport }> = ({ report }) => {
  const rounds = [...new Set(report.series.map((s) => s.round))].reverse();
  return (
    <div className="card">
      <div className="card-title">Every result</div>
      {rounds.map((round) => {
        const list = report.series.filter((s) => s.round === round);
        return (
          <details key={round} className="report-series" open={list[0].knockout}>
            <summary>
              <strong>{round}</strong>
              <span className="preview-sub">{list.length} series</span>
            </summary>
            {list.map((s) => (
              <p key={s.id}>
                <strong>{s.a}</strong> {s.score[0]}–{s.score[1]} {s.b}
                {s.mvp && <span className="preview-sub"> · MVP {s.mvp}</span>}
              </p>
            ))}
          </details>
        );
      })}
    </div>
  );
};

/** Who had won it before, and how far your club got each time. */
const History: React.FC<{ state: LeagueState; upTo: number }> = ({ state, upTo }) => {
  const past = (state.worldsHistory ?? []).filter((w) => w.season <= upTo && w.completed).sort((a, b) => b.season - a.season);
  const titles = new Map<string, number>();
  for (const w of past) {
    const region = w.participants.find((p) => p.id === w.championId)?.region;
    if (region) titles.set(region, (titles.get(region) ?? 0) + 1);
  }
  return (
    <Section id="wr-history" title="World champions so far">
      <Table
        head={['Season', 'Champion', 'Region', 'Your club']}
        text={[1, 2, 3]}
        rows={past.map((w) => {
          const champion = w.participants.find((p) => p.id === w.championId);
          const mine = w.participants.find((p) => p.tid === state.userTid);
          const place = mine && worldsPlace(w, mine.id);
          return {
            key: w.season,
            cells: [w.season, w.championName, champion?.region, place ? worldsReward(state, place, isSwiss(w)).label : 'Not there'],
          };
        })}
      />
      <p className="preview-sub">
        Titles by region: {[...titles].sort((a, b) => b[1] - a[1]).map(([r, n]) => `${r} ${n}`).join(', ') || 'none yet'}.
      </p>
    </Section>
  );
};
