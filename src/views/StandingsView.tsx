import { StoryTag } from '../components/StoryTag';
import { clubRivals } from '../engine/clubRivals';
import { summarizeImpact } from '../engine/impact';
import { LastSeasonBadge } from '../components/LastSeasonBadge';
import React, { useMemo, useState } from 'react';
import { ArchetypeBadge } from '../components/ArchetypeBadge';
import { ChevronDown, ChevronUp, GitCompare, Search } from 'lucide-react';
import { useShowMore } from '../components/ShowMore';
import { CompactTable, ColumnSet } from '../components/CompactTable';
import { FormDots } from '../components/FormDots';
import { PlayerChip } from '../components/PlayerChip';
import { seasonRow } from '../components/PlayerGlance';
import { useNarrow } from '../utils/useNarrow';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { TeamLogo } from '../components/TeamLogo';
import { AdvancedMetrics, computeAdvancedMetrics } from '../engine/analytics';
import { computeTeamStrategy } from '../engine/aiStrategy';
import { getStandings } from '../engine/league';
import { clubKey, isFollowing } from '../engine/following';
import { abroadDay, worldRanking } from '../engine/worldLeagues';
import { worldsBound } from '../engine/qualifier';
import { tableMarks } from '../engine/events/race';
import { getTeamLastNForm } from '../engine/trends';
import {
  ARCHETYPE_LABELS,
  LeagueState,
  Player,
  Role,
  ROLES,
  Team,
  TEAM_STRATEGY_LABELS,
} from '../types';
import {
  aggregateStats,
  formatKda,
  formatMoney,
  formatPct,
  formatSigned,
  getRatingColor,
} from '../utils/format';
import { potMid, potText } from '../engine/scouting';

export interface StandingsViewProps {
  state: LeagueState;
  onSelectTeam: (tid: number) => void;
  onSelectPlayer: (pid: number) => void;
  onComparePlayer: (pid: number) => void;
  onToggleWatch?: (pid: number) => void;
  onQuickScoutPlayer?: (pid: number) => void;
  forcedTab?: 'standings' | 'stats' | 'ratings';
  hideHeader?: boolean;
  onNavigate?: (view: string) => void;
}

type TabId = 'standings' | 'stats' | 'ratings';
type SortDir = 'asc' | 'desc';

type StandingsSortKey =
  | 'rank'
  | 'name'
  | 'wins'
  | 'losses'
  | 'winPct'
  | 'streak'
  | 'killMargin'
  | 'goldMargin'
  | 'teamOvr'
  | 'payroll'
  | 'strategy'
  | 'playoffStatus';

type StatsSortKey =
  | 'ign'
  | 'team'
  | 'role'
  | 'gp'
  | 'wins'
  | 'kills'
  | 'kda'
  | 'dpm'
  | 'damageShare'
  | 'csm'
  | 'goldDiff15'
  | 'csDiff15'
  | 'kp'
  | 'vision';

type AdvStatsSortKey =
  | 'ign'
  | 'team'
  | 'role'
  | 'gp'
  | 'impact'
  | 'winsAdded'
  | 'consistency'
  | 'laneRating'
  | 'teamfightRating'
  | 'dmgPerGold'
  | 'killShare'
  | 'soloKillRate'
  | 'firstBloodRate';

type RatingsSortKey =
  | 'ign'
  | 'team'
  | 'role'
  | 'age'
  | 'archetype'
  | 'ovr'
  | 'pot'
  | 'laning'
  | 'teamFighting'
  | 'awareness'
  | 'mechanics'
  | 'contract';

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

function getMechanicsRating(p: Player): number {
  const r = p.ratings;
  return Math.round((r.positioning + r.skillShots + r.lastHitting + r.summonerSpells) / 4);
}

function parseStreakScore(streak: string): number {
  if (!streak || streak === '-') return 0;
  const num = parseInt(streak.slice(1), 10) || 0;
  return streak.startsWith('W') ? num : -num;
}

function SortIcon({ active, dir }: { active: boolean; dir: SortDir }) {
  if (!active) return null;
  return dir === 'asc' ? (
    <ChevronUp size={12} style={{ display: 'inline', verticalAlign: 'middle', marginLeft: 2 }} />
  ) : (
    <ChevronDown size={12} style={{ display: 'inline', verticalAlign: 'middle', marginLeft: 2 }} />
  );
}

/**
 * Standings & League Leaders view with 3 sortable tabs:
 * Standings (with Top 6 Playoff cutoff), League Player Stats, and League Player Ratings.
 */
