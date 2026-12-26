import React, { useMemo } from 'react';
import { AlertTriangle, ArrowRight, GraduationCap, Swords } from 'lucide-react';
import { getStandings, getTeamPayroll } from '../../engine/league';
import { formatTokenPieces } from '../../engine/quests';
import { calcTeamOvr, getTeamStarters } from '../../engine/ratings';
import { potMid, potText } from '../../engine/scouting';
import { LeagueState, PHASE_LABELS, ROLES, Role, SCRIM_FOCUS_LABELS, SKILL_BADGE_INFO } from '../../types';
import { aggregateStats, formatKda, formatMoney, formatPct } from '../../utils/format';
import { ArchetypeBadge } from '../ArchetypeBadge';
import { PlayerAvatar } from '../PlayerAvatar';
import { teamOf } from './shared';

const ROLE_COLORS: Record<Role, string> = {
  TOP: '#d97706',
  JGL: '#059669',
  MID: '#2563eb',
  ADC: '#dc2626',
  SUP: '#7c3aed',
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

/** The club's numbers, lineup, development and quests. */
export const ClubCards: React.FC<{
  state: LeagueState;
  onSelectPlayer: (pid: number) => void;
  onNavigate: (view: string, teamId?: number) => void;
}> = ({ state, onSelectPlayer, onNavigate }) => {
  const userTeam = teamOf(state, state.userTid);
  const standings = useMemo(() => getStandings(state), [state]);
  const userRankIdx = standings.findIndex((t) => t.tid === userTeam.tid);
  const userStanding = userRankIdx >= 0 ? standings[userRankIdx] : undefined;
  const userRank = userRankIdx >= 0 ? userRankIdx + 1 : 1;
  const starters = useMemo(() => getTeamStarters(state.players, userTeam.tid), [state.players, userTeam.tid]);
  const teamOvr = useMemo(() => calcTeamOvr(state.players, userTeam.tid), [state.players, userTeam.tid]);
  const payroll = useMemo(() => getTeamPayroll(state, userTeam.tid), [state, userTeam.tid]);
  const cap = state.settings.salaryCap;
  const capType = state.settings.capType;
  const capDiff = cap - payroll;
  const remainingRegGames = state.schedule.filter(
    (g) => !g.played && (g.blueTid === userTeam.tid || g.redTid === userTeam.tid)
  ).length;
  const expiringCount = state.players.filter((p) => p.tid === userTeam.tid && p.contract.exp <= state.season).length;
  const activeQuests = useMemo(() => {
    return (state.quests ?? [])
      .filter((q) => !q.completed)
      .sort((a, b) => {
        const ra = a.goal > 0 ? a.progress / a.goal : 0;
        const rb = b.goal > 0 ? b.progress / b.goal : 0;
        return rb - ra;
      })
      .slice(0, 3);
  }, [state.quests]);

  return (
    <>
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
                              data-pid={p.pid} onClick={() => onSelectPlayer(p.pid)}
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
                          className={`ovr-pill${potMid(state, p) > 100 ? ' ovr-transcendent' : ''}`}
                          style={getOvrPillStyle(Math.round(potMid(state, p)))}
                        >
                          {potText(state, p)}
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
              Mentor Pair: <strong>&nbsp;{userTeam.mentorPairs.length > 0 ? 'Set' : 'None'}</strong>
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
              Focus Prospect: {userTeam.focusPids?.length ? 'Set' : 'None'}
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
              return (
                <div
                  key={q.id}
                  style={{
                    padding: '9px 11px',
                    borderRadius: 'var(--radius)',
                    border: '1px solid var(--border)',
                    background: 'var(--bg-surface-alt)',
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
                        style={{
                          background: 'rgba(37, 99, 235, 0.14)',
                          color: 'var(--accent-blue)',
                          fontSize: 10,
                        }}
                      >
                        {q.progress}/{q.goal}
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
                          background: 'var(--accent-amber)',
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
                        {q.reward.pieces > 0 ? ` · +${formatTokenPieces(q.reward.pieces)}` : ''}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
};
