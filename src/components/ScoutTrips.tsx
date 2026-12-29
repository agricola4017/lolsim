import React, { useState } from 'react';
import { Binoculars } from 'lucide-react';
import { findAnyPlayer } from '../engine/market';
import { scoutReport } from '../engine/scoutReport';
import { BRIEFS, sendScouts, TRIP_COST, tripProblem, tripsLeft, tripsThisWindow } from '../engine/scoutTrips';
import { hasBudget } from '../engine/budget';
import { LeagueState, Role, ROLES, ScoutBrief } from '../types';
import { formatMoney } from '../utils/format';

interface Props {
  state: LeagueState;
  onSend: (next: (state: LeagueState) => LeagueState) => void;
  onOpenReport: (pid: number) => void;
}

/** Send the scouts after a kind of player, and read what they brought back. */
export const ScoutTrips: React.FC<Props> = ({ state, onSend, onOpenReport }) => {
  const [role, setRole] = useState<Role | 'ANY'>('ANY');
  const [brief, setBrief] = useState<ScoutBrief>('ready');
  const left = tripsLeft(state);
  const problem = tripProblem(state, role, brief);
  const trips = tripsThisWindow(state);
  const looksFor = BRIEFS.find((b) => b.id === brief)!.looksFor;

  return (
    <div className="card">
      <div className="card-title">
        <span className="row-wrap" style={{ gap: 6 }}>
          <Binoculars size={15} />
          Send your scouts
        </span>
        <span className="preview-sub">{left} left</span>
      </div>
      <div className="row-wrap" style={{ gap: 8 }}>
        <select className="select" aria-label="Role to scout" value={role} onChange={(e) => setRole(e.target.value as Role | 'ANY')}>
          <option value="ANY">Any role</option>
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
        <select className="select" aria-label="What to look for" value={brief} onChange={(e) => setBrief(e.target.value as ScoutBrief)}>
          {BRIEFS.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="btn btn-primary"
          style={{ minHeight: 38 }}
          disabled={Boolean(problem)}
          onClick={() => onSend((prev) => sendScouts(prev, role, brief))}
        >
          {hasBudget(state) ? `Send ${formatMoney(TRIP_COST)}` : 'Send'}
        </button>
      </div>
      <p className="preview-sub" style={{ margin: '6px 0 0' }}>
        {problem ?? `${looksFor}. Three names, each with a full report.`}
      </p>

      {[...trips].reverse().map((trip, i) => (
        <div key={trips.length - i} className="stack" style={{ gap: 0, marginTop: 10 }}>
          <div className="kpi-label">
            {BRIEFS.find((b) => b.id === trip.brief)!.name}
            {trip.role !== 'ANY' && ` · ${trip.role}`}
          </div>
          {trip.pids.map((pid) => {
            const p = findAnyPlayer(state, pid);
            if (!p) return null;
            const report = scoutReport(state, p);
            return (
              <button key={pid} type="button" className="scout-pick" onClick={() => onOpenReport(pid)}>
                <span>
                  <strong>{p.ign}</strong>
                  <span className="preview-sub">
                    {' '}
                    {p.role} · {p.age}
                    {p.tid === state.userTid ? ' · yours now' : ''}
                  </span>
                  <span className="preview-sub scout-verdict">{report.verdict}</span>
                </span>
                <strong>{p.ratings.ovr}</strong>
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
};
