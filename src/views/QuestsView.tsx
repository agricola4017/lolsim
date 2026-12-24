import React, { useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Flame,
  Gift,
  ShieldAlert,
  Sparkles,
  Swords,
  Target,
  TrendingUp,
  Trophy,
  Zap,
} from 'lucide-react';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { LeagueState, QuestType, RivalryQuest, Role } from '../types';
import { formatMoney, formatPct, getRatingColor } from '../utils/format';

export interface QuestsViewProps {
  state: LeagueState;
  onClaimQuest: (questId: string) => void;
  onSpendToken: (pid: number) => void;
  onSelectPlayer: (pid: number) => void;
  onSelectTeam: (tid: number) => void;
}

const ROLE_COLORS: Record<Role, string> = {
  TOP: '#d97706',
  JGL: '#059669',
  MID: '#2563eb',
  ADC: '#dc2626',
  SUP: '#7c3aed',
};

const QUEST_TYPE_META: Record<
  QuestType,
  { label: string; color: string; bg: string; border: string }
> = {
  nemesis_player: {
    label: 'Nemesis',
    color: '#ef4444',
    bg: 'rgba(239, 68, 68, 0.14)',
    border: 'rgba(239, 68, 68, 0.35)',
  },
  bogey_team: {
    label: 'Bogey Team',
    color: '#f59e0b',
    bg: 'rgba(245, 158, 11, 0.14)',
    border: 'rgba(245, 158, 11, 0.35)',
  },
  playoff_revenge: {
    label: 'Playoff Revenge',
    color: '#a855f7',
    bg: 'rgba(168, 85, 247, 0.14)',
    border: 'rgba(168, 85, 247, 0.38)',
  },
  youth_breakthrough: {
    label: 'Youth Breakthrough',
    color: '#22a055',
    bg: 'rgba(34, 160, 85, 0.14)',
    border: 'rgba(34, 160, 85, 0.35)',
  },
  giant_slayer: {
    label: 'Giant Slayer',
    color: '#2563eb',
    bg: 'rgba(37, 99, 235, 0.14)',
    border: 'rgba(37, 99, 235, 0.35)',
  },
};

function renderQuestIcon(type: QuestType) {
  switch (type) {
    case 'nemesis_player':
      return <Swords size={13} />;
    case 'bogey_team':
      return <ShieldAlert size={13} />;
    case 'playoff_revenge':
      return <Flame size={13} />;
    case 'youth_breakthrough':
      return <TrendingUp size={13} />;
    case 'giant_slayer':
      return <Target size={13} />;
  }
}

