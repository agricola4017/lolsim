import React, { useState } from 'react';
import {
  ANALYSTS,
  AnalystDesk,
  combineOdds,
  explainPick,
  getAnalystOdds,
  getOddsFor,
  isUpset,
} from '../engine/analysts';
import { GameRecord, LeagueState } from '../types';

interface Props {
  state: LeagueState;
  blueTid: number;
  redTid: number;
  /** The finished match, which keeps the numbers given before it was played. */
  game?: GameRecord;
  /** Today's desk, for matches still to be played. */
  desk: AnalystDesk;
}

/** "Analysts give ABC 35%", opening to each analyst's number and reason. */
export const AnalystOddsLine: React.FC<Props> = ({ state, blueTid, redTid, game, desk }) => {
  const [open, setOpen] = useState(false);
  const odds = game ? game.analystOdds : getAnalystOdds(desk, blueTid, redTid);
  if (!odds) return null;

  // Speak about the user's team in its matches, and about the underdog in the others
  const blueChance = combineOdds(odds);
  const subject =
    blueTid === state.userTid
      ? blueTid
      : redTid === state.userTid
        ? redTid
        : blueChance <= 50
          ? blueTid
          : redTid;
  const other = subject === blueTid ? redTid : blueTid;
  const abbrev = (tid: number) => state.teams.find((t) => t.tid === tid)?.abbrev ?? '???';
  const forSubject = (blue: number) => (subject === blueTid ? blue : 100 - blue);
  const chance = game ? getOddsFor(game, subject)! : forSubject(blueChance);

  return (
    <div className="analyst-odds">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        Analysts {game ? 'gave' : 'give'} {abbrev(subject)} {chance}%
      </button>
      {game && isUpset(game) && <span className="badge upset-badge">Upset</span>}
      {open && (
        <ul>
          {ANALYSTS.map((analyst, i) => {
            const pick = forSubject(odds[i]);
            const favourite = pick >= 50 ? subject : other;
            return (
              <li key={analyst.id}>
                <strong>
                  {analyst.name} · {abbrev(subject)} {pick}%
                </strong>
                {/* A finished match keeps its numbers, but today's reasons would not fit it */}
                {!game && (
                  <span>{explainPick(desk, analyst, favourite, favourite === subject ? other : subject)}</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
