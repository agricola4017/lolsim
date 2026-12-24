import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  GitCompare,
  GraduationCap,
  Shield,
  Sliders,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { getStandings, getTeamPayroll } from '../engine/league';
import { calcTeamOvr } from '../engine/ratings';
import {
  ARCHETYPE_LABELS,
  LeagueState,
  Player,
  Role,
  ROLES,
  ScrimFocus,
  SCRIM_FOCUS_LABELS,
  SKILL_BADGE_INFO,
} from '../types';
import {
  aggregateStats,
  formatKda,
  formatMoney,
  formatSigned,
} from '../utils/format';

export interface RosterViewProps {
  state: LeagueState;
  selectedTid: number;
  onSelectTid: (tid: number) => void;
  onSelectPlayer: (pid: number) => void;
  onComparePlayer: (pid: number) => void;
  onSwapSlots: (tid: number, pidA: number, pidB: number) => void;
  onSetScrimFocus: (tid: number, focus: ScrimFocus) => void;
  onSetMentorPair: (tid: number, mentorPid: number, menteePid: number) => void;
  onRemoveMentorPair: (tid: number, menteePid: number) => void;
  onReleasePlayer: (pid: number) => void;
  onResignPlayer: (pid: number) => void;
}

const ROLE_COLORS: Record<Role, string> = {
  TOP: '#d97706',
  JGL: '#059669',
  MID: '#2563eb',
  ADC: '#dc2626',
  SUP: '#7c3aed',
};

const SCRIM_KEYS = Object.keys(SCRIM_FOCUS_LABELS) as ScrimFocus[];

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

/**
 * Team Roster view with slot swapping (PC & mobile friendly), contract management,
 * scrim focus selection, and veteran mentorship pairing.
 */
