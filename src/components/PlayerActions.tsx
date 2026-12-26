import React, { useEffect, useState } from 'react';

export interface PlayerAction {
  label: string;
  run: () => void;
  primary?: boolean;
  /** Why it can't be done now. */
  problem?: string;
  /** Asked for before running something that can't be undone. */
  confirm?: string;
}

/** What you can do with a player, which depends on whose player they are. */
export const PlayerActions: React.FC<{ pid: number; actions: PlayerAction[] }> = ({ pid, actions }) => {
  const [asking, setAsking] = useState<string | null>(null);
  useEffect(() => setAsking(null), [pid]);
  if (actions.length === 0) return null;
  const open = actions.find((a) => a.label === asking);
  return (
    <div className="stack" style={{ gap: 6 }}>
      <div className="row-wrap" style={{ gap: 6 }}>
        {actions.map((a) => (
          <button
            key={a.label}
            type="button"
            className={`btn btn-sm ${a.primary ? 'btn-primary' : ''}`}
            aria-disabled={Boolean(a.problem)}
            title={a.problem}
            onClick={() => a.problem ? undefined : (a.confirm ? setAsking(asking === a.label ? null : a.label) : a.run())}
          >
            {a.label}
          </button>
        ))}
      </div>
      {open && (
        <div className="row-wrap" style={{ gap: 6, fontSize: 13 }}>
          <span>{open.confirm}</span>
          <button
            type="button"
            className="btn btn-sm btn-danger"
            onClick={() => {
              setAsking(null);
              open.run();
            }}
          >
            Yes, {open.label.toLowerCase()}
          </button>
          <button type="button" className="btn btn-sm" onClick={() => setAsking(null)}>
            Cancel
          </button>
        </div>
      )}
    </div>
  );
};
