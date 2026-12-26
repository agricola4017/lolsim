import React from 'react';
import { aimProblem, AIMS, canChooseAim, describeGoal, OWNER_NAMES } from '../engine/owner';
import { LeagueState, SeasonAim } from '../types';
import { Option } from './ChoiceCards';

/** What the owner wants, what the season is for, and the last report card. */
export const OwnerCard: React.FC<{ state: LeagueState; onAim: (aim: SeasonAim) => void }> = ({ state, onAim }) => {
  const owner = state.owner;
  // The job offers are on Home's own screen
  if (!owner || state.settings.spectatorMode || owner.jobOffers) return null;

  const meeting = owner.meeting?.season === state.season ? owner.meeting : undefined;
  const report = owner.reports[owner.reports.length - 1];
  const open = canChooseAim(state);

  return (
    <div className="card">
      <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between' }}>
        <span>{open ? 'What is this season for?' : OWNER_NAMES[owner.type]}</span>
        <span className="preview-sub">Job security {owner.security}/100</span>
      </div>
      {meeting && open && (
        <>
          {(Object.keys(AIMS) as SeasonAim[]).map((aim) => (
            <Option key={aim} {...AIMS[aim]} problem={aimProblem(state, aim)} onPick={() => onAim(aim)} />
          ))}
          <p className="preview-sub" style={{ margin: '8px 0 0' }}>
            Once chosen, it stands for the season. Leave it and you compete.
          </p>
        </>
      )}
      {meeting?.aim && (
        <p style={{ margin: '0 0 6px', fontSize: 13 }}>
          <strong>This season: {AIMS[meeting.aim].name}.</strong> {AIMS[meeting.aim].gives} {AIMS[meeting.aim].costs}
        </p>
      )}
      {meeting && (
        <ul className="preview-list">
          {(
            [
              ['A must', meeting.imperative],
              ['Team goal', meeting.teamGoal],
              ['Player goal', meeting.playerGoal],
            ] as const
          ).map(([label, goal]) => (
            <li key={label}>
              <strong style={{ minWidth: 90 }}>{label}</strong>
              <span>{describeGoal(state, goal)}</span>
            </li>
          ))}
        </ul>
      )}
      {owner.patience && (
        <p className="preview-sub">
          {owner.patience > 1 ? 'The owner is being patient.' : 'Patience is over: a tougher target this year.'}
        </p>
      )}
      {report && (
        <p className="preview-sub" style={{ marginTop: 8 }}>
          Season {report.season} report card: <strong>{report.grade}</strong> ({report.score}). Results{' '}
          {report.results}/30, players {report.players}/20, must and goals {report.goals}/30, {report.aim ? 'season aim' : 'promises'}{' '}
          {report.promises}/20.{report.imperativeMet ? '' : ' You missed the must, which limits the grade to a D.'}
        </p>
      )}
    </div>
  );
};
