import React, { useState } from 'react';

/** One short line, with the full explanation behind a question mark. */
export const Hint: React.FC<{ short: React.ReactNode; children: React.ReactNode; className?: string }> = ({
  short,
  children,
  className = 'preview-sub',
}) => {
  const [open, setOpen] = useState(false);
  return (
    <div className={`hint ${className}`}>
      <span>{short}</span>
      <button type="button" className="hint-more" aria-expanded={open} aria-label="More about this" onClick={() => setOpen((v) => !v)}>
        ?
      </button>
      {open && <div className="hint-body">{children}</div>}
    </div>
  );
};
