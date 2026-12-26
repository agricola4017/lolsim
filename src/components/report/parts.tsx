import React from 'react';

/** Pieces the season and Worlds reviews share. */

export const Section: React.FC<{ id: string; title: string; sub?: string; children: React.ReactNode }> = ({
  id,
  title,
  sub,
  children,
}) => (
  <section id={id} className="report-section" aria-label={title}>
    <div>
      <h2>{title}</h2>
      {sub && <p className="preview-sub">{sub}</p>}
    </div>
    {children}
  </section>
);

/** Buttons that scroll to each part of a long page. */
export const Jumps: React.FC<{ to: [string, string][] }> = ({ to }) => (
  <nav className="report-jumps" aria-label="On this page">
    {to.map(([id, label]) => (
      <button
        key={id}
        type="button"
        className="btn btn-sm"
        onClick={() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
      >
        {label}
      </button>
    ))}
  </nav>
);

export const Tiles: React.FC<{ tiles: [string, React.ReactNode, React.ReactNode?][] }> = ({ tiles }) => (
  <div className="report-tiles">
    {tiles.map(([label, value, sub]) => (
      <div key={label} className="kpi-tile">
        <div className="kpi-label">{label}</div>
        <div className="kpi-val" style={{ fontSize: 18 }}>{value}</div>
        {sub && <div className="kpi-sub">{sub}</div>}
      </div>
    ))}
  </div>
);

export const Table: React.FC<{
  head: React.ReactNode[];
  /** Columns after the first are numbers unless listed here. */
  text?: number[];
  rows: { key: React.Key; mine?: boolean; cells: React.ReactNode[] }[];
}> = ({ head, text = [], rows }) => {
  const cls = (i: number) => (i === 0 ? 'sticky-col' : text.includes(i) ? undefined : 'num');
  return (
    <div className="table-wrap">
      <table className="z-table">
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={i} className={cls(i)}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className={r.mine ? 'row-user' : ''}>
              {r.cells.map((c, i) => (
                <td key={i} className={cls(i)}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export const SeasonPicker: React.FC<{ seasons: number[]; season: number; onPick: (s: number) => void }> = ({
  seasons,
  season,
  onPick,
}) =>
  seasons.length > 1 ? (
    <select className="select" aria-label="Season" value={season} onChange={(e) => onPick(Number(e.target.value))}>
      {seasons.map((s) => (
        <option key={s} value={s}>
          Season {s}
        </option>
      ))}
    </select>
  ) : null;

export const GameLink: React.FC<{ gid: number; onSelect: (gid: number) => void; children?: React.ReactNode }> = ({
  gid,
  onSelect,
  children = 'Box score',
}) => (
  <button type="button" className="player-link" onClick={() => onSelect(gid)}>
    {children}
  </button>
);
