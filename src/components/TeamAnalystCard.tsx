import React from 'react';
import { BarChart3, CheckCircle2, Sparkles, TrendingUp, AlertTriangle } from 'lucide-react';
import { AnalystCardKind, buildTeamAnalystReport, TeamAnalystCard } from '../engine/teamAnalyst';
import { LeagueState } from '../types';
import { formatMoney } from '../utils/format';

const KIND_META: Record<AnalystCardKind, { label: string; badgeClass: string }> = {
  owner: { label: 'Owner Plan', badgeClass: 'analyst-badge-owner' },
  replace: { label: 'Replace', badgeClass: 'analyst-badge-replace' },
  performing: { label: 'Performing Well', badgeClass: 'analyst-badge-performing' },
  action: { label: 'Action', badgeClass: 'analyst-badge-action' },
};

const GOAL_CLASS = {
  met: 'analyst-goal-met',
  on_track: 'analyst-goal-track',
  at_risk: 'analyst-goal-risk',
} as const;

const GOAL_LABEL = {
  met: 'Met',
  on_track: 'On track',
  at_risk: 'At risk',
} as const;

export const TeamAnalystCardView: React.FC<{
  state: LeagueState;
  compact?: boolean;
  onHire: () => void;
  onSelectPlayer: (pid: number) => void;
  onNavigate: (view: string) => void;
}> = ({ state, compact = false, onHire, onSelectPlayer, onNavigate }) => {
  const report = React.useMemo(() => buildTeamAnalystReport(state), [state]);
  if (state.settings.spectatorMode || state.owner?.jobOffers) return null;

  if (!report.active) {
    if (compact) return null;
    return (
      <div className="card stack" style={{ gap: 8 }}>
        <div className="card-title" style={{ marginBottom: 0 }}>
          <span className="row-wrap" style={{ gap: 6 }}>
            <BarChart3 size={15} />
            <span>Team Analyst &amp; Scout Retainer</span>
          </span>
          <span className="badge archetype-badge">{formatMoney(report.cost)} / season</span>
        </div>
        <p style={{ margin: 0, fontSize: 13 }}>
          Hire a season-long analyst integrated with your owner goals: recommends your Season Aim,
          flags starters to replace (or promote/sign), highlights who is performing well, and unlocks
          the Free Agency Scout Advisor.
        </p>
        <div className="row-wrap" style={{ gap: 8 }}>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={!report.canAfford}
            onClick={onHire}
          >
            Hire Team Analyst · {formatMoney(report.cost)}
          </button>
          {!report.canAfford && (
            <span className="preview-sub">Not enough cash right now.</span>
          )}
          <span className="preview-sub">Included free at Academy Lv 3.</span>
        </div>
      </div>
    );
  }

  const shownCards: TeamAnalystCard[] = compact ? report.cards.slice(0, 3) : report.cards;

  return (
    <div className="card stack" style={{ gap: 8 }}>
      <div className="card-title" style={{ marginBottom: 0 }}>
        <span className="row-wrap" style={{ gap: 6 }}>
          <Sparkles size={15} color="var(--accent-blue)" />
          <span>Team Analyst</span>
        </span>
        <span className="row-wrap" style={{ gap: 6 }}>
          <span className="badge" style={{ background: 'rgba(34, 160, 85, 0.14)', color: 'var(--accent-green)', fontSize: 10 }}>
            {report.freeReason ?? `Active S${state.season}`}
          </span>
          {compact && (
            <button type="button" className="player-link" style={{ fontSize: 12 }} onClick={() => onNavigate('club/office')}>
              Full brief ›
            </button>
          )}
        </span>
      </div>

      {!compact && report.ownerGoals.length > 0 && (
        <div className="analyst-goal-strip">
          {report.ownerGoals.map((g) => (
            <div key={g.slot} className={`analyst-goal-pill ${GOAL_CLASS[g.status]}`} title={`${g.text} — ${g.note}`}>
              {g.status === 'met' ? (
                <CheckCircle2 size={12} />
              ) : g.status === 'at_risk' ? (
                <AlertTriangle size={12} />
              ) : (
                <TrendingUp size={12} />
              )}
              <span>
                <strong>{g.slot}:</strong> {GOAL_LABEL[g.status]} · {g.note}
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="analyst-brief-list">
        {shownCards.map((c) => {
          const meta = KIND_META[c.kind];
          return (
            <div key={c.id} className={`analyst-card-item analyst-item-${c.kind}`}>
              <div className="row-wrap" style={{ justifyContent: 'space-between', gap: 6 }}>
                <span className="row-wrap" style={{ gap: 6 }}>
                  <span className={`badge ${meta.badgeClass}`}>{meta.label}</span>
                  <strong style={{ fontSize: 12.5 }}>{c.title}</strong>
                </span>
                <span className="row-wrap" style={{ gap: 4 }}>
                  {c.pid !== undefined && state.players.some((p) => p.pid === c.pid) && c.actionRoute !== `player/${c.pid}` && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      data-hover-pid={c.pid}
                      style={{ padding: '1px 6px', fontSize: 11, minHeight: 22 }}
                      onClick={() => onSelectPlayer(c.pid!)}
                    >
                      Player
                    </button>
                  )}
                  {c.actionRoute && c.actionLabel && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ padding: '1px 6px', fontSize: 11, minHeight: 22 }}
                      onClick={() => onNavigate(c.actionRoute!)}
                    >
                      {c.actionLabel}
                    </button>
                  )}
                </span>
              </div>
              <div style={{ fontSize: 12 }}>{c.detail}</div>
              {!compact && (
                <div className="preview-sub" style={{ fontSize: 11.5 }}>
                  Why: {c.why}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
