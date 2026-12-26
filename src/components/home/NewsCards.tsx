import React, { useMemo } from 'react';
import { ArrowRight, Award, Newspaper, Sparkles } from 'lucide-react';
import { LeagueState, ProgressionReportEntry, Role, TimelineEvent } from '../../types';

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

/** The offseason's risers, then the league's latest stories. */
export const NewsCards: React.FC<{
  state: LeagueState;
  onSelectPlayer: (pid: number) => void;
  onSelectGame: (gid: number) => void;
  onNavigate: (view: string, teamId?: number) => void;
}> = ({ state, onSelectPlayer, onSelectGame, onNavigate }) => {
  const teamMap = useMemo(() => new Map(state.teams.map((t) => [t.tid, t])), [state.teams]);
  const playerMap = useMemo(() => new Map(state.players.map((p) => [p.pid, p])), [state.players]);
  const userTeam = teamMap.get(state.userTid) ?? state.teams[0];
  const latestEvents = useMemo(() => state.events.slice(-12).reverse(), [state.events]);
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

  return (
    <>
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
                        data-pid={entry.pid} onClick={() => onSelectPlayer(entry.pid)}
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
                        data-pid={ev.pids![0]} onClick={() => onSelectPlayer(ev.pids![0])}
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
    </>
  );
};
