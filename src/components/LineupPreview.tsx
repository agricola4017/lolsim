import React from 'react';
import { clubRivals, duel, recordVs } from '../engine/clubRivals';
import { expectedSeats, firstFive, Seat } from '../engine/expectedFive';
import { getRoleFitMultiplier } from '../engine/ratings';
import { isUnseenProspect } from '../engine/origin';
import { openQuestion } from '../engine/seasonEvents';
import { FinalStakes } from './story/Chapters';
import { wearPercent, workload } from '../engine/workload';
import { LeagueState, Player, ROLES } from '../types';

/** A five's strength, counted the way a club's OVR is. */
const strength = (five: Player[]) =>
  Math.round(five.reduce((sum, p, seat) => sum + p.ratings.ovr * getRoleFitMultiplier(p, ROLES[seat]), 0) / five.length);

/** The two clubs in the user's next match, the user's first. */
function nextMatch(state: LeagueState): [number, number] | undefined {
  const mine = (a: number, b: number) => a === state.userTid || b === state.userTid;
  let pair: [number, number] | undefined;
  if (state.phase === 'REGULAR_SEASON') {
    const game = state.schedule.find((g) => !g.played && mine(g.blueTid, g.redTid));
    pair = game && [game.blueTid, game.redTid];
  } else if (state.phase === 'PLAYOFFS' || state.phase === 'WORLDS_QUALIFIER') {
    const list = state.phase === 'PLAYOFFS' ? state.playoffs : state.qualifier?.series;
    const series = list?.find((s) => s.winnerTid === undefined && mine(s.highSeedTid, s.lowSeedTid));
    pair = series && [series.highSeedTid, series.lowSeedTid];
  }
  if (!pair || pair.some((tid) => tid < 0)) return undefined;
  return pair[0] === state.userTid ? pair : [pair[1], pair[0]];
}

/** Both line-ups for the next match, with substitutes marked, before it is played. */
export const LineupPreview: React.FC<{ state: LeagueState; onSelectPlayer: (pid: number) => void }> = ({
  state,
  onSelectPlayer,
}) => {
  if (state.settings.spectatorMode) return null;
  const pair = nextMatch(state);
  if (!pair) return null;
  const sides = pair.map((tid) => ({
    tid,
    abbrev: state.teams.find((t) => t.tid === tid)?.abbrev ?? '???',
    seats: expectedSeats(state, tid),
    full: firstFive(state, tid),
  }));
  if (sides.some((s) => s.seats.length < 5 || s.full.length < 5)) return null;

  const rating = (p: Player) => (p.tid !== state.userTid && isUnseenProspect(state, p) ? '?' : p.ratings.ovr);
  const cell = ({ player, inFor }: Seat, against?: Player) => {
    const faced = against && duel(state, player, against);
    const worn = wearPercent(workload(state, player).wear);
    return (
      <div key={player.pid} className="lineup-cell">
        <button type="button" className="player-link" onClick={() => onSelectPlayer(player.pid)}>
          {player.ign}
        </button>{' '}
        <span className="lineup-rating">{rating(player)}</span>
        {inFor && (
          <span className="lineup-note">
            <span className="player-mark blue">SUB</span> for {inFor.ign} {rating(inFor)}
          </span>
        )}
        {faced && (
          <span className="lineup-note">
            {faced.wins}–{faced.losses} against {against!.ign}
          </span>
        )}
        {worn > 0 && <span className="lineup-note player-mark red">Worn −{worn}%</span>}
      </div>
    );
  };
  const nobodyOut = sides.every((s) => s.seats.every((seat) => !seat.inFor));
  const pending = openQuestion(state)?.event;
  const record = recordVs(state, pair[1]);
  const rival = clubRivals(state, 1)[0]?.tid === pair[1];
  const final = state.phase === 'PLAYOFFS' && state.playoffs.some((s) => s.round === 2 && s.winnerTid === undefined && pair.includes(s.highSeedTid) && pair.includes(s.lowSeedTid));

  return (
    <section className="lineup-preview" aria-label="Lineups for the next match">
      {final && <FinalStakes state={state} pair={pair} />}
      {record && (
        <div className={rival ? 'lineup-short' : 'preview-sub'}>
          {rival ? 'Rival match. ' : ''}You are {record.wins}–{record.losses} against them.
        </div>
      )}
      <div className="lineup-grid">
        <span />
        {sides.map((s) => {
          const now = strength(s.seats.map((seat) => seat.player));
          const full = strength(s.full);
          return (
            <div key={s.tid} className="lineup-head">
              <strong>
                {s.abbrev}
                {s.tid === state.userTid ? ' (you)' : ''}
              </strong>
              <span className={s.seats.some((seat) => seat.inFor) ? 'lineup-short' : 'preview-sub'}>
                {s.seats.some((seat) => seat.inFor) ? `OVR ${now}, full five ${full}` : `OVR ${now}, full five`}
              </span>
            </div>
          );
        })}
        {ROLES.map((role, seat) => (
          <React.Fragment key={role}>
            <span className="lineup-role">{role}</span>
            {cell(sides[0].seats[seat], sides[1].seats[seat].player)}
            {cell(sides[1].seats[seat])}
          </React.Fragment>
        ))}
      </div>
      {nobodyOut && <div className="preview-sub">Both clubs play their full five.</div>}
      {(pending === 'fluWeek' || pending === 'lateArrival') && (
        <div className="preview-sub">A choice waiting on you can still change your five.</div>
      )}
    </section>
  );
};
