import React, { useState } from 'react';
import { useShowMore } from './ShowMore';

export interface Column<T> {
  key: string;
  label: string;
  /** What it sorts and shades by. */
  value: (row: T) => number;
  show: (row: T) => React.ReactNode;
  /** Shade by rank among the rows. `low` when a smaller number is the better one. */
  shade?: 'high' | 'low';
  /** What the heading means. */
  help?: string;
}

export interface ColumnSet<T> {
  name: string;
  columns: Column<T>[];
}

interface Props<T> {
  rows: T[];
  sets: ColumnSet<T>[];
  id: (row: T) => React.Key;
  /** The face, name and tag at the start of a row. */
  lead: (row: T) => React.ReactNode;
  leadLabel: string;
  onOpen: (row: T) => void;
  /** A short name for a row, to name who leads each column. */
  name?: (row: T) => string;
  /** Something to press at the end of a row. */
  action?: (row: T) => React.ReactNode;
  mine?: (row: T) => boolean;
  /** Sorted by this to begin with; without one the rows stay in the order given. */
  sortBy?: string;
  /** A dashed line under this many rows, while they are in the order given. */
  cutAfter?: number;
  /** Rows before the "show more" button. */
  count?: number;
}

/** A table that fits a phone: a few numbers at a time, chosen with the chips above it. */
export function CompactTable<T>({ rows, sets, id, lead, leadLabel, onOpen, name, action, mine, sortBy, cutAfter, count = 25 }: Props<T>) {
  const [setName, setSetName] = useState(sets[0].name);
  const [sort, setSort] = useState<{ key: string; up: boolean } | null>(sortBy ? { key: sortBy, up: false } : null);
  const [help, setHelp] = useState(false);
  const columns = (sets.find((s) => s.name === setName) ?? sets[0]).columns;
  const column = sort && sets.flatMap((s) => s.columns).find((c) => c.key === sort.key);
  const sorted = column
    ? [...rows].sort((a, b) => (column.value(a) - column.value(b)) * (sort!.up ? 1 : -1))
    : rows;
  const { shown, more } = useShowMore(sorted, count, mine);

  const ranked = columns.map((c) => (c.shade ? rows.map(c.value).sort((a, b) => a - b) : undefined));
  const shade = (i: number, row: T): string => {
    const values = ranked[i];
    if (!values || values.length < 4) return '';
    const mineValue = columns[i].value(row);
    let below = 0;
    while (below < values.length && values[below] < mineValue) below++;
    let above = 0;
    while (above < values.length && values[values.length - 1 - above] > mineValue) above++;
    const share = (columns[i].shade === 'low' ? above : below) / (values.length - 1);
    return share >= 0.72 ? ' hi' : share <= 0.22 ? ' lo' : '';
  };

  const grid = {
    gridTemplateColumns: `minmax(0, 1fr) repeat(${columns.length}, minmax(44px, auto))${action ? ' 56px' : ''}`,
  };
  const helps = columns.filter((c) => c.help || name);
  const leaders = (c: Column<T>) =>
    name && rows.length >= 3
      ? [...rows]
          .sort((a, b) => (c.value(a) - c.value(b)) * (c.shade === 'low' ? 1 : -1))
          .slice(0, 3)
          .map(name)
          .join(', ')
      : '';

  return (
    <div className="ctable card">
      <div className="ctable-bar">
        {sets.length > 1 &&
          sets.map((s) => (
            <button
              key={s.name}
              type="button"
              className={`btn btn-sm${s.name === setName ? ' btn-primary' : ''}`}
              aria-pressed={s.name === setName}
              onClick={() => setSetName(s.name)}
            >
              {s.name}
            </button>
          ))}
        {helps.length > 0 && (
          <button type="button" className="btn btn-sm ctable-help" aria-expanded={help} aria-label="What these columns mean" onClick={() => setHelp((v) => !v)}>
            ?
          </button>
        )}
      </div>
      {help && (
        <ul className="ctable-legend">
          {helps.map((c) => (
            <li key={c.key}>
              <strong>{c.label}</strong> {c.help}
              {leaders(c) && <span className="ctable-leaders">{c.shade === 'low' ? 'Lowest' : 'Top'}: {leaders(c)}</span>}
            </li>
          ))}
        </ul>
      )}
      <div role="table">
        <div className="ctable-row ctable-head" style={grid} role="row">
          <button type="button" className="ctable-lead" onClick={() => setSort(null)} title="Back to the starting order">
            {leadLabel}
          </button>
          {columns.map((c) => (
            <button
              key={c.key}
              type="button"
              className="ctable-num"
              aria-sort={sort?.key === c.key ? (sort.up ? 'ascending' : 'descending') : undefined}
              onClick={() => setSort((s) => ({ key: c.key, up: s?.key === c.key ? !s.up : c.shade === 'low' }))}
            >
              {c.label}
              {sort?.key === c.key ? (sort.up ? '▴' : '▾') : ''}
            </button>
          ))}
          {action && <span />}
        </div>
        {shown.map((row, index) => (
          <div
            key={id(row)}
            role="row"
            tabIndex={0}
            className={`ctable-row${mine?.(row) ? ' mine' : ''}${!sort && cutAfter === index + 1 ? ' cut' : ''}`}
            style={grid}
            onClick={() => onOpen(row)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onOpen(row);
            }}
          >
            <span className="ctable-lead">{lead(row)}</span>
            {columns.map((c, i) => (
              <span key={c.key} className={`ctable-num${shade(i, row)}`}>
                {c.show(row)}
              </span>
            ))}
            {action && (
              <span className="ctable-action" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                {action(row)}
              </span>
            )}
          </div>
        ))}
        {rows.length === 0 && <div className="preview-sub ctable-empty">Nothing to show yet.</div>}
      </div>
      {more}
    </div>
  );
}
