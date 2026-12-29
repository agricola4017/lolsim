import React from 'react';
import { PlayerChip } from './PlayerChip';
import { moodOf } from '../engine/mood';
import { choicesOf, isCornerstone } from '../engine/decisions';
import { importRampPenalty, importsUnlimited, isResident, RESIDENCY_YEARS } from '../engine/imports';
import { LeagueState, Player, Role } from '../types';

interface Props {
  player: Player;
  /** The slot the player fills, if it isn't their own role. */
  slot?: Role | 'BN';
  /** Small marks after the name, such as an expiring contract. */
  marks?: React.ReactNode;
  sub: React.ReactNode;
  right: React.ReactNode;
  /** A full-width line under the row, for what should be read without opening it. */
  facts?: React.ReactNode;
  /** Columns of numbers between the name and the right edge. */
  stats?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}

/** A player on one line, which opens to the details and what you can do. */
export const PlayerLine: React.FC<Props> = ({ player, slot, marks, sub, right, stats, facts, className = '', children }) => (
  <details className={`player-line ${className}`}>
    <summary data-press-pid={player.pid}>
      <PlayerChip player={player} role={slot ?? player.role} />
      <span className="player-line-text">
        <strong>{player.ign}</strong>
        {marks}
        <span className="preview-sub">{sub}</span>
      </span>
      {stats}
      <span className="player-line-right">{right}</span>
      {facts && <span className="player-line-facts">{facts}</span>}
    </summary>
    <div className="player-line-body">{children}</div>
  </details>
);

const UNHAPPY = 42;

interface Mark {
  word: string;
  color: string;
  why: string;
}

/** What needs knowing about one of a team's players. */
function marksOf(state: LeagueState, p: Player): Mark[] {
  const team = state.teams.find((t) => t.tid === p.tid);
  if (!team) return [];
  const marks: Mark[] = [];
  const reason = moodOf(state, p)?.reason;
  if (p.contract.exp <= state.season) {
    marks.push({ word: 'expiring', color: 'amber', why: 'The contract ends after this season.' });
  }
  if (p.tradeRequested) marks.push({ word: 'wants out', color: 'red', why: 'Has asked for a trade.' });
  else if ((p.happiness ?? 65) < UNHAPPY) {
    marks.push({ word: 'unhappy', color: 'red', why: reason ? `Unhappy because ${reason}.` : 'Unhappy at the club.' });
  }
  if (isCornerstone(state, p)) {
    marks.push({ word: 'cornerstone', color: 'amber', why: `Can’t be traded or released before season ${p.cornerstone!.until + 1}.` });
  }
  const choices = choicesOf(state, team);
  if (choices?.staff === 'grow' && choices.growPids?.includes(p.pid)) {
    marks.push({ word: 'staff pick', color: 'blue', why: 'The staff are working on this player, for much better odds this offseason.' });
  }
  if (team.mentorPairs.some((m) => m.mentorPid === p.pid)) {
    marks.push({ word: 'mentor', color: 'blue', why: 'Teaching a younger teammate.' });
  }
  if (team.mentorPairs.some((m) => m.menteePid === p.pid)) {
    marks.push({ word: 'learning', color: 'green', why: 'Being taught by an older teammate.' });
  }
  if (!importsUnlimited(state) && !isResident(p, team)) {
    const left = Math.max(0, RESIDENCY_YEARS - p.yearsWithTeam);
    marks.push({
      word: 'import',
      color: 'amber',
      why: `Import (${p.region}). ${left} more season${left === 1 ? '' : 's'} with ${team.abbrev} for residency.`,
    });
  }
  if (p.synergyRamp) {
    marks.push({
      word: `comms ${p.synergyRamp.games}/${p.synergyRamp.need}`,
      color: 'blue',
      why: `Adjusting to team comms (${p.synergyRamp.games} of ${p.synergyRamp.need} matches played, ${importRampPenalty(p).toFixed(1)} rating).`,
    });
  }
  return marks;
}

/** Those as small words after the name. */
export function playerMarks(state: LeagueState, p: Player): React.ReactNode {
  return marksOf(state, p).map(({ word, color, why }) => (
    <span key={word} className={`player-mark ${color}`} title={why}>
      {word}
    </span>
  ));
}

/** The same in full sentences, for the opened line. */
export const PlayerNotes: React.FC<{ state: LeagueState; player: Player }> = ({ state, player }) => {
  const marks = marksOf(state, player);
  if (marks.length === 0) return null;
  return <p style={{ margin: '0 0 8px', fontSize: 13 }}>{marks.map((m) => m.why).join(' ')}</p>;
};
