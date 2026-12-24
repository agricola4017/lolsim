import React, { useMemo, useState } from 'react';
import { Award, Eye, Play, Sparkles, Trophy } from 'lucide-react';
import { getStandings } from '../engine/league';
import { GameRecord, LeagueState, PlayoffSeries, Team } from '../types';
import { formatPct } from '../utils/format';

export interface PlayoffsViewProps {
  state: LeagueState;
  onSimPlayoffGame: (seriesId: string, openLive?: boolean) => void;
  onSimNextDay: () => void;
  onSelectGame: (gid: number) => void;
  onSelectPlayer: (pid: number) => void;
}

export const PlayoffsView: React.FC<PlayoffsViewProps> = ({
  state,
  onSimPlayoffGame,
  onSimNextDay,
  onSelectGame,
  onSelectPlayer,
}) => {
  const [showSummary, setShowSummary] = useState(false);

  const teamMap = useMemo(() => {
    const map = new Map<number, Team>();
    for (const t of state.teams) map.set(t.tid, t);
    return map;
  }, [state.teams]);

  const playerMap = useMemo(() => {
    return new Map(state.players.map((p) => [p.pid, p]));
  }, [state.players]);

  const gameMap = useMemo(() => {
    const map = new Map<number, GameRecord>();
    for (const g of state.games) map.set(g.gid, g);
    return map;
  }, [state.games]);

  const standings = useMemo(() => getStandings(state), [state]);

  const finals = state.playoffs.find((s) => s.round === 2);
  const finalsFinished = finals?.winnerTid !== undefined;
  const hasActiveSeries = state.playoffs.some(
    (s) => s.winnerTid === undefined && s.highSeedTid >= 0 && s.lowSeedTid >= 0
  );

  const userInPlayoffs = state.playoffs.some(
    (s) => s.highSeedTid === state.userTid || s.lowSeedTid === state.userTid
  );
  const userEliminated =
    userInPlayoffs &&
    state.playoffs.some(
      (s) =>
        s.winnerTid !== undefined &&
        (s.highSeedTid === state.userTid || s.lowSeedTid === state.userTid) &&
        s.winnerTid !== state.userTid
    );
  const userMissed = state.playoffs.length > 0 && !userInPlayoffs;

  const seasonAwards = state.awards.find((a) => a.season === state.season);

  // Pre-playoff view: show projected Top 6 seeding
  if (state.playoffs.length === 0) {
    const top6 = standings.slice(0, 6);
    const bubble = standings.slice(6);

    return (
      <div className="stack">
        <div className="page-header">
          <div>
            <h1 className="page-title">Season {state.season} Playoffs</h1>
            <p className="page-subtitle">
              Playoffs begin after the 18-game Regular Season. Top 6 teams qualify for Best-of-5 series.
            </p>
          </div>
          <button className="btn btn-success" onClick={onSimNextDay}>
            <Play size={14} />
            Sim Next Day
          </button>
        </div>

        <div className="card">
          <div className="card-title">
            <span>Projected Playoff Seeding (Top 6 Qualify)</span>
            <span className="badge" style={{ background: 'var(--bg-surface-alt)', border: '1px solid var(--border)' }}>
              Seeds #1–#2 Earn QF Bye
            </span>
          </div>
          <div className="table-wrap">
            <table className="z-table">
              <thead>
                <tr>
                  <th className="sticky-col">Seed</th>
                  <th>Team</th>
                  <th className="num">W</th>
                  <th className="num">L</th>
                  <th className="num">Win%</th>
                  <th className="num">OVR</th>
                  <th>Streak</th>
                  <th>Projected Status</th>
                </tr>
              </thead>
              <tbody>
                {top6.map((t, idx) => {
                  const seed = idx + 1;
                  const isUser = t.tid === state.userTid;
                  return (
                    <tr key={t.tid} className={isUser ? 'row-user' : ''}>
                      <td className="sticky-col" style={{ fontWeight: 800 }}>
                        #{seed}
                      </td>
                      <td>
                        <div className="row-wrap" style={{ gap: 6, flexWrap: 'nowrap' }}>
                          <span className="team-dot" style={{ background: t.color }} />
                          <span style={{ fontWeight: isUser ? 800 : 600 }}>{t.name}</span>
                          {isUser && (
                            <span className="badge" style={{ background: 'var(--accent-blue)', color: '#fff' }}>
                              YOU
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="num">{t.wins}</td>
                      <td className="num">{t.losses}</td>
                      <td className="num">{formatPct(t.winPct)}</td>
                      <td className="num" style={{ fontWeight: 700 }}>{t.teamOvr}</td>
                      <td>{t.streak}</td>
                      <td>
                        {seed <= 2 ? (
                          <span className="badge" style={{ background: 'var(--row-success)', color: 'var(--accent-green)' }}>
                            Semifinals Bye
                          </span>
                        ) : (
                          <span className="badge" style={{ background: 'var(--bg-surface-alt)', border: '1px solid var(--border)' }}>
                            Quarterfinals
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {bubble.map((t, idx) => {
                  const seed = idx + 7;
                  const isUser = t.tid === state.userTid;
                  return (
                    <tr
                      key={t.tid}
                      className={isUser ? 'row-user' : ''}
                      style={{ opacity: 0.75 }}
                    >
                      <td className="sticky-col">#{seed}</td>
                      <td>
                        <div className="row-wrap" style={{ gap: 6, flexWrap: 'nowrap' }}>
                          <span className="team-dot" style={{ background: t.color }} />
                          <span style={{ fontWeight: isUser ? 800 : 500 }}>{t.name}</span>
                          {isUser && (
                            <span className="badge" style={{ background: 'var(--accent-blue)', color: '#fff' }}>
                              YOU
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="num">{t.wins}</td>
                      <td className="num">{t.losses}</td>
                      <td className="num">{formatPct(t.winPct)}</td>
                      <td className="num">{t.teamOvr}</td>
                      <td>{t.streak}</td>
                      <td>
                        <span className="badge" style={{ background: 'var(--row-danger)', color: 'var(--accent-red)' }}>
                          Outside Cutoff
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {top6.length >= 6 && (
          <div className="grid-2">
            <div className="card">
              <div className="card-title">Projected Quarterfinal 1</div>
              <div style={{ fontSize: 13 }}>
                <strong>#3 {top6[2].name}</strong> ({top6[2].wins}-{top6[2].losses}) vs{' '}
                <strong>#6 {top6[5].name}</strong> ({top6[5].wins}-{top6[5].losses})
                <div style={{ color: 'var(--text-muted)', marginTop: 4, fontSize: 12 }}>
                  Winner advances to face #2 {top6[1].name} in Semifinals
                </div>
              </div>
            </div>
            <div className="card">
              <div className="card-title">Projected Quarterfinal 2</div>
              <div style={{ fontSize: 13 }}>
                <strong>#4 {top6[3].name}</strong> ({top6[3].wins}-{top6[3].losses}) vs{' '}
                <strong>#5 {top6[4].name}</strong> ({top6[4].wins}-{top6[4].losses})
                <div style={{ color: 'var(--text-muted)', marginTop: 4, fontSize: 12 }}>
                  Winner advances to face #1 {top6[0].name} in Semifinals
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  const qfSeries = state.playoffs.filter((s) => s.round === 0);
  const sfSeries = state.playoffs.filter((s) => s.round === 1);
  const finSeries = state.playoffs.filter((s) => s.round === 2);

  const renderTeamRow = (
    series: PlayoffSeries,
    tid: number,
    seed: number,
    wins: number
  ) => {
    const team = tid >= 0 ? teamMap.get(tid) : undefined;
    const isWinner = series.winnerTid !== undefined && series.winnerTid === tid;
    const isUser = tid >= 0 && tid === state.userTid;
    const classes = [
      'series-team',
      isWinner ? 'winner' : '',
      isUser ? 'user' : '',
    ]
      .filter(Boolean)
      .join(' ');

    return (
      <div className={classes}>
        <div className="row-wrap" style={{ gap: 7, flexWrap: 'nowrap', minWidth: 0 }}>
          <span
            style={{
              fontSize: 11,
              fontWeight: 700,
              color: 'var(--text-muted)',
              minWidth: 18,
            }}
          >
            {tid >= 0 ? `#${seed}` : '—'}
          </span>
          {team ? (
            <>
              <span className="team-dot" style={{ background: team.color }} />
              <span
                style={{
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
                title={team.name}
              >
                {team.name}
              </span>
            </>
          ) : (
            <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>TBD</span>
          )}
        </div>
        <span
          style={{
            fontWeight: 800,
            fontVariantNumeric: 'tabular-nums',
            fontSize: 14,
            marginLeft: 8,
          }}
        >
          {wins}
        </span>
      </div>
    );
  };

  const renderSeriesCard = (series: PlayoffSeries) => {
    const isReady =
      series.winnerTid === undefined &&
      series.highSeedTid >= 0 &&
      series.lowSeedTid >= 0;
    const mvp = series.mvpPid ? playerMap.get(series.mvpPid) : undefined;

    return (
      <div key={series.id} className="series-card">
        <div className="series-header">
          <span>{series.roundName}</span>
          <span
            className="badge"
            style={{
              background: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              color: 'var(--text-main)',
            }}
          >
            Best-of-{series.bestOf}
          </span>
        </div>

        {renderTeamRow(series, series.highSeedTid, series.highSeed, series.highWins)}
        {renderTeamRow(series, series.lowSeedTid, series.lowSeed, series.lowWins)}

        {series.winnerTid !== undefined && mvp && (
          <div
            style={{
              padding: '5px 10px',
              fontSize: 12,
              borderBottom: '1px solid var(--border)',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <Award size={13} style={{ color: 'var(--accent-amber)', flexShrink: 0 }} />
            <span style={{ color: 'var(--text-muted)' }}>Series MVP:</span>
            <button
              type="button"
              className="player-link"
              onClick={() => onSelectPlayer(mvp.pid)}
            >
              {mvp.ign}
            </button>
          </div>
        )}

        {(isReady || series.gids.length > 0) && (
          <div className="series-actions">
            {isReady && (
              <>
                <button
                  type="button"
                  className="btn btn-sm btn-success"
                  onClick={() => onSimPlayoffGame(series.id, true)}
                >
                  <Eye size={13} />
                  Watch Next Game
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => onSimPlayoffGame(series.id, false)}
                >
                  <Play size={12} />
                  Sim Game
                </button>
              </>
            )}

            {series.gids.length > 0 && (
              <div className="row-wrap" style={{ gap: 4, width: isReady ? '100%' : undefined }}>
                {series.gids.map((gid, idx) => {
                  const g = gameMap.get(gid);
                  const winTeam = g ? teamMap.get(g.winnerTid) : undefined;
                  return (
                    <button
                      key={gid}
                      type="button"
                      className="btn btn-sm"
                      style={{ minHeight: 24, padding: '2px 7px', fontSize: 11 }}
                      onClick={() => onSelectGame(gid)}
                      title={
                        g
                          ? `Game ${idx + 1}: ${winTeam?.abbrev ?? ''} Win (${g.blue.kills}-${g.red.kills})`
                          : `Game ${idx + 1}`
                      }
                    >
                      G{idx + 1}
                      {winTeam ? ` · ${winTeam.abbrev}` : ''}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  const champTeam = finals?.winnerTid !== undefined ? teamMap.get(finals.winnerTid) : undefined;
  const runnerUpTid =
    finals?.winnerTid !== undefined
      ? finals.winnerTid === finals.highSeedTid
        ? finals.lowSeedTid
        : finals.highSeedTid
      : undefined;
  const runnerUpTeam = runnerUpTid !== undefined ? teamMap.get(runnerUpTid) : undefined;
  const finalsMvpPid = seasonAwards?.finalsMvp?.pid ?? finals?.mvpPid;
  const finalsMvp = finalsMvpPid ? playerMap.get(finalsMvpPid) : undefined;

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">Season {state.season} Playoffs</h1>
          <p className="page-subtitle">
            {finalsFinished
              ? `${champTeam?.name ?? 'Champion'} captured the Season ${state.season} title!`
              : '6-Team Best-of-5 Championship Bracket'}
          </p>
        </div>
        {state.phase === 'PLAYOFFS' && hasActiveSeries && (
          <button className="btn btn-success" onClick={onSimNextDay}>
            <Play size={14} />
            Sim Next Playoff Day
          </button>
        )}
      </div>

      {/* Championship Banner */}
      {finals && finalsFinished && champTeam && (
        <div
          className="card"
          style={{
            borderColor: 'var(--accent-amber)',
            background: 'var(--row-warning)',
          }}
        >
          <div
            className="row-wrap"
            style={{ justifyContent: 'space-between', alignItems: 'center', gap: 12 }}
          >
            <div className="row-wrap" style={{ gap: 12 }}>
              <div
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: '50%',
                  background: champTeam.color,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#fff',
                  flexShrink: 0,
                  boxShadow: 'var(--shadow-sm)',
                }}
              >
                <Trophy size={22} />
              </div>
              <div>
                <div
                  style={{
                    fontSize: 11,
                    fontWeight: 800,
                    textTransform: 'uppercase',
                    letterSpacing: 0.6,
                    color: 'var(--accent-amber)',
                  }}
                >
                  Season {state.season} League Champions
                </div>
                <div style={{ fontSize: 20, fontWeight: 800 }}>
                  {champTeam.name}{' '}
                  <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-muted)' }}>
                    def. {runnerUpTeam?.name ?? 'Opponent'} (
                    {Math.max(finals.highWins, finals.lowWins)}-
                    {Math.min(finals.highWins, finals.lowWins)})
                  </span>
                </div>
                {finalsMvp && (
                  <div style={{ fontSize: 13, marginTop: 2 }}>
                    Finals MVP:{' '}
                    <button
                      type="button"
                      className="player-link"
                      onClick={() => onSelectPlayer(finalsMvp.pid)}
                    >
                      {finalsMvp.ign}
                    </button>{' '}
                    <span style={{ color: 'var(--text-muted)' }}>
                      ({finalsMvp.role}, {finalsMvp.ratings.ovr} OVR)
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="row-wrap">
              {finals.gids.length > 0 && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => onSelectGame(finals.gids[finals.gids.length - 1])}
                >
                  Finals Box Score
                </button>
              )}
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setShowSummary((v) => !v)}
              >
                <Sparkles size={14} />
                {showSummary ? 'Hide Season Summary' : 'Season Summary'}
              </button>
            </div>
          </div>

          {showSummary && seasonAwards && (
            <div
              style={{
                marginTop: 14,
                paddingTop: 12,
                borderTop: '1px solid var(--border-strong)',
              }}
            >
              <div className="grid-4">
                <div className="kpi-tile">
                  <div className="kpi-label">Regular Season MVP</div>
                  <div className="kpi-val" style={{ fontSize: 16 }}>
                    {seasonAwards.mvp ? (
                      <button
                        type="button"
                        className="player-link"
                        onClick={() => onSelectPlayer(seasonAwards.mvp!.pid)}
                      >
                        {seasonAwards.mvp.ign}
                      </button>
                    ) : (
                      '—'
                    )}
                  </div>
                  <div className="kpi-sub">
                    {seasonAwards.mvp
                      ? `${teamMap.get(seasonAwards.mvp.tid)?.abbrev ?? ''} · ${seasonAwards.mvp.summary}`
                      : ''}
                  </div>
                </div>

                <div className="kpi-tile">
                  <div className="kpi-label">Finals MVP</div>
                  <div className="kpi-val" style={{ fontSize: 16 }}>
                    {seasonAwards.finalsMvp ? (
                      <button
                        type="button"
                        className="player-link"
                        onClick={() => onSelectPlayer(seasonAwards.finalsMvp!.pid)}
                      >
                        {seasonAwards.finalsMvp.ign}
                      </button>
                    ) : (
                      '—'
                    )}
                  </div>
                  <div className="kpi-sub">
                    {seasonAwards.finalsMvp
                      ? `${teamMap.get(seasonAwards.finalsMvp.tid)?.abbrev ?? ''} · ${seasonAwards.finalsMvp.summary}`
                      : ''}
                  </div>
                </div>

                <div className="kpi-tile">
                  <div className="kpi-label">Rookie of the Year</div>
                  <div className="kpi-val" style={{ fontSize: 16 }}>
                    {seasonAwards.roy ? (
                      <button
                        type="button"
                        className="player-link"
                        onClick={() => onSelectPlayer(seasonAwards.roy!.pid)}
                      >
                        {seasonAwards.roy.ign}
                      </button>
                    ) : (
                      '—'
                    )}
                  </div>
                  <div className="kpi-sub">
                    {seasonAwards.roy
                      ? `${teamMap.get(seasonAwards.roy.tid)?.abbrev ?? ''} · ${seasonAwards.roy.summary}`
                      : ''}
                  </div>
                </div>

                <div className="kpi-tile">
                  <div className="kpi-label">Most Improved</div>
                  <div className="kpi-val" style={{ fontSize: 16 }}>
                    {seasonAwards.mip ? (
                      <button
                        type="button"
                        className="player-link"
                        onClick={() => onSelectPlayer(seasonAwards.mip!.pid)}
                      >
                        {seasonAwards.mip.ign}
                      </button>
                    ) : (
                      '—'
                    )}
                  </div>
                  <div className="kpi-sub">
                    {seasonAwards.mip
                      ? `${teamMap.get(seasonAwards.mip.tid)?.abbrev ?? ''} · ${seasonAwards.mip.summary}`
                      : ''}
                  </div>
                </div>
              </div>

              {seasonAwards.allLeagueFirst.length > 0 && (
                <div style={{ marginTop: 10, fontSize: 12.5 }}>
                  <strong>1st Team All-League:</strong>{' '}
                  {seasonAwards.allLeagueFirst.map((r, i) => (
                    <React.Fragment key={r.pid}>
                      {i > 0 && ' · '}
                      <span>{r.role} </span>
                      <button
                        type="button"
                        className="player-link"
                        onClick={() => onSelectPlayer(r.pid)}
                      >
                        {r.ign}
                      </button>{' '}
                      <span style={{ color: 'var(--text-muted)' }}>
                        ({teamMap.get(r.tid)?.abbrev ?? ''})
                      </span>
                    </React.Fragment>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Spectator Mode Banner if user's team missed playoffs or was eliminated */}
      {(userMissed || userEliminated) && (
        <div
          className="card"
          style={{
            borderLeft: '4px solid var(--accent-blue)',
            background: 'var(--row-user)',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <Eye size={18} style={{ color: 'var(--accent-blue)', flexShrink: 0 }} />
          <div style={{ fontSize: 13 }}>
            <strong>Your team is out — enjoy Spectator Mode!</strong> Sim or Watch any series
            game-by-game below.
          </div>
        </div>
      )}

      {/* 3-Column Playoff Bracket */}
      <div className="bracket-grid">
        <div className="bracket-col">
          <div
            style={{
              fontSize: 12,
              fontWeight: 700,
              textTransform: 'uppercase',
              color: 'var(--text-muted)',
              letterSpacing: 0.5,
            }}
          >
            Quarterfinals (Bo5)
          </div>
          {qfSeries.map(renderSeriesCard)}
        </div>

        <div className="bracket-col">
          <div
            style={{
              fontSize: 12,
              fontWeight: 700,
              textTransform: 'uppercase',
              color: 'var(--text-muted)',
              letterSpacing: 0.5,
            }}
          >
            Semifinals (Bo5)
          </div>
          {sfSeries.map(renderSeriesCard)}
        </div>

        <div className="bracket-col">
          <div
            style={{
              fontSize: 12,
              fontWeight: 700,
              textTransform: 'uppercase',
              color: 'var(--text-muted)',
              letterSpacing: 0.5,
            }}
          >
            Finals (Bo5)
          </div>
          {finSeries.map(renderSeriesCard)}
        </div>
      </div>
    </div>
  );
};
