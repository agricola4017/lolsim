import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  ChevronDown,
  ChevronUp,
  Flame,
  GraduationCap,
  Search,
  Shield,
  Sparkles,
  Star,
  Target,
  Trash2,
  TrendingDown,
  TrendingUp,
  UserPlus,
  Users,
} from 'lucide-react';
import { PlayerAvatar } from '../components/PlayerAvatar';
import {
  ARCHETYPE_PROFILES,
  evaluateMentorCompatibility,
  getPlayerDevStatus,
  projectPlayerTrajectory,
} from '../engine/archetypes';
import {
  ARCHETYPE_LABELS,
  LeagueState,
  Player,
  ProgressionReportEntry,
  Role,
  ScrimFocus,
  SCRIM_FOCUS_LABELS,
  SKILL_BADGE_INFO,
} from '../types';
import { formatSigned } from '../utils/format';

export interface DevelopmentViewProps {
  state: LeagueState;
  onSelectPlayer: (pid: number) => void;
  onSetScrimFocus: (tid: number, focus: ScrimFocus) => void;
  onSetMentorPair: (tid: number, mentorPid: number, menteePid: number) => void;
  onRemoveMentorPair: (tid: number, menteePid: number) => void;
  onToggleFocusProspect: (tid: number, pid: number) => void;
}

type DevTab = 'scrims' | 'log';
type LogFilter =
  | 'my_team'
  | 'all'
  | 'breakthroughs'
  | 'mentored'
  | 'late_bloomers'
  | 'declines';
type LogSortKey =
  | 'player'
  | 'team'
  | 'age'
  | 'archetype'
  | 'ovrDelta'
  | 'newOvr'
  | 'potDelta';

const ROLE_COLORS: Record<Role, string> = {
  TOP: '#d97706',
  JGL: '#059669',
  MID: '#2563eb',
  ADC: '#dc2626',
  SUP: '#7c3aed',
};

const SCRIM_KEYS = Object.keys(SCRIM_FOCUS_LABELS) as ScrimFocus[];

const SCRIM_BOOST_DETAILS: Record<
  ScrimFocus,
  { attrs: string[]; tag: string }
