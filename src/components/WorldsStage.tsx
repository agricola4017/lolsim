import React from 'react';
import { currentRound, isKnockedOut, isSwiss, SWISS_ROUNDS, SWISS_TARGET, swissRecord } from '../engine/worldsFormat';
import { InternationalTeam, WorldsTournament } from '../types';
import { formatWorldsSeed } from '../utils/worldsDisplay';
import { TeamLogo } from './TeamLogo';

/** Where Worlds stands: the round, how your club is doing, and all sixteen clubs by record. */
export const WorldsStage: React.FC<{ worlds: WorldsTournament; userTid: number; spectating: boolean }> = ({ worlds, userTid, spectating }) => {
  if (!isSwiss(worlds)) return null;
  const round = currentRound(worlds);
  const rows = worlds.participants
    .map((club) => ({ club, ...swissRecord(worlds, club.id), out: isKnockedOut(worlds, club.id) }))
    .sort((a, b) => b.wins - a.wins || a.losses - b.losses);
  const left = rows.filter((r) => !r.out).length;
  const mine = spectating ? undefined : rows.find((r) => r.club.tid === userTid);
  const inKnockout = round >= SWISS_ROUNDS;
  const name = worlds.series.find((s) => s.round === round)?.roundName.replace(/^Worlds /, '');

  const status = (r: (typeof rows)[number]): string => {
    if (r.club.id === worlds.championId) return 'Champions';
    if (r.wins >= SWISS_TARGET) return r.out ? 'Out in the last eight or later' : 'Through';
    return r.out ? 'Out' : '';
  };
  const yours = !mine
    ? 'Your club is not here this year.'
    : worlds.championId === mine.club.id
      ? 'You are world champions.'
      : mine.out
        ? `You went out. Your Swiss record was ${mine.wins}–${mine.losses}.`
        : mine.wins >= SWISS_TARGET
          ? 'You are in the knockout.'
          : `You are ${mine.wins}–${mine.losses}: ${SWISS_TARGET - mine.wins} more to go through, ${SWISS_TARGET - mine.losses} more and you are out.`;

  const line = (r: (typeof rows)[number], club: InternationalTeam) => (
    <li key={club.id} className={`${r.out && club.id !== worlds.championId ? 'out' : ''}${club.tid === userTid && !spectating ? ' mine' : ''}`}>
      <TeamLogo abbrev={club.abbrev} color={club.color} secondaryColor={club.secondaryColor} icon={club.icon} size={18} />
      <span className="worlds-stage-name">{club.name}</span>
      <span className="worlds-stage-seed" title={club.region}>
        {formatWorldsSeed(club)}
      </span>
      <strong title={status(r)}>
        {r.wins}–{r.losses}
      </strong>
      {/* Colour alone would not say who is through */}
      <span className="worlds-stage-mark" aria-label={status(r)}>
        {club.id === worlds.championId ? '★' : r.wins >= SWISS_TARGET && !r.out ? '✓' : r.out ? '✕' : ''}
      </span>
    </li>
  );

  return (
    <section className="worlds-stage" aria-label="Worlds standings">
      <header>
        <strong>{worlds.completed ? `${worlds.championName} won Worlds` : name}</strong>
        <span>{worlds.completed ? 'Swiss records below' : inKnockout ? `${left} clubs left` : `Round ${round + 1} of ${SWISS_ROUNDS} · ${left} clubs left`}</span>
      </header>
      {!spectating && <p>{yours}</p>}
      <ol>{(inKnockout && !worlds.completed ? rows.filter((r) => r.wins >= SWISS_TARGET) : rows).map((r) => line(r, r.club))}</ol>
      <footer>✓ through to the last eight · ✕ out</footer>
    </section>
  );
};