export const RosterView: React.FC<RosterViewProps> = ({
  state,
  selectedTid,
  onSelectTid,
  onSelectPlayer,
  onComparePlayer,
  onSwapSlots,
  onSetScrimFocus,
  onSetMentorPair,
  onRemoveMentorPair,
  onReleasePlayer,
  onResignPlayer,
}) => {
  const team = useMemo(
    () => state.teams.find((t) => t.tid === selectedTid) ?? state.teams[0],
    [state.teams, selectedTid]
  );

  const isUserTeam = team.tid === state.userTid;
  const canManage = isUserTeam || state.settings.enabled;

  const roster = useMemo(
    () =>
      state.players
        .filter((p) => p.tid === team.tid)
        .sort((a, b) => a.rosterSlot - b.rosterSlot),
    [state.players, team.tid]
  );

  const starters = useMemo(() => roster.slice(0, 5), [roster]);
  const bench = useMemo(() => roster.slice(5), [roster]);

  const teamOvr = useMemo(() => calcTeamOvr(state.players, team.tid), [state.players, team.tid]);
  const payroll = useMemo(() => getTeamPayroll(state, team.tid), [state, team.tid]);
  const standings = useMemo(() => getStandings(state), [state]);
  const teamRank = standings.findIndex((t) => t.tid === team.tid) + 1;

  const cap = state.settings.salaryCap;
  const capType = state.settings.capType;
  const capDiff = cap - payroll;

  const [swapSourcePid, setSwapSourcePid] = useState<number | null>(null);
  const [mentorPid, setMentorPid] = useState<number | ''>('');
  const [menteePid, setMenteePid] = useState<number | ''>('');

  // Clear active swap when switching teams
  useEffect(() => {
    setSwapSourcePid(null);
  }, [team.tid]);

  // Keep sensible default selections for Mentor / Mentee dropdowns
  const mentorCandidates = useMemo(
    () =>
      [...roster].sort((a, b) => {
        const scoreA = a.age * 2 + a.ratings.leadership * 0.6 + a.ratings.ovr * 0.4;
        const scoreB = b.age * 2 + b.ratings.leadership * 0.6 + b.ratings.ovr * 0.4;
        return scoreB - scoreA;
      }),
    [roster]
  );

  const menteeCandidates = useMemo(
    () =>
      roster
        .filter((p) => p.pid !== mentorPid)
        .sort((a, b) => a.age - b.age || b.ratings.pot - a.ratings.pot),
    [roster, mentorPid]
  );

  useEffect(() => {
    if (roster.length === 0) {
      setMentorPid('');
      setMenteePid('');
      return;
    }
    const mentorValid = roster.some((p) => p.pid === mentorPid);
    const nextMentor = mentorValid ? (mentorPid as number) : (mentorCandidates[0]?.pid ?? '');
    if (!mentorValid) {
      setMentorPid(nextMentor);
    }

    const validMentees = roster.filter((p) => p.pid !== nextMentor);
    const menteeValid = validMentees.some((p) => p.pid === menteePid);
    if (!menteeValid) {
      const sortedMentees = [...validMentees].sort(
        (a, b) => a.age - b.age || b.ratings.pot - a.ratings.pot
      );
      setMenteePid(sortedMentees[0]?.pid ?? '');
    }
  }, [roster, mentorPid, menteePid, mentorCandidates]);

  const swapSourcePlayer = useMemo(
    () => (swapSourcePid !== null ? roster.find((p) => p.pid === swapSourcePid) : undefined),
    [roster, swapSourcePid]
  );

  const playerMap = useMemo(() => new Map(roster.map((p) => [p.pid, p])), [roster]);

  const handleSwapClick = (pid: number) => {
    if (!canManage) return;
    if (swapSourcePid === null) {
      setSwapSourcePid(pid);
      return;
    }
    if (swapSourcePid === pid) {
      setSwapSourcePid(null);
      return;
    }
    onSwapSlots(team.tid, swapSourcePid, pid);
    setSwapSourcePid(null);
  };

  const outOfRoleCount = starters.filter((p, idx) => p.role !== ROLES[idx]).length;

  const renderPlayerRow = (p: Player, slotIdx: number, isStarter: boolean) => {
    const slotRole = isStarter ? ROLES[slotIdx] : null;
    const isExactRole = slotRole ? p.role === slotRole : true;
    const isSecondaryRole = slotRole ? p.secondaryRole === slotRole : false;
    const outOfRole = slotRole !== null && !isExactRole;

    const regLines = p.stats.filter((s) => s.season === state.season && !s.playoffs);
    const seasonLines =
      regLines.length > 0 ? regLines : p.stats.filter((s) => s.season === state.season);
    const agg = aggregateStats(seasonLines);

    const isExpiring = p.contract.exp <= state.season;
    const isSwapSource = swapSourcePid === p.pid;
    const isMentor = team.mentorPairs.some((mp) => mp.mentorPid === p.pid);
    const isMentee = team.mentorPairs.some((mp) => mp.menteePid === p.pid);

    return (
      <tr
        key={p.pid}
        className={isSwapSource ? 'row-warning' : isUserTeam && isStarter ? 'row-user' : undefined}
      >
        <td>
          {slotRole ? (
            <span
              className="badge role-badge"
              style={{ backgroundColor: ROLE_COLORS[slotRole] }}
            >
              {slotRole}
            </span>
          ) : (
            <span className="badge archetype-badge">BN</span>
          )}
        </td>

        <td className="sticky-col">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <PlayerAvatar
              avatar={p.avatar}
              primaryColor={team.color}
              secondaryColor={team.secondaryColor}
              size={28}
            />
            <div>
              <div className="row-wrap" style={{ gap: 5 }}>
                <button
                  type="button"
                  className="player-link"
                  onClick={() => onSelectPlayer(p.pid)}
                >
                  {p.ign}
                </button>
                {isMentor && (
                  <span
                    className="badge"
                    style={{
                      background: 'rgba(37, 99, 235, 0.14)',
                      color: 'var(--accent-blue)',
                      fontSize: 9.5,
                    }}
                  >
                    MENTOR
                  </span>
                )}
                {isMentee && (
                  <span
                    className="badge"
                    style={{
                      background: 'rgba(34, 160, 85, 0.14)',
                      color: 'var(--accent-green)',
                      fontSize: 9.5,
                    }}
                  >
                    MENTEE
                  </span>
                )}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                {p.firstName} {p.lastName}
              </div>
            </div>
          </div>
        </td>

        <td>
          <div className="row-wrap" style={{ gap: 4 }}>
            <span
              className="badge role-badge"
              style={{ backgroundColor: ROLE_COLORS[p.role] }}
            >
              {p.role}
            </span>
            {p.secondaryRole && (
              <span className="badge archetype-badge" title="Secondary Role">
                /{p.secondaryRole}
              </span>
            )}
            {outOfRole && (
              <span
                className="badge"
                title={
                  isSecondaryRole
                    ? `Playing secondary role ${slotRole} (-10% penalty)`
                    : `Out of primary role (${p.role} in ${slotRole}, -28% penalty)`
                }
                style={{
                  backgroundColor: isSecondaryRole
                    ? 'rgba(245, 158, 11, 0.18)'
                    : 'rgba(220, 53, 69, 0.16)',
                  color: isSecondaryRole ? 'var(--accent-amber)' : 'var(--accent-red)',
                  gap: 3,
                }}
              >
                <AlertTriangle size={11} />
                {isSecondaryRole ? 'Flex -10%' : 'OOP -28%'}
              </span>
            )}
          </div>
        </td>

        <td className="num">{p.age}</td>

        <td>
          <span className="badge archetype-badge">{ARCHETYPE_LABELS[p.archetype]}</span>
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
          <div className="row-wrap" style={{ gap: 3 }}>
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

        <td>
          <div className="row-wrap" style={{ gap: 4 }}>
            <span style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
              {formatMoney(p.contract.amount)}
            </span>
            <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              &apos;{String(p.contract.exp).slice(-2)}
            </span>
            {isExpiring && (
              <span
                className="badge"
                style={{
                  backgroundColor: 'rgba(245, 158, 11, 0.18)',
                  color: 'var(--accent-amber)',
                }}
              >
                EXP
              </span>
            )}
          </div>
        </td>

        <td className="num">{agg.gp}</td>
        <td className="num" style={{ fontWeight: 600 }}>
          {agg.gp > 0 ? formatKda(agg.kills, agg.deaths, agg.assists) : '—'}
        </td>
        <td className="num">{agg.gp > 0 ? Math.round(agg.dpm) : '—'}</td>
        <td className="num">{agg.gp > 0 ? agg.csm.toFixed(1) : '—'}</td>
        <td
          className="num"
          style={{
            fontWeight: 600,
            color:
              agg.gp === 0
                ? 'var(--text-muted)'
                : agg.goldDiff15 >= 0
                  ? 'var(--accent-green)'
                  : 'var(--accent-red)',
          }}
        >
          {agg.gp > 0 ? formatSigned(Math.round(agg.goldDiff15)) : '—'}
        </td>

        <td>
          <div className="row-wrap" style={{ gap: 4 }}>
            {canManage && (
              <button
                type="button"
                className={`btn btn-sm ${
                  isSwapSource ? 'btn-danger' : swapSourcePid !== null ? 'btn-primary' : ''
                }`}
                onClick={() => handleSwapClick(p.pid)}
              >
                <ArrowLeftRight size={12} />
                {isSwapSource ? 'Cancel' : swapSourcePid !== null ? 'Swap Here' : 'Swap'}
              </button>
            )}

            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onComparePlayer(p.pid)}
              title="Compare Player"
            >
              <GitCompare size={12} />
              Compare
            </button>

            {canManage && state.phase === 'RESIGNING' && isExpiring && (
              <button
                type="button"
                className="btn btn-sm btn-success"
                onClick={() => onResignPlayer(p.pid)}
              >
                <UserCheck size={12} />
                Re-Sign
              </button>
            )}

            {canManage && (
              <button
                type="button"
                className={`btn btn-sm ${state.settings.enabled ? 'btn-god' : 'btn-danger'}`}
                onClick={() => onReleasePlayer(p.pid)}
                disabled={Boolean(p.locked && !state.settings.enabled)}
                title={
                  p.locked && !state.settings.enabled
                    ? 'Player is locked'
                    : state.settings.enabled
                      ? 'God Mode: Send to Free Agency with no release penalty'
                      : 'Release to Free Agency'
                }
              >
                {state.settings.enabled ? 'Send to FA (No Penalty)' : 'Release'}
              </button>
            )}
          </div>
        </td>
      </tr>
    );
  };

  return (
    <div className="stack">
      {/* Header & Team Selector */}
      <div className="page-header">
        <div>
          <div className="row-wrap">
            <span
              className="team-dot"
              style={{ backgroundColor: team.color, width: 14, height: 14 }}
            />
            <h1 className="page-title">{team.name} Roster</h1>
            {isUserTeam && (
              <span
                className="badge"
                style={{ backgroundColor: 'var(--accent-blue)', color: '#fff' }}
              >
                YOUR TEAM
              </span>
            )}
            {!isUserTeam && state.settings.enabled && (
              <span className="badge god-badge">GOD MODE EDITABLE</span>
            )}
          </div>
          <p className="page-subtitle">
            {team.region} • {roster.length} Players ({starters.length} Starters, {bench.length}{' '}
            Bench)
          </p>
        </div>

        <div className="row-wrap">
          <label htmlFor="roster-team-select" style={{ fontSize: 12.5, fontWeight: 600 }}>
            Inspect Team:
          </label>
          <select
            id="roster-team-select"
            className="select"
            value={team.tid}
            onChange={(e) => onSelectTid(Number(e.target.value))}
          >
            {state.teams.map((t) => (
              <option key={t.tid} value={t.tid}>
                {t.name} ({t.abbrev}) {t.tid === state.userTid ? '★' : ''}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Team Summary Bar */}
      <div className="grid-3">
        <div className="kpi-tile">
          <div className="kpi-label">Team OVR</div>
          <div className="kpi-val" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              className={`ovr-pill${teamOvr > 100 ? ' ovr-transcendent' : ''}`}
              style={{ ...getOvrPillStyle(teamOvr), fontSize: 18, padding: '2px 10px' }}
            >
              {teamOvr}
            </span>
            {outOfRoleCount > 0 && (
              <span style={{ fontSize: 12, color: 'var(--accent-amber)', fontWeight: 600 }}>
                {outOfRoleCount} out-of-role starter{outOfRoleCount > 1 ? 's' : ''}
              </span>
            )}
          </div>
          <div className="kpi-sub">Starting 5 effective overall</div>
        </div>

        <div className="kpi-tile">
          <div className="kpi-label">Season Record</div>
          <div className="kpi-val">
            {team.wins}-{team.losses}{' '}
            <span style={{ fontSize: 14, color: 'var(--text-muted)' }}>
              (#{teamRank > 0 ? teamRank : '-'})
            </span>
          </div>
          <div className="kpi-sub">
            Scrim Focus: {SCRIM_FOCUS_LABELS[team.scrimFocus].name}
          </div>
        </div>

        <div className="kpi-tile">
          <div className="kpi-label">Payroll vs Cap</div>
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
      </div>

      {/* Active Swap Banner */}
      {swapSourcePlayer && (
        <div
          className="card"
          style={{
            borderColor: 'var(--accent-blue)',
            backgroundColor: 'var(--row-user)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
            padding: '10px 14px',
          }}
        >
          <div className="row-wrap" style={{ gap: 8 }}>
            <ArrowLeftRight size={16} color="var(--accent-blue)" />
            <span>
              Selected <strong>{swapSourcePlayer.ign}</strong> ({swapSourcePlayer.role}). Tap{' '}
              <strong>&quot;Swap Here&quot;</strong> on another player to switch lineup slots.
            </span>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setSwapSourcePid(null)}
          >
            <X size={13} /> Cancel Swap
          </button>
        </div>
      )}

      {/* Roster Warning if < 5 */}
      {roster.length < 5 && (
        <div
          className="card"
          style={{
            borderColor: 'var(--accent-red)',
            backgroundColor: 'var(--row-danger)',
            padding: '10px 14px',
          }}
        >
          <div className="row-wrap" style={{ gap: 8 }}>
            <AlertTriangle size={16} color="var(--accent-red)" />
            <strong>Incomplete Roster:</strong> {team.name} only has {roster.length}/5 players.
            Sign Free Agents before playing matches.
          </div>
        </div>
      )}

      {/* Starters & Bench Table */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div
          style={{
            padding: '12px 14px',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 8,
          }}
        >
          <strong style={{ fontSize: 15 }}>Starters &amp; Bench</strong>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            {canManage
              ? 'Click Swap on any player, then Swap Here to reorder slots'
              : 'Read-only view (switch to your team or enable God Mode to edit)'}
          </span>
        </div>

        <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
          <table className="z-table">
            <thead>
              <tr>
                <th>Slot</th>
                <th className="sticky-col">Player</th>
                <th>Role</th>
                <th className="num">Age</th>
                <th>Archetype</th>
                <th className="num">OVR</th>
                <th className="num">POT</th>
                <th>Skills</th>
                <th>Contract</th>
                <th className="num">GP</th>
                <th className="num">KDA</th>
                <th className="num">DPM</th>
                <th className="num">CS/m</th>
                <th className="num">GD@15</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {starters.map((p, idx) => renderPlayerRow(p, idx, true))}

              {bench.length > 0 && (
                <tr>
                  <td
                    colSpan={15}
                    style={{
                      backgroundColor: 'var(--bg-surface-alt)',
                      fontSize: 11,
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      letterSpacing: '0.5px',
                      color: 'var(--text-muted)',
                      padding: '5px 10px',
                    }}
                  >
                    Bench ({bench.length})
                  </td>
                </tr>
              )}

              {bench.map((p, idx) => renderPlayerRow(p, idx + 5, false))}

              {roster.length === 0 && (
                <tr>
                  <td
                    colSpan={15}
                    style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}
                  >
                    No players currently on this roster.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Interactive Development Panel (User's Team or God Mode) */}
      {canManage && (
        <div className="grid-2">
          {/* Scrim Focus Selector */}
          <div className="card">
            <div className="card-title">
              <span className="row-wrap">
                <Sliders size={16} />
                <span>Scrim Focus</span>
              </span>
              <span className="badge archetype-badge">Offseason &amp; Training</span>
            </div>

            <div className="stack" style={{ gap: 10 }}>
              <label htmlFor="scrim-focus-select" style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                Select your team&apos;s primary scrimmage emphasis for offseason attribute growth:
              </label>
              <select
                id="scrim-focus-select"
                className="select"
                value={team.scrimFocus}
                onChange={(e) => onSetScrimFocus(team.tid, e.target.value as ScrimFocus)}
              >
                {SCRIM_KEYS.map((key) => (
                  <option key={key} value={key}>
                    {SCRIM_FOCUS_LABELS[key].name}
                  </option>
                ))}
              </select>

              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 'var(--radius)',
                  backgroundColor: 'var(--bg-surface-alt)',
                  border: '1px solid var(--border)',
                }}
              >
                <div style={{ fontWeight: 700, fontSize: 13 }}>
                  Active Bonus: {SCRIM_FOCUS_LABELS[team.scrimFocus].name}
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 3 }}>
                  {SCRIM_FOCUS_LABELS[team.scrimFocus].desc}
                </div>
              </div>
            </div>
          </div>

          {/* Veteran Mentorship Pairs */}
          <div className="card">
            <div className="card-title">
              <span className="row-wrap">
                <GraduationCap size={16} />
                <span>Veteran Mentorship Pairs</span>
              </span>
              <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 500 }}>
                {team.mentorPairs.length} Active
              </span>
            </div>

            <div className="stack" style={{ gap: 10 }}>
              <div className="grid-2" style={{ gap: 8 }}>
                <div>
                  <label
                    htmlFor="mentor-select"
                    style={{ display: 'block', fontSize: 11.5, fontWeight: 700, marginBottom: 4 }}
                  >
                    Mentor (Vet / High IQ)
                  </label>
                  <select
                    id="mentor-select"
                    className="select"
                    style={{ width: '100%' }}
                    value={mentorPid}
                    onChange={(e) => setMentorPid(Number(e.target.value))}
                    disabled={roster.length < 2}
                  >
                    {mentorCandidates.map((p) => (
                      <option key={p.pid} value={p.pid}>
                        {p.ign} ({p.role}, {p.age}y, OVR {p.ratings.ovr}, Ldr {p.ratings.leadership})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="mentee-select"
                    style={{ display: 'block', fontSize: 11.5, fontWeight: 700, marginBottom: 4 }}
                  >
                    Mentee (Young Prospect)
                  </label>
                  <select
                    id="mentee-select"
                    className="select"
                    style={{ width: '100%' }}
                    value={menteePid}
                    onChange={(e) => setMenteePid(Number(e.target.value))}
                    disabled={menteeCandidates.length === 0}
                  >
                    {menteeCandidates.map((p) => (
                      <option key={p.pid} value={p.pid}>
                        {p.ign} ({p.role}, {p.age}y, OVR {p.ratings.ovr}/POT {p.ratings.pot})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={
                    mentorPid === '' || menteePid === '' || mentorPid === menteePid
                  }
                  onClick={() => {
                    if (typeof mentorPid === 'number' && typeof menteePid === 'number') {
                      onSetMentorPair(team.tid, mentorPid, menteePid);
                    }
                  }}
                >
                  <Shield size={13} /> Pair Mentor &amp; Mentee
                </button>
              </div>

              {team.mentorPairs.length === 0 ? (
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                  No active mentor pairs. Pair high-IQ veterans with young players for offseason
                  awareness, leadership, and potential boosts.
                </div>
              ) : (
                <div className="stack" style={{ gap: 6 }}>
                  {team.mentorPairs.map((pair) => {
                    const mentor = playerMap.get(pair.mentorPid);
                    const mentee = playerMap.get(pair.menteePid);
                    if (!mentor || !mentee) return null;
                    return (
                      <div
                        key={`${pair.mentorPid}-${pair.menteePid}`}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          padding: '7px 10px',
                          borderRadius: 'var(--radius)',
                          border: '1px solid var(--border)',
                          backgroundColor: 'var(--bg-surface-alt)',
                        }}
                      >
                        <div className="row-wrap" style={{ gap: 6, fontSize: 12.5 }}>
                          <button
                            type="button"
                            className="player-link"
                            onClick={() => onSelectPlayer(mentor.pid)}
                          >
                            {mentor.ign}
                          </button>
                          <span style={{ color: 'var(--text-muted)' }}>
                            ({mentor.age}y {mentor.role}) →
                          </span>
                          <button
                            type="button"
                            className="player-link"
                            onClick={() => onSelectPlayer(mentee.pid)}
                          >
                            {mentee.ign}
                          </button>
                          <span style={{ color: 'var(--text-muted)' }}>
                            ({mentee.age}y {mentee.role})
                          </span>
                        </div>

                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          onClick={() => onRemoveMentorPair(team.tid, pair.menteePid)}
                        >
                          <Trash2 size={12} /> Remove
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
