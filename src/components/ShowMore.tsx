import React, { useState } from 'react';

/**
 * The first rows of a long list, with a button for the rest.
 * Rows that `keep` picks (yours, usually) stay on show however far down they are.
 */
export function useShowMore<T>(
  rows: T[],
  count: number,
  keep?: (row: T) => boolean
): { shown: T[]; more: React.ReactNode } {
  const [all, setAll] = useState(false);
  const short = rows.filter((row, i) => i < count || keep?.(row));
  const hidden = rows.length - short.length;
  return {
    shown: all ? rows : short,
    more: hidden > 0 && (
      <button type="button" className="btn show-more" onClick={() => setAll(!all)}>
        {all ? 'Show fewer' : `Show ${hidden} more`}
      </button>
    ),
  };
}
