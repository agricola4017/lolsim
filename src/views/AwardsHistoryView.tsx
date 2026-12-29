import React, { useEffect, useMemo, useState } from 'react';
import { ArchetypeBadge } from '../components/ArchetypeBadge';
import {
  Award,
  Crown,
  Flame,
  Globe,
  Medal,
  Sparkles,
  TrendingUp,
  Trophy,
  Users,
} from 'lucide-react';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { RegionPill } from '../components/RegionPill';
import {
  AWARD_GAMES_SHARE,
  computeLiveAwardRaces,
  evaluateHallOfFame,
  StatLeaderKey,
} from '../engine/awards';
import { buildCareerBlurb, getSeasonRetirements, RetirementEntry } from '../engine/retirements';
import { getWorldsKnockoutMvps, resolveWorldsPlayerPid } from '../utils/worldsDisplay';
import { ANALYSTS } from '../engine/analysts';
import {
  ARCHETYPE_LABELS,
  AwardRecipient,
  LeagueState,
  Player,
  Role,
  ROLES,
  WorldsTournament,
} from '../types';
import {
  aggregateStats,
  formatKda,
  formatSigned,
  getRoleColor,
} from '../utils/format';

export interface AwardsHistoryViewProps {
  state: LeagueState;
  initialTab?: AwardsTab;
  onSelectPlayer: (pid: number) => void;
  onSelectTeam: (tid: number) => void;
  onNavigate?: (view: string) => void;
}

type AwardsTab = 'races' | 'history' | 'hof';

const ROLE_BG: Record<Role, string> = {
  TOP: '#d97706',
  JGL: '#059669',
  MID: '#2563eb',
  ADC: '#dc2626',
  SUP: '#7c3aed',
};

const STAT_LEADER_META: { key: StatLeaderKey; title: string }[] = [
  { key: 'kda', title: 'KDA Leaders' },
  { key: 'dpm', title: 'Damage Per Minute (DPM)' },
  { key: 'csm', title: 'CS Per Minute (CS/m)' },
  { key: 'gd15', title: 'Gold Diff @ 15 (GD@15)' },
  { key: 'vision', title: 'Vision Score / Game' },
  { key: 'kp', title: 'Kill Participation (KP%)' },
  { key: 'kills', title: 'Total Kills' },
];

function countPlayerHonors(p: Player): {
  titles: number;
  worldsTitles: number;
  mvps: number;
  finalsMvps: number;
} {
  let titles = 0;
  let worldsTitles = 0;
  let mvps = 0;
  let finalsMvps = 0;
  for (const aw of p.awards ?? []) {
    const t = aw.type.toLowerCase().trim();
    if (t === 'worlds champion') {
      worldsTitles += 1;
    } else if (t === 'champion' || t === 'championship' || t === 'title' || t === 'worlds') {
      titles += 1;
    } else if (
      t === 'finals_mvp' ||
      t === 'finalsmvp' ||
      t === 'finals mvp' ||
      t === 'worlds finals mvp'
    ) {
      finalsMvps += 1;
    } else if (
      t === 'mvp' ||
      t === 'season_mvp' ||
      t === 'regular_season_mvp' ||
      t === 'regular season mvp' ||
      t === 'worlds mvp'
    ) {
      mvps += 1;
    }
  }
  return { titles, worldsTitles, mvps, finalsMvps };
}

