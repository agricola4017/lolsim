import React, { useEffect } from 'react';

export interface ConfirmDialogSpec {
  title: string;
  body: string;
  detail?: string;
  badge?: string;
  tone?: 'default' | 'warning' | 'danger';
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel?: () => void;
}

/** Accessible, themed in-app replacement for native browser confirm/alert dialogs. */
export const ConfirmModal: React.FC<{
  dialog: ConfirmDialogSpec | null;
  onClose: () => void;
}> = ({ dialog, onClose }) => {
  useEffect(() => {
    if (!dialog) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        dialog.onCancel?.();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dialog, onClose]);

  if (!dialog) return null;
  const tone = dialog.tone ?? 'default';

  const handleCancel = () => {
    dialog.onCancel?.();
    onClose();
  };

  const handleConfirm = () => {
    const fn = dialog.onConfirm;
    onClose();
    fn();
  };

  return (
    <div
      className="lolsim-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleCancel();
      }}
    >
      <div className={`lolsim-modal-card confirm-modal confirm-tone-${tone}`}>
        {dialog.badge && (
          <span className="confirm-modal-badge">{dialog.badge}</span>
        )}
        <h2 id="confirm-modal-title" className="confirm-modal-title">
          {dialog.title}
        </h2>
        <p className="confirm-modal-body">{dialog.body}</p>
        {dialog.detail && (
          <p className="confirm-modal-detail">{dialog.detail}</p>
        )}
        <div className="confirm-modal-actions">
          <button type="button" className="btn" onClick={handleCancel}>
            {dialog.cancelLabel ?? 'Cancel'}
          </button>
          <button
            type="button"
            className={`btn ${tone === 'danger' ? 'btn-danger' : 'btn-primary'}`}
            autoFocus
            onClick={handleConfirm}
          >
            {dialog.confirmLabel ?? 'Confirm'}
          </button>
        </div>
      </div>
    </div>
  );
};