> = {
  balanced: {
    attrs: ['All Attributes (Balanced)'],
    tag: 'Well-Rounded',
  },
  laning: {
    attrs: ['Laning', 'Last Hitting', 'Risk Taking'],
    tag: 'Early Pressure',
  },
  teamfighting: {
    attrs: ['Team Fighting', 'Positioning', 'Team Player'],
    tag: '5v5 Clutches',
  },
  macro: {
    attrs: ['Awareness', 'Leadership', 'Adaptability'],
    tag: 'Shotcalling',
  },
  mechanics: {
    attrs: ['Skill Shots', 'Summoner Spells', 'Positioning'],
    tag: 'Hands & Outplays',
  },
  champion_pool: {
    attrs: ['Adaptability', 'Consistency', 'Awareness', 'Champ Mastery'],
    tag: 'Draft Flex',
  },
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

function getGradeStyle(grade: 'S' | 'A' | 'B' | 'C'): React.CSSProperties {
  switch (grade) {
    case 'S':
      return {
        background: 'linear-gradient(135deg, #d97706, #f59e0b)',
        color: '#fff',
        border: '1px solid rgba(245, 158, 11, 0.8)',
      };
    case 'A':
      return {
        backgroundColor: 'rgba(34, 160, 85, 0.18)',
        color: 'var(--accent-green)',
        border: '1px solid rgba(34, 160, 85, 0.5)',
      };
    case 'B':
      return {
        backgroundColor: 'rgba(37, 99, 235, 0.16)',
        color: 'var(--accent-blue)',
        border: '1px solid rgba(37, 99, 235, 0.45)',
      };
    case 'C':
      return {
        backgroundColor: 'rgba(220, 53, 69, 0.14)',
        color: 'var(--accent-red)',
        border: '1px solid rgba(220, 53, 69, 0.35)',
      };
  }
}

function getPlayingTimeBadgeStyle(
  tier: 'Heavy Reps' | 'Active Starter' | 'Rotation' | 'Benched'
): React.CSSProperties {
  switch (tier) {
    case 'Heavy Reps':
      return {
        backgroundColor: 'rgba(34, 160, 85, 0.16)',
        color: 'var(--accent-green)',
        border: '1px solid rgba(34, 160, 85, 0.4)',
      };
    case 'Active Starter':
      return {
        backgroundColor: 'rgba(37, 99, 235, 0.15)',
        color: 'var(--accent-blue)',
        border: '1px solid rgba(37, 99, 235, 0.35)',
      };
    case 'Rotation':
      return {
        backgroundColor: 'rgba(245, 158, 11, 0.16)',
        color: 'var(--accent-amber)',
        border: '1px solid rgba(245, 158, 11, 0.4)',
      };
    case 'Benched':
      return {
        backgroundColor: 'rgba(220, 53, 69, 0.12)',
        color: 'var(--accent-red)',
        border: '1px solid rgba(220, 53, 69, 0.3)',
      };
  }
}

function getCushionBadgeStyle(
  status: 'Protected' | 'Boosted' | 'Neutral' | 'At Risk'
): React.CSSProperties {
  switch (status) {
    case 'Protected':
    case 'Boosted':
      return {
        backgroundColor: 'rgba(34, 160, 85, 0.15)',
        color: 'var(--accent-green)',
        border: '1px solid rgba(34, 160, 85, 0.38)',
      };
    case 'Neutral':
      return {
        backgroundColor: 'var(--bg-surface-alt)',
        color: 'var(--text-muted)',
        border: '1px solid var(--border)',
      };
    case 'At Risk':
      return {
        backgroundColor: 'rgba(220, 53, 69, 0.15)',
        color: 'var(--accent-red)',
        border: '1px solid rgba(220, 53, 69, 0.38)',
      };
  }
}

interface TrajectoryChartProps {
  player: Player;
  hasMentor: boolean;
  isFocus: boolean;
}

/**
 * Compact inline SVG 5-year projected OVR curve plotting Expected (solid blue)
 * and Upside (dashed green) trajectories with age labels.
 */
const TrajectoryChart: React.FC<TrajectoryChartProps> = ({
  player,
  hasMentor,
  isFocus,
}) => {
  const points = useMemo(
    () => projectPlayerTrajectory(player, hasMentor, isFocus),
    [player, hasMentor, isFocus]
  );

  const width = 280;
  const height = 86;
  const padL = 24;
  const padR = 24;
  const padT = 14;
  const padB = 20;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const allVals = points.flatMap((pt) => [pt.expectedOvr, pt.upsideOvr]);
  const minVal = Math.max(25, Math.min(...allVals) - 4);
  const maxVal = Math.max(minVal + 12, Math.max(...allVals) + 4);

  const xFor = (idx: number) => padL + (idx / Math.max(1, points.length - 1)) * plotW;
  const yFor = (val: number) =>
    padT + plotH - ((val - minVal) / Math.max(1, maxVal - minVal)) * plotH;

  const expectedPath = points
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(pt.expectedOvr).toFixed(1)}`)
    .join(' ');
  const upsidePath = points
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(pt.upsideOvr).toFixed(1)}`)
    .join(' ');

  const lastPt = points[points.length - 1];
  const expDelta5 = lastPt.expectedOvr - points[0].expectedOvr;

  return (
    <div
      style={{
        background: 'var(--bg-surface-alt)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius)',
        padding: '7px 9px 5px',
      }}
    >
      <div
        className="row-wrap"
        style={{
          justifyContent: 'space-between',
          fontSize: 11,
          marginBottom: 2,
          gap: 6,
        }}
      >
        <div className="row-wrap" style={{ gap: 10 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontWeight: 700 }}>
            <span
              style={{
                width: 12,
                height: 2.5,
                background: 'var(--accent-blue)',
                display: 'inline-block',
                borderRadius: 2,
              }}
            />
            Expected
          </span>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              color: 'var(--accent-green)',
              fontWeight: 700,
            }}
          >
            <span
              style={{
                width: 12,
                height: 0,
                borderTop: '2px dashed var(--accent-green)',
                display: 'inline-block',
              }}
            />
            Upside
          </span>
        </div>
        <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>
          Yr+5 (Age {lastPt.age}):{' '}
          <strong
            style={{
              color:
                expDelta5 >= 0 ? 'var(--accent-blue)' : 'var(--accent-red)',
            }}
          >
            {lastPt.expectedOvr}
          </strong>{' '}
          <span style={{ color: 'var(--accent-green)' }}>
            / {lastPt.upsideOvr}
          </span>
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{ width: '100%', height: 'auto', display: 'block' }}
        aria-label={`5-year OVR projection for ${player.ign}`}
      >
        {/* Horizontal subtle grid lines */}
        {[0, 0.5, 1].map((frac) => {
          const y = padT + plotH * frac;
          return (
            <line
              key={frac}
              x1={padL}
              y1={y}
              x2={width - padR}
              y2={y}
              stroke="var(--border)"
              strokeWidth="1"
              strokeDasharray={frac === 1 ? undefined : '2 3'}
            />
          );
        })}

        {/* Upside trajectory (dashed green) */}
        <path
          d={upsidePath}
          fill="none"
          stroke="var(--accent-green)"
          strokeWidth="1.8"
          strokeDasharray="4 3"
        />

        {/* Expected trajectory (solid blue) */}
        <path
          d={expectedPath}
          fill="none"
          stroke="var(--accent-blue)"
          strokeWidth="2.3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Points & labels */}
        {points.map((pt, i) => {
          const cx = xFor(i);
          const cyExp = yFor(pt.expectedOvr);
          const cyUp = yFor(pt.upsideOvr);
          const showEndLabels = i === 0 || i === points.length - 1;
          return (
            <g key={pt.seasonOffset}>
              {i > 0 && (
                <circle
                  cx={cx}
                  cy={cyUp}
                  r={2.2}
                  fill="var(--accent-green)"
                />
              )}
              <circle
                cx={cx}
                cy={cyExp}
                r={i === 0 || i === points.length - 1 ? 3 : 2.3}
                fill="var(--accent-blue)"
                stroke="var(--bg-surface)"
                strokeWidth="1"
              />
              {showEndLabels && (
                <>
                  <text
                    x={cx}
                    y={Math.max(10, cyUp - 4)}
                    textAnchor="middle"
                    fontSize="9"
                    fontWeight="700"
                    fill="var(--accent-green)"
                  >
                    {i === 0 ? '' : pt.upsideOvr}
                  </text>
                  <text
                    x={cx}
                    y={Math.min(height - 15, cyExp + (i === 0 ? -5 : 10))}
                    textAnchor="middle"
                    fontSize="9"
                    fontWeight="800"
                    fill="var(--accent-blue)"
                  >
                    {pt.expectedOvr}
                  </text>
                </>
              )}
              <text
                x={cx}
                y={height - 4}
                textAnchor="middle"
                fontSize="9"
                fontWeight="600"
                fill="var(--text-muted)"
              >
                {pt.age}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

/**
 * Development & Progression Hub featuring Scrim Focus, Veteran Mentorship Lab,
 * 5-Year Trajectory Scouting Cards, and Multi-Season Offseason Progression Logs.
 */
export const DevelopmentView: React.FC<DevelopmentViewProps> = ({
  state,
  onSelectPlayer,
  onSetScrimFocus,
  onSetMentorPair,
  onRemoveMentorPair,
  onToggleFocusProspect,
}) => {
  const [activeTab, setActiveTab] = useState<DevTab>('scrims');
  const [selectedTid, setSelectedTid] = useState<number>(state.userTid);

  // Sync if userTid changes (e.g. new league loaded)
  useEffect(() => {
    if (!state.teams.some((t) => t.tid === selectedTid)) {
      setSelectedTid(state.userTid);
    }
  }, [state.teams, state.userTid, selectedTid]);

  const team = useMemo(
    () => state.teams.find((t) => t.tid === selectedTid) ?? state.teams[0],
    [state.teams, selectedTid]
  );

  const isUserTeam = team.tid === state.userTid;
  const canEdit = isUserTeam || state.settings.enabled;

  const roster = useMemo(() => {
    return state.players
      .filter((p) => p.tid === team.tid)
      .sort((a, b) => {
        const aStarter = a.rosterSlot < 5 ? 0 : 1;
        const bStarter = b.rosterSlot < 5 ? 0 : 1;
        if (aStarter !== bStarter) return aStarter - bStarter;
        if (aStarter === 0) return a.rosterSlot - b.rosterSlot;
        return b.ratings.ovr - a.ratings.ovr;
      });
  }, [state.players, team.tid]);

  const playerMap = useMemo(
    () => new Map<number, Player>(state.players.map((p) => [p.pid, p])),
    [state.players]
  );
  const teamMap = useMemo(
    () => new Map(state.teams.map((t) => [t.tid, t])),
    [state.teams]
  );

  // Sort experienced mentors first (age >= 21, then highest Awareness + Leadership)
  const mentorCandidates = useMemo(() => {
    return [...roster].sort((a, b) => {
      const aVet = a.age >= 21 ? 1 : 0;
      const bVet = b.age >= 21 ? 1 : 0;
      if (aVet !== bVet) return bVet - aVet;
      const aScore = a.ratings.awareness + a.ratings.leadership + a.age * 1.5;
      const bScore = b.ratings.awareness + b.ratings.leadership + b.age * 1.5;
      return bScore - aScore || b.ratings.ovr - a.ratings.ovr;
    });
  }, [roster]);

  const menteeCandidates = useMemo(() => {
    return [...roster].sort((a, b) => a.age - b.age || b.ratings.pot - a.ratings.pot);
  }, [roster]);

  // Default Mentor & Mentee selections
  const [mentorPid, setMentorPid] = useState<number>(0);
  const [menteePid, setMenteePid] = useState<number>(0);

  useEffect(() => {
    if (roster.length === 0) {
      setMentorPid(0);
      setMenteePid(0);
      return;
    }

    if (!roster.some((p) => p.pid === mentorPid)) {
      setMentorPid(mentorCandidates[0].pid);
    }
    if (!roster.some((p) => p.pid === menteePid)) {
      const defaultMentorId = roster.some((p) => p.pid === mentorPid)
        ? mentorPid
        : mentorCandidates[0].pid;
      const candidate =
        menteeCandidates.find((p) => p.pid !== defaultMentorId) ?? menteeCandidates[0];
      setMenteePid(candidate.pid);
    }
  }, [roster, mentorPid, menteePid, mentorCandidates, menteeCandidates]);

  const bestSuggestedPair = useMemo(() => {
    if (roster.length < 2) return null;

    const existingPairKeys = new Set(
      team.mentorPairs.map((pair) => `${pair.mentorPid}:${pair.menteePid}`)
    );
    const activeMentees = new Set(team.mentorPairs.map((pair) => pair.menteePid));

    let bestUnpaired: { mentorPid: number; menteePid: number; score: number; tie: number } | null =
      null;
    let bestAny: { mentorPid: number; menteePid: number; score: number; tie: number } | null =
      null;

    for (const mentor of roster) {
      for (const mentee of roster) {
        if (mentor.pid === mentee.pid) continue;
        if (mentor.age < mentee.age + 2 || mentee.age > 24) continue;

        const compat = evaluateMentorCompatibility(mentor, mentee);
        const tie =
          compat.transferableSkills.length * 100 +
          mentee.ratings.pot * 2 +
          (mentor.age - mentee.age);
        const entry = {
          mentorPid: mentor.pid,
          menteePid: mentee.pid,
          score: compat.score,
          tie,
        };

        if (
          !bestAny ||
          entry.score > bestAny.score ||
          (entry.score === bestAny.score && entry.tie > bestAny.tie)
        ) {
          bestAny = entry;
        }

        const isExactPaired = existingPairKeys.has(`${mentor.pid}:${mentee.pid}`);
        const isMenteeTaken = activeMentees.has(mentee.pid);
        if (!isExactPaired && !isMenteeTaken) {
          if (
            !bestUnpaired ||
            entry.score > bestUnpaired.score ||
            (entry.score === bestUnpaired.score && entry.tie > bestUnpaired.tie)
          ) {
            bestUnpaired = entry;
          }
        }
      }
    }

    return bestUnpaired ?? bestAny;
  }, [roster, team.mentorPairs]);

  const selectedMentor = useMemo(
    () => roster.find((p) => p.pid === mentorPid),
    [roster, mentorPid]
  );
  const selectedMentee = useMemo(
    () => roster.find((p) => p.pid === menteePid),
    [roster, menteePid]
  );

  const liveCompatibility = useMemo(() => {
    if (!selectedMentor || !selectedMentee || selectedMentor.pid === selectedMentee.pid) {
      return null;
    }
    return evaluateMentorCompatibility(selectedMentor, selectedMentee);
  }, [selectedMentor, selectedMentee]);

  const activePairExists = useMemo(() => {
    if (!selectedMentor || !selectedMentee) return false;
    return team.mentorPairs.some(
      (pair) =>
        pair.mentorPid === selectedMentor.pid &&
        pair.menteePid === selectedMentee.pid
    );
  }, [team.mentorPairs, selectedMentor, selectedMentee]);

  // Map active mentor relationships on this team for quick badges on player cards
  const menteeToMentor = useMemo(() => {
    const map = new Map<number, Player>();
    for (const pair of team.mentorPairs) {
      const m = roster.find((p) => p.pid === pair.mentorPid);
      if (m) map.set(pair.menteePid, m);
    }
    return map;
  }, [team.mentorPairs, roster]);

  const mentorToMentees = useMemo(() => {
    const map = new Map<number, Player[]>();
    for (const pair of team.mentorPairs) {
      const mentee = roster.find((p) => p.pid === pair.menteePid);
      if (!mentee) continue;
      const list = map.get(pair.mentorPid) ?? [];
      list.push(mentee);
      map.set(pair.mentorPid, list);
    }
    return map;
  }, [team.mentorPairs, roster]);

  const focusPids = team.focusPids ?? [];
  const focusCount = focusPids.length;

  // =========================================================================
  // TAB 2: OFFSEASON PROGRESSION LOG STATE & LOGIC
  // =========================================================================
  const availableLogSeasons = useMemo(() => {
    const hist = state.progressionHistory ?? {};
    const keys = Object.keys(hist)
      .map((k) => Number(k))
      .filter((n) => Number.isFinite(n) && (hist[n]?.length ?? 0) > 0)
      .sort((a, b) => b - a);
    if (keys.length > 0) return keys;
    if (state.lastProgressionReport.length > 0) {
      return [state.season];
    }
    return [];
  }, [state.progressionHistory, state.lastProgressionReport, state.season]);

  const [selectedLogSeason, setSelectedLogSeason] = useState<number>(
    availableLogSeasons[0] ?? state.season
  );

  useEffect(() => {
    if (
      availableLogSeasons.length > 0 &&
      !availableLogSeasons.includes(selectedLogSeason)
    ) {
      setSelectedLogSeason(availableLogSeasons[0]);
    }
  }, [availableLogSeasons, selectedLogSeason]);

  const seasonEntries = useMemo<ProgressionReportEntry[]>(() => {
    const hist = state.progressionHistory ?? {};
    if (hist[selectedLogSeason]?.length) {
      return hist[selectedLogSeason];
    }
    if (
      availableLogSeasons.length === 1 &&
      selectedLogSeason === availableLogSeasons[0] &&
      state.lastProgressionReport.length > 0
    ) {
      return state.lastProgressionReport;
    }
    return [];
  }, [
    state.progressionHistory,
    state.lastProgressionReport,
    selectedLogSeason,
    availableLogSeasons,
  ]);

  const [logFilter, setLogFilter] = useState<LogFilter>('all');
  const [logSearch, setLogSearch] = useState('');
  const [sortKey, setSortKey] = useState<LogSortKey>('ovrDelta');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const handleFilterClick = (filter: LogFilter) => {
    setLogFilter(filter);
    if (filter === 'declines') {
      setSortKey('ovrDelta');
      setSortDir('asc');
    } else if (sortKey === 'ovrDelta' && sortDir === 'asc') {
      setSortDir('desc');
    }
  };

  const handleSort = (key: LogSortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'player' || key === 'team' || key === 'archetype' ? 'asc' : 'desc');
    }
  };

  const filterCounts = useMemo(() => {
    return {
      my_team: seasonEntries.filter((e) => e.tid === state.userTid).length,
      all: seasonEntries.length,
      breakthroughs: seasonEntries.filter((e) => e.breakthrough).length,
      mentored: seasonEntries.filter((e) => e.mentorBoost).length,
      late_bloomers: seasonEntries.filter(
        (e) =>
          e.archetype === 'late_bloomer' ||
          (e.age >= 24 && e.newOvr > e.oldOvr)
      ).length,
      declines: seasonEntries.filter((e) => e.newOvr < e.oldOvr).length,
    };
  }, [seasonEntries, state.userTid]);

  const filteredSortedLog = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    const filtered = seasonEntries.filter((e) => {
      if (logFilter === 'my_team' && e.tid !== state.userTid) return false;
      if (logFilter === 'breakthroughs' && !e.breakthrough) return false;
      if (logFilter === 'mentored' && !e.mentorBoost) return false;
      if (
        logFilter === 'late_bloomers' &&
        !(
          e.archetype === 'late_bloomer' ||
          (e.age >= 24 && e.newOvr > e.oldOvr)
        )
      ) {
        return false;
      }
      if (logFilter === 'declines' && e.newOvr >= e.oldOvr) return false;

      if (q) {
        const tm = teamMap.get(e.tid);
        const hay = `${e.ign} ${e.role} ${tm?.abbrev ?? ''} ${tm?.name ?? ''} ${ARCHETYPE_LABELS[e.archetype]}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case 'player':
          cmp = a.ign.localeCompare(b.ign);
          break;
        case 'team': {
          const ta = teamMap.get(a.tid)?.abbrev ?? 'FA';
          const tb = teamMap.get(b.tid)?.abbrev ?? 'FA';
          cmp = ta.localeCompare(tb);
          break;
        }
        case 'age':
          cmp = a.age - b.age;
          break;
        case 'archetype':
          cmp = ARCHETYPE_LABELS[a.archetype].localeCompare(
            ARCHETYPE_LABELS[b.archetype]
          );
          break;
        case 'ovrDelta':
          cmp = a.newOvr - a.oldOvr - (b.newOvr - b.oldOvr);
          if (cmp === 0) cmp = a.newOvr - b.newOvr;
          break;
        case 'newOvr':
          cmp = a.newOvr - b.newOvr;
          break;
        case 'potDelta':
          cmp = a.newPot - a.oldPot - (b.newPot - b.oldPot);
          if (cmp === 0) cmp = a.newPot - b.newPot;
          break;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [seasonEntries, logFilter, state.userTid, logSearch, teamMap, sortKey, sortDir]);

  const logStatsSummary = useMemo(() => {
    if (seasonEntries.length === 0) {
      return { avgDelta: 0, breakthroughs: 0, mentored: 0, topRiser: null as ProgressionReportEntry | null };
    }
    let sumDelta = 0;
    let topRiser: ProgressionReportEntry | null = null;
    let topVal = -Infinity;
    for (const e of seasonEntries) {
      const d = e.newOvr - e.oldOvr;
      sumDelta += d;
      if (d > topVal) {
        topVal = d;
        topRiser = e;
      }
    }
    return {
      avgDelta: sumDelta / seasonEntries.length,
      breakthroughs: filterCounts.breakthroughs,
      mentored: filterCounts.mentored,
      topRiser,
    };
  }, [seasonEntries, filterCounts]);

  const renderSortIcon = (key: LogSortKey) => {
    if (sortKey !== key) return null;
    return sortDir === 'asc' ? (
      <ChevronUp size={12} style={{ display: 'inline', verticalAlign: 'middle', marginLeft: 2 }} />
    ) : (
      <ChevronDown size={12} style={{ display: 'inline', verticalAlign: 'middle', marginLeft: 2 }} />
    );
  };

  return (
    <div className="stack">
      {/* Page Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Development &amp; Progression Hub</h1>
          <p className="page-subtitle">
            Direct team scrim drills, pair veteran mentors with rising talent, scout 5-year OVR curves, and audit offseason growth.
          </p>
        </div>

        {activeTab === 'scrims' && (
          <div className="row-wrap">
            <label htmlFor="dev-team-select" style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
              Team:
            </label>
            <select
              id="dev-team-select"
              className="select"
              value={team.tid}
              onChange={(e) => setSelectedTid(Number(e.target.value))}
            >
              {state.teams.map((t) => (
                <option key={t.tid} value={t.tid}>
                  {t.tid === state.userTid ? '★ ' : ''}
                  {t.abbrev} — {t.name} ({t.wins}-{t.losses})
                </option>
              ))}
            </select>
            {isUserTeam ? (
              <span
                className="badge"
                style={{
                  backgroundColor: 'rgba(37, 99, 235, 0.16)',
                  color: 'var(--accent-blue)',
                  border: '1px solid rgba(37, 99, 235, 0.35)',
                }}
              >
                My Team
              </span>
            ) : state.settings.enabled ? (
              <span className="badge god-badge">God Mode Edit</span>
            ) : (
              <span
                className="badge"
                style={{
                  backgroundColor: 'var(--bg-surface-alt)',
                  color: 'var(--text-muted)',
                  border: '1px solid var(--border)',
                }}
              >
                View Only
              </span>
            )}
          </div>
        )}
      </div>

      {/* Main Navigation Tabs */}
      <div className="tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'scrims'}
          className={`tab-btn ${activeTab === 'scrims' ? 'active' : ''}`}
          onClick={() => setActiveTab('scrims')}
        >
          <Flame size={14} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 6 }} />
          Scrims &amp; Mentorship
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'log'}
          className={`tab-btn ${activeTab === 'log' ? 'active' : ''}`}
          onClick={() => setActiveTab('log')}
        >
          <TrendingUp size={14} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 6 }} />
          Offseason Progression Log
          {availableLogSeasons.length > 0 && (
            <span
              className="badge"
              style={{
                marginLeft: 6,
                backgroundColor: 'var(--bg-surface-alt)',
                border: '1px solid var(--border)',
                color: 'var(--text-muted)',
              }}
            >
              {availableLogSeasons.length}
            </span>
          )}
        </button>
      </div>

      {/* ================================================================= */}
      {/* TAB 1: SCRIMS & MENTORSHIP                                        */}
      {/* ================================================================= */}
      {activeTab === 'scrims' && (
        <div className="stack">
          {/* Team Scrim Focus Card */}
          <div className="card">
            <div className="card-title">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                <Target size={16} color="var(--accent-blue)" />
                Team Scrim Focus — {team.abbrev}
              </span>
              <span
                className="badge"
                style={{
                  backgroundColor: 'rgba(37, 99, 235, 0.14)',
                  color: 'var(--accent-blue)',
                  border: '1px solid rgba(37, 99, 235, 0.3)',
                }}
              >
                Active: {SCRIM_FOCUS_LABELS[team.scrimFocus].name}
              </span>
            </div>
            <p style={{ margin: '0 0 10px', fontSize: 12.5, color: 'var(--text-muted)' }}>
              Choose where your coaching staff allocates daily scrim blocks. Highlighted attributes receive bonus offseason progression across the roster.
            </p>

            <div className="grid-3">
              {SCRIM_KEYS.map((focus) => {
                const info = SCRIM_FOCUS_LABELS[focus];
                const boost = SCRIM_BOOST_DETAILS[focus];
                const isActive = team.scrimFocus === focus;
                return (
                  <button
                    key={focus}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => onSetScrimFocus(team.tid, focus)}
                    style={{
                      textAlign: 'left',
                      padding: '10px 12px',
                      borderRadius: 'var(--radius)',
                      border: isActive
                        ? '2px solid var(--accent-blue)'
                        : '1px solid var(--border-strong)',
                      background: isActive
                        ? 'var(--row-user)'
                        : 'var(--bg-surface-alt)',
                      cursor: canEdit ? 'pointer' : 'not-allowed',
                      opacity: !canEdit && !isActive ? 0.72 : 1,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                      transition: 'border-color 0.12s, background 0.12s',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 6,
                        width: '100%',
                      }}
                    >
                      <span style={{ fontWeight: 800, fontSize: 13.5 }}>
                        {info.name}
                      </span>
                      {isActive ? (
                        <span
                          className="badge"
                          style={{
                            backgroundColor: 'var(--accent-blue)',
                            color: '#fff',
                          }}
                        >
                          ACTIVE
                        </span>
                      ) : (
                        <span
                          className="badge"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            color: 'var(--text-muted)',
                            border: '1px solid var(--border)',
                          }}
                        >
                          {boost.tag}
                        </span>
                      )}
                    </div>

                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)', lineHeight: 1.35 }}>
                      {info.desc}
                    </div>

                    <div className="row-wrap" style={{ gap: 4, marginTop: 'auto', paddingTop: 2 }}>
                      {boost.attrs.map((attr) => (
                        <span
                          key={attr}
                          className="badge"
                          style={{
                            fontSize: 10.5,
                            backgroundColor: isActive
                              ? 'rgba(37, 99, 235, 0.18)'
                              : 'var(--bg-surface)',
                            color: isActive
                              ? 'var(--accent-blue)'
                              : 'var(--text-main)',
                            border: isActive
                              ? '1px solid rgba(37, 99, 235, 0.4)'
                              : '1px solid var(--border)',
                          }}
                        >
                          +{attr}
                        </span>
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Veteran Mentorship Lab Card */}
          <div className="card">
            <div className="card-title">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                <GraduationCap size={17} color="var(--accent-green)" />
                Veteran Mentorship Lab
              </span>
              <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>
                {team.mentorPairs.length} Active Pairing{team.mentorPairs.length === 1 ? '' : 's'}
              </span>
            </div>

            {roster.length < 2 ? (
              <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                At least 2 players are needed on the roster to create a mentor pairing.
              </div>
            ) : (
              <div className="grid-2">
                {/* Left: Selector & Live Compatibility Preview */}
                <div className="stack" style={{ gap: 10 }}>
                  <div className="grid-2" style={{ gap: 10 }}>
                    <div>
                      <label
                        htmlFor="mentor-select"
                        style={{
                          display: 'block',
                          fontSize: 11.5,
                          fontWeight: 700,
                          color: 'var(--text-muted)',
                          marginBottom: 4,
                        }}
                      >
                        SELECT MENTOR (EXPERIENCED FIRST)
                      </label>
                      <select
                        id="mentor-select"
                        className="select"
                        style={{ width: '100%' }}
                        value={mentorPid}
                        onChange={(e) => setMentorPid(Number(e.target.value))}
                      >
                        {mentorCandidates.map((p) => (
                          <option key={p.pid} value={p.pid}>
                            {p.age >= 21 ? '[Vet] ' : ''}
                            {p.ign} ({p.role} • {p.age}y • {p.ratings.ovr} OVR • IQ{' '}
                            {p.ratings.awareness}/Ldr {p.ratings.leadership})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="mentee-select"
                        style={{
                          display: 'block',
                          fontSize: 11.5,
                          fontWeight: 700,
                          color: 'var(--text-muted)',
                          marginBottom: 4,
                        }}
                      >
                        SELECT MENTEE
                      </label>
                      <select
                        id="mentee-select"
                        className="select"
                        style={{ width: '100%' }}
                        value={menteePid}
                        onChange={(e) => setMenteePid(Number(e.target.value))}
                      >
                        {menteeCandidates.map((p) => (
                          <option key={p.pid} value={p.pid}>
                            {p.ign} ({p.role} • {p.age}y • {p.ratings.ovr}/{p.ratings.pot})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Guardrail warning if selected mentor is younger than mentee */}
                  {selectedMentor &&
                    selectedMentee &&
                    selectedMentor.pid !== selectedMentee.pid &&
                    selectedMentor.age < selectedMentee.age && (
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: 8,
                          padding: '8px 10px',
                          borderRadius: 'var(--radius)',
                          border: '1px solid var(--accent-amber)',
                          background: 'var(--row-warning)',
                          fontSize: 12,
                          lineHeight: 1.4,
                        }}
                      >
                        <AlertTriangle
                          size={15}
                          color="var(--accent-amber)"
                          style={{ flexShrink: 0, marginTop: 1 }}
                        />
                        <span>
                          <strong>Younger Mentor Warning:</strong> {selectedMentor.ign} (
                          {selectedMentor.age}y) is younger than {selectedMentee.ign} (
                          {selectedMentee.age}y). Mentorship impact is reduced — consider selecting
                          an experienced veteran or clicking <strong>Suggest Best Pair</strong>.
                        </span>
                      </div>
                    )}

                  {/* Live Compatibility Preview Box */}
                  {selectedMentor && selectedMentee && selectedMentor.pid === selectedMentee.pid ? (
                    <div
                      style={{
                        padding: 12,
                        borderRadius: 'var(--radius)',
                        border: '1px dashed var(--border-strong)',
                        background: 'var(--bg-surface-alt)',
                        fontSize: 12.5,
                        color: 'var(--text-muted)',
                      }}
                    >
                      Select two different players to preview mentorship compatibility and transferable Skill Badges.
                    </div>
                  ) : (
                    liveCompatibility &&
                    selectedMentor &&
                    selectedMentee && (
                      <div
                        style={{
                          padding: 12,
                          borderRadius: 'var(--radius)',
                          border: '1px solid var(--border-strong)',
                          background: 'var(--bg-surface-alt)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 9,
                        }}
                      >
                        <div
                          className="row-wrap"
                          style={{ justifyContent: 'space-between' }}
                        >
                          <div className="row-wrap" style={{ gap: 8 }}>
                            <span
                              className="badge"
                              style={{
                                ...getGradeStyle(liveCompatibility.grade),
                                fontSize: 14,
                                padding: '3px 9px',
                                fontWeight: 800,
                              }}
                            >
                              Grade {liveCompatibility.grade}
                            </span>
                            <div>
                              <div style={{ fontWeight: 800, fontSize: 13 }}>
                                {selectedMentor.ign} → {selectedMentee.ign}
                              </div>
                              <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                                Compatibility Score: <strong>{liveCompatibility.score}/100</strong>
                              </div>
                            </div>
                          </div>

                          <div className="row-wrap" style={{ gap: 6 }}>
                            <span
                              className="badge"
                              style={{
                                backgroundColor: 'rgba(37, 99, 235, 0.15)',
                                color: 'var(--accent-blue)',
                                border: '1px solid rgba(37, 99, 235, 0.35)',
                              }}
                            >
                              +{liveCompatibility.expectedMentalBoost} Mental
                            </span>
                            <span
                              className="badge"
                              style={{
                                backgroundColor: 'rgba(34, 160, 85, 0.16)',
                                color: 'var(--accent-green)',
                                border: '1px solid rgba(34, 160, 85, 0.4)',
                              }}
                            >
                              +{liveCompatibility.expectedOvrBonus} OVR
                            </span>
                          </div>
                        </div>

                        {/* Compatibility progress bar */}
                        <div className="rating-bar-track" style={{ height: 6 }}>
                          <div
                            className="rating-bar-fill"
                            style={{
                              width: `${liveCompatibility.score}%`,
                              background:
                                liveCompatibility.score >= 82
                                  ? 'var(--accent-amber)'
                                  : liveCompatibility.score >= 68
                                    ? 'var(--accent-green)'
                                    : liveCompatibility.score >= 52
                                      ? 'var(--accent-blue)'
                                      : 'var(--accent-red)',
                            }}
                          />
                        </div>

                        {/* Compatibility reasons */}
                        {liveCompatibility.reasons.length > 0 && (
                          <div className="row-wrap" style={{ gap: 5 }}>
                            {liveCompatibility.reasons.map((reason) => (
                              <span
                                key={reason}
                                className="badge"
                                style={{
                                  backgroundColor: 'var(--bg-surface)',
                                  border: '1px solid var(--border)',
                                  color: 'var(--text-main)',
                                  fontWeight: 600,
                                }}
                              >
                                {reason}
                              </span>
                            ))}
                          </div>
                        )}

                        {/* Transferable Skill Badges */}
                        <div>
                          <div
                            style={{
                              fontSize: 11,
                              fontWeight: 700,
                              color: 'var(--text-muted)',
                              textTransform: 'uppercase',
                              marginBottom: 4,
                            }}
                          >
                            Transferable Skill Badges
                          </div>
                          {liveCompatibility.transferableSkills.length > 0 ? (
                            <div className="row-wrap" style={{ gap: 6 }}>
                              {liveCompatibility.transferableSkills.map((sk) => (
                                <span
                                  key={sk}
                                  className="badge"
                                  title={SKILL_BADGE_INFO[sk].desc}
                                  style={{
                                    backgroundColor: 'rgba(245, 158, 11, 0.15)',
                                    color: 'var(--accent-amber)',
                                    border: '1px solid rgba(245, 158, 11, 0.4)',
                                    gap: 4,
                                  }}
                                >
                                  <Sparkles size={11} />
                                  <strong>{sk}</strong> · {SKILL_BADGE_INFO[sk].name}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                              Mentee already possesses all of this mentor&apos;s skill badges (still gains Mental &amp; OVR boosts).
                            </span>
                          )}
                        </div>
                      </div>
                    )
                  )}

                  <div className="row-wrap" style={{ gap: 8 }}>
                    <button
                      type="button"
                      className="btn btn-success"
                      disabled={
                        !canEdit ||
                        !selectedMentor ||
                        !selectedMentee ||
                        selectedMentor.pid === selectedMentee.pid ||
                        activePairExists
                      }
                      onClick={() => {
                        if (selectedMentor && selectedMentee) {
                          onSetMentorPair(
                            team.tid,
                            selectedMentor.pid,
                            selectedMentee.pid
                          );
                        }
                      }}
                    >
                      <UserPlus size={15} />
                      {activePairExists
                        ? 'Already Paired'
                        : 'Pair Mentor & Mentee'}
                    </button>

                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={!bestSuggestedPair}
                      title={
                        bestSuggestedPair
                          ? 'Auto-select the highest compatibility pair (Mentor age ≥ Mentee age + 2, Mentee age ≤ 24)'
                          : 'No valid pair available (requires Mentor age ≥ Mentee age + 2 and Mentee age ≤ 24)'
                      }
                      onClick={() => {
                        if (bestSuggestedPair) {
                          setMentorPid(bestSuggestedPair.mentorPid);
                          setMenteePid(bestSuggestedPair.menteePid);
                        }
                      }}
                    >
                      <Sparkles size={15} />
                      Suggest Best Pair
                    </button>
                  </div>
                </div>

                {/* Right: Active Mentor Pairs */}
                <div className="stack" style={{ gap: 8 }}>
                  <div
                    style={{
                      fontSize: 11.5,
                      fontWeight: 700,
                      color: 'var(--text-muted)',
                      textTransform: 'uppercase',
                    }}
                  >
                    Active Mentor Pairings
                  </div>

                  {team.mentorPairs.length === 0 ? (
                    <div
                      style={{
                        padding: 16,
                        borderRadius: 'var(--radius)',
                        border: '1px dashed var(--border-strong)',
                        background: 'var(--bg-surface-alt)',
                        color: 'var(--text-muted)',
                        fontSize: 12.5,
                      }}
                    >
                      No active mentorship pairs on {team.abbrev}. Pair a veteran with a young prospect on the left to accelerate mental growth and pass down signature Skill Badges!
                    </div>
                  ) : (
                    <div className="stack" style={{ gap: 8 }}>
                      {team.mentorPairs.map((pair) => {
                        const mentor = playerMap.get(pair.mentorPid);
                        const mentee = playerMap.get(pair.menteePid);
                        if (!mentor || !mentee) return null;
                        const compat = evaluateMentorCompatibility(mentor, mentee);
                        return (
                          <div
                            key={`${pair.mentorPid}-${pair.menteePid}`}
                            style={{
                              padding: '9px 11px',
                              borderRadius: 'var(--radius)',
                              border: '1px solid var(--border)',
                              background: 'var(--bg-surface-alt)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 10,
                            }}
                          >
                            <div style={{ minWidth: 0 }}>
                              <div className="row-wrap" style={{ gap: 6 }}>
                                <span
                                  className="badge"
                                  style={getGradeStyle(compat.grade)}
                                >
                                  {compat.grade} ({compat.score})
                                </span>
                                <button
                                  type="button"
                                  className="player-link"
                                  onClick={() => onSelectPlayer(mentor.pid)}
                                >
                                  {mentor.ign}
                                </button>
                                <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>→</span>
                                <button
                                  type="button"
                                  className="player-link"
                                  onClick={() => onSelectPlayer(mentee.pid)}
                                >
                                  {mentee.ign}
                                </button>
                              </div>
                              <div
                                className="row-wrap"
                                style={{
                                  gap: 5,
                                  marginTop: 4,
                                  fontSize: 11,
                                  color: 'var(--text-muted)',
                                }}
                              >
                                <span>
                                  +{compat.expectedMentalBoost} Mental · +{compat.expectedOvrBonus} OVR
                                </span>
                                {compat.transferableSkills.length > 0 && (
                                  <span>
                                    · Can teach:{' '}
                                    {compat.transferableSkills.map((sk) => (
                                      <span
                                        key={sk}
                                        className="skill-badge"
                                        style={{ marginLeft: 3 }}
                                        title={SKILL_BADGE_INFO[sk].name}
                                      >
                                        {sk}
                                      </span>
                                    ))}
                                  </span>
                                )}
                              </div>
                            </div>

                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={!canEdit}
                              title="Remove mentorship pairing"
                              onClick={() =>
                                onRemoveMentorPair(team.tid, pair.menteePid)
                              }
                            >
                              <Trash2 size={13} color="var(--accent-red)" />
                              Remove
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Roster Growth & 5-Year Trajectory Cards */}
          <div>
            <div
              className="page-header"
              style={{ marginBottom: 10 }}
            >
              <div>
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>
                  Roster Growth &amp; 5-Year Trajectory Cards ({roster.length})
                </h2>
                <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>
                  Tag up to 2 Focus Prospects for extra scrim reps and monitor live playing-time XP, aging cushions, and 5-year OVR projections.
                </p>
              </div>
              <span
                className="badge"
                style={{
                  backgroundColor:
                    focusCount > 0
                      ? 'rgba(245, 158, 11, 0.16)'
                      : 'var(--bg-surface-alt)',
                  color:
                    focusCount > 0
                      ? 'var(--accent-amber)'
                      : 'var(--text-muted)',
                  border:
                    focusCount > 0
                      ? '1px solid rgba(245, 158, 11, 0.45)'
                      : '1px solid var(--border)',
                  padding: '4px 9px',
                  fontSize: 12,
                }}
              >
                <Star size={12} style={{ marginRight: 5 }} />
                Focus Prospects: {focusCount}/2
              </span>
            </div>

            <div className="grid-2">
              {roster.map((p) => {
                const devStatus = getPlayerDevStatus(p, state.season, team);
                const profile = ARCHETYPE_PROFILES[p.archetype];
                const mentoredBy = menteeToMentor.get(p.pid);
                const mentees = mentorToMentees.get(p.pid) ?? [];
                const isFocus = devStatus.isFocus;

                return (
                  <div
                    key={p.pid}
                    className="card"
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                      borderColor: isFocus
                        ? 'rgba(245, 158, 11, 0.55)'
                        : undefined,
                    }}
                  >
                    {/* Top Row: Avatar, Identity, OVR/POT, Focus Button */}
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        justifyContent: 'space-between',
                        gap: 10,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                        <PlayerAvatar
                          avatar={p.avatar}
                          primaryColor={team.color}
                          secondaryColor={team.secondaryColor}
                          size={44}
                        />
                        <div style={{ minWidth: 0 }}>
                          <div className="row-wrap" style={{ gap: 6 }}>
                            <span
                              className="badge role-badge"
                              style={{ backgroundColor: ROLE_COLORS[p.role] }}
                            >
                              {p.role}
                            </span>
                            <button
                              type="button"
                              className="player-link"
                              style={{ fontSize: 14.5 }}
                              onClick={() => onSelectPlayer(p.pid)}
                            >
                              {p.ign}
                            </button>
                            <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>
                              Age {p.age}
                            </span>
                          </div>

                          <div className="row-wrap" style={{ gap: 6, marginTop: 4 }}>
                            <span
                              className={`ovr-pill ${p.ratings.ovr > 100 ? 'ovr-transcendent' : ''}`}
                              style={getOvrPillStyle(p.ratings.ovr)}
                              title="Current Overall"
                            >
                              OVR {p.ratings.ovr}
                            </span>
                            <span
                              className={`ovr-pill ${p.ratings.pot > 100 ? 'ovr-transcendent' : ''}`}
                              style={getOvrPillStyle(p.ratings.pot)}
                              title="Potential Ceiling"
                            >
                              POT {p.ratings.pot}
                            </span>
                            <span
                              className="badge"
                              style={{
                                backgroundColor: 'var(--bg-surface-alt)',
                                border: '1px solid var(--border)',
                                color: 'var(--text-muted)',
                              }}
                            >
                              {p.rosterSlot < 5 ? 'Starter' : 'Bench'}
                            </span>
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={!canEdit}
                        onClick={() => onToggleFocusProspect(team.tid, p.pid)}
                        title={
                          isFocus
                            ? 'Remove Focus Prospect tag'
                            : 'Assign extra scrim reps (max 2 per team)'
                        }
                        style={
                          isFocus
                            ? {
                                backgroundColor: 'rgba(245, 158, 11, 0.18)',
                                color: 'var(--accent-amber)',
                                borderColor: 'rgba(245, 158, 11, 0.55)',
                              }
                            : undefined
                        }
                      >
                        <Star
                          size={13}
                          fill={isFocus ? 'currentColor' : 'none'}
                        />
                        {isFocus
                          ? `Focus Prospect (${focusCount}/2)`
                          : `Focus (${focusCount}/2)`}
                      </button>
                    </div>

                    {/* Archetype & Peak Window + Live Dev Badges */}
                    <div className="row-wrap" style={{ gap: 5 }}>
                      <span
                        className="badge archetype-badge"
                        title={profile.tagline}
                      >
                        {ARCHETYPE_LABELS[p.archetype]}
                      </span>
                      <span
                        className="badge"
                        style={
                          devStatus.inPeakWindow
                            ? {
                                backgroundColor: 'rgba(34, 160, 85, 0.18)',
                                color: 'var(--accent-green)',
                                border: '1px solid rgba(34, 160, 85, 0.45)',
                              }
                            : {
                                backgroundColor: 'var(--bg-surface-alt)',
                                color: 'var(--text-muted)',
                                border: '1px solid var(--border)',
                              }
                        }
                      >
                        Peak Ages {profile.peakStart}–{profile.peakEnd}
                        {devStatus.inPeakWindow ? ' · In Peak' : ''}
                      </span>

                      <span
                        className="badge"
                        style={getPlayingTimeBadgeStyle(devStatus.playingTimeTier)}
                      >
                        {devStatus.playingTimeTier} ({devStatus.gp} GP)
                      </span>

                      <span
                        className="badge"
                        style={getCushionBadgeStyle(devStatus.cushionStatus)}
                      >
                        <Shield size={10} style={{ marginRight: 3 }} />
                        {devStatus.cushionStatus}
                      </span>

                      {mentoredBy && (
                        <span
                          className="badge"
                          style={{
                            backgroundColor: 'rgba(111, 66, 193, 0.15)',
                            color: 'var(--god-purple)',
                            border: '1px solid rgba(111, 66, 193, 0.38)',
                          }}
                        >
                          <GraduationCap size={11} style={{ marginRight: 3 }} />
                          Mentored by {mentoredBy.ign}
                        </span>
                      )}

                      {mentees.length > 0 && (
                        <span
                          className="badge"
                          style={{
                            backgroundColor: 'rgba(37, 99, 235, 0.14)',
                            color: 'var(--accent-blue)',
                            border: '1px solid rgba(37, 99, 235, 0.32)',
                          }}
                        >
                          <Users size={10} style={{ marginRight: 3 }} />
                          Mentoring {mentees.map((m) => m.ign).join(', ')}
                        </span>
                      )}
                    </div>

                    {/* 5-Year Trajectory SVG Curve */}
                    <TrajectoryChart
                      player={p}
                      hasMentor={Boolean(mentoredBy)}
                      isFocus={isFocus}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: OFFSEASON PROGRESSION LOG                                  */}
      {/* ================================================================= */}
      {activeTab === 'log' && (
        <div className="stack">
          {availableLogSeasons.length === 0 ? (
            <div className="card" style={{ textAlign: 'center', padding: '28px 16px' }}>
              <TrendingUp size={28} color="var(--text-muted)" style={{ marginBottom: 8 }} />
              <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 4 }}>
                No Offseason Progression Logged Yet
              </div>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
                Advance through your first offseason (after Playoffs &amp; Free Agency) to view detailed attribute deltas, POT breakthroughs, mentorship boosts, and archetype evolutions.
              </p>
            </div>
          ) : (
            <>
              {/* Season Selector + KPI Strip */}
              <div className="card">
                <div
                  className="row-wrap"
                  style={{ justifyContent: 'space-between', marginBottom: 12 }}
                >
                  <div className="row-wrap" style={{ gap: 8 }}>
                    <label
                      htmlFor="log-season-select"
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        color: 'var(--text-muted)',
                      }}
                    >
                      Offseason Entering Season:
                    </label>
                    <select
                      id="log-season-select"
                      className="select"
                      value={selectedLogSeason}
                      onChange={(e) => setSelectedLogSeason(Number(e.target.value))}
                    >
                      {availableLogSeasons.map((yr) => (
                        <option key={yr} value={yr}>
                          Season {yr} Offseason Report
                        </option>
                      ))}
                    </select>
                  </div>

                  <div style={{ position: 'relative', minWidth: 210 }}>
                    <Search
                      size={14}
                      style={{
                        position: 'absolute',
                        left: 9,
                        top: '50%',
                        transform: 'translateY(-50%)',
                        color: 'var(--text-muted)',
                        pointerEvents: 'none',
                      }}
                    />
                    <input
                      type="text"
                      className="input"
                      placeholder="Filter IGN, team, archetype..."
                      value={logSearch}
                      onChange={(e) => setLogSearch(e.target.value)}
                      style={{ paddingLeft: 28, width: '100%' }}
                    />
                  </div>
                </div>

                {/* Summary KPIs */}
                <div className="grid-4" style={{ marginBottom: 12 }}>
                  <div className="kpi-tile">
                    <div className="kpi-label">Players Logged</div>
                    <div className="kpi-val">{seasonEntries.length}</div>
                    <div className="kpi-sub">Showing {filteredSortedLog.length}</div>
                  </div>
                  <div className="kpi-tile">
                    <div className="kpi-label">Avg OVR Change</div>
                    <div
                      className="kpi-val"
                      style={{
                        color:
                          logStatsSummary.avgDelta >= 0
                            ? 'var(--accent-green)'
                            : 'var(--accent-red)',
                      }}
                    >
                      {formatSigned(logStatsSummary.avgDelta, 2)}
                    </div>
                    <div className="kpi-sub">League-wide delta</div>
                  </div>
                  <div className="kpi-tile">
                    <div className="kpi-label">POT Breakthroughs</div>
                    <div className="kpi-val" style={{ color: 'var(--accent-amber)' }}>
                      {logStatsSummary.breakthroughs}
                    </div>
                    <div className="kpi-sub">
                      {logStatsSummary.mentored} Mentor Boosted
                    </div>
                  </div>
                  <div className="kpi-tile">
                    <div className="kpi-label">Top Offseason Riser</div>
                    <div className="kpi-val" style={{ fontSize: 16 }}>
                      {logStatsSummary.topRiser ? (
                        <button
                          type="button"
                          className="player-link"
                          onClick={() =>
                            onSelectPlayer(logStatsSummary.topRiser!.pid)
                          }
                        >
                          {logStatsSummary.topRiser.ign} (
                          {formatSigned(
                            logStatsSummary.topRiser.newOvr -
                              logStatsSummary.topRiser.oldOvr
                          )}
                          )
                        </button>
                      ) : (
                        '—'
                      )}
                    </div>
                    <div className="kpi-sub">
                      {logStatsSummary.topRiser
                        ? `${logStatsSummary.topRiser.oldOvr} → ${logStatsSummary.topRiser.newOvr} OVR`
                        : 'No data'}
                    </div>
                  </div>
                </div>

                {/* Quick Filter Pills */}
                <div className="row-wrap" style={{ gap: 6 }}>
                  {(
                    [
                      { id: 'my_team', label: 'My Team', count: filterCounts.my_team },
                      { id: 'all', label: 'All League', count: filterCounts.all },
                      {
                        id: 'breakthroughs',
                        label: 'POT Breakthroughs',
                        count: filterCounts.breakthroughs,
                      },
                      {
                        id: 'mentored',
                        label: 'Mentor Boosted',
                        count: filterCounts.mentored,
                      },
                      {
                        id: 'late_bloomers',
                        label: 'Late Bloomers',
                        count: filterCounts.late_bloomers,
                      },
                      {
                        id: 'declines',
                        label: 'Biggest Declines',
                        count: filterCounts.declines,
                      },
                    ] as { id: LogFilter; label: string; count: number }[]
                  ).map((pill) => {
                    const active = logFilter === pill.id;
                    return (
                      <button
                        key={pill.id}
                        type="button"
                        className={`btn btn-sm ${active ? 'btn-primary' : ''}`}
                        onClick={() => handleFilterClick(pill.id)}
                      >
                        {pill.label}
                        <span
                          className="badge"
                          style={{
                            backgroundColor: active
                              ? 'rgba(255, 255, 255, 0.2)'
                              : 'var(--bg-surface-alt)',
                            color: active ? '#fff' : 'var(--text-muted)',
                          }}
                        >
                          {pill.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Progression Log Table */}
              <div className="table-wrap">
                <table className="z-table">
                  <thead>
                    <tr>
                      <th
                        className="sticky-col sortable"
                        onClick={() => handleSort('player')}
                      >
                        Player {renderSortIcon('player')}
                      </th>
                      <th
                        className="sortable"
                        onClick={() => handleSort('team')}
                      >
                        Team {renderSortIcon('team')}
                      </th>
                      <th
                        className="num sortable"
                        onClick={() => handleSort('age')}
                      >
                        Age {renderSortIcon('age')}
                      </th>
                      <th
                        className="sortable"
                        onClick={() => handleSort('archetype')}
                      >
                        Archetype {renderSortIcon('archetype')}
                      </th>
                      <th
                        className="num sortable"
                        onClick={() => handleSort('ovrDelta')}
                      >
                        Old → New OVR {renderSortIcon('ovrDelta')}
                      </th>
                      <th
                        className="num sortable"
                        onClick={() => handleSort('potDelta')}
                      >
                        Old → New POT {renderSortIcon('potDelta')}
                      </th>
                      <th>Top Attribute Deltas</th>
                      <th>New Skill / Evolution</th>
                      <th>Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredSortedLog.length === 0 ? (
                      <tr>
                        <td
                          colSpan={9}
                          style={{
                            textAlign: 'center',
                            padding: 20,
                            color: 'var(--text-muted)',
                          }}
                        >
                          No progression entries match the selected filter.
                        </td>
                      </tr>
                    ) : (
                      filteredSortedLog.map((entry) => {
                        const tm = teamMap.get(entry.tid);
                        const ovrDelta = entry.newOvr - entry.oldOvr;
                        const potDelta = entry.newPot - entry.oldPot;
                        const isUserRow = entry.tid === state.userTid;
                        const livePlayer = playerMap.get(entry.pid);

                        return (
                          <tr
                            key={`${entry.pid}-${entry.age}`}
                            className={isUserRow ? 'row-user' : undefined}
                          >
                            <td
                              className="sticky-col"
                              style={{
                                background: isUserRow
                                  ? 'var(--row-user)'
                                  : 'var(--bg-surface)',
                              }}
                            >
                              <div className="row-wrap" style={{ gap: 6, flexWrap: 'nowrap' }}>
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
                                  title={
                                    livePlayer
                                      ? `View ${entry.ign} profile`
                                      : entry.ign
                                  }
                                >
                                  {entry.ign}
                                </button>
                              </div>
                            </td>

                            <td>
                              {tm ? (
                                <span
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 5,
                                    fontWeight: 600,
                                  }}
                                >
                                  <span
                                    className="team-dot"
                                    style={{ backgroundColor: tm.color }}
                                  />
                                  {tm.abbrev}
                                </span>
                              ) : (
                                <span style={{ color: 'var(--text-muted)' }}>
                                  {entry.tid === -2 ? 'RET' : 'FA'}
                                </span>
                              )}
                            </td>

                            <td className="num">{entry.age}</td>

                            <td>
                              <span className="badge archetype-badge">
                                {ARCHETYPE_LABELS[entry.archetype]}
                              </span>
                            </td>

                            <td className="num">
                              <span style={{ color: 'var(--text-muted)' }}>
                                {entry.oldOvr}
                              </span>{' '}
                              →{' '}
                              <span
                                className={`ovr-pill ${entry.newOvr > 100 ? 'ovr-transcendent' : ''}`}
                                style={getOvrPillStyle(entry.newOvr)}
                              >
                                {entry.newOvr}
                              </span>{' '}
                              <span
                                className="badge"
                                style={{
                                  marginLeft: 3,
                                  backgroundColor:
                                    ovrDelta > 0
                                      ? 'rgba(34, 160, 85, 0.16)'
                                      : ovrDelta < 0
                                        ? 'rgba(220, 53, 69, 0.15)'
                                        : 'var(--bg-surface-alt)',
                                  color:
                                    ovrDelta > 0
                                      ? 'var(--accent-green)'
                                      : ovrDelta < 0
                                        ? 'var(--accent-red)'
                                        : 'var(--text-muted)',
                                }}
                              >
                                {ovrDelta > 0 ? (
                                  <TrendingUp size={10} style={{ marginRight: 2 }} />
                                ) : ovrDelta < 0 ? (
                                  <TrendingDown size={10} style={{ marginRight: 2 }} />
                                ) : null}
                                {formatSigned(ovrDelta)}
                              </span>
                            </td>

                            <td className="num">
                              <span style={{ color: 'var(--text-muted)' }}>
                                {entry.oldPot}
                              </span>{' '}
                              → <strong>{entry.newPot}</strong>
                              {potDelta !== 0 && (
                                <span
                                  className="badge"
                                  style={{
                                    marginLeft: 4,
                                    backgroundColor:
                                      potDelta > 0
                                        ? 'rgba(245, 158, 11, 0.18)'
                                        : 'rgba(220, 53, 69, 0.15)',
                                    color:
                                      potDelta > 0
                                        ? 'var(--accent-amber)'
                                        : 'var(--accent-red)',
                                  }}
                                >
                                  {formatSigned(potDelta)}
                                </span>
                              )}
                            </td>

                            <td>
                              <div className="row-wrap" style={{ gap: 4 }}>
                                {entry.topGains?.map((g) => (
                                  <span
                                    key={`g-${g.label}`}
                                    className="badge"
                                    style={{
                                      backgroundColor: 'rgba(34, 160, 85, 0.15)',
                                      color: 'var(--accent-green)',
                                      border: '1px solid rgba(34, 160, 85, 0.35)',
                                    }}
                                  >
                                    +{g.delta} {g.label}
                                  </span>
                                ))}
                                {entry.topDrops?.map((d) => (
                                  <span
                                    key={`d-${d.label}`}
                                    className="badge"
                                    style={{
                                      backgroundColor: 'rgba(220, 53, 69, 0.14)',
                                      color: 'var(--accent-red)',
                                      border: '1px solid rgba(220, 53, 69, 0.32)',
                                    }}
                                  >
                                    {d.delta} {d.label}
                                  </span>
                                ))}
                                {!entry.topGains?.length &&
                                  !entry.topDrops?.length && (
                                    <span style={{ color: 'var(--text-muted)' }}>—</span>
                                  )}
                              </div>
                            </td>

                            <td>
                              <div className="row-wrap" style={{ gap: 4 }}>
                                {entry.newSkill && (
                                  <span
                                    className="badge"
                                    title={SKILL_BADGE_INFO[entry.newSkill]?.desc}
                                    style={{
                                      backgroundColor: 'rgba(245, 158, 11, 0.18)',
                                      color: 'var(--accent-amber)',
                                      border: '1px solid rgba(245, 158, 11, 0.45)',
                                    }}
                                  >
                                    <Award size={11} style={{ marginRight: 3 }} />
                                    +{entry.newSkill} ({SKILL_BADGE_INFO[entry.newSkill]?.name})
                                  </span>
                                )}
                                {entry.evolvedArchetype && (
                                  <span
                                    className="badge"
                                    style={{
                                      backgroundColor: 'rgba(111, 66, 193, 0.16)',
                                      color: 'var(--god-purple)',
                                      border: '1px solid rgba(111, 66, 193, 0.4)',
                                    }}
                                  >
                                    <Sparkles size={11} style={{ marginRight: 3 }} />
                                    Evolved → {ARCHETYPE_LABELS[entry.evolvedArchetype]}
                                  </span>
                                )}
                                {!entry.newSkill && !entry.evolvedArchetype && (
                                  <span style={{ color: 'var(--text-muted)' }}>—</span>
                                )}
                              </div>
                            </td>

                            <td style={{ whiteSpace: 'normal', minWidth: 210 }}>
                              <div className="row-wrap" style={{ gap: 4 }}>
                                {entry.breakthrough && (
                                  <span
                                    className="badge"
                                    style={{
                                      backgroundColor: 'rgba(245, 158, 11, 0.18)',
                                      color: 'var(--accent-amber)',
                                      border: '1px solid rgba(245, 158, 11, 0.45)',
                                    }}
                                  >
                                    POT Breakthrough!
                                  </span>
                                )}
                                {entry.mentorBoost && (
                                  <span
                                    className="badge"
                                    style={{
                                      backgroundColor: 'rgba(111, 66, 193, 0.15)',
                                      color: 'var(--god-purple)',
                                      border: '1px solid rgba(111, 66, 193, 0.38)',
                                    }}
                                  >
                                    Mentored{entry.mentorIgn ? ` by ${entry.mentorIgn}` : ''}
                                  </span>
                                )}
                                {entry.performanceCushion && (
                                  <span
                                    className="badge"
                                    style={{
                                      backgroundColor: 'rgba(34, 160, 85, 0.15)',
                                      color: 'var(--accent-green)',
                                      border: '1px solid rgba(34, 160, 85, 0.35)',
                                    }}
                                  >
                                    Play cushioned aging
                                  </span>
                                )}
                                {entry.focusBoost && (
                                  <span
                                    className="badge"
                                    style={{
                                      backgroundColor: 'rgba(37, 99, 235, 0.14)',
                                      color: 'var(--accent-blue)',
                                      border: '1px solid rgba(37, 99, 235, 0.35)',
                                    }}
                                  >
                                    Focus Prospect
                                  </span>
                                )}
                                {entry.playingTimeGp !== undefined && (
                                  <span
                                    className="badge"
                                    style={{
                                      backgroundColor: 'var(--bg-surface-alt)',
                                      color: 'var(--text-muted)',
                                      border: '1px solid var(--border)',
                                    }}
                                  >
                                    {entry.playingTimeGp} GP
                                  </span>
                                )}
                                {(() => {
                                  const extraNote = entry.note
                                    .split(' · ')
                                    .filter(
                                      (part) =>
                                        part &&
                                        part !== 'POT Breakthrough!' &&
                                        part !== 'Focus Prospect' &&
                                        part !== 'Play cushioned aging' &&
                                        !part.startsWith('Mentored by ')
                                    )
                                    .join(' · ');
                                  return extraNote ? (
                                    <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                                      {extraNote}
                                    </span>
                                  ) : null;
                                })()}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
