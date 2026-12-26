import React from 'react';

/** A card folded to one line until it is opened. */
export const Fold: React.FC<{ title: string; note?: string; children: React.ReactNode }> = ({ title, note, children }) => (
  <details className="card fold">
    <summary>
      <strong>{title}</strong>
      {note && <span className="preview-sub"> · {note}</span>}
    </summary>
    {children}
  </details>
);
