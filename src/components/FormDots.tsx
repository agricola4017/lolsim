import React from 'react';

/** Recent results, oldest first: tall blue for a win, short red for a loss, so colour isn't needed. */
export const FormDots: React.FC<{ results: readonly string[] }> = ({ results }) =>
  results.length === 0 ? (
    <span className="preview-sub">—</span>
  ) : (
    <span className="form-dots" role="img" aria-label={`Last ${results.length}: ${results.join(' ')}`}>
      {results.map((r, i) => (
        <b key={i} className={r === 'W' ? 'w' : 'l'} />
      ))}
    </span>
  );