export function AwardsHistoryView({
  state,
  initialTab,
  onSelectPlayer,
  onSelectTeam,
  onNavigate,
}: AwardsHistoryViewProps) {
  const [activeTab, setActiveTab] = useState<AwardsTab>(() =>
    initialTab ??
    (state.awards.length > 0 &&
    ['WORLDS_PREP', 'WORLDS_QUALIFIER', 'WORLDS', 'RESIGNING', 'FREE_AGENCY'].includes(state.phase)
      ? 'history'
      : 'races')
  );
  const [selectedSeason, setSelectedSeason] = useState<number>(() =>
    state.awards.length > 0 ? state.awards[state.awards.length - 1].season : state.season
  );

  useEffect(() => {
    if (initialTab) setActiveTab(initialTab);
  }, [initialTab]);

  const latestAwardSeason = state.awards[state.awards.length - 1]?.season;

  useEffect(() => {
    if (latestAwardSeason === undefined) return;
    if (!state.awards.some((a) => a.season === selectedSeason)) {
      setSelectedSeason(latestAwardSeason);
    }
  }, [state.awards, latestAwardSeason, selectedSeason]);

  // Open on the new awards when Re-Signing starts, then leave the picker to the user
  useEffect(() => {
    if (state.phase === 'RESIGNING' && latestAwardSeason !== undefined) {
      setSelectedSeason(latestAwardSeason);
      setActiveTab('history');
    }
  }, [state.phase, latestAwardSeason]);

  const teamMap = useMemo(
    () => new Map(state.teams.map((t) => [t.tid, t])),
    [state.teams]
  );

  const playerMap = useMemo(
    () => new Map(state.players.map((p) => [p.pid, p])),
    [state.players]
  );

  const liveRaces = useMemo(() => computeLiveAwardRaces(state), [state]);
  const regGames = useMemo(
    () =>
      Math.max(
        1,
        state.schedule.reduce((m, g) => (g.playoffs ? m : Math.max(m, g.day)), 0) ||
          Math.max(1, (state.teams.length - 1) * 2)
      ),
    [state.schedule, state.teams.length]
  );
  const minAwardGames = Math.ceil(regGames * AWARD_GAMES_SHARE);

  const sortedAwards = useMemo(
    () => [...state.awards].sort((a, b) => b.season - a.season),
    [state.awards]
  );

  const activeSeasonAwards = useMemo(
    () => state.awards.find((a) => a.season === selectedSeason),
    [state.awards, selectedSeason]
  );

  const worldsBySeason = useMemo(() => {
    const map = new Map<number, WorldsTournament>();
    for (const w of state.worldsHistory ?? []) {
      if (w.completed) map.set(w.season, w);
    }
    if (state.worlds?.completed) {
      map.set(state.worlds.season, state.worlds);
    }
    return map;
  }, [state.worldsHistory, state.worlds]);

  const activeSeasonWorlds = worldsBySeason.get(selectedSeason);

  const hofData = useMemo(() => {
    const buildRow = (p: Player) => {
      const hof = evaluateHallOfFame(p);
      const honors = countPlayerHonors(p);
      const agg = aggregateStats(p.stats.filter((s) => s.gp > 0));
      return {
        player: p,
        score: hof.score,
        eligible: hof.eligible,
        titles: honors.titles,
        worldsTitles: honors.worldsTitles,
        mvps: honors.mvps,
        finalsMvps: honors.finalsMvps,
        gp: agg.gp,
        kdaStr: agg.gp > 0 ? formatKda(agg.kills, agg.deaths, agg.assists) : '—',
        dpm: agg.gp > 0 ? Math.round(agg.dpm) : 0,
      };
    };

    const inducted = state.players
      .filter((p) => p.hof)
      .map(buildRow)
      .sort((a, b) => b.score - a.score);

    const activeOrBubble = state.players
      .filter((p) => !p.hof)
      .map(buildRow)
      .sort((a, b) => b.score - a.score)
      .slice(0, 15);

    return { inducted, activeOrBubble };
  }, [state.players]);

  const seasonRetirements = useMemo(
    () => getSeasonRetirements(state, selectedSeason),
    [state, selectedSeason]
  );

  const retirementsBySeason = useMemo(() => {
    const map = new Map<number, ReturnType<typeof getSeasonRetirements>>();
    for (const a of state.awards) {
      map.set(a.season, getSeasonRetirements(state, a.season));
    }
    return map;
  }, [state]);

  const renderRetirementCard = (r: RetirementEntry) => {
    const mainTeam = r.mainTid !== undefined ? teamMap.get(r.mainTid) : undefined;
    const honors: string[] = [];
    if (r.worldsTitles > 0) honors.push(`${r.worldsTitles}× Worlds`);
    if (r.titles > 0) honors.push(`${r.titles}× Title`);
    if (r.mvps > 0) honors.push(`${r.mvps}× MVP`);
    if (r.finalsMvps > 0) honors.push(`${r.finalsMvps}× Finals MVP`);
    if (r.allLeague > 0) honors.push(`${r.allLeague}× All-League`);
    return (
      <div key={r.pid} className={`retirement-card${r.hof ? ' retirement-hof' : ''}`}>
        <div className="row-wrap" style={{ justifyContent: 'space-between', gap: 8 }}>
          <div className="row-wrap" style={{ gap: 8, minWidth: 0 }}>
            <PlayerAvatar
              avatar={r.player.avatar}
              primaryColor={mainTeam?.color ?? '#475569'}
              secondaryColor={mainTeam?.secondaryColor ?? '#1e293b'}
              size={32}
            />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
              <div className="row-wrap" style={{ gap: 6 }}>
                <button
                  type="button"
                  className="player-link"
                  style={{ fontSize: 14, fontWeight: 800 }}
                  data-pid={r.pid}
                  onClick={() => onSelectPlayer(r.pid)}
                >
                  {r.ign}
                </button>
                <span
                  className={`badge role-badge ${getRoleColor(r.role)}`}
                  style={{ background: ROLE_BG[r.role], fontSize: 10, minWidth: 28 }}
                >
                  {r.role}
                </span>
                <span className="preview-sub">Age {r.age}</span>
                {mainTeam && renderTeamLink(mainTeam.tid)}
                {r.hof && (
                  <span
                    className="badge"
                    style={{
                      background: 'rgba(245, 158, 11, 0.2)',
                      color: 'var(--accent-amber)',
                      fontSize: 10,
                    }}
                  >
                    HALL OF FAME · {r.hofScore.toFixed(1)}
                  </span>
                )}
                {!r.hof && r.hofScore >= 70 && (
                  <span className="badge archetype-badge" style={{ fontSize: 10 }}>
                    HoF Bubble ({r.hofScore.toFixed(1)})
                  </span>
                )}
              </div>
              {honors.length > 0 && (
                <div className="row-wrap" style={{ gap: 4 }}>
                  {honors.map((h) => (
                    <span key={h} className="badge archetype-badge" style={{ fontSize: 10 }}>
                      {h}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
          <div className="preview-sub" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
            {r.gp} GP · {r.wins}-{r.losses} · KDA {r.kdaStr} · Impact {r.impact}
          </div>
        </div>
        {r.blurb && <p className="retirement-blurb">{r.blurb}</p>}
      </div>
    );
  };

  const renderTeamLink = (tid: number) => {
    const tm = teamMap.get(tid);
    if (!tm) return <span style={{ color: 'var(--text-muted)' }}>FA</span>;
    return (
      <button
        type="button"
        className="player-link"
        onClick={() => onSelectTeam(tm.tid)}
        style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
      >
        <span className="team-dot" style={{ background: tm.color }} />
        {tm.abbrev}
      </button>
    );
  };

  const renderWorldsClub = (
    w: WorldsTournament,
    clubId: string | undefined,
    fallback?: string,
    fullName = false
  ) => {
    const club = clubId ? w.participants.find((p) => p.id === clubId) : undefined;
    if (!club) return <span style={{ fontWeight: 700 }}>{fallback ?? '—'}</span>;
    const label = fullName ? club.name : club.abbrev;
    const dot = <span className="team-dot" style={{ background: club.color }} />;
    if (club.tid !== undefined) {
      return (
        <button
          type="button"
          className="player-link"
          onClick={() => onSelectTeam(club.tid!)}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
        >
          {dot}
          {label}
        </button>
      );
    }
    if (onNavigate && club.id.startsWith('intl-')) {
      return (
        <button
          type="button"
          className="player-link"
          onClick={() => onNavigate(`world/${club.id}`)}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
        >
          {dot}
          {label}
        </button>
      );
    }
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 700 }}>
        {dot}
        {label}
      </span>
    );
  };

  const renderWorldsPlayer = (pid: number | undefined, ign: string, fontSize?: number) => {
    if (pid !== undefined && playerMap.has(pid)) {
      return (
        <button
          type="button"
          className="player-link"
          style={fontSize ? { fontSize } : undefined}
          data-pid={pid}
          onClick={() => onSelectPlayer(pid)}
        >
          {ign}
        </button>
      );
    }
    return <strong style={fontSize ? { fontSize } : undefined}>{ign}</strong>;
  };

  const renderRecipientTable = (
    title: string,
    icon: React.ReactNode,
    items: AwardRecipient[],
    scoreLabel = 'Score'
  ) => (
    <div className="card">
      <div className="card-title">
        <span className="row-wrap">
          {icon}
          {title}
        </span>
        <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 500 }}>
          Season {state.season}
        </span>
      </div>
      {items.length === 0 ? (
        <p className="page-subtitle">No qualifying candidates yet — simulate games to populate.</p>
      ) : (
        <div className="table-wrap">
          <table className="z-table">
            <thead>
              <tr>
                <th className="num" style={{ width: 34 }}>#</th>
                <th className="sticky-col">Player</th>
                <th>Role</th>
                <th>Team</th>
                <th className="num">OVR</th>
                <th className="num">{scoreLabel}</th>
                <th>Summary</th>
              </tr>
            </thead>
            <tbody>
              {items.map((r, idx) => {
                const isUser = r.tid === state.userTid;
                return (
                  <tr key={`${r.pid}-${idx}`} className={isUser ? 'row-user' : ''}>
                    <td className="num" style={{ fontWeight: 700 }}>
                      {idx + 1}
                    </td>
                    <td className="sticky-col">
                      <button
                        type="button"
                        className="player-link"
                        data-pid={r.pid} onClick={() => onSelectPlayer(r.pid)}
                      >
                        {r.ign}
                      </button>
                    </td>
                    <td>
                      <span
                        className={`badge role-badge ${getRoleColor(r.role)}`}
                        style={{ background: ROLE_BG[r.role], fontSize: 10, minWidth: 30 }}
                      >
                        {r.role}
                      </span>
                    </td>
                    <td>{renderTeamLink(r.tid)}</td>
                    <td className="num">
                      <span className={`ovr-pill ${r.ovr > 100 ? 'ovr-transcendent' : ''}`}>
                        {r.ovr}
                      </span>
                    </td>
                    <td className="num" style={{ fontWeight: 700 }}>
                      {r.score.toFixed(1)}
                    </td>
                    <td style={{ color: 'var(--text-muted)', fontSize: 12 }}>{r.summary}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );

  const renderAwardSpotCard = (
    label: string,
    recipient: AwardRecipient | undefined,
    accent = 'var(--accent-amber)'
  ) => (
    <div className="kpi-tile">
      <div className="kpi-label" style={{ color: accent }}>
        {label}
      </div>
      {recipient ? (
        <>
          <div style={{ marginTop: 4, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="player-link"
              style={{ fontSize: 16 }}
              data-pid={recipient.pid} onClick={() => onSelectPlayer(recipient.pid)}
            >
              {recipient.ign}
            </button>
            <span
              className={`badge role-badge ${getRoleColor(recipient.role)}`}
              style={{ background: ROLE_BG[recipient.role], fontSize: 10, minWidth: 28 }}
            >
              {recipient.role}
            </span>
            {renderTeamLink(recipient.tid)}
            <span className={`ovr-pill ${recipient.ovr > 100 ? 'ovr-transcendent' : ''}`}>
              {recipient.ovr}
            </span>
          </div>
          <div className="kpi-sub">{recipient.summary}</div>
        </>
      ) : (
        <div className="kpi-sub" style={{ marginTop: 6 }}>
          Not awarded
        </div>
      )}
    </div>
  );

  const renderRosterCard = (title: string, list: AwardRecipient[], badgeColor?: string) => (
    <div className="card">
      <div className="card-title">
        <span style={badgeColor ? { color: badgeColor } : undefined}>{title}</span>
      </div>
      {list.length === 0 ? (
        <p className="page-subtitle">No selections recorded.</p>
      ) : (
        <div className="stack" style={{ gap: 6 }}>
          {list.map((r, i) => (
            <div
              key={`${r.pid}-${i}`}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: '5px 8px',
                borderRadius: 'var(--radius)',
                background: r.tid === state.userTid ? 'var(--row-user)' : 'var(--bg-surface-alt)',
                fontSize: 12.5,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                <span
                  className={`badge role-badge ${getRoleColor(r.role)}`}
                  style={{ background: ROLE_BG[r.role], fontSize: 10, minWidth: 30 }}
                >
                  {r.role}
                </span>
                <button
                  type="button"
                  className="player-link"
                  data-pid={r.pid} onClick={() => onSelectPlayer(r.pid)}
                >
                  {r.ign}
                </button>
                {renderTeamLink(r.tid)}
              </div>
              <span className={`ovr-pill ${r.ovr > 100 ? 'ovr-transcendent' : ''}`}>
                {r.ovr}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Trophy size={20} />
            Awards, History &amp; Hall of Fame
          </h1>
          <p className="page-subtitle">
            Live award races, domestic &amp; Worlds awards, past champions and Hall of Fame.
          </p>
        </div>
        {onNavigate && (
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onNavigate(`roster/${state.userTid}/dev`)}
          >
            Progression Log ›
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="tabs">
        <button
          type="button"
          className={`tab-btn ${activeTab === 'races' ? 'active' : ''}`}
          onClick={() => setActiveTab('races')}
        >
          Live Award Races
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'history' ? 'active' : ''}`}
          onClick={() => setActiveTab('history')}
        >
          Season Awards &amp; History
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'hof' ? 'active' : ''}`}
          onClick={() => setActiveTab('hof')}
        >
          Hall of Fame{hofData.inducted.length > 0 ? ` (${hofData.inducted.length})` : ''}
        </button>
      </div>

      {/* TAB 1: LIVE AWARD RACES */}
      {activeTab === 'races' && (
        <div className="stack">
          {renderRecipientTable('MVP Race (Top 10)', <Trophy size={16} />, liveRaces.mvpRace, 'Impact')}
          <p className="page-subtitle">
            Five analysts vote for MVP. Outstanding Player goes to the highest Impact with no vote
            {liveRaces.outstanding ? ` (now ${liveRaces.outstanding.ign}, ${Math.round(liveRaces.outstanding.score)})` : ''}. Season
            awards need {minAwardGames} of {regGames} games.
          </p>

          <div className="grid-2">
            {renderRecipientTable(
              'Rookie of the Year (ROY) Race',
              <Sparkles size={16} />,
              liveRaces.royRace,
              'Impact'
            )}
            {renderRecipientTable(
              'Most Improved Player (MIP) Race',
              <TrendingUp size={16} />,
              liveRaces.mipRace,
              'Impact rise'
            )}
            {renderRecipientTable(
              'Sixth Man of the Year Race',
              <Medal size={16} />,
              liveRaces.sixthManRace,
              'Impact'
            )}
          </div>

          {/* All-League By Role */}
          <div className="card">
            <div className="card-title">
              <span className="row-wrap">
                <Medal size={16} />
                All-League By Role (1st / 2nd / 3rd Team Tracking)
              </span>
            </div>
            <div className="grid-3">
              {ROLES.map((role) => {
                const top3 = liveRaces.allLeagueByRole[role].slice(0, 3);
                const tierLabels = ['1st Team', '2nd Team', '3rd Team'];
                return (
                  <div
                    key={role}
                    style={{
                      background: 'var(--bg-surface-alt)',
                      border: '1px solid var(--border)',
                      borderRadius: 'var(--radius)',
                      padding: 10,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        marginBottom: 8,
                      }}
                    >
                      <span
                        className={`badge role-badge ${getRoleColor(role)}`}
                        style={{ background: ROLE_BG[role] }}
                      >
                        {role}
                      </span>
                      <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        Top 3 Tracking
                      </span>
                    </div>
                    {top3.length === 0 ? (
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        No games played yet.
                      </div>
                    ) : (
                      <div className="stack" style={{ gap: 6 }}>
                        {top3.map((r, idx) => (
                          <div
                            key={r.pid}
                            style={{
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 2,
                              padding: '6px 8px',
                              borderRadius: 'var(--radius)',
                              background:
                                r.tid === state.userTid
                                  ? 'var(--row-user)'
                                  : 'var(--bg-surface)',
                              border: '1px solid var(--border)',
                            }}
                          >
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 6,
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <span
                                  className="badge"
                                  style={{
                                    background:
                                      idx === 0
                                        ? 'rgba(245, 158, 11, 0.2)'
                                        : 'var(--bg-surface-alt)',
                                    color:
                                      idx === 0 ? 'var(--accent-amber)' : 'var(--text-muted)',
                                    fontSize: 10,
                                  }}
                                >
                                  {tierLabels[idx]}
                                </span>
                                <button
                                  type="button"
                                  className="player-link"
                                  data-pid={r.pid} onClick={() => onSelectPlayer(r.pid)}
                                >
                                  {r.ign}
                                </button>
                                {renderTeamLink(r.tid)}
                              </div>
                              <strong style={{ fontSize: 12 }}>{r.score.toFixed(1)}</strong>
                            </div>
                            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                              {r.summary}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Stat Leaders */}
          <div className="card">
            <div className="card-title">
              <span className="row-wrap">
                <Flame size={16} />
                League Stat Leaders (Season {state.season})
              </span>
            </div>
            <div className="grid-3">
              {STAT_LEADER_META.map(({ key, title }) => {
                const leaders = liveRaces.statLeaders[key] ?? [];
                return (
                  <div
                    key={key}
                    style={{
                      background: 'var(--bg-surface-alt)',
                      border: '1px solid var(--border)',
                      borderRadius: 'var(--radius)',
                      padding: 10,
                    }}
                  >
                    <div className="kpi-label" style={{ marginBottom: 8 }}>
                      {title}
                    </div>
                    {leaders.length === 0 ? (
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        No qualified players yet.
                      </div>
                    ) : (
                      <div className="stack" style={{ gap: 5 }}>
                        {leaders.map((r, idx) => (
                          <div
                            key={r.pid}
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: 6,
                              fontSize: 12.5,
                              padding: '4px 6px',
                              borderRadius: 'var(--radius)',
                              background:
                                r.tid === state.userTid
                                  ? 'var(--row-user)'
                                  : 'var(--bg-surface)',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0 }}>
                              <span style={{ color: 'var(--text-muted)', width: 14 }}>
                                {idx + 1}.
                              </span>
                              <button
                                type="button"
                                className="player-link"
                                data-pid={r.pid} onClick={() => onSelectPlayer(r.pid)}
                              >
                                {r.ign}
                              </button>
                              {renderTeamLink(r.tid)}
                            </div>
                            <span
                              style={{
                                fontSize: 11.5,
                                color: 'var(--text-muted)',
                                textAlign: 'right',
                              }}
                            >
                              {r.summary}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SEASON AWARDS & HISTORY */}
      {activeTab === 'history' && (
        <div className="stack">
          {state.awards.length === 0 ? (
            <div className="card">
              <h3 style={{ margin: '0 0 6px' }}>No Completed Seasons Yet</h3>
              <p className="page-subtitle">
                Complete Season {state.season} playoffs to crown a Champion and record official awards.
              </p>
            </div>
          ) : (
            <>
              {/* Hall of Fame Spotlight Bar */}
              <div className="card" style={{ borderColor: 'rgba(245, 158, 11, 0.45)', background: 'var(--row-warning)' }}>
                <div className="row-wrap" style={{ justifyContent: 'space-between', gap: 10 }}>
                  <div className="stack" style={{ gap: 6, flex: '1 1 320px' }}>
                    <div className="row-wrap" style={{ gap: 8 }}>
                      <Crown size={16} color="var(--accent-amber)" />
                      <strong>
                        Hall of Fame ({hofData.inducted.length}{' '}
                        {hofData.inducted.length === 1 ? 'inductee' : 'inductees'})
                      </strong>
                    </div>
                    {hofData.inducted.length > 0 ? (
                      <div className="row-wrap" style={{ gap: 6 }}>
                        {hofData.inducted.slice(0, 4).map((row) => (
                          <button
                            key={row.player.pid}
                            type="button"
                            className="xref-chip"
                            data-pid={row.player.pid}
                            onClick={() => onSelectPlayer(row.player.pid)}
                          >
                            {row.player.ign}
                            {row.player.retiredYear ? ` (S${row.player.retiredYear})` : ''} · {row.score.toFixed(1)}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="row-wrap" style={{ gap: 6 }}>
                        <span className="preview-sub">
                          No retired inductees yet. Active locks (100+):
                        </span>
                        {hofData.activeOrBubble
                          .filter((r) => r.eligible)
                          .slice(0, 3)
                          .map((row) => (
                            <button
                              key={row.player.pid}
                              type="button"
                              className="xref-chip"
                              data-pid={row.player.pid}
                              onClick={() => onSelectPlayer(row.player.pid)}
                            >
                              {row.player.ign} · {row.score.toFixed(1)}
                            </button>
                          ))}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setActiveTab('hof')}
                  >
                    View Hall of Fame ›
                  </button>
                </div>
              </div>

              <div className="card">
                <div className="card-title" style={{ flexWrap: 'wrap' }}>
                  <span className="row-wrap">
                    <Award size={16} />
                    Season {selectedSeason} Summary
                  </span>
                  <div className="row-wrap">
                    <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>Season:</span>
                    <select
                      className="select"
                      value={selectedSeason}
                      onChange={(e) => setSelectedSeason(Number(e.target.value))}
                    >
                      {sortedAwards.map((a) => (
                        <option key={a.season} value={a.season}>
                          Season {a.season}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {activeSeasonAwards && (
                  <div className="stack">
                    {/* Champion & Runner-Up */}
                    <div className="grid-2">
                      <div
                        className="kpi-tile"
                        style={{ borderColor: 'rgba(245, 158, 11, 0.5)', background: 'var(--row-warning)' }}
                      >
                        <div className="kpi-label" style={{ color: 'var(--accent-amber)' }}>
                          League Champion
                        </div>
                        <div className="kpi-val" style={{ fontSize: 19 }}>
                          {(() => {
                            const champ = teamMap.get(activeSeasonAwards.championTid);
                            return champ ? (
                              <button
                                type="button"
                                className="player-link"
                                style={{ fontSize: 19 }}
                                onClick={() => onSelectTeam(champ.tid)}
                              >
                                <span
                                  className="team-dot"
                                  style={{ background: champ.color, marginRight: 7 }}
                                />
                                {champ.name} ({champ.abbrev})
                              </button>
                            ) : (
                              `Team #${activeSeasonAwards.championTid}`
                            );
                          })()}
                        </div>
                      </div>

                      <div className="kpi-tile">
                        <div className="kpi-label">Runner-Up</div>
                        <div className="kpi-val" style={{ fontSize: 19 }}>
                          {(() => {
                            const ru = teamMap.get(activeSeasonAwards.runnerUpTid);
                            return ru ? (
                              <button
                                type="button"
                                className="player-link"
                                style={{ fontSize: 19 }}
                                onClick={() => onSelectTeam(ru.tid)}
                              >
                                <span
                                  className="team-dot"
                                  style={{ background: ru.color, marginRight: 7 }}
                                />
                                {ru.name} ({ru.abbrev})
                              </button>
                            ) : (
                              `Team #${activeSeasonAwards.runnerUpTid}`
                            );
                          })()}
                        </div>
                      </div>
                    </div>

                    {/* Major Individual Awards */}
                    <div className="grid-4">
                      {renderAwardSpotCard('Regular Season MVP', activeSeasonAwards.mvp)}
                      {activeSeasonAwards.outstanding &&
                        renderAwardSpotCard('Outstanding Player', activeSeasonAwards.outstanding)}
                      {renderAwardSpotCard(
                        'Finals MVP',
                        activeSeasonAwards.finalsMvp,
                        'var(--accent-blue)'
                      )}
                      {renderAwardSpotCard(
                        'Rookie of the Year',
                        activeSeasonAwards.roy,
                        'var(--accent-green)'
                      )}
                      {renderAwardSpotCard(
                        'Most Improved Player',
                        activeSeasonAwards.mip,
                        'var(--god-purple)'
                      )}
                      {activeSeasonAwards.sixthMan &&
                        renderAwardSpotCard('Sixth Man of the Year', activeSeasonAwards.sixthMan)}
                    </div>

                    {/* MVP ballot */}
                    {activeSeasonAwards.mvpBallots && (
                      <div className="card">
                        <div className="card-title">
                          <span>MVP Ballot (10, 6 and 3 points)</span>
                          {activeSeasonAwards.controversial && (
                            <span className="badge" style={{ color: 'var(--accent-red)' }}>
                              Controversial vote
                            </span>
                          )}
                        </div>
                        <div className="table-wrap">
                          <table className="z-table">
                            <thead>
                              <tr>
                                <th className="sticky-col">Analyst</th>
                                <th>First</th>
                                <th>Second</th>
                                <th>Third</th>
                              </tr>
                            </thead>
                            <tbody>
                              {activeSeasonAwards.mvpBallots.map((ballot) => {
                                const analyst = ANALYSTS.find((a) => a.id === ballot.analyst)!;
                                return (
                                  <tr key={ballot.analyst}>
                                    <td className="sticky-col">
                                      {analyst.name}{' '}
                                      <span style={{ color: 'var(--text-muted)' }}>{analyst.type}</span>
                                    </td>
                                    {[0, 1, 2].map((i) => {
                                      const player = state.players.find((p) => p.pid === ballot.picks[i]);
                                      return (
                                        <td key={i}>
                                          {player && (
                                            <button
                                              type="button"
                                              className="player-link"
                                              data-pid={player.pid} onClick={() => onSelectPlayer(player.pid)}
                                            >
                                              {player.ign}
                                            </button>
                                          )}
                                        </td>
                                      );
                                    })}
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {/* Semifinals MVPs */}
                    {activeSeasonAwards.semifinalsMvps.length > 0 && (
                      <div className="grid-2">
                        {activeSeasonAwards.semifinalsMvps.map((sm, idx) => (
                          <React.Fragment key={`${sm.pid}-${idx}`}>
                            {renderAwardSpotCard(
                              `Semifinals MVP #${idx + 1}`,
                              sm,
                              'var(--text-muted)'
                            )}
                          </React.Fragment>
                        ))}
                      </div>
                    )}

                    {/* All-League 1st / 2nd / 3rd */}
                    <div className="grid-3">
                      {renderRosterCard(
                        '1st Team All-League',
                        activeSeasonAwards.allLeagueFirst,
                        'var(--accent-amber)'
                      )}
                      {renderRosterCard(
                        '2nd Team All-League',
                        activeSeasonAwards.allLeagueSecond,
                        'var(--accent-blue)'
                      )}
                      {renderRosterCard('3rd Team All-League', activeSeasonAwards.allLeagueThird)}
                    </div>

                    {/* Worlds Awards */}
                    {activeSeasonWorlds ? (
                      <div className="card">
                        <div className="card-title" style={{ flexWrap: 'wrap' }}>
                          <span className="row-wrap">
                            <Globe size={16} />
                            Season {selectedSeason} Worlds Awards
                          </span>
                          {onNavigate && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => onNavigate(`postseason/review/${selectedSeason}`)}
                            >
                              Worlds Review ›
                            </button>
                          )}
                        </div>
                        {(() => {
                          const w = activeSeasonWorlds;
                          const champ = w.championId
                            ? w.participants.find((p) => p.id === w.championId)
                            : undefined;
                          const finalsMvpMatch = w.finalsMvpIgn
                            ? w.participants
                                .flatMap((club) =>
                                  club.starters.map((sp) => ({ club, sp }))
                                )
                                .find(({ sp }) => sp.ign === w.finalsMvpIgn)
                            : undefined;
                          const worldsMvp = w.awards?.mvp;
                          const worldsBreakout = w.awards?.breakout;
                          const allWorldsFive = w.awards?.five ?? [];

                          return (
                            <div className="stack">
                              <div className="grid-4">
                                <div
                                  className="kpi-tile"
                                  style={{
                                    borderColor: 'rgba(59, 130, 246, 0.4)',
                                    background: 'var(--bg-surface-alt)',
                                  }}
                                >
                                  <div className="kpi-label" style={{ color: 'var(--accent-blue)' }}>
                                    Worlds Champion
                                  </div>
                                  <div
                                    style={{
                                      marginTop: 4,
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: 6,
                                      flexWrap: 'wrap',
                                      fontSize: 15,
                                    }}
                                  >
                                    {renderWorldsClub(w, w.championId, w.championName, true)}
                                    {champ && <RegionPill region={champ.region} />}
                                  </div>
                                </div>

                                <div className="kpi-tile">
                                  <div className="kpi-label" style={{ color: 'var(--accent-amber)' }}>
                                    Worlds Finals MVP
                                  </div>
                                  {w.finalsMvpIgn ? (
                                    <div
                                      style={{
                                        marginTop: 4,
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: 6,
                                        flexWrap: 'wrap',
                                      }}
                                    >
                                      {renderWorldsPlayer(
                                        finalsMvpMatch?.sp.pid,
                                        w.finalsMvpIgn,
                                        15
                                      )}
                                      {finalsMvpMatch && (
                                        <>
                                          <span
                                            className={`badge role-badge ${getRoleColor(finalsMvpMatch.sp.role)}`}
                                            style={{
                                              background: ROLE_BG[finalsMvpMatch.sp.role],
                                              fontSize: 10,
                                              minWidth: 28,
                                            }}
                                          >
                                            {finalsMvpMatch.sp.role}
                                          </span>
                                          {renderWorldsClub(w, finalsMvpMatch.club.id)}
                                        </>
                                      )}
                                    </div>
                                  ) : (
                                    <div className="kpi-sub" style={{ marginTop: 6 }}>
                                      Not awarded
                                    </div>
                                  )}
                                </div>

                                <div className="kpi-tile">
                                  <div className="kpi-label" style={{ color: 'var(--accent-amber)' }}>
                                    Worlds MVP
                                  </div>
                                  {worldsMvp ? (
                                    <>
                                      <div
                                        style={{
                                          marginTop: 4,
                                          display: 'flex',
                                          alignItems: 'center',
                                          gap: 6,
                                          flexWrap: 'wrap',
                                        }}
                                      >
                                        {renderWorldsPlayer(worldsMvp.pid, worldsMvp.ign, 15)}
                                        <span
                                          className={`badge role-badge ${getRoleColor(worldsMvp.role)}`}
                                          style={{
                                            background: ROLE_BG[worldsMvp.role],
                                            fontSize: 10,
                                            minWidth: 28,
                                          }}
                                        >
                                          {worldsMvp.role}
                                        </span>
                                        {renderWorldsClub(w, worldsMvp.clubId, worldsMvp.abbrev)}
                                      </div>
                                      <div className="kpi-sub">{worldsMvp.line}</div>
                                    </>
                                  ) : (
                                    <div className="kpi-sub" style={{ marginTop: 6 }}>
                                      Not recorded
                                    </div>
                                  )}
                                </div>

                                {worldsBreakout && (
                                  <div className="kpi-tile">
                                    <div className="kpi-label" style={{ color: 'var(--accent-green)' }}>
                                      Worlds Breakout
                                    </div>
                                    <div
                                      style={{
                                        marginTop: 4,
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: 6,
                                        flexWrap: 'wrap',
                                      }}
                                    >
                                      {renderWorldsPlayer(
                                        worldsBreakout.pid,
                                        worldsBreakout.ign,
                                        15
                                      )}
                                      <span
                                        className={`badge role-badge ${getRoleColor(worldsBreakout.role)}`}
                                        style={{
                                          background: ROLE_BG[worldsBreakout.role],
                                          fontSize: 10,
                                          minWidth: 28,
                                        }}
                                      >
                                        {worldsBreakout.role}
                                      </span>
                                      {renderWorldsClub(
                                        w,
                                        worldsBreakout.clubId,
                                        worldsBreakout.abbrev
                                      )}
                                    </div>
                                    <div className="kpi-sub">{worldsBreakout.line}</div>
                                  </div>
                                )}
                              </div>

                              {(() => {
                                const koSf = getWorldsKnockoutMvps(w).semifinals;
                                if (koSf.length === 0) return null;
                                return (
                                  <div className="grid-2">
                                    {koSf.map((sf) => {
                                      const sfPid = resolveWorldsPlayerPid(state, sf.ign, sf.club);
                                      return (
                                        <div key={sf.seriesId} className="kpi-tile">
                                          <div className="kpi-label">Worlds {sf.label}</div>
                                          <div
                                            style={{
                                              marginTop: 4,
                                              display: 'flex',
                                              alignItems: 'center',
                                              gap: 6,
                                              flexWrap: 'wrap',
                                            }}
                                          >
                                            {renderWorldsPlayer(sfPid, sf.ign, 14)}
                                            {sf.club && renderWorldsClub(w, sf.club.id, sf.club.abbrev)}
                                          </div>
                                          {sf.score && <div className="kpi-sub">Series {sf.score}</div>}
                                        </div>
                                      );
                                    })}
                                  </div>
                                );
                              })()}

                              {allWorldsFive.length > 0 && (
                                <div className="card">
                                  <div className="card-title">
                                    <span style={{ color: 'var(--accent-blue)' }}>
                                      All-Worlds Team
                                    </span>
                                  </div>
                                  <div className="stack" style={{ gap: 6 }}>
                                    {allWorldsFive.map((a) => {
                                      const club = w.participants.find((c) => c.id === a.clubId);
                                      const isUser = club?.tid === state.userTid;
                                      return (
                                        <div
                                          key={`${a.role}-${a.pid}`}
                                          style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'space-between',
                                            gap: 8,
                                            padding: '5px 8px',
                                            borderRadius: 'var(--radius)',
                                            background: isUser
                                              ? 'var(--row-user)'
                                              : 'var(--bg-surface-alt)',
                                            fontSize: 12.5,
                                            flexWrap: 'wrap',
                                          }}
                                        >
                                          <div
                                            style={{
                                              display: 'flex',
                                              alignItems: 'center',
                                              gap: 6,
                                              minWidth: 0,
                                            }}
                                          >
                                            <span
                                              className={`badge role-badge ${getRoleColor(a.role)}`}
                                              style={{
                                                background: ROLE_BG[a.role],
                                                fontSize: 10,
                                                minWidth: 30,
                                              }}
                                            >
                                              {a.role}
                                            </span>
                                            {renderWorldsPlayer(a.pid, a.ign)}
                                            {renderWorldsClub(w, a.clubId, a.abbrev)}
                                          </div>
                                          <span
                                            style={{
                                              color: 'var(--text-muted)',
                                              fontSize: 12,
                                            }}
                                          >
                                            {a.line}
                                          </span>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    ) : (
                      selectedSeason === state.season && (
                        <p className="page-subtitle">
                          Season {selectedSeason} Worlds awards will appear here once Worlds finishes.
                        </p>
                      )
                    )}

                    {/* Season Retirements & Hall of Fame Class */}
                    <div className="card stack" style={{ gap: 8 }}>
                      <div className="card-title" style={{ marginBottom: 0 }}>
                        <span className="row-wrap">
                          <Crown size={16} color="var(--accent-amber)" />
                          Season {selectedSeason} Retirements &amp; Hall of Fame Class
                        </span>
                        <button
                          type="button"
                          className="player-link"
                          style={{ fontSize: 12 }}
                          onClick={() => setActiveTab('hof')}
                        >
                          Full Hall of Fame ›
                        </button>
                      </div>
                      {seasonRetirements.total === 0 ? (
                        <div className="stack" style={{ gap: 6 }}>
                          <p className="page-subtitle" style={{ margin: 0 }}>
                            {selectedSeason === state.season
                              ? `Season ${selectedSeason} retirements and Hall of Fame inductions are finalized when Free Agency closes.`
                              : `No league retirements recorded after Season ${selectedSeason}.`}
                          </p>
                          {selectedSeason === state.season && (
                            <div className="row-wrap" style={{ gap: 6 }}>
                              <span className="preview-sub">Active HoF locks (100+):</span>
                              {hofData.activeOrBubble.filter((r) => r.eligible).slice(0, 4).length > 0 ? (
                                hofData.activeOrBubble
                                  .filter((r) => r.eligible)
                                  .slice(0, 4)
                                  .map((row) => (
                                    <button
                                      key={row.player.pid}
                                      type="button"
                                      className="xref-chip"
                                      data-pid={row.player.pid}
                                      onClick={() => onSelectPlayer(row.player.pid)}
                                    >
                                      {row.player.ign} ({row.score.toFixed(1)})
                                    </button>
                                  ))
                              ) : (
                                <span className="preview-sub">None yet.</span>
                              )}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="stack" style={{ gap: 8 }}>
                          {seasonRetirements.hofClass.length > 0 && (
                            <div className="stack" style={{ gap: 6 }}>
                              <strong style={{ fontSize: 12, color: 'var(--accent-amber)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                                Hall of Fame Inductees ({seasonRetirements.hofClass.length})
                              </strong>
                              {seasonRetirements.hofClass.map(renderRetirementCard)}
                            </div>
                          )}
                          {seasonRetirements.notable.length > 0 && (
                            <div className="stack" style={{ gap: 6 }}>
                              <strong style={{ fontSize: 12, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                                Notable Retirements ({seasonRetirements.notable.length})
                              </strong>
                              {seasonRetirements.notable.map(renderRetirementCard)}
                            </div>
                          )}
                          {seasonRetirements.others.length > 0 && (
                            <details className="fold">
                              <summary style={{ fontSize: 12.5 }}>
                                <strong>Also retired ({seasonRetirements.others.length})</strong>
                              </summary>
                              <div className="row-wrap" style={{ gap: 8, marginTop: 6, fontSize: 12.5 }}>
                                {seasonRetirements.others.map((r) => (
                                  <span key={r.pid}>
                                    <button
                                      type="button"
                                      className="player-link"
                                      data-pid={r.pid}
                                      onClick={() => onSelectPlayer(r.pid)}
                                    >
                                      {r.ign}
                                    </button>{' '}
                                    <span className="preview-sub">
                                      ({r.role}, {r.age}, {r.gp} GP)
                                    </span>
                                  </span>
                                ))}
                              </div>
                            </details>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Multi-season League History Table */}
              <div className="card">
                <div className="card-title">
                  <span>League History</span>
                </div>
                <div className="table-wrap">
                  <table className="z-table">
                    <thead>
                      <tr>
                        <th className="sticky-col">Season</th>
                        <th>Champion</th>
                        <th>Runner-Up</th>
                        <th>Regular Season MVP</th>
                        <th>Finals MVP</th>
                        <th>Rookie of the Year</th>
                        <th>Worlds Champion</th>
                        <th>Worlds MVP</th>
                        <th>HoF / Ret.</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sortedAwards.map((a) => {
                        const champ = teamMap.get(a.championTid);
                        const ru = teamMap.get(a.runnerUpTid);
                        const w = worldsBySeason.get(a.season);
                        const wChamp = w?.championId
                          ? w.participants.find((p) => p.id === w.championId)
                          : undefined;
                        const wMvp = w?.awards?.mvp;
                        return (
                          <tr
                            key={a.season}
                            className={a.season === selectedSeason ? 'row-user' : ''}
                          >
                            <td className="sticky-col" style={{ fontWeight: 700 }}>
                              <button
                                type="button"
                                className="player-link"
                                onClick={() => setSelectedSeason(a.season)}
                              >
                                S{a.season}
                              </button>
                            </td>
                            <td>
                              {champ ? (
                                <button
                                  type="button"
                                  className="player-link"
                                  onClick={() => onSelectTeam(champ.tid)}
                                  style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                                >
                                  <span
                                    className="team-dot"
                                    style={{ background: champ.color }}
                                  />
                                  {champ.name}
                                </button>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td>
                              {ru ? (
                                <button
                                  type="button"
                                  className="player-link"
                                  onClick={() => onSelectTeam(ru.tid)}
                                  style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                                >
                                  <span className="team-dot" style={{ background: ru.color }} />
                                  {ru.name}
                                </button>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td>
                              {a.mvp ? (
                                <span style={{ display: 'inline-flex', gap: 5 }}>
                                  <button
                                    type="button"
                                    className="player-link"
                                    data-pid={a.mvp!.pid} onClick={() => onSelectPlayer(a.mvp!.pid)}
                                  >
                                    {a.mvp.ign}
                                  </button>
                                  {a.controversial && (
                                    <span className="badge" title="Won by 3 points or fewer">
                                      Close vote
                                    </span>
                                  )}
                                  {renderTeamLink(a.mvp.tid)}
                                </span>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td>
                              {a.finalsMvp ? (
                                <span style={{ display: 'inline-flex', gap: 5 }}>
                                  <button
                                    type="button"
                                    className="player-link"
                                    data-pid={a.finalsMvp!.pid} onClick={() => onSelectPlayer(a.finalsMvp!.pid)}
                                  >
                                    {a.finalsMvp.ign}
                                  </button>
                                  {renderTeamLink(a.finalsMvp.tid)}
                                </span>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td>
                              {a.roy ? (
                                <span style={{ display: 'inline-flex', gap: 5 }}>
                                  <button
                                    type="button"
                                    className="player-link"
                                    data-pid={a.roy!.pid} onClick={() => onSelectPlayer(a.roy!.pid)}
                                  >
                                    {a.roy.ign}
                                  </button>
                                  {renderTeamLink(a.roy.tid)}
                                </span>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td>
                              {w ? (
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                                  {renderWorldsClub(w, w.championId, w.championName, true)}
                                  {wChamp && <RegionPill region={wChamp.region} />}
                                </span>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td>
                              {wMvp ? (
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                                  {renderWorldsPlayer(wMvp.pid, wMvp.ign)}
                                  {renderWorldsClub(w, wMvp.clubId, wMvp.abbrev)}
                                </span>
                              ) : w?.finalsMvpIgn ? (
                                <span>{w.finalsMvpIgn}</span>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td>
                              {(() => {
                                const ret = retirementsBySeason.get(a.season);
                                if (!ret || ret.total === 0) return '—';
                                if (ret.hofClass.length > 0) {
                                  return (
                                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                                      {ret.hofClass.map((r, i) => (
                                        <React.Fragment key={r.pid}>
                                          {i > 0 && ', '}
                                          <button
                                            type="button"
                                            className="player-link"
                                            style={{ color: 'var(--accent-amber)', fontWeight: 700 }}
                                            data-pid={r.pid}
                                            onClick={() => onSelectPlayer(r.pid)}
                                          >
                                            {r.ign}
                                          </button>
                                        </React.Fragment>
                                      ))}
                                      <span className="preview-sub">({ret.total})</span>
                                    </span>
                                  );
                                }
                                return <span className="preview-sub">{ret.total} ret.</span>;
                              })()}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 3: HALL OF FAME */}
      {activeTab === 'hof' && (
        <div className="stack">
          <div className="card">
            <div className="card-title">
              <span className="row-wrap">
                <Crown size={16} />
                Hall of Fame Inductees ({hofData.inducted.length})
              </span>
            </div>
            {hofData.inducted.length === 0 ? (
              <p className="page-subtitle">
                No players have been inducted yet. Retired legends with a HoF Score of 100+ earn induction.
              </p>
            ) : (
              <div className="table-wrap">
                <table className="z-table">
                  <thead>
                    <tr>
                      <th className="sticky-col">Player</th>
                      <th>Role</th>
                      <th className="num">HoF Score</th>
                      <th className="num">Peak OVR</th>
                      <th className="num">Titles</th>
                      <th className="num">Worlds</th>
                      <th className="num">MVPs</th>
                      <th className="num">Finals MVPs</th>
                      <th className="num">Career GP</th>
                      <th className="num">Career KDA</th>
                      <th className="num">Career DPM</th>
                      <th>Retired</th>
                    </tr>
                  </thead>
                  <tbody>
                    {hofData.inducted.map((row) => (
                      <tr key={row.player.pid}>
                        <td className="sticky-col" style={{ minWidth: 220, whiteSpace: 'normal' }}>
                          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                            <PlayerAvatar avatar={row.player.avatar} size={28} />
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                              <button
                                type="button"
                                className="player-link"
                                style={{ alignSelf: 'flex-start' }}
                                data-pid={row.player.pid} onClick={() => onSelectPlayer(row.player.pid)}
                              >
                                {row.player.ign}
                              </button>
                              <span className="preview-sub" style={{ fontSize: 11.5, lineHeight: 1.35 }}>
                                {buildCareerBlurb(state, row.player)}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td>
                          <span
                            className={`badge role-badge ${getRoleColor(row.player.role)}`}
                            style={{ background: ROLE_BG[row.player.role], fontSize: 10 }}
                          >
                            {row.player.role}
                          </span>
                        </td>
                        <td className="num" style={{ fontWeight: 800, color: 'var(--accent-amber)' }}>
                          {row.score.toFixed(1)}
                        </td>
                        <td className="num">
                          <span
                            className={`ovr-pill ${row.player.peakOvr > 100 ? 'ovr-transcendent' : ''}`}
                          >
                            {row.player.peakOvr}
                          </span>
                        </td>
                        <td className="num">{row.titles}</td>
                        <td className="num">{row.worldsTitles}</td>
                        <td className="num">{row.mvps}</td>
                        <td className="num">{row.finalsMvps}</td>
                        <td className="num">{row.gp}</td>
                        <td className="num">{row.kdaStr}</td>
                        <td className="num">{row.dpm || '—'}</td>
                        <td>{row.player.retiredYear ? `S${row.player.retiredYear}` : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Active Legends / On the Bubble */}
          <div className="card">
            <div className="card-title">
              <span className="row-wrap">
                <Users size={16} />
                On the Bubble &amp; Active Legends (Top 15)
              </span>
              <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 500 }}>
                Induction threshold: 100.0
              </span>
            </div>
            <div className="table-wrap">
              <table className="z-table">
                <thead>
                  <tr>
                    <th className="sticky-col">Player</th>
                    <th>Status</th>
                    <th>Role</th>
                    <th className="num">HoF Score</th>
                    <th className="num">Peak OVR</th>
                    <th className="num">Titles</th>
                    <th className="num">Worlds</th>
                    <th className="num">MVPs</th>
                    <th className="num">Career KDA</th>
                    <th className="num">Career DPM</th>
                  </tr>
                </thead>
                <tbody>
                  {hofData.activeOrBubble.map((row) => {
                    const p = row.player;
                    const tm = p.tid >= 0 ? teamMap.get(p.tid) : undefined;
                    return (
                      <tr
                        key={p.pid}
                        className={p.tid === state.userTid ? 'row-user' : ''}
                      >
                        <td className="sticky-col">
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <PlayerAvatar
                              avatar={p.avatar}
                              primaryColor={tm?.color ?? '#475569'}
                              secondaryColor={tm?.secondaryColor ?? '#1e293b'}
                              size={28}
                            />
                            <button
                              type="button"
                              className="player-link"
                              data-pid={p.pid} onClick={() => onSelectPlayer(p.pid)}
                            >
                              {p.ign}
                            </button>
                            {p.tid >= 0 && renderTeamLink(p.tid)}
                          </div>
                        </td>
                        <td>
                          {row.eligible ? (
                            <span
                              className="badge"
                              style={{
                                background: 'rgba(34, 197, 94, 0.18)',
                                color: 'var(--accent-green)',
                              }}
                            >
                              HoF Lock (100+)
                            </span>
                          ) : row.score >= 60 ? (
                            <span
                              className="badge"
                              style={{
                                background: 'rgba(245, 158, 11, 0.18)',
                                color: 'var(--accent-amber)',
                              }}
                            >
                              On Bubble
                            </span>
                          ) : (
                            <span className="badge archetype-badge">
                              {p.tid === -2 ? 'Retired' : `Age ${p.age}`}
                            </span>
                          )}
                        </td>
                        <td>
                          <span
                            className={`badge role-badge ${getRoleColor(p.role)}`}
                            style={{ background: ROLE_BG[p.role], fontSize: 10 }}
                          >
                            {p.role}
                          </span>
                        </td>
                        <td className="num" style={{ fontWeight: 700 }}>
                          {row.score.toFixed(1)}
                        </td>
                        <td className="num">
                          <span className={`ovr-pill ${p.peakOvr > 100 ? 'ovr-transcendent' : ''}`}>
                            {p.peakOvr}
                          </span>
                        </td>
                        <td className="num">{row.titles}</td>
                        <td className="num">{row.worldsTitles}</td>
                        <td className="num">{row.mvps}</td>
                        <td className="num">{row.kdaStr}</td>
                        <td className="num">{row.dpm || '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