export const StandingsView: React.FC<StandingsViewProps> = ({
  state,
  onSelectTeam,
  onSelectPlayer,
  onComparePlayer,
  onToggleWatch,
  onQuickScoutPlayer,
  forcedTab,
  hideHeader,
  onNavigate,
}) => {
  const worldLive = abroadDay(state) > 0;
  const rivalTid = clubRivals(state, 1)[0]?.tid;
  const worldRankByTid = useMemo(() => {
    const map = new Map<number, number>();
    if (!worldLive) return map;
    for (const r of worldRanking(state)) {
      if (r.club.id.startsWith('reg-')) map.set(Number(r.club.id.slice(4)), r.rank);
    }
    return map;
  }, [state, worldLive]);
  const nextVsUser = useMemo(() => {
    const m = new Map<number, { day: number; userBlue: boolean }>();
    const upcoming = state.schedule
      .filter((g) => !g.played && !g.playoffs && (g.blueTid === state.userTid || g.redTid === state.userTid))
      .sort((a, b) => a.day - b.day);
    for (const g of upcoming) {
      const opp = g.blueTid === state.userTid ? g.redTid : g.blueTid;
      if (!m.has(opp)) m.set(opp, { day: g.day, userBlue: g.blueTid === state.userTid });
    }
    return m;
  }, [state.schedule, state.userTid]);
  const statsTarget = useMemo(() => {
    try {
      const raw = sessionStorage.getItem('lolsim.statsTarget');
      return raw ? (JSON.parse(raw) as { key: StatsSortKey }) : null;
    } catch {
      return null;
    }
  }, []);
  React.useEffect(() => {
    if (statsTarget) sessionStorage.removeItem('lolsim.statsTarget');
  }, [statsTarget]);
  const [internalTab, setActiveTab] = useState<TabId>(statsTarget ? 'stats' : 'standings');
  const activeTab: TabId = forcedTab ?? internalTab;
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<Role | 'ALL'>('ALL');
  const [statsScope, setStatsScope] = useState<'regular' | 'playoffs'>('regular');
  const [statsMode, setStatsMode] = useState<'standard' | 'advanced'>('standard');

  const [standingsSort, setStandingsSort] = useState<{ key: StandingsSortKey; dir: SortDir }>({
    key: 'rank',
    dir: 'asc',
  });
  const [statsSort, setStatsSort] = useState<{ key: StatsSortKey; dir: SortDir }>({
    key: statsTarget?.key ?? 'kda',
    dir: 'desc',
  });
  const [advStatsSort, setAdvStatsSort] = useState<{ key: AdvStatsSortKey; dir: SortDir }>({
    key: 'impact',
    dir: 'desc',
  });
  const [ratingsSort, setRatingsSort] = useState<{ key: RatingsSortKey; dir: SortDir }>({
    key: 'ovr',
    dir: 'desc',
  });

  const teamMap = useMemo(() => new Map<number, Team>(state.teams.map((t) => [t.tid, t])), [state.teams]);

  // Base ranked standings
  const rankedStandings = useMemo(() => {
    return getStandings(state).map((t, idx) => ({
      ...t,
      rank: idx + 1,
      strategy: t.strategy ?? computeTeamStrategy(state, t.tid),
      inPlayoffs: idx < 6,
      playoffLabel:
        idx < 2 ? `Bye (#${idx + 1})` : idx < 6 ? `Playoffs (#${idx + 1})` : 'Outside Top 6',
    }));
  }, [state]);

  const marks = useMemo(() => {
    return tableMarks(state, rankedStandings, worldsBound(state));
  }, [state, rankedStandings]);
  const regular = state.phase === 'REGULAR_SEASON' || state.phase === 'PRESEASON';

  const margins = useMemo(() => {
    const m = new Map<number, { gp: number; kills: number; gold: number }>();
    for (const g of state.games) {
      if (g.season !== state.season || g.playoffs) continue;
      const last = g.goldTimeline[g.goldTimeline.length - 1]?.diff ?? 0;
      for (const [box, opp, sign] of [
        [g.blue, g.red, 1],
        [g.red, g.blue, -1],
      ] as const) {
        const cur = m.get(box.tid) ?? { gp: 0, kills: 0, gold: 0 };
        cur.gp++;
        cur.kills += box.kills - opp.kills;
        cur.gold += last * sign;
        m.set(box.tid, cur);
      }
    }
    return m;
  }, [state.games, state.season]);
  const killMargin = (tid: number) => {
    const x = margins.get(tid);
    return x && x.gp > 0 ? x.kills / x.gp : 0;
  };
  const goldMargin = (tid: number) => {
    const x = margins.get(tid);
    return x && x.gp > 0 ? x.gold / x.gp : 0;
  };

  const sortedStandings = useMemo(() => {
    const list = [...rankedStandings];
    const { key, dir } = standingsSort;
    const mult = dir === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      switch (key) {
        case 'rank':
        case 'playoffStatus':
          return (a.rank - b.rank) * mult;
        case 'name':
          return a.name.localeCompare(b.name) * mult;
        case 'wins':
          return (a.wins - b.wins) * mult;
        case 'losses':
          return (a.losses - b.losses) * mult;
        case 'winPct':
          return (a.winPct - b.winPct) * mult;
        case 'streak':
          return (parseStreakScore(a.streak) - parseStreakScore(b.streak)) * mult;
        case 'killMargin':
          return (killMargin(a.tid) - killMargin(b.tid)) * mult;
        case 'goldMargin':
          return (goldMargin(a.tid) - goldMargin(b.tid)) * mult;
        case 'teamOvr':
          return (a.teamOvr - b.teamOvr) * mult;
        case 'payroll':
          return (a.payroll - b.payroll) * mult;
        case 'strategy':
          return (
            TEAM_STRATEGY_LABELS[a.strategy].short.localeCompare(
              TEAM_STRATEGY_LABELS[b.strategy].short
            ) * mult
          );
      }
    });
    return list;
  }, [rankedStandings, standingsSort]);

  const hasPlayoffStats = useMemo(
    () =>
      state.players.some((p) =>
        p.stats.some((s) => s.season === state.season && s.playoffs && s.gp > 0)
      ),
    [state.players, state.season]
  );

  // League Player Stats rows
  const playerStatRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const isPlayoffs = statsScope === 'playoffs' && hasPlayoffStats;

    const rows = state.players
      .map((p) => {
        const lines = p.stats.filter(
          (s) => s.season === state.season && s.playoffs === isPlayoffs
        );
        const agg = aggregateStats(lines);
        if (agg.gp === 0) return null;
        const team = p.tid >= 0 ? teamMap.get(p.tid) : undefined;
        const visionPerGame = agg.visionScore / agg.gp;
        const adv: AdvancedMetrics = computeAdvancedMetrics(p, lines, p.stats);
        const impact = summarizeImpact(lines);
        return {
          player: p,
          impact,
          team,
          teamAbbrev: team ? team.abbrev : p.tid === -1 ? 'FA' : p.tid === -3 ? 'ACA' : p.tid === -4 ? 'ABR' : 'RET',
          agg,
          visionPerGame,
          adv,
        };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null)
      .filter((r) => {
        if (roleFilter !== 'ALL' && r.player.role !== roleFilter) return false;
        if (!q) return true;
        const fullName = `${r.player.firstName} ${r.player.lastName}`.toLowerCase();
        return (
          r.player.ign.toLowerCase().includes(q) ||
          fullName.includes(q) ||
          r.teamAbbrev.toLowerCase().includes(q) ||
          (r.team?.name.toLowerCase().includes(q) ?? false)
        );
      });

    const { key, dir } = statsSort;
    const mult = dir === 'asc' ? 1 : -1;
    rows.sort((a, b) => {
      switch (key) {
        case 'ign':
          return a.player.ign.localeCompare(b.player.ign) * mult;
        case 'team':
          return a.teamAbbrev.localeCompare(b.teamAbbrev) * mult;
        case 'role':
          return (ROLES.indexOf(a.player.role) - ROLES.indexOf(b.player.role)) * mult;
        case 'gp':
          return (a.agg.gp - b.agg.gp) * mult;
        case 'wins':
          return (a.agg.wins - b.agg.wins) * mult;
        case 'kills':
          return (a.agg.kills / a.agg.gp - b.agg.kills / b.agg.gp) * mult;
        case 'kda':
          return (a.agg.kda - b.agg.kda) * mult;
        case 'dpm':
          return (a.agg.dpm - b.agg.dpm) * mult;
        case 'damageShare':
          return (a.agg.damageShare - b.agg.damageShare) * mult;
        case 'csm':
          return (a.agg.csm - b.agg.csm) * mult;
        case 'goldDiff15':
          return (a.agg.goldDiff15 / a.agg.gp - b.agg.goldDiff15 / b.agg.gp) * mult;
        case 'csDiff15':
          return (a.agg.csDiff15 / a.agg.gp - b.agg.csDiff15 / b.agg.gp) * mult;
        case 'kp':
          return (a.agg.kp - b.agg.kp) * mult;
        case 'vision':
          return (a.visionPerGame - b.visionPerGame) * mult;
      }
    });
    return rows;
  }, [state.players, state.season, statsScope, hasPlayoffStats, teamMap, searchQuery, roleFilter, statsSort]);

  // Advanced BBGM Player Stats rows (same filtered pool, sorted by advStatsSort)
  const advPlayerStatRows = useMemo(() => {
    const rows = [...playerStatRows];
    const { key, dir } = advStatsSort;
    const mult = dir === 'asc' ? 1 : -1;
    rows.sort((a, b) => {
      switch (key) {
        case 'ign':
          return a.player.ign.localeCompare(b.player.ign) * mult;
        case 'team':
          return a.teamAbbrev.localeCompare(b.teamAbbrev) * mult;
        case 'role':
          return (ROLES.indexOf(a.player.role) - ROLES.indexOf(b.player.role)) * mult;
        case 'gp':
          return (a.adv.gp - b.adv.gp) * mult;
        case 'impact':
          return ((a.impact?.impact ?? -999) - (b.impact?.impact ?? -999)) * mult;
        case 'winsAdded':
          return ((a.impact?.winsAdded ?? -999) - (b.impact?.winsAdded ?? -999)) * mult;
        case 'consistency':
          return ((a.impact?.consistency ?? -1) - (b.impact?.consistency ?? -1)) * mult;
        case 'laneRating':
          return (a.adv.laneRating - b.adv.laneRating) * mult;
        case 'teamfightRating':
          return (a.adv.teamfightRating - b.adv.teamfightRating) * mult;
        case 'dmgPerGold':
          return (a.adv.dmgPerGold - b.adv.dmgPerGold) * mult;
        case 'killShare':
          return (a.adv.killShare - b.adv.killShare) * mult;
        case 'soloKillRate':
          return (a.adv.soloKillRate - b.adv.soloKillRate) * mult;
        case 'firstBloodRate':
          return (a.adv.firstBloodRate - b.adv.firstBloodRate) * mult;
      }
    });
    return rows;
  }, [playerStatRows, advStatsSort]);

  // League Player Ratings rows (all active players, tid !== -2)
  const playerRatingRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const rows = state.players
      .filter((p) => p.tid !== -2)
      .map((p) => {
        const team = p.tid >= 0 ? teamMap.get(p.tid) : undefined;
        return {
          player: p,
          team,
          teamAbbrev: team ? team.abbrev : p.tid === -4 ? 'ABR' : p.tid === -3 ? 'ACA' : 'FA',
          mechanics: getMechanicsRating(p),
        };
      })
      .filter((r) => {
        if (roleFilter !== 'ALL' && r.player.role !== roleFilter) return false;
        if (!q) return true;
        const fullName = `${r.player.firstName} ${r.player.lastName}`.toLowerCase();
        return (
          r.player.ign.toLowerCase().includes(q) ||
          fullName.includes(q) ||
          r.teamAbbrev.toLowerCase().includes(q) ||
          (r.team?.name.toLowerCase().includes(q) ?? false)
        );
      });

    const { key, dir } = ratingsSort;
    const mult = dir === 'asc' ? 1 : -1;
    rows.sort((a, b) => {
      switch (key) {
        case 'ign':
          return a.player.ign.localeCompare(b.player.ign) * mult;
        case 'team':
          return a.teamAbbrev.localeCompare(b.teamAbbrev) * mult;
        case 'role':
          return (ROLES.indexOf(a.player.role) - ROLES.indexOf(b.player.role)) * mult;
        case 'age':
          return (a.player.age - b.player.age) * mult;
        case 'archetype':
          return (
            ARCHETYPE_LABELS[a.player.archetype].localeCompare(
              ARCHETYPE_LABELS[b.player.archetype]
            ) * mult
          );
        case 'ovr':
          return (a.player.ratings.ovr - b.player.ratings.ovr) * mult;
        case 'pot':
          return (potMid(state, a.player) - potMid(state, b.player)) * mult;
        case 'laning':
          return (a.player.ratings.laning - b.player.ratings.laning) * mult;
        case 'teamFighting':
          return (a.player.ratings.teamFighting - b.player.ratings.teamFighting) * mult;
        case 'awareness':
          return (a.player.ratings.awareness - b.player.ratings.awareness) * mult;
        case 'mechanics':
          return (a.mechanics - b.mechanics) * mult;
        case 'contract':
          return (
            ((a.player.tid >= 0 ? a.player.contract.amount : 0) -
              (b.player.tid >= 0 ? b.player.contract.amount : 0)) *
            mult
          );
      }
    });
    return rows;
  }, [state.players, teamMap, searchQuery, roleFilter, ratingsSort]);

  const mine = ({ player }: { player: Player }) => player.tid === state.userTid;
  const narrow = useNarrow();

  type StandingRow = (typeof rankedStandings)[number];
  type StatRow = (typeof playerStatRows)[number];
  type AdvRow = (typeof advPlayerStatRows)[number];
  type RatingRow = (typeof playerRatingRows)[number];
  const playerLead = (row: { player: Player; teamAbbrev: string; agg?: { gp: number }; adv?: { gp: number } }) => {
    const { player, teamAbbrev } = row;
    const gp = (row.adv ?? row.agg)?.gp ?? seasonRow(player, state.season).gp;
    return (
    <>
      <PlayerChip player={player} size={36} />
      <span className="ctable-name" data-press-pid={player.pid}>
        <strong>{player.ign}</strong>
        <span className="preview-sub">
          {teamAbbrev} · {gp} GP
          <StoryTag pid={player.pid} />
        </span>
      </span>
    </>
    );
  };
  const fixed = (v: number | undefined, digits = 1) => (v === undefined ? '—' : v.toFixed(digits));
  const standingsSets: ColumnSet<StandingRow>[] = [
    {
      name: 'Form',
      columns: [
        { key: 'record', label: 'W-L', value: (t) => t.winPct, show: (t) => `${t.wins}-${t.losses}` },
        { key: 'last5', label: 'Last 5', value: (t) => getTeamLastNForm(state, t.tid, 5).wins, show: (t) => <FormDots results={getTeamLastNForm(state, t.tid, 5).results} /> },
        { key: 'streak', label: 'Run', value: (t) => parseStreakScore(t.streak), show: (t) => t.streak },
      ],
    },
    {
      name: 'Margins',
      columns: [
        { key: 'gold', label: 'Gold±', value: (t) => goldMargin(t.tid), show: (t) => `${goldMargin(t.tid) > 0 ? '+' : ''}${(goldMargin(t.tid) / 1000).toFixed(1)}k`, shade: 'high', help: 'Average gold margin at the end of a match' },
        { key: 'kills', label: 'Kill±', value: (t) => killMargin(t.tid), show: (t) => `${killMargin(t.tid) > 0 ? '+' : ''}${killMargin(t.tid).toFixed(1)}`, shade: 'high', help: 'Average kill margin a match' },
        { key: 'ovr', label: 'OVR', value: (t) => t.teamOvr, show: (t) => t.teamOvr, shade: 'high', help: 'Strength of the starting five' },
      ],
    },
    {
      name: 'Money',
      columns: [
        { key: 'payroll', label: 'Payroll', value: (t) => t.payroll, show: (t) => formatMoney(t.payroll) },
        { key: 'plan', label: 'Plan', value: (t) => t.rank, show: (t) => TEAM_STRATEGY_LABELS[t.strategy].short },
      ],
    },
  ];
  const statSets: ColumnSet<StatRow>[] = [
    {
      name: 'Combat',
      columns: [
        { key: 'kda', label: 'KDA', value: (r) => r.agg.kda, show: (r) => r.agg.kda.toFixed(1), shade: 'high', help: 'Kills and assists for each death' },
        { key: 'dpm', label: 'DPM', value: (r) => r.agg.dpm, show: (r) => Math.round(r.agg.dpm), shade: 'high', help: 'Damage a minute' },
        { key: 'dmg', label: 'Dmg%', value: (r) => r.agg.damageShare, show: (r) => `${Math.round(r.agg.damageShare * 100)}%`, shade: 'high', help: 'Share of the team’s damage' },
        { key: 'kp', label: 'KP%', value: (r) => r.agg.kp, show: (r) => `${Math.round(r.agg.kp * 100)}%`, shade: 'high', help: 'Share of the team’s kills taken part in' },
      ],
    },
    {
      name: 'Lane',
      columns: [
        { key: 'gd', label: 'GD@15', value: (r) => r.agg.goldDiff15 / r.agg.gp, show: (r) => formatSigned(Math.round(r.agg.goldDiff15 / r.agg.gp)), shade: 'high', help: 'Gold lead over the lane opponent at 15 minutes' },
        { key: 'csd', label: 'CSD@15', value: (r) => r.agg.csDiff15 / r.agg.gp, show: (r) => formatSigned(r.agg.csDiff15 / r.agg.gp, 1), shade: 'high', help: 'Minion lead at 15 minutes' },
        { key: 'csm', label: 'CS/m', value: (r) => r.agg.csm, show: (r) => r.agg.csm.toFixed(1), shade: 'high', help: 'Minions a minute' },
      ],
    },
    {
      name: 'More',
      columns: [
        { key: 'vision', label: 'Vision', value: (r) => r.visionPerGame, show: (r) => r.visionPerGame.toFixed(0), shade: 'high', help: 'Vision score a match' },
        { key: 'gp', label: 'GP', value: (r) => r.agg.gp, show: (r) => r.agg.gp, help: 'Games played' },
        { key: 'wins', label: 'W-L', value: (r) => r.agg.wins - r.agg.losses, show: (r) => `${r.agg.wins}-${r.agg.losses}` },
        { key: 'kills', label: 'K/D/A', value: (r) => r.agg.kills / r.agg.gp, show: (r) => `${Math.round(r.agg.kills / r.agg.gp)}/${Math.round(r.agg.deaths / r.agg.gp)}/${Math.round(r.agg.assists / r.agg.gp)}` },
      ],
    },
  ];
  const advancedSets: ColumnSet<AdvRow>[] = [
    {
      name: 'Impact',
      columns: [
        { key: 'impact', label: 'Impact', value: (r) => r.impact?.impact ?? 0, show: (r) => fixed(r.impact?.impact, 0), shade: 'high', help: '100 is average for the role, whatever the team did' },
        { key: 'winsAdded', label: 'Wins+', value: (r) => r.impact?.winsAdded ?? 0, show: (r) => fixed(r.impact?.winsAdded), shade: 'high', help: 'Matches won over what a cheap replacement would have won' },
        { key: 'consistency', label: 'Solid', value: (r) => r.impact?.consistency ?? 0, show: (r) => (r.impact ? `${Math.round(r.impact.consistency * 100)}%` : '—'), shade: 'high', help: 'Share of matches at 90 Impact or better' },
      ],
    },
    {
      name: 'Ratings',
      columns: [
        { key: 'lane', label: 'Lane', value: (r) => r.adv.laneRating, show: (r) => r.adv.laneRating.toFixed(0), shade: 'high' },
        { key: 'fight', label: 'Fight', value: (r) => r.adv.teamfightRating, show: (r) => r.adv.teamfightRating.toFixed(0), shade: 'high' },
        { key: 'dpg', label: 'DPG', value: (r) => r.adv.dmgPerGold, show: (r) => r.adv.dmgPerGold.toFixed(2), shade: 'high', help: 'Damage for each gold earned' },
      ],
    },
    {
      name: 'Kills',
      columns: [
        { key: 'share', label: 'Share', value: (r) => r.adv.killShare, show: (r) => `${Math.round(r.adv.killShare * 100)}%`, shade: 'high', help: 'Share of the team’s kills' },
        { key: 'solo', label: 'Solo', value: (r) => r.adv.soloKillRate, show: (r) => r.adv.soloKillRate.toFixed(2), shade: 'high', help: 'Solo kills a match' },
        { key: 'fb', label: '1st', value: (r) => r.adv.firstBloodRate, show: (r) => `${Math.round(r.adv.firstBloodRate * 100)}%`, shade: 'high', help: 'Share of matches with a part in first blood' },
      ],
    },
  ];
  const ratingSets: ColumnSet<RatingRow>[] = [
    {
      name: 'Overall',
      columns: [
        { key: 'ovr', label: 'OVR', value: (r) => r.player.ratings.ovr, show: (r) => r.player.ratings.ovr, shade: 'high' },
        { key: 'pot', label: 'POT', value: (r) => potMid(state, r.player), show: (r) => potText(state, r.player), shade: 'high' },
        { key: 'age', label: 'Age', value: (r) => r.player.age, show: (r) => r.player.age, shade: 'low' },
        { key: 'pay', label: 'Pay', value: (r) => (r.player.tid >= 0 ? r.player.contract.amount : 0), show: (r) => (r.player.tid >= 0 ? formatMoney(r.player.contract.amount) : '—') },
      ],
    },
    {
      name: 'Skills',
      columns: [
        { key: 'laning', label: 'Lane', value: (r) => r.player.ratings.laning, show: (r) => r.player.ratings.laning, shade: 'high' },
        { key: 'tf', label: 'Fight', value: (r) => r.player.ratings.teamFighting, show: (r) => r.player.ratings.teamFighting, shade: 'high' },
        { key: 'aw', label: 'Aware', value: (r) => r.player.ratings.awareness, show: (r) => r.player.ratings.awareness, shade: 'high' },
        { key: 'mech', label: 'Mech', value: (r) => r.mechanics, show: (r) => r.mechanics, shade: 'high' },
      ],
    },
  ];
  const stats = useShowMore(playerStatRows, 25, mine);
  const advanced = useShowMore(advPlayerStatRows, 25, mine);
  const ratings = useShowMore(playerRatingRows, 25, mine);

  const toggleStandingsSort = (key: StandingsSortKey) => {
    setStandingsSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
        : {
            key,
            dir:
              key === 'rank' || key === 'name' || key === 'losses' || key === 'strategy'
                ? 'asc'
                : 'desc',
          }
    );
  };

  const toggleStatsSort = (key: StatsSortKey) => {
    setStatsSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: key === 'ign' || key === 'team' || key === 'role' ? 'asc' : 'desc' }
    );
  };

  const toggleAdvStatsSort = (key: AdvStatsSortKey) => {
    setAdvStatsSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: key === 'ign' || key === 'team' || key === 'role' ? 'asc' : 'desc' }
    );
  };

  const renderWatchBtn = (p: Player) => {
    if (!onToggleWatch) return null;
    const watched = Boolean(p.watch);
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleWatch(p.pid);
        }}
        title={watched ? 'Remove from Watch List' : 'Flag / Add to Watch List'}
        aria-label={watched ? `Unwatch ${p.ign}` : `Watch ${p.ign}`}
        style={{
          background: 'none',
          border: 'none',
          padding: '0 2px',
          cursor: 'pointer',
          fontSize: 14,
          lineHeight: 1,
          color: watched ? '#f59e0b' : 'var(--text-muted)',
          opacity: watched ? 1 : 0.45,
        }}
      >
        ★
      </button>
    );
  };

  const renderQuickScoutBtn = (p: Player) => {
    if (!onQuickScoutPlayer) return null;
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onQuickScoutPlayer(p.pid);
        }}
        title={`Quick Scout ${p.ign}`}
        aria-label={`Quick Scout ${p.ign}`}
        style={{
          background: 'none',
          border: 'none',
          padding: '0 2px',
          cursor: 'pointer',
          fontSize: 13,
          lineHeight: 1,
          color: 'var(--accent-blue)',
          fontWeight: 700,
        }}
      >
        ⓘ
      </button>
    );
  };

  const toggleRatingsSort = (key: RatingsSortKey) => {
    setRatingsSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
        : {
            key,
            dir:
              key === 'ign' || key === 'team' || key === 'role' || key === 'age' || key === 'archetype'
                ? 'asc'
                : 'desc',
          }
    );
  };

  return (
    <div className="stack">
      {!hideHeader && (
      <div className="page-header">
        <div>
          <h1 className="page-title">Standings &amp; League Leaders</h1>
          <p className="page-subtitle">
            Season {state.season} • Top 6 teams qualify for Best-of-5 Playoffs (Top 2 earn Round 1
            Byes)
          </p>
        </div>
      </div>
      )}

      {/* Tabs */}
      {!forcedTab && <div className="tabs">
        <button
          type="button"
          className={`tab-btn${activeTab === 'standings' ? ' active' : ''}`}
          onClick={() => setActiveTab('standings')}
        >
          Standings
        </button>
        <button
          type="button"
          className={`tab-btn${activeTab === 'stats' ? ' active' : ''}`}
          onClick={() => setActiveTab('stats')}
        >
          League Player Stats
        </button>
        <button
          type="button"
          className={`tab-btn${activeTab === 'ratings' ? ' active' : ''}`}
          onClick={() => setActiveTab('ratings')}
        >
          League Player Ratings
        </button>
      </div>}

      {/* TAB 1: STANDINGS */}
      {activeTab === 'standings' && narrow && (
        <CompactTable
          rows={rankedStandings}
          sets={standingsSets}
          id={(t) => t.tid}
          leadLabel="Team"
          name={(t) => t.abbrev}
          mine={(t) => t.tid === state.userTid}
          cutAfter={6}
          count={40}
          onOpen={(t) => onSelectTeam(t.tid)}
          lead={(t) => (
            <>
              <span className="ctable-rank">{t.rank}</span>
              <TeamLogo abbrev={t.abbrev} color={t.color} secondaryColor={t.secondaryColor} icon={t.icon} size={20} />
              <span className="ctable-name">
                <strong>{t.abbrev}</strong>
                <StoryTag tid={t.tid} />
              </span>
            </>
          )}
        />
      )}
      {activeTab === 'standings' && !narrow && (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
            <table className="z-table">
              <thead>
                <tr>
                  <th className="sortable num" onClick={() => toggleStandingsSort('rank')}>
                    Rank <SortIcon active={standingsSort.key === 'rank'} dir={standingsSort.dir} />
                  </th>
                  <th className="sortable sticky-col" onClick={() => toggleStandingsSort('name')}>
                    Team <SortIcon active={standingsSort.key === 'name'} dir={standingsSort.dir} />
                  </th>
                  <th className="sortable num" onClick={() => toggleStandingsSort('wins')}>
                    W <SortIcon active={standingsSort.key === 'wins'} dir={standingsSort.dir} />
                  </th>
                  <th className="sortable num" onClick={() => toggleStandingsSort('losses')}>
                    L <SortIcon active={standingsSort.key === 'losses'} dir={standingsSort.dir} />
                  </th>
                  <th className="sortable num" onClick={() => toggleStandingsSort('winPct')}>
                    Win%{' '}
                    <SortIcon active={standingsSort.key === 'winPct'} dir={standingsSort.dir} />
                  </th>
                  <th className="sortable" onClick={() => toggleStandingsSort('streak')}>
                    Streak{' '}
                    <SortIcon active={standingsSort.key === 'streak'} dir={standingsSort.dir} />
                  </th>
                  <th title="Last 5 games record and chronological form this season">Last 5</th>
                  <th className="sortable num" title="Average kill margin per game (like MOV)" onClick={() => toggleStandingsSort('killMargin')}>
                    K±/G{' '}
                    <SortIcon active={standingsSort.key === 'killMargin'} dir={standingsSort.dir} />
                  </th>
                  <th className="sortable num" title="Average final gold margin per game" onClick={() => toggleStandingsSort('goldMargin')}>
                    Gold±/G{' '}
                    <SortIcon active={standingsSort.key === 'goldMargin'} dir={standingsSort.dir} />
                  </th>
                  <th className="sortable num" onClick={() => toggleStandingsSort('teamOvr')}>                    Team OVR{' '}
                    <SortIcon active={standingsSort.key === 'teamOvr'} dir={standingsSort.dir} />
                  </th>
                  <th className="sortable num" onClick={() => toggleStandingsSort('payroll')}>
                    Payroll{' '}
                    <SortIcon active={standingsSort.key === 'payroll'} dir={standingsSort.dir} />
                  </th>
                  <th className="sortable" onClick={() => toggleStandingsSort('strategy')}>
                    Strategy{' '}
                    <SortIcon active={standingsSort.key === 'strategy'} dir={standingsSort.dir} />
                  </th>
                  <th
                    className="sortable"
                    onClick={() => toggleStandingsSort('playoffStatus')}
                  >
                    Playoff Status{' '}
                    <SortIcon
                      active={standingsSort.key === 'playoffStatus'}
                      dir={standingsSort.dir}
                    />
                  </th>
                </tr>
              </thead>
              <tbody>
                {sortedStandings.map((t, rowIdx) => {
                  const isUser = t.tid === state.userTid;
                  const showCutoffBorder =
                    standingsSort.key === 'rank' &&
                    standingsSort.dir === 'asc' &&
                    rowIdx === 5;
                  const overCap =
                    state.settings.capType !== 'none' && t.payroll > state.settings.salaryCap;
                  const l5 = getTeamLastNForm(state, t.tid, 5);
                  const mark = marks.get(t.tid)!;
                  const stripe = mark.worlds ? 'var(--accent-amber)' : mark.playoffs ? 'var(--accent-green)' : mark.qualifier ? 'var(--accent-blue)' : 'transparent';

                  return (
                    <tr
                      key={t.tid}
                      className={isUser ? 'row-user' : undefined}
                      style={
                        showCutoffBorder
                          ? { borderBottom: '2px dashed var(--accent-amber)' }
                          : undefined
                      }
                    >
                      <td className="num" style={{ fontWeight: 700, boxShadow: `inset 4px 0 0 ${stripe}` }}>
                        {t.rank}
                      </td>
                      <td className="sticky-col">
                        <div className="row-wrap" style={{ gap: 7, flexWrap: 'nowrap' }}>
                          <TeamLogo
                            abbrev={t.abbrev}
                            color={t.color}
                            secondaryColor={t.secondaryColor}
                            icon={t.icon}
                            size={20}
                          />
                          <button
                            type="button"
                            className="player-link"
                            onClick={() => onSelectTeam(t.tid)}
                          >
                            {isFollowing(state, clubKey(t.tid)) && <span className="world-star" title="Followed club">★ </span>}
                            {t.name}
                          </button><LastSeasonBadge state={state} tid={t.tid} />
                          <StoryTag tid={t.tid} />
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 2, flexWrap: 'wrap' }}>
                          <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                            {t.abbrev}
                          </span>
                          {rivalTid === t.tid && <span className="player-mark red">RIVAL</span>}
                          {worldRankByTid.has(t.tid) &&
                            (onNavigate ? (
                              <button
                                type="button"
                                className="world-rank-pill"
                                title="Open live World Ranking"
                                onClick={() => onNavigate('world/ranking')}
                              >
                                W#{worldRankByTid.get(t.tid)}
                              </button>
                            ) : (
                              <span className="world-rank-pill" title="Live World Ranking">
                                W#{worldRankByTid.get(t.tid)}
                              </span>
                            ))}
                          {isUser && (
                            <span
                              className="badge"
                              style={{
                                backgroundColor: 'var(--accent-blue)',
                                color: '#fff',
                                fontSize: 9.5,
                              }}
                            >
                              YOU
                            </span>
                          )}
                        </div>
                        {!isUser && (
                          <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 2 }}>
                            {nextVsUser.get(t.tid)
                              ? `Next vs you: Day ${nextVsUser.get(t.tid)!.day} (${nextVsUser.get(t.tid)!.userBlue ? 'you blue' : 'you red'})`
                              : state.phase === 'REGULAR_SEASON' ? 'Already played all vs you' : ''}
                          </div>
                        )}
                      </td>
                      <td className="num" style={{ fontWeight: 700 }}>
                        {t.wins}
                      </td>
                      <td className="num">{t.losses}</td>
                      <td className="num">{formatPct(t.winPct)}</td>
                      <td>
                        <span
                          style={{
                            fontWeight: 700,
                            color: t.streak.startsWith('W')
                              ? 'var(--accent-green)'
                              : t.streak.startsWith('L')
                                ? 'var(--accent-red)'
                                : 'var(--text-muted)',
                          }}
                        >
                          {t.streak}
                        </span>
                      </td>
                      <td>
                        {l5.results.length === 0 ? (
                          <span style={{ color: 'var(--text-muted)' }}>—</span>
                        ) : (
                          <div className="cell-inline" style={{ gap: 4 }}>
                            <span style={{ fontWeight: 700, fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
                              {l5.wins}-{l5.losses}
                            </span>
                            <span style={{ display: 'inline-flex', gap: 2 }}>
                              {l5.results.map((r, idx) => (
                                <span
                                  key={idx}
                                  style={{
                                    display: 'inline-block',
                                    width: 14,
                                    height: 14,
                                    lineHeight: '14px',
                                    textAlign: 'center',
                                    borderRadius: 3,
                                    fontSize: 9.5,
                                    fontWeight: 800,
                                    backgroundColor:
                                      r === 'W'
                                        ? 'rgba(34, 160, 85, 0.18)'
                                        : 'rgba(220, 53, 69, 0.16)',
                                    color:
                                      r === 'W' ? 'var(--accent-green)' : 'var(--accent-red)',
                                  }}
                                >
                                  {r}
                                </span>
                              ))}
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="num" style={{ fontWeight: 600, color: killMargin(t.tid) > 0.05 ? 'var(--accent-green)' : killMargin(t.tid) < -0.05 ? 'var(--accent-red)' : 'var(--text-muted)' }}>
                        {margins.has(t.tid) ? `${killMargin(t.tid) > 0 ? '+' : ''}${killMargin(t.tid).toFixed(1)}` : '—'}
                      </td>
                      <td className="num" style={{ fontWeight: 600, color: goldMargin(t.tid) > 50 ? 'var(--accent-green)' : goldMargin(t.tid) < -50 ? 'var(--accent-red)' : 'var(--text-muted)' }}>
                        {margins.has(t.tid) ? `${goldMargin(t.tid) > 0 ? '+' : ''}${(goldMargin(t.tid) / 1000).toFixed(1)}k` : '—'}
                      </td>
                      <td className="num">
                        <span
                          className={`ovr-pill${t.teamOvr > 100 ? ' ovr-transcendent' : ''}`}
                          style={getOvrPillStyle(t.teamOvr)}
                        >
                          {t.teamOvr}
                        </span>
                      </td>
                      <td
                        className="num"
                        style={{
                          fontVariantNumeric: 'tabular-nums',
                          color: overCap ? 'var(--accent-red)' : undefined,
                          fontWeight: overCap ? 700 : 500,
                        }}
                      >
                        {formatMoney(t.payroll)}
                      </td>
                      <td>
                        <span
                          className="badge"
                          title={`${TEAM_STRATEGY_LABELS[t.strategy].label}: ${TEAM_STRATEGY_LABELS[t.strategy].desc}`}
                          style={{
                            backgroundColor: TEAM_STRATEGY_LABELS[t.strategy].color,
                            color: '#fff',
                            fontSize: 10.5,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {TEAM_STRATEGY_LABELS[t.strategy].short}
                        </span>
                      </td>
                      <td>
                        <span
                          className="badge"
                          style={{
                            backgroundColor: t.rank <= 2
                              ? 'rgba(245, 158, 11, 0.18)'
                              : t.rank <= 6
                                ? 'rgba(34, 160, 85, 0.16)'
                                : 'var(--bg-surface-alt)',
                            color: t.rank <= 2
                              ? 'var(--accent-amber)'
                              : t.rank <= 6
                                ? 'var(--accent-green)'
                                : 'var(--text-muted)',
                          }}
                        >
                          {t.playoffLabel}
                        </span>
                        {mark.clinched && (
                          <span className="badge" style={{ marginLeft: 4, backgroundColor: 'var(--accent-green)', color: '#fff' }}>
                            ✓ Clinched
                          </span>
                        )}
                        {mark.out && regular && (
                          <span className="badge" style={{ marginLeft: 4, color: 'var(--accent-red)', border: '1px solid var(--accent-red)' }}>
                            Eliminated
                          </span>
                        )}
                        {mark.worlds && (
                          <span className="badge" style={{ marginLeft: 4, color: 'var(--accent-amber)', border: '1px solid var(--accent-amber)' }}>
                            Worlds
                          </span>
                        )}
                        {mark.qualifier && !mark.worlds && (
                          <span className="badge" style={{ marginLeft: 4, color: 'var(--accent-blue)', border: '1px solid var(--accent-blue)' }}>
                            Worlds qualifier
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div
            style={{
              padding: '8px 14px',
              borderTop: '1px solid var(--border)',
              fontSize: 12,
              color: 'var(--text-muted)',
              display: 'flex',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 8,
            }}
          >
            <span>Top 6 Cutoff: Seeds #1–#2 earn Semifinals Bye; #3–#6 play Quarterfinals.</span>
            <span>
              {!regular && (
                <>
                  <span style={{ color: 'var(--accent-amber)' }}>▌</span>Going to Worlds{' '}
                </>
              )}
              <span style={{ color: 'var(--accent-green)' }}>▌</span>
              {regular ? 'Playoffs if it ended today' : 'Made the playoffs'}{' '}
              <span style={{ color: 'var(--accent-blue)' }}>▌</span>
              Worlds qualifier only
            </span>
            <span>
              Salary Cap:{' '}
              {state.settings.capType === 'none'
                ? 'Unlimited'
                : `${formatMoney(state.settings.salaryCap)} (${state.settings.capType})`}
            </span>
          </div>
        </div>
      )}

      {/* SEARCH & ROLE FILTER FOR PLAYER TABS */}
      {(activeTab === 'stats' || activeTab === 'ratings') && (
        <div className="card" style={{ padding: '10px 14px' }}>
          <div className="row-wrap" style={{ justifyContent: 'space-between', gap: 10 }}>
            <div className="row-wrap" style={{ gap: 8, flex: '1 1 280px' }}>
              <div style={{ position: 'relative', flex: '1 1 200px', maxWidth: 320 }}>
                <Search
                  size={14}
                  style={{
                    position: 'absolute',
                    left: 10,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--text-muted)',
                    pointerEvents: 'none',
                  }}
                />
                <input
                  type="text"
                  className="input"
                  placeholder="Search IGN, name, or team..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  style={{ width: '100%', paddingLeft: 30 }}
                />
              </div>

              <div className="row-wrap" style={{ gap: 4 }}>
                <button
                  type="button"
                  className={`btn btn-sm${roleFilter === 'ALL' ? ' btn-primary' : ''}`}
                  onClick={() => setRoleFilter('ALL')}
                >
                  All
                </button>
                {ROLES.map((r) => (
                  <button
                    key={r}
                    type="button"
                    className={`btn btn-sm${roleFilter === r ? ' btn-primary' : ''}`}
                    onClick={() => setRoleFilter(r)}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            {activeTab === 'stats' && (
              <div className="row-wrap" style={{ gap: 8 }}>
                <div className="row-wrap" style={{ gap: 4 }}>
                  <button
                    type="button"
                    className={`btn btn-sm${statsMode === 'standard' ? ' btn-primary' : ''}`}
                    onClick={() => setStatsMode('standard')}
                  >
                    Standard Stats
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm${statsMode === 'advanced' ? ' btn-primary' : ''}`}
                    onClick={() => setStatsMode('advanced')}
                  >
                    Advanced Stats (BBGM)
                  </button>
                </div>

                {hasPlayoffStats && (
                  <div className="row-wrap" style={{ gap: 4 }}>
                    <button
                      type="button"
                      className={`btn btn-sm${statsScope === 'regular' ? ' btn-primary' : ''}`}
                      onClick={() => setStatsScope('regular')}
                    >
                      Regular Season
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm${statsScope === 'playoffs' ? ' btn-primary' : ''}`}
                      onClick={() => setStatsScope('playoffs')}
                    >
                      Playoffs
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: LEAGUE PLAYER STATS */}
      {activeTab === 'stats' && statsMode === 'standard' && narrow && (
        <CompactTable
          rows={playerStatRows}
          sets={statSets}
          sortBy="kda"
          id={(r) => r.player.pid}
          leadLabel="Player"
          name={(r) => r.player.ign}
          mine={mine}
          onOpen={(r) => onSelectPlayer(r.player.pid)}
          lead={playerLead}
        />
      )}
      {activeTab === 'stats' && statsMode === 'standard' && !narrow && (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
            <table className="z-table">
              <thead>
                <tr>
                  <th className="sortable sticky-col" onClick={() => toggleStatsSort('ign')}>
                    IGN <SortIcon active={statsSort.key === 'ign'} dir={statsSort.dir} />
                  </th>
                  <th className="sortable" onClick={() => toggleStatsSort('team')}>
                    Team <SortIcon active={statsSort.key === 'team'} dir={statsSort.dir} />
                  </th>
                  <th className="sortable" onClick={() => toggleStatsSort('role')}>
                    Role <SortIcon active={statsSort.key === 'role'} dir={statsSort.dir} />
                  </th>
                  <th className="sortable num" onClick={() => toggleStatsSort('gp')}>
                    GP <SortIcon active={statsSort.key === 'gp'} dir={statsSort.dir} />
                  </th>
                  <th className="sortable num" onClick={() => toggleStatsSort('wins')}>
                    W-L <SortIcon active={statsSort.key === 'wins'} dir={statsSort.dir} />
                  </th>
                  <th className="sortable num" onClick={() => toggleStatsSort('kills')}>
                    K/D/A <SortIcon active={statsSort.key === 'kills'} dir={statsSort.dir} />
                  </th>
                  <th className="sortable num" onClick={() => toggleStatsSort('kda')}>
                    KDA <SortIcon active={statsSort.key === 'kda'} dir={statsSort.dir} />
                  </th>
                  <th className="sortable num" onClick={() => toggleStatsSort('dpm')}>
                    DPM <SortIcon active={statsSort.key === 'dpm'} dir={statsSort.dir} />
                  </th>
                  <th className="sortable num" onClick={() => toggleStatsSort('damageShare')}>
                    DMG% <SortIcon active={statsSort.key === 'damageShare'} dir={statsSort.dir} />
                  </th>
                  <th className="sortable num" onClick={() => toggleStatsSort('csm')}>
                    CS/m <SortIcon active={statsSort.key === 'csm'} dir={statsSort.dir} />
                  </th>
                  <th className="sortable num" onClick={() => toggleStatsSort('goldDiff15')}>
                    GD@15{' '}
                    <SortIcon active={statsSort.key === 'goldDiff15'} dir={statsSort.dir} />
                  </th>
                  <th className="sortable num" onClick={() => toggleStatsSort('csDiff15')}>
                    CSD@15 <SortIcon active={statsSort.key === 'csDiff15'} dir={statsSort.dir} />
                  </th>
                  <th className="sortable num" onClick={() => toggleStatsSort('kp')}>
                    KP% <SortIcon active={statsSort.key === 'kp'} dir={statsSort.dir} />
                  </th>
                  <th className="sortable num" onClick={() => toggleStatsSort('vision')}>
                    Vision <SortIcon active={statsSort.key === 'vision'} dir={statsSort.dir} />
                  </th>
                  <th>Compare</th>
                </tr>
              </thead>
              <tbody>
                {playerStatRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={15}
                      style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}
                    >
                      No player stats recorded yet for this filter.
                    </td>
                  </tr>
                ) : (
                  stats.shown.map(({ player: p, team, teamAbbrev, agg, visionPerGame }) => {
                    const isUser = p.tid === state.userTid;
                    const avgK = (agg.kills / agg.gp).toFixed(1);
                    const avgD = (agg.deaths / agg.gp).toFixed(1);
                    const avgA = (agg.assists / agg.gp).toFixed(1);
                    const gd15Avg = agg.goldDiff15 / agg.gp;
                    const gd15Rounded = Math.round(gd15Avg) || 0;
                    const csd15Avg = agg.csDiff15 / agg.gp;
                    const csd15Display = Math.abs(csd15Avg) < 0.05 ? 0 : csd15Avg;
                    return (
                      <tr key={p.pid} className={isUser ? 'row-user' : undefined}>
                        <td className="sticky-col">
                          <div className="cell-inline" style={{ gap: 7 }}>
                            {renderWatchBtn(p)}
                            <PlayerAvatar
                              avatar={p.avatar}
                              primaryColor={team?.color}
                              secondaryColor={team?.secondaryColor}
                              size={24}
                            />
                            <button
                              type="button"
                              className="player-link"
                              data-pid={p.pid} onClick={() => onSelectPlayer(p.pid)}
                            >
                              {p.ign}
                            </button>
                            <StoryTag pid={p.pid} />
                            {renderQuickScoutBtn(p)}
                          </div>
                        </td>
                        <td>
                          {team ? (
                            <button
                              type="button"
                              className="player-link"
                              style={{ fontSize: 12 }}
                              onClick={() => onSelectTeam(team.tid)}
                            >
                              {team.abbrev}
                            </button>
                          ) : (
                            <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                              {teamAbbrev}
                            </span>
                          )}
                        </td>
                        <td>
                          <span
                            className="badge role-badge"
                            style={{ backgroundColor: ROLE_COLORS[p.role] }}
                          >
                            {p.role}
                          </span>
                        </td>
                        <td className="num">{agg.gp}</td>
                        <td className="num">
                          {agg.wins}-{agg.losses}
                        </td>
                        <td className="num" style={{ fontVariantNumeric: 'tabular-nums' }}>
                          {avgK}/{avgD}/{avgA}
                        </td>
                        <td className="num" style={{ fontWeight: 700 }}>
                          {formatKda(agg.kills, agg.deaths, agg.assists)}
                        </td>
                        <td className="num">{Math.round(agg.dpm)}</td>
                        <td className="num">{formatPct(agg.damageShare)}</td>
                        <td className="num">{agg.csm.toFixed(1)}</td>
                        <td
                          className="num"
                          style={{
                            fontWeight: 600,
                            color:
                              gd15Rounded >= 0 ? 'var(--accent-green)' : 'var(--accent-red)',
                          }}
                        >
                          {formatSigned(gd15Rounded)}
                        </td>
                        <td
                          className="num"
                          style={{
                            fontWeight: 600,
                            color:
                              csd15Display >= 0 ? 'var(--accent-green)' : 'var(--accent-red)',
                          }}
                        >
                          {formatSigned(csd15Display, 1)}
                        </td>
                        <td className="num">{formatPct(agg.kp)}</td>
                        <td
                          className="num"
                          title={`${agg.vspm.toFixed(2)} Vision Score / min`}
                        >
                          {visionPerGame.toFixed(1)}
                        </td>
                        <td>
                          <div className="cell-inline">
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => onComparePlayer(p.pid)}
                            >
                              <GitCompare size={12} /> Compare
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          {stats.more}
        </div>
      )}

      {/* TAB 2 (ALT): ADVANCED STATS (BBGM) */}
      {activeTab === 'stats' && statsMode === 'advanced' && narrow && (
        <CompactTable
          rows={advPlayerStatRows}
          sets={advancedSets}
          sortBy="impact"
          id={(r) => r.player.pid}
          leadLabel="Player"
          name={(r) => r.player.ign}
          mine={mine}
          onOpen={(r) => onSelectPlayer(r.player.pid)}
          lead={playerLead}
        />
      )}
      {activeTab === 'stats' && statsMode === 'advanced' && !narrow && (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
            <table className="z-table">
              <thead>
                <tr>
                  <th className="sortable sticky-col" onClick={() => toggleAdvStatsSort('ign')}>
                    IGN <SortIcon active={advStatsSort.key === 'ign'} dir={advStatsSort.dir} />
                  </th>
                  <th className="sortable" onClick={() => toggleAdvStatsSort('team')}>
                    Team <SortIcon active={advStatsSort.key === 'team'} dir={advStatsSort.dir} />
                  </th>
                  <th className="sortable" onClick={() => toggleAdvStatsSort('role')}>
                    Role <SortIcon active={advStatsSort.key === 'role'} dir={advStatsSort.dir} />
                  </th>
                  <th className="sortable num" onClick={() => toggleAdvStatsSort('gp')}>
                    GP <SortIcon active={advStatsSort.key === 'gp'} dir={advStatsSort.dir} />
                  </th>
                  <th className="sortable num" title="100 is average for the role, whatever the team did" onClick={() => toggleAdvStatsSort('impact')}>
                    Impact <SortIcon active={advStatsSort.key === 'impact'} dir={advStatsSort.dir} />
                  </th>
                  <th className="sortable num" title="Matches won over what a cheap replacement would have won" onClick={() => toggleAdvStatsSort('winsAdded')}>
                    Wins Added <SortIcon active={advStatsSort.key === 'winsAdded'} dir={advStatsSort.dir} />
                  </th>
                  <th className="sortable num" title="Share of matches at 90 Impact or better" onClick={() => toggleAdvStatsSort('consistency')}>
                    Consistency <SortIcon active={advStatsSort.key === 'consistency'} dir={advStatsSort.dir} />
                  </th>
                  <th className="sortable num" onClick={() => toggleAdvStatsSort('laneRating')}>
                    Lane Rtg{' '}
                    <SortIcon active={advStatsSort.key === 'laneRating'} dir={advStatsSort.dir} />
                  </th>
                  <th className="sortable num" onClick={() => toggleAdvStatsSort('teamfightRating')}>
                    TF Rtg{' '}
                    <SortIcon
                      active={advStatsSort.key === 'teamfightRating'}
                      dir={advStatsSort.dir}
                    />
                  </th>
                  <th className="sortable num" onClick={() => toggleAdvStatsSort('dmgPerGold')}>
                    DMG/Gold{' '}
                    <SortIcon active={advStatsSort.key === 'dmgPerGold'} dir={advStatsSort.dir} />
                  </th>
                  <th className="sortable num" onClick={() => toggleAdvStatsSort('killShare')}>
                    Kill%{' '}
                    <SortIcon active={advStatsSort.key === 'killShare'} dir={advStatsSort.dir} />
                  </th>
                  <th className="sortable num" onClick={() => toggleAdvStatsSort('soloKillRate')}>
                    SoloK/G{' '}
                    <SortIcon active={advStatsSort.key === 'soloKillRate'} dir={advStatsSort.dir} />
                  </th>
                  <th className="sortable num" onClick={() => toggleAdvStatsSort('firstBloodRate')}>
                    FB%{' '}
                    <SortIcon
                      active={advStatsSort.key === 'firstBloodRate'}
                      dir={advStatsSort.dir}
                    />
                  </th>
                  <th>Compare</th>
                </tr>
              </thead>
              <tbody>
                {advPlayerStatRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={16}
                      style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}
                    >
                      No advanced player stats recorded yet for this filter.
                    </td>
                  </tr>
                ) : (
                  advanced.shown.map(({ player: p, team, teamAbbrev, adv, impact }) => {
                    const isUser = p.tid === state.userTid;
                    return (
                      <tr key={p.pid} className={isUser ? 'row-user' : undefined}>
                        <td className="sticky-col">
                          <div className="cell-inline" style={{ gap: 7 }}>
                            {renderWatchBtn(p)}
                            <PlayerAvatar
                              avatar={p.avatar}
                              primaryColor={team?.color}
                              secondaryColor={team?.secondaryColor}
                              size={24}
                            />
                            <button
                              type="button"
                              className="player-link"
                              data-pid={p.pid} onClick={() => onSelectPlayer(p.pid)}
                            >
                              {p.ign}
                            </button>
                            <StoryTag pid={p.pid} />
                            {renderQuickScoutBtn(p)}
                          </div>
                        </td>
                        <td>
                          {team ? (
                            <button
                              type="button"
                              className="player-link"
                              style={{ fontSize: 12 }}
                              onClick={() => onSelectTeam(team.tid)}
                            >
                              {team.abbrev}
                            </button>
                          ) : (
                            <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                              {teamAbbrev}
                            </span>
                          )}
                        </td>
                        <td>
                          <span
                            className="badge role-badge"
                            style={{ backgroundColor: ROLE_COLORS[p.role] }}
                          >
                            {p.role}
                          </span>
                        </td>
                        <td className="num">{adv.gp}</td>
                        <td className="num" style={{ fontWeight: 700 }}>{impact ? impact.impact.toFixed(1) : '—'}</td>
                        <td className="num">{impact ? formatSigned(impact.winsAdded, 1) : '—'}</td>
                        <td className="num">{impact ? formatPct(impact.consistency) : '—'}</td>
                        <td className="num">
                          <span className={getRatingColor(adv.laneRating)}>
                            {adv.laneRating.toFixed(1)}
                          </span>
                        </td>
                        <td className="num">
                          <span className={getRatingColor(adv.teamfightRating)}>
                            {adv.teamfightRating.toFixed(1)}
                          </span>
                        </td>
                        <td className="num">{adv.dmgPerGold.toFixed(2)}</td>
                        <td className="num">{formatPct(adv.killShare)}</td>
                        <td className="num">{adv.soloKillRate.toFixed(2)}</td>
                        <td className="num">{formatPct(adv.firstBloodRate)}</td>
                        
                        <td>
                          <div className="cell-inline">
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => onComparePlayer(p.pid)}
                            >
                              <GitCompare size={12} /> Compare
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          {advanced.more}
        </div>
      )}

      {/* TAB 3: LEAGUE PLAYER RATINGS */}
      {activeTab === 'ratings' && narrow && (
        <CompactTable
          rows={playerRatingRows}
          sets={ratingSets}
          sortBy="ovr"
          id={(r) => r.player.pid}
          leadLabel="Player"
          name={(r) => r.player.ign}
          mine={mine}
          onOpen={(r) => onSelectPlayer(r.player.pid)}
          lead={playerLead}
        />
      )}
      {activeTab === 'ratings' && !narrow && (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
            <table className="z-table">
              <thead>
                <tr>
                  <th className="sortable sticky-col" onClick={() => toggleRatingsSort('ign')}>
                    IGN <SortIcon active={ratingsSort.key === 'ign'} dir={ratingsSort.dir} />
                  </th>
                  <th className="sortable" onClick={() => toggleRatingsSort('team')}>
                    Team <SortIcon active={ratingsSort.key === 'team'} dir={ratingsSort.dir} />
                  </th>
                  <th className="sortable" onClick={() => toggleRatingsSort('role')}>
                    Role <SortIcon active={ratingsSort.key === 'role'} dir={ratingsSort.dir} />
                  </th>
                  <th className="sortable num" onClick={() => toggleRatingsSort('age')}>
                    Age <SortIcon active={ratingsSort.key === 'age'} dir={ratingsSort.dir} />
                  </th>
                  <th className="sortable" onClick={() => toggleRatingsSort('archetype')}>
                    Archetype{' '}
                    <SortIcon active={ratingsSort.key === 'archetype'} dir={ratingsSort.dir} />
                  </th>
                  <th className="sortable num" onClick={() => toggleRatingsSort('ovr')}>
                    OVR <SortIcon active={ratingsSort.key === 'ovr'} dir={ratingsSort.dir} />
                  </th>
                  <th className="sortable num" onClick={() => toggleRatingsSort('pot')}>
                    POT <SortIcon active={ratingsSort.key === 'pot'} dir={ratingsSort.dir} />
                  </th>
                  <th className="sortable num" onClick={() => toggleRatingsSort('laning')}>
                    Laning{' '}
                    <SortIcon active={ratingsSort.key === 'laning'} dir={ratingsSort.dir} />
                  </th>
                  <th className="sortable num" onClick={() => toggleRatingsSort('teamFighting')}>
                    Teamfight{' '}
                    <SortIcon active={ratingsSort.key === 'teamFighting'} dir={ratingsSort.dir} />
                  </th>
                  <th className="sortable num" onClick={() => toggleRatingsSort('awareness')}>
                    Awareness{' '}
                    <SortIcon active={ratingsSort.key === 'awareness'} dir={ratingsSort.dir} />
                  </th>
                  <th className="sortable num" onClick={() => toggleRatingsSort('mechanics')}>
                    Mechanics{' '}
                    <SortIcon active={ratingsSort.key === 'mechanics'} dir={ratingsSort.dir} />
                  </th>
                  <th className="sortable" onClick={() => toggleRatingsSort('contract')}>
                    Contract{' '}
                    <SortIcon active={ratingsSort.key === 'contract'} dir={ratingsSort.dir} />
                  </th>
                  <th>Compare</th>
                </tr>
              </thead>
              <tbody>
                {playerRatingRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={13}
                      style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}
                    >
                      No active players match your search/filter.
                    </td>
                  </tr>
                ) : (
                  ratings.shown.map(({ player: p, team, mechanics }) => {
                    const isUser = p.tid === state.userTid;
                    return (
                      <tr key={p.pid} className={isUser ? 'row-user' : undefined}>
                        <td className="sticky-col">
                          <div className="cell-inline" style={{ gap: 7 }}>
                            {renderWatchBtn(p)}
                            <PlayerAvatar
                              avatar={p.avatar}
                              primaryColor={team?.color}
                              secondaryColor={team?.secondaryColor}
                              size={24}
                            />
                            <button
                              type="button"
                              className="player-link"
                              data-pid={p.pid} onClick={() => onSelectPlayer(p.pid)}
                            >
                              {p.ign}
                            </button>
                            <StoryTag pid={p.pid} />
                            {renderQuickScoutBtn(p)}
                          </div>
                        </td>
                        <td>
                          {team ? (
                            <button
                              type="button"
                              className="player-link"
                              style={{ fontSize: 12 }}
                              onClick={() => onSelectTeam(team.tid)}
                            >
                              {team.abbrev}
                            </button>
                          ) : (
                            <span className="badge archetype-badge">FA</span>
                          )}
                        </td>
                        <td>
                          <span
                            className="badge role-badge"
                            style={{ backgroundColor: ROLE_COLORS[p.role] }}
                          >
                            {p.role}
                          </span>
                        </td>
                        <td className="num">{p.age}</td>
                        <td>
                          <ArchetypeBadge archetype={p.archetype} compact />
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
                        <td className="num">{p.ratings.laning}</td>
                        <td className="num">{p.ratings.teamFighting}</td>
                        <td className="num">{p.ratings.awareness}</td>
                        <td className="num">{mechanics}</td>
                        <td>
                          {p.tid >= 0 ? (
                            <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                              {formatMoney(p.contract.amount)}{' '}
                              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                                &apos;{String(p.contract.exp).slice(-2)}
                              </span>
                            </span>
                          ) : (
                            <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                              Free Agent
                            </span>
                          )}
                        </td>
                        <td>
                          <div className="cell-inline">
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => onComparePlayer(p.pid)}
                            >
                              <GitCompare size={12} /> Compare
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          {ratings.more}
        </div>
      )}
    </div>
  );
};
