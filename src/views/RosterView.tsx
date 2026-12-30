import type { BenchJob } from '../types';
import { BENCH_JOBS, benchCredit, setBenchJob } from '../engine/benchLife';
import { BenchDepthCard } from '../components/BenchDepthCard';
import { ClubMatchups } from '../components/RivalGlance';
import { restingNext } from '../engine/restPlan';
import { clubGames, clubRecord, gamesOffRoster, regularGames, wearPercent, workload } from '../engine/workload';
import { StoryTag } from '../components/StoryTag';
import { LastSeasonBadge } from '../components/LastSeasonBadge';
import { OvrDelta } from '../components/OvrDelta';
import React, { useEffect, useMemo, useState } from 'react';
import { ArchetypeBadge } from '../components/ArchetypeBadge';
import { ConfirmModal } from '../components/ConfirmModal';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  GitCompare,
  GripVertical,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { PlayerLine, playerMarks, PlayerNotes } from '../components/PlayerLine';
import { FormDots } from '../components/FormDots';
import { PlayerChip } from '../components/PlayerChip';
import { getAcademy } from '../engine/academy';
import { personaOf } from '../engine/story/persona';
import { styleName } from '../engine/playstyle';
import { moodOf } from '../engine/mood';
import { DuoCard } from '../components/story/DuoCard';
import { Nick } from '../components/story/Nick';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { RegionPill } from '../components/RegionPill';
import { Term } from '../components/Term';
import { TeamLogo } from '../components/TeamLogo';
import {
  importCap,
  importRampPenalty,
  importsUnlimited,
  openSlotImportProblem,
  residencyTag,
  starterImportCount,
  swapImportProblem,
} from '../engine/imports';
import { getStandings, getTeamPayroll, keepsOpenSlots, moveToOpenSlot } from '../engine/league';
import { roleAdaptHint } from '../engine/roleAdaptation';
import { ABROAD_TID } from '../engine/transfers';
import { bonusText, getYearsStarted, VETERAN_YEARS } from '../engine/veterancy';
import { calcTeamOvr, fillLineup, lineupSlots } from '../engine/ratings';
import { getPlayerLastNStats } from '../engine/trends';
type RankKey = 'kda' | 'dpm' | 'csm' | 'goldDiff15';
const RANK_LABELS: Record<RankKey, string> = { kda: 'KDA', dpm: 'DPM', csm: 'CS/m', goldDiff15: 'GD@15' };
import {
  ARCHETYPE_LABELS,
  LeagueState,
  Player,
  Role,
  ROLES,
  SKILL_BADGE_INFO,
} from '../types';
import {
  aggregateStats,
  formatKda,
  formatMoney,
  formatSigned,
} from '../utils/format';
import { potMid, potText } from '../engine/scouting';

