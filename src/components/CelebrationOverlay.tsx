import React, { useEffect } from 'react';
import { Award, CheckCircle2, Crown, FileSignature, Sparkles, Trophy, X } from 'lucide-react';
import { Player, Team } from '../types';
import { calcContractDemand } from '../engine/ratings';
import { formatMoney } from '../utils/format';
import { PlayerAvatar } from './PlayerAvatar';

export interface ToastBanner {
  id: number;
  kind: 'signing' | 'trade' | 'quest' | 'info';
  title: string;
  subtitle: string;
  accentColor?: string;
}

export interface CelebrationModalData {
  kind: 'playoff_qual' | 'champion' | 'worlds_champion';
  title: string;
  subtitle: string;
  detail: string;
  qualified?: boolean;
  accentColor?: string;
  actionLabel?: string;
  onAction?: () => void;
}

export interface CelebrationOverlayProps {
  toast: ToastBanner | null;
  onDismissToast: () => void;
  modal: CelebrationModalData | null;
  onDismissModal: () => void;
  // Interactive Re-Sign Expiring Contracts Event modal
  resignModalOpen: boolean;
  expiringPlayers: Player[];
  userTeam: Team;
  minContract: number;
  maxContract: number;
  payroll: number;
  salaryCap: number;
  onResignPlayer: (pid: number) => void;
  onProceedToFA: () => void;
  onCloseResignModal: () => void;
}

const CONFETTI_COLORS = ['#2563eb', '#22a055', '#f59e0b', '#a855f7', '#ef4444', '#06b6d4'];

