import React from 'react';
import { AlertCircle, CheckCircle2 } from 'lucide-react';

export interface Flash {
  ok: boolean;
  text: string;
}

/** What the last button did. Stays in view while the page scrolls. */
export const FlashBanner: React.FC<{ flash: Flash | null; onDismiss: () => void }> = ({
  flash,
  onDismiss,
}) => {
  if (!flash) return null;
  const Icon = flash.ok ? CheckCircle2 : AlertCircle;
  return (
    <div
      role="status"
      className="card flash-banner"
      style={{
        background: flash.ok ? 'var(--row-success)' : 'var(--row-danger)',
        borderColor: flash.ok ? 'var(--accent-green)' : 'var(--accent-red)',
      }}
    >
      <Icon size={16} color={flash.ok ? 'var(--accent-green)' : 'var(--accent-red)'} />
      <span style={{ fontWeight: 600, flex: 1 }}>{flash.text}</span>
      <button type="button" className="btn btn-sm" onClick={onDismiss}>
        Dismiss
      </button>
    </div>
  );
};
