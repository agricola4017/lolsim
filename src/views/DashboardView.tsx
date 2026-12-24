import { GameTags } from '../components/GameTags';
import { LastSeasonBadge } from '../components/LastSeasonBadge';
import React, { useMemo } from 'react';
import { ArchetypeBadge } from '../components/ArchetypeBadge';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  Calendar,
  FastForward,
  GraduationCap,
  Newspaper,
  Play,
  Sparkles,
  Swords,
  Trophy,
} from 'lucide-react';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { TeamLogo } from '../components/TeamLogo';
import { getStandings, getTeamPayroll } from '../engine/league';
import { calcTeamOvr, getTeamStarters } from '../engine/ratings';
import {
  ARCHETYPE_LABELS,
  GameRecord,
  LeagueState,
  PHASE_LABELS,
  PlayoffSeries,
  ProgressionReportEntry,
  Role,
  ROLES,
  ScheduleGame,
  SCRIM_FOCUS_LABELS,
  SKILL_BADGE_INFO,
  Team,
  TimelineEvent,
} from '../types';
import {
  aggregateStats,
  formatDuration,
  formatKda,
  formatMoney,
  formatPct,
} from '../utils/format';

export interface DashboardViewProps {
  state: LeagueState;
  onSelectPlayer: (pid: number) => void;
  onSelectGame: (gid: number) => void;
  onNavigate: (view: string, teamId?: number) => void;
  onSimNextDay: () => void;
  onAdvancePhase: () => void;
}

const ROLE_COLORS: Record<Role, string> = {
  TOP: '#d97706',
  JGL: '#059669',
  MID: '#2563eb',
  ADC: '#dc2626',
  SUP: '#7c3aed',
};

const EVENT_TYPE_BADGE: Record<TimelineEvent['type'], { label: string; bg: string; color: string }> = {
  debut: { label: 'DEBUT', bg: 'rgba(37, 99, 235, 0.14)', color: 'var(--accent-blue)' },
  award: { label: 'AWARD', bg: 'rgba(245, 158, 11, 0.18)', color: 'var(--accent-amber)' },
  championship: { label: 'CHAMP', bg: 'rgba(245, 158, 11, 0.22)', color: 'var(--accent-amber)' },
  trade: { label: 'TRADE', bg: 'rgba(111, 66, 193, 0.16)', color: 'var(--god-purple)' },
  signing: { label: 'SIGN', bg: 'rgba(34, 160, 85, 0.16)', color: 'var(--accent-green)' },
  release: { label: 'RELEASE', bg: 'rgba(220, 53, 69, 0.15)', color: 'var(--accent-red)' },
  breakout: { label: 'BREAKOUT', bg: 'rgba(34, 160, 85, 0.18)', color: 'var(--accent-green)' },
  mentor: { label: 'MENTOR', bg: 'rgba(37, 99, 235, 0.15)', color: 'var(--accent-blue)' },
  feat: { label: 'FEAT', bg: 'rgba(111, 66, 193, 0.16)', color: 'var(--god-purple)' },
  retirement: { label: 'RETIRE', bg: 'var(--bg-surface-alt)', color: 'var(--text-muted)' },
  playoffs: { label: 'PLAYOFFS', bg: 'rgba(245, 158, 11, 0.18)', color: 'var(--accent-amber)' },
  league: { label: 'LEAGUE', bg: 'var(--bg-surface-alt)', color: 'var(--text-muted)' },
};

function getOvrPillStyle(val: number): React.CSSProperties | undefined {
  if (val > 100) return undefined;
  if (val >= 85) {
    return {
      backgroundColor: 'rgba(245, 158, 11, 0.18)',
      color: 'var(--accent-amber)',
      border: '1px solid rgba(245, 158, 11, 0.45)',
    };
  }
  if (val >= 70) {
    return {
      backgroundColor: 'rgba(34, 160, 85, 0.16)',
      color: 'var(--accent-green)',
      border: '1px solid rgba(34, 160, 85, 0.4)',
    };
  }
  if (val >= 55) {
    return {
      backgroundColor: 'rgba(37, 99, 235, 0.15)',
      color: 'var(--accent-blue)',
      border: '1px solid rgba(37, 99, 235, 0.35)',
    };
  }
  if (val >= 40) {
    return {
      backgroundColor: 'var(--bg-surface-alt)',
      color: 'var(--text-main)',
      border: '1px solid var(--border-strong)',
    };
  }
  return {
    backgroundColor: 'rgba(220, 53, 69, 0.15)',
    color: 'var(--accent-red)',
    border: '1px solid rgba(220, 53, 69, 0.35)',
  };
}

