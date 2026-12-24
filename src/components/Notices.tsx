import React, { useEffect } from 'react';
import { ArrowLeftRight, CheckCircle2, FileSignature, Flame, Star, Trophy, X } from 'lucide-react';
import { Notice } from '../utils/notices';

const SHOW_MS = 7000;

const LOOK: Record<Notice['kind'], { icon: typeof X; color: string }> = {
  win: { icon: Trophy, color: 'var(--accent-green)' },
  loss: { icon: X, color: 'var(--accent-red)' },
  quest: { icon: Flame, color: 'var(--accent-amber)' },
  feat: { icon: Star, color: 'var(--accent-amber)' },
  signing: { icon: FileSignature, color: 'var(--accent-green)' },
  trade: { icon: ArrowLeftRight, color: 'var(--accent-blue)' },
  info: { icon: CheckCircle2, color: 'var(--accent-blue)' },
};

const NoticeCard: React.FC<{
  notice: Notice;
  onDismiss: (id: string) => void;
  onOpenGame: (gid: number) => void;
}> = ({ notice, onDismiss, onOpenGame }) => {
  useEffect(() => {
    const timer = window.setTimeout(() => onDismiss(notice.id), SHOW_MS);
    return () => window.clearTimeout(timer);
  }, [notice.id, onDismiss]);

  const { icon: Icon, color } = LOOK[notice.kind];
  const accent = notice.accentColor ?? color;
  const { gid } = notice;
  const text = (
    <>
      <Icon size={18} style={{ color: accent, flexShrink: 0 }} />
      <span style={{ minWidth: 0 }}>
        <span style={{ display: 'block', fontWeight: 800, fontSize: 13.5 }}>{notice.title}</span>
        <span className="notice-subtitle">{notice.subtitle}</span>
      </span>
    </>
  );

  return (
    <div className="notice-card" style={{ borderLeft: `4px solid ${accent}` }}>
      {gid !== undefined ? (
        <button
          type="button"
          className="notice-body"
          title="Open match"
          onClick={() => {
            onDismiss(notice.id);
            onOpenGame(gid);
          }}
        >
          {text}
        </button>
      ) : (
        <div className="notice-body">{text}</div>
      )}
      <button
        type="button"
        className="notice-close"
        aria-label="Dismiss notification"
        onClick={() => onDismiss(notice.id)}
      >
        <X size={14} />
      </button>
    </div>
  );
};

/** Results, quests and other news in the bottom right corner. */
export const Notices: React.FC<{
  notices: Notice[];
  onDismiss: (id: string) => void;
  onOpenGame: (gid: number) => void;
}> = ({ notices, onDismiss, onOpenGame }) => (
  <div className="notice-stack" role="status" aria-live="polite">
    {notices.map((n) => (
      <NoticeCard key={n.id} notice={n} onDismiss={onDismiss} onOpenGame={onOpenGame} />
    ))}
  </div>
);
