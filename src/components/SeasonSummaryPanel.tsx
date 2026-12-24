import React, { useMemo } from 'react';
import { GameRecord, LeagueState, Role } from '../types';
import { formatDuration, formatPct } from '../utils/format';

export interface SeasonSummaryPanelProps {
  state: LeagueState;
  season: number;
  onSelectPlayer: (pid: number) => void;
  onSelectTeam?: (tid: number) => void;
  onSelectGame?: (gid: number) => void;
}

interface TeamAgg {
  tid: number;
  w: number;
  l: number;
  kf: number;
  ka: number;
  dur: number;
  dragons: number;
  barons: number;
  towers: number;
  gold: number;
  blueW: number;
  blueG: number;
  results: ('W' | 'L')[];
  bestStreak: number;
  worstStreak: number;
}

interface PlayerAgg {
  pid: number;
  ign: string;
  tid: number;
  role: Role;
  gp: number;
  w: number;
  k: number;
  d: number;
  a: number;
  dpm: number;
  cs: number;
  min: number;
  gd15: number;
  mvp: number;
  mvpGames: number;
  solo: number;
  fb: number;
}

const th: React.CSSProperties = { whiteSpace: 'nowrap' };

export const SeasonSummaryPanel: React.FC<SeasonSummaryPanelProps> = ({
  state,
  season,
  onSelectPlayer,
  onSelectTeam,
  onSelectGame,
}) => {
  const teamMap = useMemo(() => new Map(state.teams.map((t) => [t.tid, t])), [state.teams]);

  const data = useMemo(() => {
    const games: GameRecord[] = state.games.filter((g) => g.season === season);
    const reg = games.filter((g) => !g.playoffs);
    const po = games.filter((g) => g.playoffs);

    const teams = new Map<number, TeamAgg>();
    const getT = (tid: number): TeamAgg => {
      let t = teams.get(tid);
      if (!t) {
        t = { tid, w: 0, l: 0, kf: 0, ka: 0, dur: 0, dragons: 0, barons: 0, towers: 0, gold: 0, blueW: 0, blueG: 0, results: [], bestStreak: 0, worstStreak: 0 };
        teams.set(tid, t);
      }
      return t;
    };
    const players = new Map<number, PlayerAgg>();

    const sorted = [...reg].sort((a, b) => a.gid - b.gid);
    for (const g of sorted) {
      for (const [side, box, opp] of [
        ['blue', g.blue, g.red],
        ['red', g.red, g.blue],
      ] as const) {
        const t = getT(box.tid);
        if (box.won) t.w++;
        else t.l++;
        t.kf += box.kills;
        t.ka += opp.kills;
        t.dur += g.durationMin;
        t.dragons += box.dragons;
        t.barons += box.barons;
        t.towers += box.towers;
        t.gold += box.gold;
        if (side === 'blue') {
          t.blueG++;
          if (box.won) t.blueW++;
        }
        t.results.push(box.won ? 'W' : 'L');
        for (const pb of box.players) {
          let p = players.get(pb.pid);
          if (!p) {
            p = { pid: pb.pid, ign: pb.ign, tid: box.tid, role: pb.role, gp: 0, w: 0, k: 0, d: 0, a: 0, dpm: 0, cs: 0, min: 0, gd15: 0, mvp: 0, mvpGames: 0, solo: 0, fb: 0 };
            players.set(pb.pid, p);
          }
          p.tid = box.tid;
          p.gp++;
          if (box.won) p.w++;
          p.k += pb.kills;
          p.d += pb.deaths;
          p.a += pb.assists;
          p.dpm += pb.dpm;
          p.cs += pb.cs;
          p.min += g.durationMin;
          p.gd15 += pb.goldDiff15;
          p.mvp += pb.mvpScore;
          p.solo += pb.soloKills;
          if (pb.firstBlood) p.fb++;
          if (g.mvpPid === pb.pid) p.mvpGames++;
        }
      }
    }
    for (const t of teams.values()) {
      let cw = 0;
      let cl = 0;
      for (const r of t.results) {
        if (r === 'W') {
          cw++;
          cl = 0;
        } else {
          cl++;
          cw = 0;
        }
        t.bestStreak = Math.max(t.bestStreak, cw);
        t.worstStreak = Math.max(t.worstStreak, cl);
      }
    }

    const totalGames = reg.length;
    const avgDur = totalGames ? reg.reduce((s, g) => s + g.durationMin, 0) / totalGames : 0;
    const avgKills = totalGames ? reg.reduce((s, g) => s + g.blue.kills + g.red.kills, 0) / totalGames : 0;
    const blueWins = reg.filter((g) => g.blue.won).length;

    const byDur = [...reg].sort((a, b) => a.durationMin - b.durationMin);
    const byKills = [...reg, ...po].sort(
      (a, b) => b.blue.kills + b.red.kills - (a.blue.kills + a.red.kills)
    );
    const closest = [...reg, ...po]
      .map((g) => ({ g, diff: Math.abs(g.goldTimeline[g.goldTimeline.length - 1]?.diff ?? 99999) }))
      .sort((a, b) => a.diff - b.diff)[0]?.g;

    const pl = [...players.values()];
    const minGp = Math.max(3, Math.floor(Math.max(...pl.map((p) => p.gp), 0) * 0.4));
    const qual = pl.filter((p) => p.gp >= minGp);
    const top = (arr: PlayerAgg[], f: (p: PlayerAgg) => number, n = 5) =>
      [...arr].sort((a, b) => f(b) - f(a)).slice(0, n);

    // Playoff path per team
    const series = season === state.season ? state.playoffs : [];

    return {
      games, reg, po, teams: [...teams.values()], pl, qual, top, minGp,
      totalGames, avgDur, avgKills, blueWinPct: totalGames ? blueWins / totalGames : 0,
      shortest: byDur[0], longest: byDur[byDur.length - 1], bloodiest: byKills[0], closest, series,
    };
  }, [state.games, state.playoffs, state.season, season]);

  const teamLink = (tid: number) => {
    const t = teamMap.get(tid);
    if (!t) return <span>Team {tid}</span>;
    return (
      <button type="button" className="team-link" onClick={() => onSelectTeam?.(tid)} title={`View ${t.name}`}>
        <span className="team-dot" style={{ background: t.color, marginRight: 6 }} />
        {t.name}
      </button>
    );
  };
  const playerLink = (p: { pid: number; ign: string }) => (
    <button type="button" className="player-link" onClick={() => onSelectPlayer(p.pid)}>
      {p.ign}
    </button>
  );
  const kda = (p: PlayerAgg) => (p.k + p.a) / Math.max(1, p.d);

  if (data.totalGames === 0) {
    return (
      <div className="card" style={{ marginTop: 12, color: 'var(--text-muted)' }}>
        Detailed game logs for Season {season} are no longer stored, so only the awards recap is available.
      </div>
    );
  }

  const standings = [...data.teams].sort((a, b) => b.w - a.w || b.kf - b.ka - (a.kf - a.ka));
  const historyFor = (tid: number) => teamMap.get(tid)?.history.find((h) => h.season === season);
  const userAgg = data.teams.find((t) => t.tid === state.userTid);
  const userRank = standings.findIndex((t) => t.tid === state.userTid) + 1;

  const leaderCard = (title: string, rows: PlayerAgg[], val: (p: PlayerAgg) => string) => (
    <div className="card" style={{ padding: 12 }}>
      <div className="card-title" style={{ marginBottom: 6 }}>{title}</div>
      <table className="z-table" style={{ width: '100%' }}>
        <tbody>
          {rows.map((p, i) => (
            <tr key={p.pid}>
              <td style={{ width: 20, color: 'var(--text-muted)' }}>{i + 1}</td>
              <td>{playerLink(p)} <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>{p.role} · {teamMap.get(p.tid)?.abbrev}</span></td>
              <td className="num" style={{ fontWeight: 700 }}>{val(p)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  const gameChip = (label: string, g?: GameRecord, extra?: string) =>
    g ? (
      <div className="kpi-tile">
        <div className="kpi-label">{label}</div>
        <div className="kpi-val" style={{ fontSize: 14 }}>
          {teamMap.get(g.blue.tid)?.abbrev} {g.blue.kills}–{g.red.kills} {teamMap.get(g.red.tid)?.abbrev}
        </div>
        <div className="kpi-sub">
          {formatDuration(g.durationMin)} · {g.playoffs ? g.roundName ?? 'Playoffs' : `Day ${g.day}`}{extra ? ` · ${extra}` : ''}
          {onSelectGame && (
            <>
              {' · '}
              <button type="button" className="team-link" style={{ color: 'var(--accent-blue)' }} onClick={() => onSelectGame(g.gid)}>
                Box score
              </button>
            </>
          )}
        </div>
      </div>
    ) : null;

  return (
    <div className="stack" style={{ marginTop: 14, gap: 14 }}>
      {/* League-wide overview */}
      <div className="grid-4">
        <div className="kpi-tile">
          <div className="kpi-label">Games Played</div>
          <div className="kpi-val">{data.totalGames}</div>
          <div className="kpi-sub">{data.po.length} playoff games</div>
        </div>
        <div className="kpi-tile">
          <div className="kpi-label">Avg Game Length</div>
          <div className="kpi-val">{formatDuration(data.avgDur)}</div>
          <div className="kpi-sub">{data.avgKills.toFixed(1)} kills / game</div>
        </div>
        <div className="kpi-tile">
          <div className="kpi-label">Blue Side Win%</div>
          <div className="kpi-val">{formatPct(data.blueWinPct)}</div>
          <div className="kpi-sub">Red {formatPct(1 - data.blueWinPct)}</div>
        </div>
        <div className="kpi-tile">
          <div className="kpi-label">Best Record</div>
          <div className="kpi-val" style={{ fontSize: 15 }}>{standings[0] ? teamMap.get(standings[0].tid)?.name : '—'}</div>
          <div className="kpi-sub">{standings[0] ? `${standings[0].w}-${standings[0].l} · ${standings[0].bestStreak}-game win streak` : ''}</div>
        </div>
      </div>

      {/* Your franchise */}
      {userAgg && (
        <div className="card">
          <div className="card-title">Your Franchise — {teamMap.get(state.userTid)?.name}</div>
          <div className="grid-4">
            <div className="kpi-tile"><div className="kpi-label">Record</div><div className="kpi-val">{userAgg.w}-{userAgg.l}</div><div className="kpi-sub">#{userRank} of {standings.length}</div></div>
            <div className="kpi-tile"><div className="kpi-label">Finish</div><div className="kpi-val" style={{ fontSize: 15 }}>{historyFor(state.userTid)?.playoffResult ?? (season === state.season ? 'In progress' : '—')}</div><div className="kpi-sub">Team OVR {historyFor(state.userTid)?.teamOvr ?? '—'}</div></div>
            <div className="kpi-tile"><div className="kpi-label">Streaks</div><div className="kpi-val" style={{ fontSize: 15 }}>W{userAgg.bestStreak} / L{userAgg.worstStreak}</div><div className="kpi-sub">best win / worst loss</div></div>
            <div className="kpi-tile"><div className="kpi-label">Kill Diff</div><div className="kpi-val">{userAgg.kf - userAgg.ka >= 0 ? '+' : ''}{userAgg.kf - userAgg.ka}</div><div className="kpi-sub">{(userAgg.kf / Math.max(1, userAgg.w + userAgg.l)).toFixed(1)} K/G</div></div>
          </div>
          <div style={{ marginTop: 10, fontSize: 12.5 }}>
            <strong>Roster stars:</strong>{' '}
            {data.top(data.pl.filter((p) => p.tid === state.userTid), (p) => p.mvp / Math.max(1, p.gp), 5).map((p, i) => (
              <span key={p.pid}>{i > 0 && ' · '}{playerLink(p)} <span style={{ color: 'var(--text-muted)' }}>({(p.mvp / Math.max(1, p.gp)).toFixed(1)} MVP/g, {kda(p).toFixed(1)} KDA)</span></span>
            ))}
          </div>
        </div>
      )}

      {/* Final standings */}
      <div className="card" style={{ padding: 12 }}>
        <div className="card-title" style={{ marginBottom: 6 }}>Final Regular-Season Standings & Team Profile</div>
        <div className="table-wrap">
          <table className="z-table">
            <thead>
              <tr>
                <th>#</th><th>Team</th><th className="num">W-L</th><th className="num">Win%</th>
                <th className="num" title="Kills for / against per game">K/G</th><th className="num">KD</th>
                <th className="num" style={th}>Avg Time</th><th className="num" title="Dragons per game">Drg</th>
                <th className="num" title="Barons per game">Bar</th><th className="num" title="Towers per game">Twr</th>
                <th className="num" title="Win% as blue side">Blue%</th>
                <th className="num">Streaks</th><th>Finish</th>
              </tr>
            </thead>
            <tbody>
              {standings.map((t, i) => {
                const gp = Math.max(1, t.w + t.l);
                const hist = historyFor(t.tid);
                return (
                  <tr key={t.tid} className={t.tid === state.userTid ? 'row-user' : ''}>
                    <td>{i + 1}</td>
                    <td>{teamLink(t.tid)}</td>
                    <td className="num" style={{ fontWeight: 700 }}>{t.w}-{t.l}</td>
                    <td className="num">{formatPct(t.w / gp)}</td>
                    <td className="num">{(t.kf / gp).toFixed(1)}–{(t.ka / gp).toFixed(1)}</td>
                    <td className="num" style={{ color: t.kf - t.ka >= 0 ? 'var(--accent-green)' : 'var(--accent-red)' }}>{t.kf - t.ka >= 0 ? '+' : ''}{t.kf - t.ka}</td>
                    <td className="num">{formatDuration(t.dur / gp)}</td>
                    <td className="num">{(t.dragons / gp).toFixed(1)}</td>
                    <td className="num">{(t.barons / gp).toFixed(2)}</td>
                    <td className="num">{(t.towers / gp).toFixed(1)}</td>
                    <td className="num">{t.blueG ? formatPct(t.blueW / t.blueG, 0) : '—'}</td>
                    <td className="num">W{t.bestStreak}/L{t.worstStreak}</td>
                    <td>{hist?.playoffResult ?? '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Player leaders */}
      <div>
        <div className="card-title" style={{ marginBottom: 6 }}>Stat Leaders <span style={{ fontWeight: 400, color: 'var(--text-muted)', fontSize: 12 }}>(min {data.minGp} GP)</span></div>
        <div className="grid-3" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
          {leaderCard('KDA', data.top(data.qual, kda), (p) => kda(p).toFixed(2))}
          {leaderCard('Damage / Min', data.top(data.qual, (p) => p.dpm / p.gp), (p) => Math.round(p.dpm / p.gp).toString())}
          {leaderCard('CS / Min', data.top(data.qual.filter((p) => p.role !== 'SUP'), (p) => p.cs / Math.max(1, p.min)), (p) => (p.cs / Math.max(1, p.min)).toFixed(1))}
          {leaderCard('Gold Diff @15', data.top(data.qual, (p) => p.gd15 / p.gp), (p) => `${p.gd15 / p.gp >= 0 ? '+' : ''}${Math.round(p.gd15 / p.gp)}`)}
          {leaderCard('Avg MVP Score', data.top(data.qual, (p) => p.mvp / p.gp), (p) => (p.mvp / p.gp).toFixed(1))}
          {leaderCard('Game MVP Awards', data.top(data.qual, (p) => p.mvpGames), (p) => String(p.mvpGames))}
          {leaderCard('Total Kills', data.top(data.qual, (p) => p.k), (p) => String(p.k))}
          {leaderCard('Solo Kills', data.top(data.qual, (p) => p.solo), (p) => String(p.solo))}
          {leaderCard('First Bloods', data.top(data.qual, (p) => p.fb), (p) => String(p.fb))}
        </div>
      </div>

      {/* Best at each role */}
      <div className="card" style={{ padding: 12 }}>
        <div className="card-title" style={{ marginBottom: 6 }}>Best Player by Role (Avg MVP Score)</div>
        <div className="row-wrap" style={{ gap: 16 }}>
          {(['TOP', 'JGL', 'MID', 'ADC', 'SUP'] as Role[]).map((role) => {
            const p = data.top(data.qual.filter((x) => x.role === role), (x) => x.mvp / x.gp, 1)[0];
            return (
              <div key={role} style={{ minWidth: 150 }}>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 700 }}>{role}</div>
                {p ? (<>{playerLink(p)} <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{teamMap.get(p.tid)?.abbrev} · {kda(p).toFixed(1)} KDA</span></>) : '—'}
              </div>
            );
          })}
        </div>
      </div>

      {/* Notable games */}
      <div className="grid-4">
        {gameChip('Bloodiest Game', data.bloodiest, `${data.bloodiest ? data.bloodiest.blue.kills + data.bloodiest.red.kills : 0} total kills`)}
        {gameChip('Longest Game', data.longest)}
        {gameChip('Fastest Stomp', data.shortest)}
        {gameChip('Closest Game (final gold)', data.closest)}
      </div>

      {/* Playoff path */}
      {data.series.length > 0 && (
        <div className="card" style={{ padding: 12 }}>
          <div className="card-title" style={{ marginBottom: 6 }}>Playoff Results</div>
          <table className="z-table" style={{ width: '100%' }}>
            <tbody>
              {[...data.series].sort((a, b) => a.round - b.round).map((s) => (
                <tr key={s.id}>
                  <td style={{ fontWeight: 700 }}>{s.roundName}</td>
                  <td>#{s.highSeed} {s.highSeedTid >= 0 ? teamLink(s.highSeedTid) : 'TBD'}</td>
                  <td className="num" style={{ fontWeight: 700 }}>{s.highWins}–{s.lowWins}</td>
                  <td>#{s.lowSeed} {s.lowSeedTid >= 0 ? teamLink(s.lowSeedTid) : 'TBD'}</td>
                  <td>{s.winnerTid !== undefined ? <>→ {teamMap.get(s.winnerTid)?.abbrev}</> : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