function getRatingTextStyle(val: number): React.CSSProperties {
  if (val > 100) return { color: 'var(--god-purple)', fontWeight: 800 };
  if (val >= 85) return { color: 'var(--accent-amber)', fontWeight: 700 };
  if (val >= 70) return { color: 'var(--accent-green)', fontWeight: 700 };
  if (val >= 55) return { color: 'var(--accent-blue)', fontWeight: 600 };
  if (val >= 40) return { color: 'var(--text-main)' };
  return { color: 'var(--accent-red)' };
}

/**
 * Primary franchise dashboard showing KPIs, Starting 5, recent games, next matchup,
 * offseason progression breakthroughs, and league news feed.
 */
export const DashboardView: React.FC<DashboardViewProps> = ({
  state,
  onSelectPlayer,
  onSelectGame,
  onNavigate,
  onSimNextDay,
  onAdvancePhase,
}) => {
  const teamMap = useMemo(() => new Map<number, Team>(state.teams.map((t) => [t.tid, t])), [state.teams]);
  const playerMap = useMemo(() => new Map(state.players.map((p) => [p.pid, p])), [state.players]);

  const userTeam = teamMap.get(state.userTid) ?? state.teams[0];
  const standings = useMemo(() => getStandings(state), [state]);
  const userRankIdx = standings.findIndex((t) => t.tid === userTeam.tid);
  const userStanding = userRankIdx >= 0 ? standings[userRankIdx] : undefined;
  const userRank = userRankIdx >= 0 ? userRankIdx + 1 : 1;

  const starters = useMemo(
    () => getTeamStarters(state.players, userTeam.tid),
    [state.players, userTeam.tid]
  );
  const teamOvr = useMemo(() => calcTeamOvr(state.players, userTeam.tid), [state.players, userTeam.tid]);
  const payroll = useMemo(() => getTeamPayroll(state, userTeam.tid), [state, userTeam.tid]);

  const cap = state.settings.salaryCap;
  const capType = state.settings.capType;
  const capDiff = cap - payroll;

  const remainingRegGames = useMemo(
    () =>
      state.schedule.filter(
        (g) => !g.played && (g.blueTid === userTeam.tid || g.redTid === userTeam.tid)
      ).length,
    [state.schedule, userTeam.tid]
  );

  const nextScheduleGame: ScheduleGame | undefined = useMemo(
    () =>
      state.schedule.find(
        (g) => !g.played && (g.blueTid === userTeam.tid || g.redTid === userTeam.tid)
      ),
    [state.schedule, userTeam.tid]
  );

  const activePlayoffSeries: PlayoffSeries | undefined = useMemo(
    () =>
      state.playoffs.find(
        (s) =>
          s.winnerTid === undefined &&
          s.highSeedTid >= 0 &&
          s.lowSeedTid >= 0 &&
          (s.highSeedTid === userTeam.tid || s.lowSeedTid === userTeam.tid)
      ),
    [state.playoffs, userTeam.tid]
  );

  const recentGames: GameRecord[] = useMemo(
    () =>
      state.games
        .filter(
          (g) =>
            g.season === state.season &&
            (g.blue.tid === userTeam.tid || g.red.tid === userTeam.tid)
        )
        .slice(-6)
        .reverse(),
    [state.games, state.season, userTeam.tid]
  );

  const latestEvents = useMemo(() => state.events.slice(-12).reverse(), [state.events]);

  const activeQuests = useMemo(() => {
    const list = (state.quests ?? []).filter((q) => !q.claimed);
    return [...list]
      .sort((a, b) => {
        // Claimable (completed && !claimed) first, then highest completion ratio
        if (a.completed !== b.completed) return a.completed ? -1 : 1;
        const ra = a.goal > 0 ? a.progress / a.goal : 0;
        const rb = b.goal > 0 ? b.progress / b.goal : 0;
        return rb - ra;
      })
      .slice(0, 3);
  }, [state.quests]);

  const topBreakthroughs: ProgressionReportEntry[] = useMemo(() => {
    if (state.phase !== 'PRESEASON' || state.lastProgressionReport.length === 0) return [];
    return [...state.lastProgressionReport]
      .filter((r) => r.newOvr > r.oldOvr || r.breakthrough)
      .sort((a, b) => {
        if (a.breakthrough !== b.breakthrough) return a.breakthrough ? -1 : 1;
        const deltaDiff = b.newOvr - b.oldOvr - (a.newOvr - a.oldOvr);
        if (deltaDiff !== 0) return deltaDiff;
        return b.newOvr - a.newOvr;
      })
      .slice(0, 6);
  }, [state.lastProgressionReport, state.phase]);

  const expiringCount = useMemo(
    () =>
      state.players.filter(
        (p) => p.tid === userTeam.tid && p.contract.exp <= state.season
      ).length,
    [state.players, state.season, userTeam.tid]
  );

  const isSimDayPhase = state.phase === 'REGULAR_SEASON' || state.phase === 'PLAYOFFS';

  return (
    <div className="stack">
      {/* Page Header */}
      <div className="page-header">
        <div>
          <div className="row-wrap">
            <TeamLogo
              abbrev={userTeam.abbrev}
              color={userTeam.color}
              secondaryColor={userTeam.secondaryColor}
              icon={userTeam.icon}
              size={28}
            />
            <h1 className="page-title">
              {userTeam.name} ({userTeam.abbrev})
            </h1>
            <span className="badge archetype-badge">{userTeam.region}</span>
            {state.settings.enabled && <span className="badge god-badge">GOD MODE</span>}
          </div>
          <p className="page-subtitle">
            Season {state.season} • {PHASE_LABELS[state.phase]} • Day {state.day}
          </p>
        </div>

        <div className="row-wrap">
          <button
            type="button"
            className="btn"
            onClick={() => onNavigate('roster', userTeam.tid)}
          >
            Manage Roster
          </button>
          {isSimDayPhase ? (
            <button type="button" className="btn-play" onClick={onSimNextDay}>
              <Play size={14} />
              {state.phase === 'PLAYOFFS' ? 'Sim Playoff Day' : 'Sim Next Day'}
            </button>
          ) : (
            <button type="button" className="btn-play" onClick={onAdvancePhase}>
              <FastForward size={14} />
              {state.phase === 'PRESEASON'
                ? 'Start Regular Season'
                : state.phase === 'RESIGNING'
                  ? 'Proceed to Free Agency'
                  : state.phase === 'WORLDS'
                    ? 'Sim Worlds to Awards'
                    : 'Advance to Next Season'}
            </button>
          )}
        </div>
      </div>

      {/* Top 4 KPI Tiles */}
      <div className="grid-4">
        <div className="kpi-tile">
          <div className="kpi-label">Record & Rank</div>
          <div className="kpi-val">
            {userTeam.wins}-{userTeam.losses}{' '}
            <span style={{ fontSize: 15, color: 'var(--text-muted)', fontWeight: 700 }}>
              (#{userRank})
            </span>
          </div>
          <div className="kpi-sub">
            Win% {formatPct(userStanding?.winPct ?? 0)} • Streak:{' '}
            <strong
              style={{
                color: userStanding?.streak.startsWith('W')
                  ? 'var(--accent-green)'
                  : userStanding?.streak.startsWith('L')
                    ? 'var(--accent-red)'
                    : 'var(--text-muted)',
              }}
            >
              {userStanding?.streak ?? '-'}
            </strong>
          </div>
        </div>

        <div className="kpi-tile">
          <div className="kpi-label">Starting 5 OVR</div>
          <div className="kpi-val" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              className={`ovr-pill${teamOvr > 100 ? ' ovr-transcendent' : ''}`}
              style={{ ...getOvrPillStyle(teamOvr), fontSize: 18, padding: '2px 10px' }}
            >
              {teamOvr}
            </span>
            <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>
              {starters.length}/5 Starters
            </span>
          </div>
          <div className="kpi-sub">
            Scrim: {SCRIM_FOCUS_LABELS[userTeam.scrimFocus].name}
          </div>
        </div>

        <div className="kpi-tile">
          <div className="kpi-label">Payroll vs Salary Cap</div>
          <div className="kpi-val">{formatMoney(payroll)}</div>
          <div className="kpi-sub">
            {capType === 'none' ? (
              'Salary Cap: Unlimited'
            ) : (
              <>
                Cap {formatMoney(cap)} ({capType}) •{' '}
                <span
                  style={{
                    color: capDiff >= 0 ? 'var(--accent-green)' : 'var(--accent-red)',
                    fontWeight: 700,
                  }}
                >
                  {capDiff >= 0
                    ? `${formatMoney(capDiff)} space`
                    : `${formatMoney(Math.abs(capDiff))} over`}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="kpi-tile">
          <div className="kpi-label">Current Phase & Day</div>
          <div className="kpi-val" style={{ fontSize: 19 }}>
            {PHASE_LABELS[state.phase]}
          </div>
          <div className="kpi-sub">
            Season {state.season} • Day {state.day}
            {state.phase === 'REGULAR_SEASON' && ` • ${remainingRegGames} games left`}
            {state.phase === 'RESIGNING' && ` • ${expiringCount} expiring`}
          </div>
        </div>
      </div>

      {/* Next Matchup & Recent Games (Above-the-Fold Primary Loop) */}
      <div className="grid-2">
        {/* Next Matchup Preview */}
        <div className="card">
          <div className="card-title">
            <span className="row-wrap">
              <Calendar size={16} />
              <span>Next Matchup</span>
            </span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onNavigate(state.phase === 'PLAYOFFS' ? 'playoffs' : 'schedule')}
            >
              {state.phase === 'PLAYOFFS' ? 'Bracket' : 'Schedule'}
            </button>
          </div>

          {state.phase === 'REGULAR_SEASON' && nextScheduleGame ? (
            (() => {
              const blue = teamMap.get(nextScheduleGame.blueTid);
              const red = teamMap.get(nextScheduleGame.redTid);
              const blueOvr = blue ? calcTeamOvr(state.players, blue.tid) : 0;
              const redOvr = red ? calcTeamOvr(state.players, red.tid) : 0;
              const isUserBlue = blue?.tid === userTeam.tid;
              return (
                <div className="stack" style={{ gap: 10 }}>
                  <div
                    style={{
                      fontSize: 12,
                      color: 'var(--text-muted)',
                      display: 'flex',
                      justifyContent: 'space-between',
                    }}
                  >
                    <span>Day {nextScheduleGame.day} • Regular Season</span>
                    <span>You are {isUserBlue ? 'Blue Side' : 'Red Side'}</span>
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr auto 1fr',
                      alignItems: 'center',
                      gap: 10,
                      padding: 12,
                      borderRadius: 'var(--radius)',
                      background: 'var(--bg-surface-alt)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    <div>
                      <div className="row-wrap" style={{ gap: 6 }}>
                        {blue && (
                          <TeamLogo
                            abbrev={blue.abbrev}
                            color={blue.color}
                            secondaryColor={blue.secondaryColor}
                            icon={blue.icon}
                            size={20}
                          />
                        )}
                        <strong style={{ fontSize: 14 }}>{blue?.name}</strong><LastSeasonBadge state={state} tid={blue?.tid ?? -1} />
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                        {blue?.wins}-{blue?.losses} • OVR{' '}
                        <span style={getRatingTextStyle(blueOvr)}>{blueOvr}</span>
                      </div>
                    </div>

                    <div
                      style={{
                        fontWeight: 800,
                        fontSize: 12,
                        color: 'var(--text-muted)',
                        padding: '0 6px',
                      }}
                    >
                      VS
                    </div>

                    <div style={{ textAlign: 'right' }}>
                      <div
                        className="row-wrap"
                        style={{ gap: 6, justifyContent: 'flex-end' }}
                      >
                        <strong style={{ fontSize: 14 }}>{red?.name}</strong><LastSeasonBadge state={state} tid={red?.tid ?? -1} />
                        {red && (
                          <TeamLogo
                            abbrev={red.abbrev}
                            color={red.color}
                            secondaryColor={red.secondaryColor}
                            icon={red.icon}
                            size={20}
                          />
                        )}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                        {red?.wins}-{red?.losses} • OVR{' '}
                        <span style={getRatingTextStyle(redOvr)}>{redOvr}</span>
                      </div>
                    </div>
                  </div>

                  <button type="button" className="btn btn-success" onClick={onSimNextDay}>
                    <Play size={14} /> Sim Day {nextScheduleGame.day}
                  </button>
                </div>
              );
            })()
          ) : state.phase === 'PLAYOFFS' && activePlayoffSeries ? (
            (() => {
              const high = teamMap.get(activePlayoffSeries.highSeedTid);
              const low = teamMap.get(activePlayoffSeries.lowSeedTid);
              return (
                <div className="stack" style={{ gap: 10 }}>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {activePlayoffSeries.roundName} • Best of {activePlayoffSeries.bestOf}
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: 12,
                      borderRadius: 'var(--radius)',
                      background: 'var(--bg-surface-alt)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    <div>
                      <div className="row-wrap" style={{ gap: 6 }}>
                        <span className="team-dot" style={{ backgroundColor: high?.color }} />
                        <strong>
                          #{activePlayoffSeries.highSeed} {high?.abbrev}
                        </strong>
                      </div>
                      <div className="row-wrap" style={{ gap: 6, marginTop: 6 }}>
                        <span className="team-dot" style={{ backgroundColor: low?.color }} />
                        <strong>
                          #{activePlayoffSeries.lowSeed} {low?.abbrev}
                        </strong>
                      </div>
                    </div>
                    <div style={{ textAlign: 'right', fontSize: 18, fontWeight: 800 }}>
                      <div>{activePlayoffSeries.highWins}</div>
                      <div style={{ marginTop: 2 }}>{activePlayoffSeries.lowWins}</div>
                    </div>
                  </div>
                  <button type="button" className="btn btn-success" onClick={onSimNextDay}>
                    <Play size={14} /> Sim Next Playoff Game
                  </button>
                </div>
              );
            })()
          ) : (
            <div className="stack" style={{ gap: 10 }}>
              <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                {state.phase === 'PRESEASON' &&
                  'Preseason is active. Review your Starting 5, assign Scrim Focus & Mentor Pairs, then tip off the season.'}
                {state.phase === 'PLAYOFFS' &&
                  'Your team is not active in the current playoff matchup. Check the Playoff Bracket or advance.'}
                {state.phase === 'RESIGNING' &&
                  `Re-Signing Phase: ${expiringCount} player(s) on your roster have expiring contracts.`}
                {state.phase === 'FREE_AGENCY' &&
                  'Free Agency is open! Sign prospects or veterans before advancing to the next season.'}
                {state.phase === 'REGULAR_SEASON' &&
                  'All regular season games are complete.'}
              </div>
              <div className="row-wrap">
                {state.phase === 'RESIGNING' && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => onNavigate('roster', userTeam.tid)}
                  >
                    Review Expiring Contracts
                  </button>
                )}
                {state.phase === 'FREE_AGENCY' && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => onNavigate('free_agents')}
                  >
                    Open Free Agency
                  </button>
                )}
                <button type="button" className="btn btn-success" onClick={onAdvancePhase}>
                  <FastForward size={14} /> Advance Phase
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Recent Team Games */}
        <div className="card">
          <div className="card-title">
            <span className="row-wrap">
              <Trophy size={16} />
              <span>Recent Team Games</span>
            </span>
            <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 500 }}>
              <span><span className="hint-mouse">Click</span><span className="hint-touch">Tap</span> for Box Score</span>
            </span>
          </div>

          {recentGames.length === 0 ? (
            <div style={{ color: 'var(--text-muted)', fontSize: 13, padding: '12px 0' }}>
              No games played yet in Season {state.season}.
            </div>
          ) : (
            <div className="stack" style={{ gap: 5 }}>
              {recentGames.map((g) => {
                const isBlue = g.blue.tid === userTeam.tid;
                const won = g.winnerTid === userTeam.tid;
                const oppTid = isBlue ? g.red.tid : g.blue.tid;
                const opp = teamMap.get(oppTid);
                const myBox = isBlue ? g.blue : g.red;
                const oppBox = isBlue ? g.red : g.blue;
                const mvp = playerMap.get(g.mvpPid);

                return (
                  <button
                    key={g.gid}
                    type="button"
                    onClick={() => onSelectGame(g.gid)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      width: '100%',
                      textAlign: 'left',
                      padding: '6px 10px',
                      borderRadius: 'var(--radius)',
                      border: '1px solid var(--border)',
                      background: 'var(--bg-surface-alt)',
                      cursor: 'pointer',
                    }}
                  >
                    <div className="row-wrap" style={{ gap: 8 }}>
                      <span
                        className="badge"
                        style={{
                          minWidth: 26,
                          justifyContent: 'center',
                          backgroundColor: won
                            ? 'rgba(34, 160, 85, 0.18)'
                            : 'rgba(220, 53, 69, 0.16)',
                          color: won ? 'var(--accent-green)' : 'var(--accent-red)',
                        }}
                      >
                        {won ? 'W' : 'L'}
                      </span>
                      {opp && (
                        <TeamLogo
                          abbrev={opp.abbrev}
                          color={opp.color}
                          secondaryColor={opp.secondaryColor}
                          icon={opp.icon}
                          size={18}
                        />
                      )}
                      <strong style={{ fontSize: 13 }}>
                        vs {opp?.name ?? `Team ${oppTid}`}
                      </strong>
                      <LastSeasonBadge state={state} tid={oppTid} />
                      <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {g.playoffs ? g.roundName ?? 'Playoffs' : `Day ${g.day}`}
                      </span>
                    </div>

                    <div style={{ textAlign: 'right', fontSize: 12 }}>
                      <div style={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                        {myBox.kills}-{oppBox.kills} ({formatDuration(g.durationMin)}) <GameTags game={g} />
                      </div>
                      {mvp && (
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          MVP: {mvp.ign}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Starting 5 Quick Table */}
      <div className="card">
        <div className="card-title">
          <span>Starting 5 Lineup</span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onNavigate('roster', userTeam.tid)}
          >
            Full Roster &amp; Scrims <ArrowRight size={13} />
          </button>
        </div>

        <div className="table-wrap">
          <table className="z-table">
            <thead>
              <tr>
                <th>Slot</th>
                <th className="sticky-col">Player</th>
                <th className="num">Age</th>
                <th>Archetype</th>
                <th className="num">OVR</th>
                <th className="num">POT</th>
                <th>Skills</th>
                <th className="num">KDA</th>
                <th className="num">DPM</th>
                <th className="num">CS/m</th>
              </tr>
            </thead>
            <tbody>
              {starters.length === 0 ? (
                <tr>
                  <td colSpan={10} style={{ textAlign: 'center', padding: 16, color: 'var(--text-muted)' }}>
                    No starters assigned. Visit Roster to configure your lineup.
                  </td>
                </tr>
              ) : (
                starters.map((p, idx) => {
                  const slotRole = ROLES[idx] ?? p.role;
                  const outOfRole = p.role !== slotRole;
                  const regLines = p.stats.filter(
                    (s) => s.season === state.season && !s.playoffs
                  );
                  const seasonLines =
                    regLines.length > 0
                      ? regLines
                      : p.stats.filter((s) => s.season === state.season);
                  const agg = aggregateStats(seasonLines);

                  return (
                    <tr key={p.pid}>
                      <td>
                        <div className="cell-inline" style={{ gap: 4 }}>
                          <span
                            className="badge role-badge"
                            style={{ backgroundColor: ROLE_COLORS[slotRole] }}
                          >
                            {slotRole}
                          </span>
                          {outOfRole && (
                            <span
                              title={`Natural ${p.role}${p.secondaryRole ? ` / ${p.secondaryRole}` : ''}`}
                              style={{ color: 'var(--accent-amber)', display: 'inline-flex' }}
                            >
                              <AlertTriangle size={13} />
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="sticky-col">
                        <div className="cell-inline" style={{ gap: 8 }}>
                          <PlayerAvatar
                            avatar={p.avatar}
                            primaryColor={userTeam.color}
                            secondaryColor={userTeam.secondaryColor}
                            size={28}
                          />
                          <div>
                            <button
                              type="button"
                              className="player-link"
                              onClick={() => onSelectPlayer(p.pid)}
                            >
                              {p.ign}
                            </button>
                            {outOfRole && (
                              <div style={{ fontSize: 10.5, color: 'var(--accent-amber)' }}>
                                Nat: {p.role}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="num">{p.age}</td>
                      <td>
                        <ArchetypeBadge archetype={p.archetype} />
                      </td>
                      <td className="num">
                        <span
                          className={`ovr-pill${p.ratings.ovr > 100 ? ' ovr-transcendent' : ''}`}
                          style={getOvrPillStyle(p.ratings.ovr)}
                        >
                          {p.ratings.ovr}
                        </span>
                      </td>
                      <td className="num">
                        <span
                          className={`ovr-pill${p.ratings.pot > 100 ? ' ovr-transcendent' : ''}`}
                          style={getOvrPillStyle(p.ratings.pot)}
                        >
                          {p.ratings.pot}
                        </span>
                      </td>
                      <td>
                        <div className="cell-inline">
                          {p.skills.length === 0 ? (
                            <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>—</span>
                          ) : (
                            p.skills.map((sk) => (
                              <span
                                key={sk}
                                className="skill-badge"
                                title={`${SKILL_BADGE_INFO[sk].name}: ${SKILL_BADGE_INFO[sk].desc}`}
                              >
                                {sk}
                              </span>
                            ))
                          )}
                        </div>
                      </td>
                      <td className="num" style={{ fontWeight: 600 }}>
                        {agg.gp > 0 ? formatKda(agg.kills, agg.deaths, agg.assists) : '—'}
                      </td>
                      <td className="num">{agg.gp > 0 ? Math.round(agg.dpm) : '—'}</td>
                      <td className="num">{agg.gp > 0 ? agg.csm.toFixed(1) : '—'}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Development & Coaching Snapshot */}
      <div
        className="card"
        style={{
          padding: '10px 14px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <div className="row-wrap" style={{ gap: 16, flex: '1 1 320px' }}>
          <div className="row-wrap" style={{ gap: 7 }}>
            <GraduationCap size={17} color="var(--accent-blue)" />
            <strong style={{ fontSize: 13.5 }}>Development &amp; Coaching Snapshot</strong>
          </div>

          <div className="row-wrap" style={{ gap: 10, fontSize: 12.5 }}>
            <span
              className="badge"
              style={{
                background: 'rgba(37, 99, 235, 0.12)',
                color: 'var(--accent-blue)',
                border: '1px solid rgba(37, 99, 235, 0.28)',
                padding: '3px 8px',
              }}
              title={SCRIM_FOCUS_LABELS[userTeam.scrimFocus].desc}
            >
              Scrim Focus: {SCRIM_FOCUS_LABELS[userTeam.scrimFocus].name}
            </span>

            <span
              className="badge archetype-badge"
              style={{ padding: '3px 8px', color: 'var(--text-main)' }}
            >
              Mentor Pairs: <strong>&nbsp;{userTeam.mentorPairs.length}</strong>
            </span>

            <span
              className="badge"
              style={{
                background:
                  (userTeam.focusPids?.length ?? 0) > 0
                    ? 'rgba(245, 158, 11, 0.16)'
                    : 'var(--bg-surface-alt)',
                color:
                  (userTeam.focusPids?.length ?? 0) > 0
                    ? 'var(--accent-amber)'
                    : 'var(--text-muted)',
                border: '1px solid var(--border)',
                padding: '3px 8px',
              }}
            >
              Focus Prospects: {userTeam.focusPids?.length ?? 0} / 2
            </span>
          </div>
        </div>

        <button
          type="button"
          className="btn btn-sm btn-primary"
          onClick={() => onNavigate('development')}
        >
          Open Development Hub <ArrowRight size={13} />
        </button>
      </div>

      {/* Active Rivalry Quests */}
      <div className="card">
        <div className="card-title" style={{ flexWrap: 'wrap', gap: 8 }}>
          <span className="row-wrap" style={{ gap: 7 }}>
            <Swords size={16} color="var(--accent-amber)" />
            <span>Active Rivalry Quests</span>
            {activeQuests.some((q) => q.completed && !q.claimed) && (
              <span
                className="badge"
                style={{
                  background: 'rgba(34, 160, 85, 0.18)',
                  color: 'var(--accent-green)',
                }}
              >
                Reward Ready
              </span>
            )}
          </span>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => onNavigate('quests')}
          >
            Open Quests <ArrowRight size={13} />
          </button>
        </div>

        {activeQuests.length === 0 ? (
          <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
            No active rivalry quests right now. Play matches or check the Rivalry Quests hub as
            rivalries heat up.
          </div>
        ) : (
          <div className="grid-3" style={{ gap: 10 }}>
            {activeQuests.map((q) => {
              const pct = q.goal > 0 ? Math.min(100, Math.round((q.progress / q.goal) * 100)) : 0;
              const isClaimable = q.completed && !q.claimed;
              return (
                <div
                  key={q.id}
                  style={{
                    padding: '9px 11px',
                    borderRadius: 'var(--radius)',
                    border: `1px solid ${isClaimable ? 'var(--accent-green)' : 'var(--border)'}`,
                    background: isClaimable ? 'var(--row-success)' : 'var(--bg-surface-alt)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                    justifyContent: 'space-between',
                  }}
                >
                  <div>
                    <div
                      className="row-wrap"
                      style={{ justifyContent: 'space-between', gap: 6, alignItems: 'flex-start' }}
                    >
                      <strong style={{ fontSize: 13 }}>{q.title}</strong>
                      <span
                        className="badge"
                        style={
                          isClaimable
                            ? {
                                background: 'var(--accent-green)',
                                color: '#fff',
                                fontSize: 10,
                              }
                            : {
                                background: 'rgba(37, 99, 235, 0.14)',
                                color: 'var(--accent-blue)',
                                fontSize: 10,
                              }
                        }
                      >
                        {isClaimable ? 'CLAIMABLE' : `${q.progress}/${q.goal}`}
                      </span>
                    </div>
                    <div
                      style={{
                        fontSize: 11.5,
                        color: 'var(--text-muted)',
                        marginTop: 3,
                        lineHeight: 1.35,
                      }}
                    >
                      {q.description}
                    </div>
                  </div>

                  <div>
                    <div className="rating-bar-track" style={{ height: 5 }}>
                      <div
                        className="rating-bar-fill"
                        style={{
                          width: `${pct}%`,
                          background: isClaimable
                            ? 'var(--accent-green)'
                            : 'var(--accent-amber)',
                        }}
                      />
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: 11,
                        color: 'var(--text-muted)',
                        marginTop: 4,
                      }}
                    >
                      <span>
                        Progress: {q.progress}/{q.goal}
                      </span>
                      <span>
                        +{formatMoney(q.reward.cashK)}
                        {q.reward.devTokens > 0 ? ` · +${q.reward.devTokens} Token` : ''}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Preseason Offseason Breakthroughs & Risers Highlight */}
      {topBreakthroughs.length > 0 && (
        <div
          className="card"
          style={{
            borderColor: 'var(--accent-green)',
            background:
              'linear-gradient(135deg, rgba(34, 160, 85, 0.08), rgba(37, 99, 235, 0.05))',
          }}
        >
          <div className="card-title">
            <span className="row-wrap">
              <Sparkles size={16} color="var(--accent-green)" />
              <span>Top Offseason Breakthroughs & Risers</span>
            </span>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => onNavigate('awards')}
            >
              Awards & Progression <ArrowRight size={13} />
            </button>
          </div>
          <div className="grid-3">
            {topBreakthroughs.map((entry) => {
              const t = teamMap.get(entry.tid);
              const delta = entry.newOvr - entry.oldOvr;
              const isUser = entry.tid === userTeam.tid;
              return (
                <div
                  key={entry.pid}
                  style={{
                    padding: '9px 11px',
                    borderRadius: 'var(--radius)',
                    border: `1px solid ${isUser ? 'var(--accent-blue)' : 'var(--border)'}`,
                    background: 'var(--bg-surface)',
                  }}
                >
                  <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
                    <div className="row-wrap" style={{ gap: 6 }}>
                      <span
                        className="badge role-badge"
                        style={{ backgroundColor: ROLE_COLORS[entry.role] }}
                      >
                        {entry.role}
                      </span>
                      <button
                        type="button"
                        className="player-link"
                        onClick={() => onSelectPlayer(entry.pid)}
                      >
                        {entry.ign}
                      </button>
                      <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {t ? t.abbrev : 'FA'} • {entry.age}y
                      </span>
                    </div>
                    <span
                      style={{
                        fontWeight: 800,
                        fontSize: 12.5,
                        color: 'var(--accent-green)',
                      }}
                    >
                      {entry.oldOvr} → {entry.newOvr} (+{delta})
                    </span>
                  </div>
                  <div className="row-wrap" style={{ marginTop: 6, gap: 4 }}>
                    {entry.breakthrough && (
                      <span
                        className="badge"
                        style={{
                          background: 'rgba(34, 160, 85, 0.16)',
                          color: 'var(--accent-green)',
                        }}
                      >
                        BREAKTHROUGH
                      </span>
                    )}
                    {entry.mentorBoost && (
                      <span
                        className="badge"
                        style={{
                          background: 'rgba(37, 99, 235, 0.14)',
                          color: 'var(--accent-blue)',
                        }}
                      >
                        MENTORED
                      </span>
                    )}
                    {isUser && (
                      <span
                        className="badge"
                        style={{
                          background: 'var(--row-user)',
                          color: 'var(--accent-blue)',
                        }}
                      >
                        YOUR TEAM
                      </span>
                    )}
                  </div>
                  {entry.note && (
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>
                      {entry.note}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* League News / Storylines Feed */}
      <div className="card">
        <div className="card-title">
          <span className="row-wrap">
            <Newspaper size={16} />
            <span>League News & Storylines</span>
          </span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onNavigate('standings')}
          >
            <Award size={13} /> Standings & Leaders
          </button>
        </div>

        {latestEvents.length === 0 ? (
          <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>
            No league storylines recorded yet.
          </div>
        ) : (
          <div className="stack" style={{ gap: 6 }}>
            {latestEvents.map((ev) => {
              const badge = EVENT_TYPE_BADGE[ev.type] ?? EVENT_TYPE_BADGE.league;
              return (
                <div
                  key={ev.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '7px 10px',
                    borderRadius: 'var(--radius)',
                    border: '1px solid var(--border)',
                    background: 'var(--bg-surface)',
                    flexWrap: 'wrap',
                  }}
                >
                  <div className="row-wrap" style={{ gap: 8, flex: '1 1 260px' }}>
                    <span
                      className="badge"
                      style={{
                        backgroundColor: badge.bg,
                        color: badge.color,
                        minWidth: 66,
                        justifyContent: 'center',
                      }}
                    >
                      {badge.label}
                    </span>
                    <span
                      style={{
                        fontSize: 11.5,
                        color: 'var(--text-muted)',
                        fontVariantNumeric: 'tabular-nums',
                        minWidth: 68,
                      }}
                    >
                      S{ev.season} D{ev.day}
                    </span>
                    <span style={{ fontSize: 13 }}>{ev.text}</span>
                  </div>

                  <div className="row-wrap" style={{ gap: 6 }}>
                    {ev.pids && ev.pids.length > 0 && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => onSelectPlayer(ev.pids![0])}
                      >
                        {playerMap.get(ev.pids[0])?.ign ?? 'Player'}
                      </button>
                    )}
                    {ev.gid !== undefined && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => onSelectGame(ev.gid!)}
                      >
                        Box Score
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