export const CelebrationOverlay: React.FC<CelebrationOverlayProps> = ({
  toast,
  onDismissToast,
  modal,
  onDismissModal,
  resignModalOpen,
  expiringPlayers,
  userTeam,
  minContract,
  maxContract,
  payroll,
  salaryCap,
  onResignPlayer,
  onProceedToFA,
  onCloseResignModal,
}) => {
  // Auto-dismiss toasts after 3.6s
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(onDismissToast, 3600);
    return () => window.clearTimeout(t);
  }, [toast, onDismissToast]);

  return (
    <>
      {/* Animated Slide-In Signing / Trade Toast */}
      {toast && (
        <div
          key={toast.id}
          className="lolsim-toast"
          style={{ borderLeft: `4px solid ${toast.accentColor ?? 'var(--accent-green)'}` }}
          role="status"
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span
              style={{
                width: 30,
                height: 30,
                borderRadius: '50%',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: `${toast.accentColor ?? '#22a055'}22`,
                color: toast.accentColor ?? 'var(--accent-green)',
                flexShrink: 0,
              }}
            >
              {toast.kind === 'signing' ? (
                <FileSignature size={16} />
              ) : toast.kind === 'trade' ? (
                <Sparkles size={16} />
              ) : (
                <CheckCircle2 size={16} />
              )}
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 800, fontSize: 13 }}>{toast.title}</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{toast.subtitle}</div>
            </div>
            <button
              type="button"
              onClick={onDismissToast}
              style={{
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                color: 'var(--text-muted)',
                padding: 4,
              }}
              aria-label="Dismiss notification"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {/* Season End / Playoff Qualification / Championship Celebration Modal */}
      {modal && (
        <div className="lolsim-modal-backdrop" onClick={onDismissModal}>
          <div
            className="lolsim-modal-card"
            style={{ borderTop: `4px solid ${modal.accentColor ?? 'var(--accent-blue)'}` }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Subtle animated confetti burst on positive milestones */}
            {(modal.qualified !== false || modal.kind !== 'playoff_qual') && (
              <div className="lolsim-confetti-wrap" aria-hidden="true">
                {Array.from({ length: 18 }).map((_, i) => (
                  <span
                    key={i}
                    className="lolsim-confetti-dot"
                    style={{
                      left: `${5 + (i * 5.2) % 90}%`,
                      background: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
                      animationDelay: `${(i % 6) * 0.12}s`,
                      animationDuration: `${1.4 + (i % 4) * 0.3}s`,
                    }}
                  />
                ))}
              </div>
            )}

            <div style={{ textAlign: 'center', position: 'relative', zIndex: 1 }}>
              <div
                style={{
                  width: 56,
                  height: 56,
                  borderRadius: '50%',
                  margin: '0 auto 12px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: `${modal.accentColor ?? '#2563eb'}20`,
                  color: modal.accentColor ?? 'var(--accent-blue)',
                }}
              >
                {modal.kind === 'worlds_champion' ? (
                  <Crown size={28} />
                ) : modal.kind === 'champion' ? (
                  <Trophy size={28} />
                ) : (
                  <Award size={28} />
                )}
              </div>
              <h2 style={{ margin: '0 0 6px', fontSize: 22, fontWeight: 900 }}>{modal.title}</h2>
              <div style={{ fontSize: 15, fontWeight: 700, color: modal.accentColor ?? 'var(--accent-blue)' }}>
                {modal.subtitle}
              </div>
              <p style={{ margin: '10px 0 18px', fontSize: 13.5, color: 'var(--text-muted)' }}>
                {modal.detail}
              </p>

              <div className="row-wrap" style={{ justifyContent: 'center', gap: 10 }}>
                {modal.actionLabel && modal.onAction && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      modal.onAction?.();
                      onDismissModal();
                    }}
                  >
                    {modal.actionLabel}
                  </button>
                )}
                <button type="button" className="btn" onClick={onDismissModal}>
                  Continue
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Dedicated Offseason Re-Sign Expiring Contracts Event Modal */}
      {resignModalOpen && (
        <div className="lolsim-modal-backdrop" onClick={onCloseResignModal}>
          <div
            className="lolsim-modal-card"
            style={{ maxWidth: 600, borderTop: '4px solid var(--accent-amber)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="row-wrap" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
              <div className="row-wrap" style={{ gap: 8 }}>
                <FileSignature size={20} style={{ color: 'var(--accent-amber)' }} />
                <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
                  Re-Sign Expiring Contracts
                </h2>
              </div>
              <button type="button" className="btn btn-sm" onClick={onCloseResignModal}>
                <X size={14} />
              </button>
            </div>

            <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--text-muted)' }}>
              {expiringPlayers.length > 0
                ? `${expiringPlayers.length} player(s) on ${userTeam.name} have expiring contracts! Re-sign them now or let them hit Free Agency. Payroll: ${formatMoney(payroll)} / ${formatMoney(salaryCap)} cap.`
                : `All expiring contracts on ${userTeam.name} have been handled! You're ready for Free Agency.`}
            </p>

            {expiringPlayers.length > 0 && (
              <div className="stack" style={{ gap: 8, maxHeight: 310, overflowY: 'auto', marginBottom: 14 }}>
                {expiringPlayers.map((p) => {
                  const ask = calcContractDemand(p, minContract, maxContract);
                  return (
                    <div
                      key={p.pid}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        padding: '8px 10px',
                        borderRadius: 'var(--radius)',
                        border: '1px solid var(--border)',
                        background: 'var(--bg-surface-alt)',
                        flexWrap: 'wrap',
                      }}
                    >
                      <div className="cell-inline" style={{ gap: 8 }}>
                        <PlayerAvatar
                          avatar={p.avatar}
                          primaryColor={userTeam.color}
                          secondaryColor={userTeam.secondaryColor}
                          size={34}
                        />
                        <div>
                          <div style={{ fontWeight: 800, fontSize: 13.5 }}>
                            {p.ign}{' '}
                            <span style={{ fontSize: 11.5, color: 'var(--text-muted)', fontWeight: 600 }}>
                              ({p.role} · Age {p.age} · {p.ratings.ovr}/{p.ratings.pot})
                            </span>
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                            Asking: <strong>{formatMoney(ask.amount)}/yr</strong> × {ask.years}yr
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        className="btn btn-sm btn-success"
                        onClick={() => onResignPlayer(p.pid)}
                      >
                        Re-Sign ({formatMoney(ask.amount)})
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="row-wrap" style={{ justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn" onClick={onCloseResignModal}>
                Review Later
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  onCloseResignModal();
                  onProceedToFA();
                }}
              >
                Proceed to Free Agency →
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
