import React from 'react';
import { Search, X } from 'lucide-react';
import { findAnyPlayer } from '../engine/market';
import { STYLE_NAMES } from '../engine/meta';
import { Phases, scoutReport } from '../engine/scoutReport';
import { potText, reportCost, reportProblem } from '../engine/scouting';
import { getRumor } from '../engine/traits';
import { LeagueState, Player } from '../types';
import { PlaystyleCard } from './PlaystyleCard';
import { formatMoney } from '../utils/format';
import { useOverlayBack } from '../utils/overlayBack';

const PHASE_NAMES: [keyof Phases, string][] = [
  ['lane', 'Lane'],
  ['fight', 'Teamfight'],
  ['macro', 'Macro'],
];

interface Props {
  state: LeagueState;
  player: Player;
  onScout: (pid: number) => void;
}

/** The body of a scouting report: what OVR doesn't say. */
export const ScoutReportBody: React.FC<Props> = ({ state, player, onScout }) => {
  const report = scoutReport(state, player);
  const rumor = report.settled ? undefined : getRumor(player);
  const own = player.tid === state.userTid || player.academyTid === state.userTid;
  const cost = reportCost(state);
  const problem = reportProblem(state, player);
  const team = state.teams.find((t) => t.tid === state.userTid);

  return (
    <div className="stack" style={{ gap: 10 }}>
      <p style={{ margin: 0, fontWeight: 700 }}>{report.verdict}</p>

      <PlaystyleCard state={state} player={player} />

      {report.habits.length > 0 && (
        <div className="stack" style={{ gap: 4 }}>
          {report.habits.map((h) => (
            <div key={h.trait.id} className="scout-habit">
              <span>
                <strong className={h.trait.good ? 'scout-good' : 'scout-bad'}>{h.trait.name}</strong>
                <span className="preview-sub"> {h.when}</span>
              </span>
              <span className={h.trait.good ? 'scout-good' : 'scout-bad'}>plays like {h.playsLike}</span>
            </div>
          ))}
        </div>
      )}
      {rumor && (
        <p className="preview-sub" style={{ margin: 0 }}>
          Rumour: {rumor.name}. {rumor.desc}. Rumours are not always right.
        </p>
      )}
      {!report.settled && !own && (
        <button
          type="button"
          className="btn btn-primary"
          style={{ minHeight: 44 }}
          disabled={Boolean(problem)}
          title={problem}
          onClick={() => onScout(player.pid)}
        >
          <Search size={14} />
          {cost > 0 ? `Scout ${formatMoney(cost)}` : 'Scout'}
        </button>
      )}
      {!report.settled && own && (
        <p className="preview-sub" style={{ margin: 0 }}>
          More may show as they play.
        </p>
      )}

      <div className="grid-3 tight">
        {PHASE_NAMES.map(([key, label]) => {
          const diff = report.starter ? report.phases[key] - report.starter.phases[key] : undefined;
          return (
            <div key={key} className="kpi-tile">
              <div className="kpi-label">{label}</div>
              <div className="kpi-val">{report.phases[key]}</div>
              {diff !== undefined && (
                <div className={`kpi-sub ${diff > 0 ? 'scout-good' : diff < 0 ? 'scout-bad' : ''}`}>
                  {diff > 0 ? `+${diff}` : diff} vs {report.starter!.ign}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <p className="preview-sub" style={{ margin: 0 }}>
        Leans {STYLE_NAMES[report.lean]}
        {team ? (report.suitsPlan ? ', which is how your club plays.' : ', and your club plays another way.') : '.'}
        {report.champions.length > 0 &&
          ` Best champions: ${report.champions.map((c) => `${c.name} ${c.mastery}`).join(', ')}.`}
      </p>
    </div>
  );
};

/** A report over the page, for players met in a list, including starters abroad who have no page. */
export const ScoutReportModal: React.FC<{
  state: LeagueState;
  pid: number | null;
  onScout: (pid: number) => void;
  onClose: () => void;
  onSelectPlayer: (pid: number) => void;
}> = ({ state, pid, onScout, onClose, onSelectPlayer }) => {
  useOverlayBack(pid !== null, onClose);
  if (pid === null) return null;
  const player = findAnyPlayer(state, pid);
  if (!player) return null;
  const hasPage = state.players.some((p) => p.pid === pid);
  return (
    <div className="lolsim-modal-backdrop" onClick={onClose}>
      <div
        className="lolsim-modal-card"
        style={{ maxWidth: 480 }}
        role="dialog"
        aria-label={`Scouting report on ${player.ign}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="card-title">
          <span>
            {player.ign}
            <span className="preview-sub">
              {' '}
              {player.role} · age {player.age} · {player.ratings.ovr} OVR · {potText(state, player)} POT
            </span>
          </span>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Close">
            <X size={14} />
          </button>
        </div>
        <ScoutReportBody state={state} player={player} onScout={onScout} />
        {hasPage && (
          <button
            type="button"
            className="btn"
            style={{ width: '100%', minHeight: 44, marginTop: 10 }}
            onClick={() => {
              onClose();
              onSelectPlayer(pid);
            }}
          >
            Full page
          </button>
        )}
      </div>
    </div>
  );
};