export const QuestsView: React.FC<QuestsViewProps> = ({
  state,
  onClaimQuest,
  onSpendToken,
  onSelectPlayer,
  onSelectTeam,
}) => {
  const userTeam = useMemo(
    () => state.teams.find((t) => t.tid === state.userTid) ?? state.teams[0],
    [state.teams, state.userTid]
  );
  const teamMap = useMemo(() => new Map(state.teams.map((t) => [t.tid, t])), [state.teams]);
  const playerMap = useMemo(() => new Map(state.players.map((p) => [p.pid, p])), [state.players]);

  const tokens = state.devMomentumTokens ?? 0;
  const boostedSet = useMemo(() => new Set(state.boostedPids ?? []), [state.boostedPids]);

  const allQuests = state.quests ?? [];

  const { activeQuests, completedQuests, claimableQuests, boardQuests, claimedQuests } =
    useMemo(() => {
      const active: RivalryQuest[] = [];
      const completed: RivalryQuest[] = [];
      const claimable: RivalryQuest[] = [];
      const claimed: RivalryQuest[] = [];

      for (const q of allQuests) {
        if (q.completed) {
          completed.push(q);
          if (!q.claimed) {
            claimable.push(q);
          } else {
            claimed.push(q);
          }
        } else {
          active.push(q);
        }
      }

      // Board shows claimable quests first, then active quests
      const board = [
        ...claimable,
        ...active.sort((a, b) => {
          const pctA = a.goal > 0 ? a.progress / a.goal : 0;
          const pctB = b.goal > 0 ? b.progress / b.goal : 0;
          return pctB - pctA || b.seasonCreated - a.seasonCreated;
        }),
      ];

      claimed.sort(
        (a, b) =>
          (b.completedSeason ?? b.seasonCreated) - (a.completedSeason ?? a.seasonCreated)
      );

      return {
        activeQuests: active,
        completedQuests: completed,
        claimableQuests: claimable,
        boardQuests: board,
        claimedQuests: claimed,
      };
    }, [allQuests]);

  const userRoster = useMemo(
    () =>
      state.players
        .filter((p) => p.tid === state.userTid)
        .sort((a, b) => a.rosterSlot - b.rosterSlot || b.ratings.ovr - a.ratings.ovr),
    [state.players, state.userTid]
  );

  const [selectedBoostPid, setSelectedBoostPid] = useState<number | ''>(() => {
    const firstEligible = userRoster.find((p) => !boostedSet.has(p.pid));
    return firstEligible ? firstEligible.pid : '';
  });

  // Ensure selectedBoostPid stays valid when roster or boostedSet updates
  const resolvedBoostPid = useMemo(() => {
    if (
      selectedBoostPid !== '' &&
      userRoster.some((p) => p.pid === selectedBoostPid && !boostedSet.has(p.pid))
    ) {
      return selectedBoostPid;
    }
    return userRoster.find((p) => !boostedSet.has(p.pid))?.pid ?? '';
  }, [selectedBoostPid, userRoster, boostedSet]);

  // Head-to-Head team rivalry ledger
  const teamH2HRows = useMemo(() => {
    const tracker = state.rivalryTracker;
    const rows = state.teams
      .filter((t) => t.tid !== state.userTid)
      .map((t) => {
        const w = tracker?.teamWinsVs[t.tid] ?? 0;
        const l = tracker?.teamLossesTo[t.tid] ?? 0;
        const gp = w + l;
        const diff = w - l;
        const winPct = gp > 0 ? w / gp : 0;
        const isPlayoffEliminator = tracker?.lastPlayoffEliminatorTid === t.tid;
        return { team: t, w, l, gp, diff, winPct, isPlayoffEliminator };
      });

    // Sort by losing records / eliminators first if games played, then total games
    return rows.sort((a, b) => {
      if ((a.gp > 0) !== (b.gp > 0)) return a.gp > 0 ? -1 : 1;
      return a.diff - b.diff || b.gp - a.gp || a.team.abbrev.localeCompare(b.team.abbrev);
    });
  }, [state.teams, state.userTid, state.rivalryTracker]);

  // Top Nemesis Players (most losses suffered against)
  const nemesisPlayers = useMemo(() => {
    const map = state.rivalryTracker?.playerLossesTo ?? {};
    return Object.entries(map)
      .map(([pidStr, lossesTo]) => {
        const pid = Number(pidStr);
        const player = playerMap.get(pid);
        return { pid, lossesTo, player };
      })
      .filter(
        (row): row is { pid: number; lossesTo: number; player: NonNullable<typeof row.player> } =>
          Boolean(row.player) && row.lossesTo > 0 && row.player!.tid !== state.userTid
      )
      .sort((a, b) => b.lossesTo - a.lossesTo || b.player.ratings.ovr - a.player.ratings.ovr)
      .slice(0, 10);
  }, [state.rivalryTracker, playerMap, state.userTid]);

  return (
    <div className="stack">
      {/* Page Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Swords size={22} color="var(--accent-blue)" />
            Rivalry Quests &amp; Momentum Hub
          </h1>
          <p className="page-subtitle">
            {userTeam?.name} · Earn cash, hype, and Development Momentum Tokens by conquering rivals and developing youth.
          </p>
        </div>
        {claimableQuests.length > 0 && (
          <div
            className="badge"
            style={{
              background: 'rgba(34, 160, 85, 0.16)',
              color: 'var(--accent-green)',
              border: '1px solid rgba(34, 160, 85, 0.45)',
              padding: '5px 10px',
              fontSize: 12.5,
              gap: 6,
            }}
          >
            <Gift size={14} />
            {claimableQuests.length} Reward{claimableQuests.length > 1 ? 's' : ''} Ready to Claim!
          </div>
        )}
      </div>

      {/* Header KPI Strip */}
      <div className="grid-4">
        <div className="kpi-tile">
          <div className="kpi-label">Active Quests</div>
          <div className="kpi-val">{activeQuests.length}</div>
          <div className="kpi-sub">In-progress franchise objectives</div>
        </div>
        <div className="kpi-tile">
          <div className="kpi-label">Completed Quests</div>
          <div className="kpi-val" style={{ color: 'var(--accent-blue)' }}>
            {completedQuests.length}
          </div>
          <div className="kpi-sub">{claimedQuests.length} claimed in trophy room</div>
        </div>
        <div
          className="kpi-tile"
          style={
            claimableQuests.length > 0
              ? {
                  borderColor: 'rgba(34, 160, 85, 0.55)',
                  background: 'var(--row-success)',
                }
              : undefined
          }
        >
          <div className="kpi-label">Claimable Rewards</div>
          <div
            className="kpi-val"
            style={{
              color: claimableQuests.length > 0 ? 'var(--accent-green)' : 'var(--text-muted)',
            }}
          >
            {claimableQuests.length}
          </div>
          <div className="kpi-sub">
            {claimableQuests.length > 0 ? 'Click Claim Reward below!' : 'Complete quests to unlock'}
          </div>
        </div>
        <div className="kpi-tile">
          <div className="kpi-label">Dev Momentum Tokens</div>
          <div
            className="kpi-val"
            style={{
              color: tokens > 0 ? 'var(--accent-amber)' : 'var(--text-muted)',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <Zap size={18} />
            {tokens}
          </div>
          <div className="kpi-sub">
            {boostedSet.size > 0
              ? `${boostedSet.size} player${boostedSet.size > 1 ? 's' : ''} boosted for S${state.season + 1}`
              : 'Guaranteed offseason training boost'}
          </div>
        </div>
      </div>

      {/* Spend Development Momentum Token Card */}
      <div className="card">
        <div className="card-title" style={{ flexWrap: 'wrap' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <Zap size={16} color="var(--accent-amber)" />
            Spend Development Momentum Token
          </span>
          <div className="row-wrap">
            <span
              className="badge"
              style={{
                background: tokens > 0 ? 'rgba(245, 158, 11, 0.16)' : 'var(--bg-surface-alt)',
                color: tokens > 0 ? 'var(--accent-amber)' : 'var(--text-muted)',
                border: '1px solid var(--border-strong)',
                padding: '3px 8px',
                fontSize: 12,
              }}
            >
              Available: {tokens} Token{tokens === 1 ? '' : 's'}
            </span>
            {userRoster.length > 0 && (
              <div className="row-wrap" style={{ gap: 6 }}>
                <select
                  className="select"
                  aria-label="Select player for Dev Momentum boost"
                  value={resolvedBoostPid}
                  onChange={(e) =>
                    setSelectedBoostPid(e.target.value ? Number(e.target.value) : '')
                  }
                  disabled={tokens <= 0 || resolvedBoostPid === ''}
                  style={{ minHeight: 30, padding: '3px 8px', fontSize: 12.5 }}
                >
                  {userRoster.map((p) => (
                    <option key={p.pid} value={p.pid} disabled={boostedSet.has(p.pid)}>
                      {p.ign} ({p.role} · {p.ratings.ovr} OVR){boostedSet.has(p.pid) ? ' ✓ Boosted' : ''}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={tokens <= 0 || resolvedBoostPid === ''}
                  onClick={() => {
                    if (resolvedBoostPid !== '') onSpendToken(resolvedBoostPid);
                  }}
                >
                  <Sparkles size={13} />
                  Boost Selected
                </button>
              </div>
            )}
          </div>
        </div>

        <p style={{ margin: '0 0 12px', fontSize: 12.5, color: 'var(--text-muted)' }}>
          Apply a Momentum Token to any player on {userTeam?.name} to guarantee an extra progression boost in the upcoming Season {state.season + 1} offseason. Players can be boosted once per season.
        </p>

        {userRoster.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No players currently on roster.</div>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(225px, 1fr))',
              gap: 10,
            }}
          >
            {userRoster.map((p) => {
              const isBoosted = boostedSet.has(p.pid);
              const isStarter = p.rosterSlot < 5;
              return (
                <div
                  key={p.pid}
                  style={{
                    border: `1px solid ${isBoosted ? 'rgba(34, 160, 85, 0.55)' : 'var(--border)'}`,
                    background: isBoosted ? 'var(--row-success)' : 'var(--bg-surface-alt)',
                    borderRadius: 'var(--radius)',
                    padding: '9px 10px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                    <PlayerAvatar
                      avatar={p.avatar}
                      primaryColor={userTeam?.color}
                      secondaryColor={userTeam?.secondaryColor}
                      size={38}
                    />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                        <span
                          className="badge role-badge"
                          style={{ background: ROLE_COLORS[p.role], fontSize: 10, minWidth: 28 }}
                        >
                          {p.role}
                        </span>
                        <button
                          type="button"
                          className="player-link"
                          onClick={() => onSelectPlayer(p.pid)}
                          style={{ fontSize: 13.5 }}
                        >
                          {p.ign}
                        </button>
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                        Age {p.age} · {isStarter ? 'Starter' : 'Bench'} ·{' '}
                        <span className={getRatingColor(p.ratings.ovr)}>{p.ratings.ovr}</span>/
                        <span className={getRatingColor(p.ratings.pot)}>{p.ratings.pot}</span>
                      </div>
                    </div>
                  </div>

                  {isBoosted ? (
                    <div
                      className="badge"
                      style={{
                        background: 'var(--accent-green)',
                        color: '#fff',
                        justifyContent: 'center',
                        padding: '4px 8px',
                        gap: 5,
                        fontSize: 11.5,
                      }}
                    >
                      <CheckCircle2 size={13} />
                      Momentum Boosted (S{state.season + 1})
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={tokens <= 0}
                      onClick={() => onSpendToken(p.pid)}
                      style={{ width: '100%' }}
                    >
                      <Zap size={12} />
                      {tokens > 0 ? 'Apply Momentum Boost' : 'No Tokens Available'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Active Rivalry & Milestone Quests */}
      <div>
        <div className="page-header" style={{ marginBottom: 10 }}>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>
            Active Rivalry &amp; Milestone Quests ({boardQuests.length})
          </h2>
        </div>

        {boardQuests.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 24 }}>
            No active quests right now. Simulate games to spark new rivalries, nemesis matchups, and milestone quests!
          </div>
        ) : (
          <div className="grid-2">
            {boardQuests.map((q) => {
              const meta = QUEST_TYPE_META[q.type];
              const pct = Math.max(0, Math.min(100, Math.round((q.progress / Math.max(1, q.goal)) * 100)));
              const isReadyToClaim = q.completed && !q.claimed;
              const targetTeam = q.targetTid !== undefined ? teamMap.get(q.targetTid) : undefined;
              const targetPlayer = q.targetPid !== undefined ? playerMap.get(q.targetPid) : undefined;

              return (
                <div
                  key={q.id}
                  className="card"
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: 10,
                    borderColor: isReadyToClaim ? 'var(--accent-green)' : undefined,
                    background: isReadyToClaim ? 'var(--row-success)' : undefined,
                  }}
                >
                  <div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        marginBottom: 6,
                        flexWrap: 'wrap',
                      }}
                    >
                      <span
                        className="badge"
                        style={{
                          background: meta.bg,
                          color: meta.color,
                          border: `1px solid ${meta.border}`,
                          gap: 4,
                        }}
                      >
                        {renderQuestIcon(q.type)}
                        {meta.label}
                      </span>
                      <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        Season {q.seasonCreated}
                      </span>
                    </div>

                    <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 4 }}>{q.title}</div>
                    <p style={{ margin: '0 0 8px', fontSize: 12.5, color: 'var(--text-muted)' }}>
                      {q.description}
                    </p>

                    {(targetTeam || targetPlayer) && (
                      <div className="row-wrap" style={{ marginBottom: 8, fontSize: 12 }}>
                        <span style={{ color: 'var(--text-muted)' }}>Target:</span>
                        {targetTeam && (
                          <button
                            type="button"
                            className="player-link"
                            onClick={() => onSelectTeam(targetTeam.tid)}
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                          >
                            <span
                              className="team-dot"
                              style={{ background: targetTeam.color }}
                            />
                            {targetTeam.name} ({targetTeam.wins}-{targetTeam.losses})
                          </button>
                        )}
                        {targetPlayer && (
                          <button
                            type="button"
                            className="player-link"
                            onClick={() => onSelectPlayer(targetPlayer.pid)}
                          >
                            {targetPlayer.ign} ({targetPlayer.role} · {targetPlayer.ratings.ovr} OVR)
                          </button>
                        )}
                      </div>
                    )}

                    {/* Progress Bar */}
                    <div>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          fontSize: 11.5,
                          fontWeight: 700,
                          marginBottom: 4,
                        }}
                      >
                        <span>{isReadyToClaim ? 'Completed!' : 'Progress'}</span>
                        <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                          {q.progress} / {q.goal}
                          {q.type === 'youth_breakthrough' ? ' OVR' : ''} ({pct}%)
                        </span>
                      </div>
                      <div className="rating-bar-track" style={{ height: 7 }}>
                        <div
                          className="rating-bar-fill"
                          style={{
                            width: `${pct}%`,
                            background: isReadyToClaim ? 'var(--accent-green)' : meta.color,
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Rewards & Claim Button */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: 8,
                      paddingTop: 6,
                      borderTop: '1px solid var(--border)',
                    }}
                  >
                    <div className="row-wrap" style={{ gap: 5 }}>
                      <span
                        className="badge"
                        style={{
                          background: 'rgba(34, 160, 85, 0.14)',
                          color: 'var(--accent-green)',
                          border: '1px solid rgba(34, 160, 85, 0.3)',
                        }}
                      >
                        +{formatMoney(q.reward.cashK)}
                      </span>
                      <span
                        className="badge"
                        style={{
                          background: 'rgba(37, 99, 235, 0.14)',
                          color: 'var(--accent-blue)',
                          border: '1px solid rgba(37, 99, 235, 0.3)',
                        }}
                      >
                        +{Math.round(q.reward.hype * 100)}% Hype
                      </span>
                      <span
                        className="badge"
                        style={{
                          background: 'rgba(245, 158, 11, 0.15)',
                          color: 'var(--accent-amber)',
                          border: '1px solid rgba(245, 158, 11, 0.35)',
                        }}
                      >
                        +{q.reward.devTokens} Token{q.reward.devTokens === 1 ? '' : 's'}
                      </span>
                      <span className="badge archetype-badge" title="Trophy Badge">
                        🏅 {q.reward.badge}
                      </span>
                    </div>

                    {isReadyToClaim && (
                      <button
                        type="button"
                        className="btn btn-success"
                        onClick={() => onClaimQuest(q.id)}
                        style={{ fontWeight: 800 }}
                      >
                        <Gift size={14} />
                        Claim Reward!
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Head-to-Head Rivalry Ledger */}
      <div className="grid-2">
        {/* All-Time Team H2H Records */}
        <div className="card">
          <div className="card-title">
            <span style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <ShieldAlert size={16} color="var(--accent-red)" />
              All-Time Team H2H Ledger
            </span>
            <span style={{ fontSize: 11.5, color: 'var(--text-muted)', fontWeight: 500 }}>
              Red = losing record
            </span>
          </div>
          <div className="table-wrap">
            <table className="z-table">
              <thead>
                <tr>
                  <th className="sticky-col">Rival Team</th>
                  <th className="num">W</th>
                  <th className="num">L</th>
                  <th className="num">Win%</th>
                  <th className="num">Diff</th>
                </tr>
              </thead>
              <tbody>
                {teamH2HRows.map(({ team, w, l, gp, diff, winPct, isPlayoffEliminator }) => {
                  const isLosing = l > w;
                  const isWinning = w > l;
                  return (
                    <tr
                      key={team.tid}
                      className={isLosing ? 'row-danger' : isWinning ? 'row-success' : undefined}
                    >
                      <td className="sticky-col">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span className="team-dot" style={{ background: team.color }} />
                          <button
                            type="button"
                            className="player-link"
                            onClick={() => onSelectTeam(team.tid)}
                          >
                            {team.abbrev}
                          </button>
                          <span style={{ color: 'var(--text-muted)', fontSize: 11.5 }}>
                            {team.name}
                          </span>
                          {isPlayoffEliminator && (
                            <span
                              className="badge"
                              style={{
                                background: 'rgba(168, 85, 247, 0.16)',
                                color: '#a855f7',
                                border: '1px solid rgba(168, 85, 247, 0.35)',
                                fontSize: 10,
                              }}
                              title={`Eliminated you in Season ${state.rivalryTracker?.lastPlayoffEliminatedSeason}`}
                            >
                              PO Nemesis
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="num">{w}</td>
                      <td className="num">{l}</td>
                      <td className="num">{gp > 0 ? formatPct(winPct, 0) : '—'}</td>
                      <td
                        className="num"
                        style={{
                          fontWeight: 700,
                          color:
                            diff > 0
                              ? 'var(--accent-green)'
                              : diff < 0
                                ? 'var(--accent-red)'
                                : 'var(--text-muted)',
                        }}
                      >
                        {gp > 0 ? (diff > 0 ? `+${diff}` : diff) : '0'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Top Nemesis Players */}
        <div className="card">
          <div className="card-title">
            <span style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <Swords size={16} color="var(--accent-amber)" />
              Top Nemesis Players
            </span>
            <span style={{ fontSize: 11.5, color: 'var(--text-muted)', fontWeight: 500 }}>
              Most wins vs {userTeam?.abbrev}
            </span>
          </div>
          {nemesisPlayers.length === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--text-muted)', padding: '16px 4px' }}>
              No nemesis players recorded yet. Losses to rival stars will populate this ledger.
            </div>
          ) : (
            <div className="table-wrap">
              <table className="z-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th className="sticky-col">Player</th>
                    <th>Team</th>
                    <th>Role</th>
                    <th className="num">OVR</th>
                    <th className="num">Wins vs You</th>
                  </tr>
                </thead>
                <tbody>
                  {nemesisPlayers.map(({ pid, lossesTo, player }, idx) => {
                    const pTeam = player.tid >= 0 ? teamMap.get(player.tid) : undefined;
                    return (
                      <tr key={pid} className={lossesTo >= 3 ? 'row-warning' : undefined}>
                        <td>{idx + 1}</td>
                        <td className="sticky-col">
                          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                            <PlayerAvatar
                              avatar={player.avatar}
                              primaryColor={pTeam?.color}
                              secondaryColor={pTeam?.secondaryColor}
                              size={26}
                            />
                            <button
                              type="button"
                              className="player-link"
                              onClick={() => onSelectPlayer(player.pid)}
                            >
                              {player.ign}
                            </button>
                          </div>
                        </td>
                        <td>
                          {pTeam ? (
                            <button
                              type="button"
                              className="player-link"
                              onClick={() => onSelectTeam(pTeam.tid)}
                              style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                            >
                              <span className="team-dot" style={{ background: pTeam.color }} />
                              {pTeam.abbrev}
                            </button>
                          ) : (
                            <span style={{ color: 'var(--text-muted)' }}>
                              {player.tid === -2 ? 'Ret' : 'FA'}
                            </span>
                          )}
                        </td>
                        <td>
                          <span
                            className="badge role-badge"
                            style={{ background: ROLE_COLORS[player.role], fontSize: 10 }}
                          >
                            {player.role}
                          </span>
                        </td>
                        <td className={`num ${getRatingColor(player.ratings.ovr)}`}>
                          {player.ratings.ovr}
                        </td>
                        <td className="num" style={{ fontWeight: 800, color: 'var(--accent-red)' }}>
                          {lossesTo}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Completed Quest Trophy Room */}
      <div className="card">
        <div className="card-title">
          <span style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <Trophy size={16} color="var(--accent-amber)" />
            Completed Quest Trophy Room
          </span>
          <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>
            {claimedQuests.length} Badge{claimedQuests.length === 1 ? '' : 's'} Unlocked
          </span>
        </div>

        {claimedQuests.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text-muted)', padding: '8px 0' }}>
            Complete and claim quests above to fill your franchise Trophy Room with commemorative badges.
          </div>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))',
              gap: 10,
            }}
          >
            {claimedQuests.map((q) => {
              const meta = QUEST_TYPE_META[q.type];
              return (
                <div
                  key={q.id}
                  style={{
                    border: '1px solid var(--border-strong)',
                    background: 'var(--bg-surface-alt)',
                    borderRadius: 'var(--radius)',
                    padding: '10px 12px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 5,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <span
                      className="badge"
                      style={{
                        background: meta.bg,
                        color: meta.color,
                        border: `1px solid ${meta.border}`,
                        gap: 4,
                      }}
                    >
                      {renderQuestIcon(q.type)}
                      {meta.label}
                    </span>
                    <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)' }}>
                      Season {q.completedSeason ?? q.seasonCreated}
                    </span>
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      fontWeight: 800,
                      fontSize: 13.5,
                      color: 'var(--accent-amber)',
                    }}
                  >
                    <Award size={15} />
                    {q.reward.badge}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-main)', fontWeight: 600 }}>
                    {q.title}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    +{formatMoney(q.reward.cashK)} · +{Math.round(q.reward.hype * 100)}% Hype · +{q.reward.devTokens} Token{q.reward.devTokens === 1 ? '' : 's'}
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