export interface RosterViewProps {
  state: LeagueState;
  selectedTid: number;
  onSelectTid: (tid: number) => void;
  onSelectPlayer: (pid: number) => void;
  onComparePlayer: (pid: number) => void;
  onSwapSlots: (tid: number, pidA: number, pidB: number) => void;
  onReleasePlayer: (pid: number) => void;
  onResignPlayer: (pid: number) => void;
  onAutoSortRoster?: (tid: number) => void;
  onToggleRest?: (pid: number) => void;
  onSetManualBench?: (manual: boolean) => void;
  onNavigate?: (view: string) => void;
  onChange?: (make: (prev: LeagueState) => LeagueState) => void;
}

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
  onReleasePlayer,
  onResignPlayer,
  onAutoSortRoster,
  onToggleRest,
  onSetManualBench,
  onNavigate,
  onChange,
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

  // The five by role, where an open slot stays empty on screen
  const lineup = useMemo(() => lineupSlots(roster), [roster]);
  const offRoster = gamesOffRoster(state, team.tid);
  const starters = useMemo(() => lineup.filter((p): p is Player => Boolean(p)), [lineup]);
  const bench = useMemo(() => roster.filter((p) => !lineup.includes(p)), [roster, lineup]);
  const standIns = useMemo(
    () => fillLineup(roster, { team, importLimit: importCap(state) }),
    [roster, team, state]
  );
  // Every place on screen, in order, so up and down can move into an open slot
  const spots = useMemo(() => [...lineup, ...bench], [lineup, bench]);
  const academy = useMemo(() => getAcademy(state, selectedTid), [state, selectedTid]);

  const teamOvr = useMemo(() => calcTeamOvr(state.players, team.tid), [state.players, team.tid]);
  const payroll = useMemo(() => getTeamPayroll(state, team.tid), [state, team.tid]);
  const standings = useMemo(() => getStandings(state), [state]);
  const teamRank = standings.findIndex((t) => t.tid === team.tid) + 1;

  const cap = state.settings.salaryCap;
  const capType = state.settings.capType;
  const capDiff = cap - payroll;

  const [columns, setColumns] = useState<'Season' | 'Lane' | 'Club'>('Season');
  const [dragPid, setDragPid] = useState<number | null>(null);
  const [dragOverPid, setDragOverPid] = useState<number | null>(null);
  const [swapWarning, setSwapWarning] = useState<string | null>(null);
  const [releaseTarget, setReleaseTarget] = useState<Player | null>(null);

  const unlimitedImports = importsUnlimited(state);
  const maxImports = importCap(state);
  const usedImports = useMemo(() => starterImportCount(state.players, team), [state.players, team]);

  const trySwapSlots = (pidA: number, pidB: number) => {
    const problem = swapImportProblem(state, team.tid, pidA, pidB);
    if (problem) {
      setSwapWarning(problem);
      return;
    }
    setSwapWarning(null);
    onSwapSlots(team.tid, pidA, pidB);
  };

  const tryFillSlot = (pid: number, slot: number) => {
    const problem = openSlotImportProblem(state, team.tid, pid);
    if (problem) {
      setSwapWarning(problem);
      return;
    }
    setSwapWarning(null);
    onChange?.((s) => moveToOpenSlot(s, team.tid, pid, slot));
  };

  const moveProblem = (pid: number, targetIdx: number): string | undefined => {
    const target = spots[targetIdx];
    return target ? swapImportProblem(state, team.tid, pid, target.pid) : openSlotImportProblem(state, team.tid, pid);
  };

  const confirmRelease = (p: Player) => {
    setReleaseTarget(p);
  };

  // Clear active drag when switching teams
  useEffect(() => {
    setDragPid(null);
    setDragOverPid(null);
    setSwapWarning(null);
  }, [team.tid]);

  const handleDragStart = (pid: number, e: React.DragEvent) => {
    if (!canManage) return;
    setDragPid(pid);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(pid));
  };

  const handleDragOver = (targetPid: number, e: React.DragEvent) => {
    if (!canManage || dragPid === null || dragPid === targetPid) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverPid !== targetPid) setDragOverPid(targetPid);
  };

  const handleDrop = (targetPid: number, e: React.DragEvent) => {
    e.preventDefault();
    if (!canManage) return;
    const sourcePid = dragPid ?? Number(e.dataTransfer.getData('text/plain'));
    if (sourcePid && sourcePid !== targetPid) {
      trySwapSlots(sourcePid, targetPid);
    }
    setDragPid(null);
    setDragOverPid(null);
  };

  const handleDragEnd = () => {
    setDragPid(null);
    setDragOverPid(null);
  };

  const handleMoveAdjacent = (pid: number, dir: -1 | 1) => {
    if (!canManage) return;
    const idx = spots.findIndex((p) => p?.pid === pid);
    const targetIdx = idx + dir;
    if (idx < 0 || targetIdx < 0 || targetIdx >= spots.length) return;
    const target = spots[targetIdx];
    if (target) trySwapSlots(pid, target.pid);
    else tryFillSlot(pid, targetIdx);
  };

  const handlePromoteToNaturalRole = (p: Player) => {
    if (!canManage) return;
    const naturalSlot = ROLES.indexOf(p.role);
    const targetStarter = lineup[naturalSlot];
    if (!targetStarter) tryFillSlot(p.pid, naturalSlot);
    else if (targetStarter.pid !== p.pid) trySwapSlots(p.pid, targetStarter.pid);
  };

  const outOfRoleCount = lineup.filter((p, idx) => p && p.role !== ROLES[idx]).length;

  const leagueRanks = React.useMemo(() => {
    const rows = state.players
      .filter((pl) => pl.tid !== -2 && pl.tid !== ABROAD_TID)
      .map((pl) => {
        const lines = pl.stats.filter((s) => s.season === state.season && !s.playoffs);
        const a = aggregateStats(lines);
        return {
          pid: pl.pid,
          gp: a.gp,
          kda: (a.kills + a.assists) / Math.max(1, a.deaths),
          dpm: a.dpm,
          csm: a.csm,
          goldDiff15: a.gp > 0 ? a.goldDiff15 / a.gp : 0,
        };
      })
      .filter((x) => x.gp > 0);
    const maxGp = Math.max(0, ...rows.map((x) => x.gp));
    const qual = rows.filter((x) => x.gp >= Math.max(1, Math.floor(maxGp * 0.4)));
    const out = new Map<number, Partial<Record<RankKey, number>> & { total: number }>();
    for (const key of ['kda', 'dpm', 'csm', 'goldDiff15'] as RankKey[]) {
      [...qual]
        .sort((x, y) => y[key] - x[key])
        .forEach((x, i) => {
          const cur = out.get(x.pid) ?? { total: qual.length };
          cur[key] = i + 1;
          out.set(x.pid, cur);
        });
    }
    return out;
  }, [state.players, state.season]);

  const renderRank = (pid: number, key: RankKey) => {
    const info = leagueRanks.get(pid);
    const rank = info?.[key];
    if (!rank || rank > 25) return <span className="roster-rank-spacer" aria-hidden="true">&nbsp;</span>;
    const hot =
      rank <= 5 ? 'var(--accent-amber)' : rank <= 10 ? 'var(--accent-green)' : 'var(--text-muted)';
    return (
      <button
        type="button"
        className="roster-rank-btn"
        title={`#${rank} of ${info?.total} in the league in ${RANK_LABELS[key]} - click to open the league leaderboard`}
        onClick={() => {
          try {
            sessionStorage.setItem('lolsim.statsTarget', JSON.stringify({ key }));
          } catch {
            /* ignore */
          }
          onNavigate?.('stats/players');
        }}
        style={{ color: hot }}
      >
        #{rank}
      </button>
    );
  };

  const getPlayerRowMeta = (p: Player, slotIdx: number, isStarter: boolean) => {
    const slotRole = isStarter ? ROLES[slotIdx] : null;
    const isExactRole = slotRole ? p.role === slotRole : true;
    const isSecondaryRole = slotRole ? p.secondaryRole === slotRole : false;
    const outOfRole = slotRole !== null && !isExactRole;

    // Regular season only: playoff matches never stand in for it
    const agg = aggregateStats(p.stats.filter((s) => s.season === state.season && !s.playoffs));
    // Games counts matches for this club; those for another club this season are noted beside it
    const here = clubGames(p, state.season, team.tid);
    const elsewhere = regularGames(p, state.season) - here;
    const l5 = getPlayerLastNStats(state, p.pid, 5);
    const record = clubRecord(p, state.season, team.tid);
    const winRate = record.gp > 0 ? `${Math.round((record.wins / record.gp) * 100)}%` : '—';

    return {
      slotRole,
      isSecondaryRole,
      outOfRole,
      agg,
      record,
      winRate,
      here,
      elsewhere,
      l5,
      isExpiring: p.contract.exp <= state.season,
      isDragging: dragPid === p.pid,
      isDragOver: dragOverPid === p.pid && dragPid !== p.pid,
      isMentor: team.mentorPairs.some((mp) => mp.mentorPid === p.pid),
      isMentee: team.mentorPairs.some((mp) => mp.menteePid === p.pid),
    };
  };

  const renderPlayerRow = (p: Player, slotIdx: number, isStarter: boolean) => {
    const {
      slotRole,
      isSecondaryRole,
      outOfRole,
      agg,
      here,
      record,
      winRate,
      elsewhere,
      l5,
      isExpiring,
      isDragging,
      isDragOver,
      isMentor,
      isMentee,
    } = getPlayerRowMeta(p, slotIdx, isStarter);

    const gd15Avg = agg.gp > 0 ? Math.round(agg.goldDiff15 / agg.gp) : 0;

    return (
      <tr
        key={p.pid}
        draggable={canManage}
        onDragStart={(e) => handleDragStart(p.pid, e)}
        onDragOver={(e) => handleDragOver(p.pid, e)}
        onDragLeave={() => {
          if (dragOverPid === p.pid) setDragOverPid(null);
        }}
        onDrop={(e) => handleDrop(p.pid, e)}
        onDragEnd={handleDragEnd}
        className={isDragOver ? 'row-warning' : isUserTeam && isStarter ? 'row-user' : undefined}
        style={{
          cursor: canManage ? (isDragging ? 'grabbing' : 'grab') : undefined,
          opacity: isDragging ? 0.45 : 1,
          outline: isDragOver ? '2px solid var(--accent-blue)' : undefined,
          outlineOffset: -2,
        }}
        title={canManage ? 'Drag onto another player row to swap lineup slots' : undefined}
      >
        <td>
          <div className="cell-inline" style={{ gap: 5 }}>
            {canManage && (
              <GripVertical
                size={14}
                style={{ color: 'var(--text-muted)', flexShrink: 0 }}
                aria-hidden="true"
              />
            )}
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
          </div>
        </td>

        <td className="sticky-col">
          <div className="cell-inline" style={{ gap: 8 }}>
            <PlayerAvatar
              avatar={p.avatar}
              primaryColor={team.color}
              secondaryColor={team.secondaryColor}
              size={28}
            />
            <div>
              <div className="cell-inline" style={{ gap: 5 }}>
                <button
                  type="button"
                  className="player-link"
                  data-pid={p.pid} onClick={() => onSelectPlayer(p.pid)}
                >
                  {p.ign}
                </button>
                {p.number !== undefined && <span className="preview-sub">#{p.number}</span>}
                <Nick player={p} />
                <StoryTag pid={p.pid} />
                <RegionPill region={p.region} />
                {!unlimitedImports && (() => {
                  const tag = residencyTag(p, team);
                  return (
                    <span
                      className={`player-mark ${tag === 'IMP' ? 'amber' : tag === 'HG' ? 'green' : 'blue'}`}
                      title={
                        tag === 'IMP'
                          ? `Import (${p.region})`
                          : tag === 'HG'
                            ? 'Homegrown academy graduate'
                            : 'Resident'
                      }
                    >
                      {tag}
                    </span>
                  );
                })()}
                {p.synergyRamp && (
                  <span
                    className="comms-badge"
                    title={`Team comms ramp-up: ${p.synergyRamp.games}/${p.synergyRamp.need} matches (${importRampPenalty(p).toFixed(1)} rating)`}
                  >
                    Comms {p.synergyRamp.games}/{p.synergyRamp.need}
                  </span>
                )}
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
                {isStarter && (p.fatigue ?? 0) >= 40 && (
                  <span
                    className="badge"
                    style={{
                      background:
                        (p.fatigue ?? 0) >= 56
                          ? 'rgba(220, 53, 69, 0.16)'
                          : 'rgba(245, 158, 11, 0.18)',
                      color: (p.fatigue ?? 0) >= 56 ? 'var(--accent-red)' : 'var(--accent-amber)',
                      fontSize: 9.5,
                    }}
                    title={`Regular-season fatigue: ${Math.round(p.fatigue ?? 0)}%`}
                  >
                    {(p.fatigue ?? 0) >= 56 ? 'Tired' : 'Tiring'} {Math.round(p.fatigue ?? 0)}%
                  </span>
                )}
                {isUserTeam && (state.phase === 'REGULAR_SEASON' || state.phase === 'PLAYOFFS') && workload(state, p).wear > 0 && (
                  <span
                    className="badge"
                    style={{ background: 'rgba(220, 53, 69, 0.16)', color: 'var(--accent-red)', fontSize: 9.5 }}
                    title={`Played ${workload(state, p).played} of ${workload(state, p).total} regular season matches. Stamina allows ${workload(state, p).limit} in a full season`}
                  >
                    Worn −{wearPercent(workload(state, p).wear)}%
                  </span>
                )}
                {isStarter && restingNext(state, p) && (
                  <span
                    className="badge"
                    style={{
                      background: 'rgba(37, 99, 235, 0.14)',
                      color: 'var(--accent-blue)',
                      fontSize: 9.5,
                    }}
                  >
                    Resting
                  </span>
                )}
                {!isStarter && (p.secondaryRole || p.academyMold === 'flex_sub') && (
                  <span
                    className="badge"
                    style={{
                      background: 'rgba(37, 99, 235, 0.12)',
                      color: 'var(--accent-blue)',
                      fontSize: 9.5,
                    }}
                    title={
                      p.secondaryRole
                        ? `Can sub at ${p.secondaryRole} with reduced penalty`
                        : 'Trained flex substitute'
                    }
                  >
                    {p.secondaryRole ? `+${p.secondaryRole}` : 'Flex'}
                  </span>
                )}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                <span>{p.firstName} {p.lastName}</span>
                <ArchetypeBadge archetype={p.archetype} compact />
              </div>
            </div>
          </div>
        </td>

        <td className="roster-act-cell">
          <div className="roster-role-cell">
            <span
              className="badge role-badge"
              style={{ backgroundColor: ROLE_COLORS[p.role] }}
            >
              {p.role}
            </span>
            {(p.secondaryRole || outOfRole) && (
              <div className="cell-inline" style={{ gap: 3 }}>
                {p.secondaryRole && (
                  <span className="badge archetype-badge" title="Secondary Role">
                    /{p.secondaryRole}
                  </span>
                )}
                {outOfRole && (
                  <span
                    className="badge"
                    title={`${
                      isSecondaryRole
                        ? `Playing secondary role ${slotRole} (-10% penalty)`
                        : `Out of primary role (${p.role} in ${slotRole}, -28% penalty)`
                    }${slotRole ? ` — ${roleAdaptHint(state, p, slotRole)}` : ''}`}
                    style={{
                      backgroundColor: isSecondaryRole
                        ? 'rgba(245, 158, 11, 0.18)'
                        : 'rgba(220, 53, 69, 0.16)',
                      color: isSecondaryRole ? 'var(--accent-amber)' : 'var(--accent-red)',
                      gap: 2,
                    }}
                  >
                    <AlertTriangle size={10} />
                    {isSecondaryRole ? '-10%' : '-28%'}
                  </span>
                )}
              </div>
            )}
          </div>
        </td>

        <td className="num">{p.age}</td>
        <td
          className="num"
          title={`${p.yearsWithTeam} ${p.yearsWithTeam === 1 ? 'year' : 'years'} with team (${bonusText(p)} match chemistry)`}
        >
          {p.yearsWithTeam}
        </td>
        <td className="num" title="Years started with this club (seasons with 11+ GP)">
          {getYearsStarted(p)}
        </td>

        <td className="num">
          <span
            className={`ovr-pill${p.ratings.ovr > 100 ? ' ovr-transcendent' : ''}`}
            style={getOvrPillStyle(p.ratings.ovr)}
          >
            {p.ratings.ovr}
          </span><OvrDelta player={p} stat="ovr" />
        </td>

        <td className="num">
          <span
            className={`ovr-pill${potMid(state, p) > 100 ? ' ovr-transcendent' : ''}`}
            style={getOvrPillStyle(Math.round(potMid(state, p)))}
          >
            {potText(state, p)}
          </span><OvrDelta player={p} stat="pot" />
        </td>

        <td className="roster-act-cell">
          <div className="cell-inline" style={{ gap: 3 }}>
            {p.skills.length === 0 ? (
              <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>—</span>
            ) : (
              <>
                {p.skills.slice(0, 3).map((sk) => (
                  <span
                    key={sk}
                    className="skill-badge"
                    title={`${SKILL_BADGE_INFO[sk].name}: ${SKILL_BADGE_INFO[sk].desc}`}
                  >
                    {sk}
                  </span>
                ))}
                {p.skills.length > 3 && (
                  <span
                    className="skill-badge"
                    style={{ color: 'var(--text-muted)' }}
                    title={p.skills
                      .slice(3)
                      .map((sk) => `${sk}: ${SKILL_BADGE_INFO[sk].name}`)
                      .join(', ')}
                  >
                    +{p.skills.length - 3}
                  </span>
                )}
              </>
            )}
          </div>
        </td>

        <td className="roster-act-cell">
          <div className="roster-contract-cell">
            <span style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
              {formatMoney(p.contract.amount)}
            </span>
            <span className="cell-inline" style={{ gap: 3 }}>
              <span className="roster-sub-line">&apos;{String(p.contract.exp).slice(-2)}</span>
              {isExpiring && (
                <span
                  className="badge roster-exp-badge"
                  style={{
                    backgroundColor: 'rgba(245, 158, 11, 0.18)',
                    color: 'var(--accent-amber)',
                  }}
                >
                  EXP
                </span>
              )}
            </span>
          </div>
        </td>

        <td className="num">
          {here}
          {elsewhere > 0 && (
            <div className="preview-sub" style={{ whiteSpace: 'nowrap' }}>+{elsewhere} elsewhere</div>
          )}
        </td>
        <td className="num" title={record.gp > 0 ? `${record.wins} won, ${record.gp - record.wins} lost` : undefined}>
          {winRate}
        </td>
        <td className="num" style={{ fontWeight: 600 }}>
          {agg.gp > 0 ? (
            <div className="roster-stat-cell">
              <span>{formatKda(agg.kills, agg.deaths, agg.assists)}</span>
              {renderRank(p.pid, 'kda')}
            </div>
          ) : (
            '—'
          )}
        </td>
        <td className="num">
          {agg.gp > 0 ? (
            <div className="roster-stat-cell">
              <span>{Math.round(agg.dpm)}</span>
              {renderRank(p.pid, 'dpm')}
            </div>
          ) : (
            '—'
          )}
        </td>
        <td className="num">
          {agg.gp > 0 ? (
            <div className="roster-stat-cell">
              <span>{agg.csm.toFixed(1)}</span>
              {renderRank(p.pid, 'csm')}
            </div>
          ) : (
            '—'
          )}
        </td>
        <td
          className="num"
          style={{
            fontWeight: 600,
            color:
              agg.gp === 0
                ? 'var(--text-muted)'
                : gd15Avg >= 0
                  ? 'var(--accent-green)'
                  : 'var(--accent-red)',
          }}
        >
          {agg.gp > 0 ? (
            <div className="roster-stat-cell">
              <span>{formatSigned(gd15Avg)}</span>
              {renderRank(p.pid, 'goldDiff15')}
            </div>
          ) : (
            '—'
          )}
        </td>
        <td className="num" style={{ fontWeight: 600, whiteSpace: 'nowrap' }} title={l5.gp > 0 ? `Last ${l5.gp}: ${l5.wins}-${l5.losses}, ${l5.kda.toFixed(2)} KDA, ${l5.avgDpm} DPM` : 'No games yet'}>
          {l5.gp > 0 ? (
            <div className="roster-stat-cell">
              <span>
                <span style={{ color: l5.wins >= l5.losses ? 'var(--accent-green)' : 'var(--accent-red)' }}>
                  {l5.wins}-{l5.losses}
                </span>
                {l5.trend === 'hot' ? ' 🔥' : l5.trend === 'cold' ? ' 🧊' : ''}
              </span>
              <span className="roster-sub-line">{l5.kda.toFixed(1)} KDA</span>
            </div>
          ) : (
            '—'
          )}
        </td>

        <td className="roster-act-cell">
          <div className="cell-inline" style={{ gap: 3 }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onComparePlayer(p.pid)}
              title="Compare Player"
            >
              <GitCompare size={12} />
              Cmp
            </button>

            {canManage && isUserTeam && isStarter && onToggleRest && state.phase === 'REGULAR_SEASON' && (
              <button
                type="button"
                className={`btn btn-sm${restingNext(state, p) ? ' btn-primary' : ''}`}
                onClick={() => onToggleRest(p.pid)}
                title={
                  restingNext(state, p)
                    ? 'Cancel resting this starter next game'
                    : 'Rest this starter next regular-season game and play a sub'
                }
              >
                {restingNext(state, p) ? 'Resting' : 'Rest'}
              </button>
            )}

            {canManage && state.phase === 'RESIGNING' && isExpiring && (
              <button
                type="button"
                className="btn btn-sm btn-success"
                onClick={() => onResignPlayer(p.pid)}
                title="Re-Sign expiring player"
              >
                <UserCheck size={12} />
                Re-Sign
              </button>
            )}

            {canManage && (
              <button
                type="button"
                className={`btn btn-sm ${state.settings.enabled ? 'btn-god' : 'btn-danger'}`}
                onClick={() => confirmRelease(p)}
                disabled={Boolean(p.locked && !state.settings.enabled)}
                title={
                  p.locked && !state.settings.enabled
                    ? 'Player is locked'
                    : state.settings.enabled
                      ? 'God Mode: Send to Free Agency with no release penalty'
                      : 'Release to Free Agency'
                }
              >
                {state.settings.enabled ? 'FA' : 'Rel'}
              </button>
            )}
          </div>
        </td>
      </tr>
    );
  };

  /** Who covers an open slot, and the ways to fill it. */
  const openSlotBody = (slot: number) => {
    const next = standIns[slot];
    return (
      <div className="open-slot">
        <span className="preview-sub">
          {next
            ? `${next.ign} (${next.role}, ${next.ratings.ovr} OVR) ${keepsOpenSlots(state) ? 'starts here when the season begins, unless you fill it.' : 'covers this spot.'}`
            : 'Nobody on the bench can cover this spot.'}
        </span>
        {canManage && (
          <span className="row-wrap" style={{ gap: 8 }}>
            {bench.length > 0 && (
              <select
                aria-label={`Fill the open ${ROLES[slot]} spot`}
                value=""
                onChange={(e) => tryFillSlot(Number(e.target.value), slot)}
              >
                <option value="" disabled>
                  Fill from bench…
                </option>
                {bench.map((p) => (
                  <option key={p.pid} value={p.pid}>
                    {p.ign} · {p.role}
                    {p.secondaryRole ? `/${p.secondaryRole}` : ''} · {p.ratings.ovr} OVR
                  </option>
                ))}
              </select>
            )}
            {isUserTeam && onNavigate && (
              <button type="button" className="btn btn-sm" onClick={() => onNavigate('free_agents')}>
                Free agents
              </button>
            )}
          </span>
        )}
      </div>
    );
  };

  const renderOpenRow = (slot: number) => (
    <tr
      key={`open-${slot}`}
      className="row-warning"
      onDragOver={(e) => {
        if (canManage && dragPid !== null) e.preventDefault();
      }}
      onDrop={(e) => {
        e.preventDefault();
        if (canManage && dragPid !== null) tryFillSlot(dragPid, slot);
        handleDragEnd();
      }}
    >
      <td>
        <span className="badge role-badge" style={{ backgroundColor: ROLE_COLORS[ROLES[slot]] }}>
          {ROLES[slot]}
        </span>
      </td>
      <td className="sticky-col">
        <strong>Open spot</strong>
      </td>
      <td colSpan={16}>{openSlotBody(slot)}</td>
    </tr>
  );

  const renderOpenCard = (slot: number) => (
    <div key={`open-${slot}`} className="open-slot-card">
      <div className="cell-inline" style={{ gap: 8 }}>
        <span className="badge role-badge" style={{ backgroundColor: ROLE_COLORS[ROLES[slot]] }}>
          {ROLES[slot]}
        </span>
        <strong>Open spot</strong>
      </div>
      {openSlotBody(slot)}
    </div>
  );

  /** What a bench player has done with the matches they got. */
  const creditLine = (p: Player) => {
    const { gp, wins } = benchCredit(state, p);
    return gp > 0 ? <span className="bench-credit">Played {gp} match{gp === 1 ? '' : 'es'}, {wins} won</span> : null;
  };

  const rosterColumns = (p: Player, agg: ReturnType<typeof aggregateStats>, winRate: string): React.ReactNode[] => {
    const gd = agg.gp > 0 ? formatSigned(Math.round(agg.goldDiff15 / agg.gp)) : '—';
    if (columns === 'Lane') return [agg.gp > 0 ? agg.csm.toFixed(1) : '—', gd, agg.gp > 0 ? Math.round(agg.dpm) : '—'];
    if (columns === 'Club') {
      return [
        formatMoney(p.contract.amount),
        moodOf(state, p)?.word ?? '—',
        `${Math.round(100 - (p.fatigue ?? 0))}%`,
      ];
    }
    return [
      winRate,
      agg.gp > 0 ? formatKda(agg.kills, agg.deaths, agg.assists) : '—',
      <FormDots key="f" results={recentResults(p.pid)} />,
    ];
  };
  const recentResults = (pid: number): string[] => {
    const out: string[] = [];
    for (let i = state.games.length - 1; i >= 0 && out.length < 5; i--) {
      const g = state.games[i];
      const side = g.blue.players.some((b) => b.pid === pid) ? g.blue : g.red.players.some((b) => b.pid === pid) ? g.red : null;
      if (side) out.push(side.won ? 'W' : 'L');
    }
    return out.reverse();
  };

  const renderMobileCard = (p: Player, slotIdx: number, isStarter: boolean) => {
    const {
      slotRole,
      isSecondaryRole,
      outOfRole,
      agg,
      record,
      winRate,
      here,
      elsewhere,
      isExpiring,
    } = getPlayerRowMeta(p, slotIdx, isStarter);
    const rosterIdx = slotIdx;
    const gd15Avg = agg.gp > 0 ? Math.round(agg.goldDiff15 / agg.gp) : 0;
    const marks = (playerMarks(state, p) ?? []) as React.ReactNode[];

    return (
      <PlayerLine
        key={p.pid}
        player={p}
        slot={slotRole ?? 'BN'}
        className={isUserTeam && isStarter ? 'mine' : ''}
        marks={
          <>
            <Nick player={p} />
            <StoryTag pid={p.pid} />
            {outOfRole && (
              <span
                className={`player-mark ${isSecondaryRole ? 'amber' : 'red'}`}
                title={`A ${p.role} by trade. Playing out of role costs ${isSecondaryRole ? '10%' : '28%'} here.`}
              >
                {p.role}
              </span>
            )}
          </>
        }
        sub={
          <>
            {marks.length > 0 ? <span className="roster-marks">{marks}</span> : styleName(p)}
            {isUserTeam && !isStarter && creditLine(p)}
          </>
        }
        stats={
          <span className="roster-cols">
            {rosterColumns(p, agg, winRate).map((cell, i) => (
              <span key={i}>{cell}</span>
            ))}
          </span>
        }
        facts={`${here} GP${record.gp > 0 ? `, ${record.wins}-${record.gp - record.wins}` : ''}${elsewhere > 0 ? ` (+${elsewhere} elsewhere)` : ''} · ${formatMoney(p.contract.amount)} to S${p.contract.exp} · YWT ${p.yearsWithTeam} · YSt ${getYearsStarted(p)}`}
        right={
          <>
            <strong>{p.ratings.ovr}</strong> <OvrDelta player={p} stat="ovr" />
            <span className="preview-sub">{potText(state, p)}</span>
          </>
        }
      >
        <PlayerNotes state={state} player={p} />
        {canManage && isUserTeam && !isStarter && onChange && !state.settings.spectatorMode && (
          <div className="row-wrap" style={{ gap: 6, marginBottom: 8, fontSize: 13 }}>
            <label htmlFor={`job-${p.pid}`} style={{ fontWeight: 700 }}>
              Bench job
            </label>
            <select
              id={`job-${p.pid}`}
              className="select"
              value={p.benchJob ?? ''}
              onChange={(e) => onChange((s) => setBenchJob(s, p.pid, (e.target.value || undefined) as BenchJob | undefined))}
            >
              <option value="">None</option>
              {(Object.keys(BENCH_JOBS) as BenchJob[]).map((job) => (
                <option key={job} value={job}>
                  {BENCH_JOBS[job].label}
                </option>
              ))}
            </select>
            {p.benchJob && <span className="preview-sub">{BENCH_JOBS[p.benchJob].desc}</span>}
          </div>
        )}
        {outOfRole && slotRole && (
          <div style={{ margin: '0 0 8px', fontSize: 13 }}>
            <p style={{ margin: 0 }}>
              Out of role: a {p.role} playing {slotRole} is {isSecondaryRole ? '10%' : '28%'} weaker.
            </p>
            <p className="preview-sub" style={{ margin: '2px 0 0' }}>
              {roleAdaptHint(state, p, slotRole)}
            </p>
          </div>
        )}
        <div className="row-wrap" style={{ gap: 6, fontSize: 12 }}>
          <ArchetypeBadge archetype={p.archetype} compact />
          <span className="preview-sub">
            {p.yearsWithTeam} {p.yearsWithTeam === 1 ? 'year' : 'years'} with the team ({bonusText(p)} match rating
            {p.yearsWithTeam < VETERAN_YEARS ? `, max year ${VETERAN_YEARS}` : ', maxed'}) · Started{' '}
            {getYearsStarted(p)} {getYearsStarted(p) === 1 ? 'season' : 'seasons'}
          </span>
        </div>

        {/* 3-Stat Strip */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
            gap: 6,
            marginTop: 10,
            padding: '7px 8px',
            borderRadius: 'var(--radius)',
            backgroundColor: 'var(--bg-surface-alt)',
            border: '1px solid var(--border)',
            textAlign: 'center',
          }}
        >
          <div>
            <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)' }}>
              KDA ({agg.gp} GP)
            </div>
            <div style={{ fontWeight: 700, fontSize: 13 }}>
              {agg.gp > 0 ? formatKda(agg.kills, agg.deaths, agg.assists) : '—'}{renderRank(p.pid, 'kda')}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)' }}>DPM</div>
            <div style={{ fontWeight: 700, fontSize: 13 }}>
              {agg.gp > 0 ? Math.round(agg.dpm) : '—'}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)' }}>GD@15</div>
            <div
              style={{
                fontWeight: 700,
                fontSize: 13,
                color:
                  agg.gp === 0
                    ? 'var(--text-muted)'
                    : gd15Avg >= 0
                      ? 'var(--accent-green)'
                      : 'var(--accent-red)',
              }}
            >
              {agg.gp > 0 ? formatSigned(gd15Avg) : '—'}
            </div>
          </div>
        </div>

        {p.skills.length > 0 && (
          <div className="row-wrap" style={{ gap: 4, marginTop: 8 }}>
            {p.skills.map((sk) => (
              <span
                key={sk}
                className="skill-badge"
                title={`${SKILL_BADGE_INFO[sk].name}: ${SKILL_BADGE_INFO[sk].desc}`}
              >
                {sk}
              </span>
            ))}
          </div>
        )}

        {/* Touch-friendly 44px Action Buttons */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 8,
            marginTop: 10,
          }}
        >
          {canManage && (
            <>
              <button
                type="button"
                className="btn"
                style={{ minHeight: 44, minWidth: 44 }}
                disabled={rosterIdx <= 0 || Boolean(moveProblem(p.pid, rosterIdx - 1))}
                onClick={() => handleMoveAdjacent(p.pid, -1)}
                title="Move up one slot"
                aria-label="Move up"
              >
                <ArrowUp size={15} />
              </button>
              <button
                type="button"
                className="btn"
                style={{ minHeight: 44, minWidth: 44 }}
                disabled={rosterIdx >= spots.length - 1 || Boolean(moveProblem(p.pid, rosterIdx + 1))}
                onClick={() => handleMoveAdjacent(p.pid, 1)}
                title="Move down one slot"
                aria-label="Move down"
              >
                <ArrowDown size={15} />
              </button>
              {!isStarter && (() => {
                const impErr = moveProblem(p.pid, ROLES.indexOf(p.role));
                return (
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ flex: '1 1 95px', minHeight: 44 }}
                    disabled={Boolean(impErr)}
                    title={impErr}
                    onClick={() => handlePromoteToNaturalRole(p)}
                  >
                    Start {p.role}
                  </button>
                );
              })()}
            </>
          )}

          <button
            type="button"
            className="btn"
            style={{ flex: '1 1 90px', minHeight: 44 }}
            onClick={() => onComparePlayer(p.pid)}
          >
            <GitCompare size={14} />
            Compare
          </button>

          {canManage && isUserTeam && isStarter && onToggleRest && state.phase === 'REGULAR_SEASON' && (
            <button
              type="button"
              className={`btn${restingNext(state, p) ? ' btn-primary' : ''}`}
              style={{ flex: '1 1 80px', minHeight: 44 }}
              onClick={() => onToggleRest(p.pid)}
            >
              {restingNext(state, p) ? 'Resting' : 'Rest'}
            </button>
          )}

          {canManage && state.phase === 'RESIGNING' && isExpiring && (
            <button
              type="button"
              className="btn btn-success"
              style={{ flex: '1 1 90px', minHeight: 44 }}
              onClick={() => onResignPlayer(p.pid)}
            >
              <UserCheck size={14} />
              Re-Sign
            </button>
          )}

          {canManage && (
            <button
              type="button"
              className="btn"
              style={{ minHeight: 44, color: 'var(--accent-red)' }}
              onClick={() => confirmRelease(p)}
              disabled={Boolean(p.locked && !state.settings.enabled)}
            >
              Release
            </button>
          )}
          <button type="button" className="btn" data-hover-pid={p.pid} style={{ minHeight: 44 }} onClick={() => onSelectPlayer(p.pid)}>
            Full page
          </button>
        </div>
      </PlayerLine>
    );
  };

  return (
    <div className="stack">
      {/* Header & Team Selector */}
      <div className="page-header">
        <div>
          <div className="row-wrap">
            <TeamLogo
              abbrev={team.abbrev}
              color={team.color}
              secondaryColor={team.secondaryColor}
              icon={team.icon}
              size={28}
            />
            <h1 className="page-title">{team.name} Roster<LastSeasonBadge state={state} tid={team.tid} /></h1>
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
            Bench{starters.length < 5 ? `, ${5 - starters.length} open` : ''})
            {!unlimitedImports && (
              <>
                {' '}
                ·{' '}
                <span
                  className="import-pill"
                  style={
                    usedImports > maxImports
                      ? { borderColor: 'var(--accent-amber)', color: 'var(--accent-amber)' }
                      : undefined
                  }
                >
                  Imports: {usedImports}/{maxImports} starters
                </span>
              </>
            )}
          </p>
        </div>

        <div className="row-wrap">
          {canManage && isUserTeam && onSetManualBench && (
            <label
              className="row-wrap"
              style={{ gap: 5, fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}
              title="Automatically rest tired starters during the regular season using rested subs"
            >
              <input
                type="checkbox"
                checked={!team.manualBench}
                onChange={(e) => onSetManualBench(!e.target.checked)}
              />
              Auto-rest subs
            </label>
          )}
          {canManage && onAutoSortRoster && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => onAutoSortRoster(team.tid)}
              title="Optimally assign the best 5 starters by role fit and OVR"
            >
              <Sparkles size={13} />
              Auto-Sort Roster
            </button>
          )}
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

      {!isUserTeam && !state.settings.spectatorMode && (
        <ClubMatchups state={state} tid={team.tid} onPlayer={onSelectPlayer} />
      )}

      {/* Team Summary Bar */}
      <div className="grid-3 tight">
        <div className="kpi-tile">
          <div className="kpi-label"><Term of="teamOvr">Team OVR</Term></div>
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
            {team.wins + team.losses > 0 ? `${Math.round((100 * team.wins) / (team.wins + team.losses))}% won` : 'No matches yet'}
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

      {!unlimitedImports && usedImports > maxImports && (
        <div
          className="card"
          style={{
            borderColor: 'var(--accent-amber)',
            backgroundColor: 'var(--row-warning)',
            padding: '10px 14px',
          }}
        >
          <div className="row-wrap" style={{ gap: 8 }}>
            <AlertTriangle size={16} color="var(--accent-amber)" />
            <strong>Over Import Limit:</strong> {usedImports} of {maxImports} allowed imports are
            starting. Bench an import before adding another.
          </div>
        </div>
      )}

      {swapWarning && (
        <div
          className="card"
          style={{
            borderColor: 'var(--accent-red)',
            backgroundColor: 'var(--row-danger)',
            padding: '10px 14px',
          }}
        >
          <div className="row-wrap" style={{ justifyContent: 'space-between', gap: 8 }}>
            <span>{swapWarning}</span>
            <button type="button" className="btn btn-sm" onClick={() => setSwapWarning(null)}>
              Dismiss
            </button>
          </div>
        </div>
      )}

      {isUserTeam && <BenchDepthCard state={state} onNavigate={(view) => onNavigate?.(view)} />}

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
            {canManage ? (
              <>
                <span className="desktop-only-hint">
                  Drag any player row onto another slot to swap starters &amp; bench
                </span>
                <span className="mobile-only-hint">Tap a player to move, compare or release them</span>
              </>
            ) : (
              'Read-only view (switch to your team or enable God Mode to edit)'
            )}
          </span>
        </div>

        <div className="desktop-only-table">
          <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
            <table className="z-table roster-table">
              <thead>
                <tr>
                  <th>Slot</th>
                  <th className="sticky-col">Player</th>
                  <th>Role</th>
                  <th className="num">Age</th>
                  <th className="num" title={`Years with team (+0.8 match rating/yr, max +4.0 at ${VETERAN_YEARS} yrs)`}>YWT</th>
                  <th className="num" title="Years started with this club (seasons with 11+ games played)">YSt</th>
                  <th className="num">OVR</th>
                  <th className="num">POT</th>
                  <th>Skills</th>
                  <th>Contract</th>
                  <th className="num" title="Regular season matches for this club">GP</th>
                  <th className="num" title="Share of those matches won">Win%</th>
                  <th className="num" title="Kills + assists per death (league # rank shown below — click to open leaderboard)">KDA</th>
                  <th className="num" title="Damage per minute (league # rank shown below — click to open leaderboard)">DPM</th>
                  <th className="num" title="CS per minute (league # rank shown below — click to open leaderboard)">CS/m</th>
                  <th className="num" title="Average gold diff at 15 minutes (league # rank shown below — click to open leaderboard)">GD@15</th>
                  <th className="num" title="Last 5 games: W-L record on top, KDA below">L5</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {roster.length > 0 && lineup.map((p, idx) => (p ? renderPlayerRow(p, idx, true) : renderOpenRow(idx)))}

                {bench.length > 0 && (
                  <tr>
                    <td
                      colSpan={18}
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
                      colSpan={18}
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

        <div className="mobile-only-cards player-lines">
          <div className="roster-cols-head">
            {(['Season', 'Lane', 'Club'] as const).map((name) => (
              <button
                key={name}
                type="button"
                className={`btn btn-sm${columns === name ? ' btn-primary' : ''}`}
                aria-pressed={columns === name}
                onClick={() => setColumns(name)}
              >
                {name}
              </button>
            ))}
            <span className="roster-cols">
              {(columns === 'Season' ? ['Win%', 'KDA', 'Last 5'] : columns === 'Lane' ? ['CS/m', 'GD@15', 'DPM'] : ['Pay', 'Mood', 'Energy']).map((h) => (
                <span key={h}>{h}</span>
              ))}
            </span>
            <span className="roster-ovr-head">OVR</span>
          </div>
          {roster.length > 0 && lineup.map((p, idx) => (p ? renderMobileCard(p, idx, true) : renderOpenCard(idx)))}

          {bench.length > 0 && (
            <div
              style={{
                fontSize: 11,
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.5px',
                color: 'var(--text-muted)',
                padding: '6px 4px 2px',
              }}
            >
              Bench ({bench.length})
            </div>
          )}

          {bench.map((p, idx) => renderMobileCard(p, idx + 5, false))}

          {academy.length > 0 && <div className="roster-academy-head">Academy ({academy.length})</div>}
          {academy.map((p) => (
            <button type="button" key={p.pid} className="roster-kid" onClick={() => onSelectPlayer(p.pid)}>
              <PlayerChip player={p} />
              <span className="player-line-text">
                <strong>{p.ign}</strong> <Nick player={p} />
                <span className="preview-sub">{personaOf(p).title}</span>
              </span>
              <span className="player-line-right">
                <strong>{p.ratings.ovr}</strong>
                <span className="preview-sub">{potText(state, p)}</span>
              </span>
            </button>
          ))}

          {roster.length === 0 && (
            <div style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>
              No players currently on this roster.
            </div>
          )}
        </div>

        {offRoster.length > 0 && (
          <p className="preview-sub" style={{ margin: 0, padding: '8px 10px' }}>
            Also played for {team.abbrev} this season, not on the roster now:{' '}
            {offRoster.map((x) => `${x.player.ign} ${x.gp} GP`).join(', ')}.
          </p>
        )}
      </div>

      <DuoCard state={state} tid={team.tid} onSelectPlayer={onSelectPlayer} />

      <ConfirmModal
        dialog={
          releaseTarget
            ? {
                title: `Release ${releaseTarget.ign}?`,
                badge: 'Release Player',
                tone: 'danger',
                body: `${releaseTarget.role} · ${releaseTarget.ratings.ovr} OVR — ${
                  state.settings.enabled || state.settings.noReleasePenalty
                    ? 'There is no release penalty.'
                    : `This costs ${formatMoney(Math.min(team.cash, Math.round(releaseTarget.contract.amount * 0.25)))} from team cash.`
                }`,
                confirmLabel: state.settings.enabled ? 'Send to FA' : 'Release',
                cancelLabel: 'Cancel',
                onConfirm: () => onReleasePlayer(releaseTarget.pid),
              }
            : null
        }
        onClose={() => setReleaseTarget(null)}
      />
    </div>
  );
};
