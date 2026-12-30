import React from 'react';
import { getStandings } from '../engine/league';
import { seasonStories } from '../engine/story/seasonStory';
import { getPlayerLastNStats, getTeamLastNForm } from '../engine/trends';
import { LeagueState } from '../types';
import { FormDots } from './FormDots';
import { PlayerChip } from './PlayerChip';
import { ClubMatchups } from './RivalGlance';
import { seasonRow } from './PlayerGlance';
import { TeamLogo } from './TeamLogo';

interface Props {
  state: LeagueState;
  tid: number | null;
  onClose: () => void;
  onPlayer: (pid: number) => void;
  onRoster: (tid: number) => void;
}

/** A club at a glance: form, the five, its story and how it has gone against you. */
export const TeamPeek: React.FC<Props> = ({ state, tid, onClose, onPlayer, onRoster }) => {
  const table = tid === null ? [] : getStandings(state);
  const place = table.findIndex((t) => t.tid === tid);
  const team = table[place];
  if (!team || tid === null) return null;

  const form = getTeamLastNForm(state, tid, 5);
  const five = state.players
    .filter((p) => p.tid === tid && p.rosterSlot < 5)
    .sort((a, b) => a.rosterSlot - b.rosterSlot);
  const stories = seasonStories(state, 40).filter((s) => s.tids?.includes(tid)).slice(0, 2);
  const mine = state.userTid;
  const meetings = state.games.filter(
    (g) => g.season === state.season && [g.blue.tid, g.red.tid].includes(tid) && [g.blue.tid, g.red.tid].includes(mine)
  );
  const won = meetings.filter((g) => g.winnerTid === mine).length;
  const next = state.schedule.find(
    (g) => !g.played && [g.blueTid, g.redTid].includes(tid) && [g.blueTid, g.redTid].includes(mine)
  );

  return (
    <div className="lolsim-modal-backdrop peek-backdrop" onClick={onClose}>
      <div className="lolsim-modal-card peek-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={team.name}>
        <div className="peek-head">
          <TeamLogo abbrev={team.abbrev} color={team.color} secondaryColor={team.secondaryColor} icon={team.icon} size={40} />
          <div className="peek-head-text">
            <strong>{team.name}</strong>
            <span className="preview-sub">
              {team.wins}-{team.losses} · place {place + 1} of {table.length} · strength {team.teamOvr}
            </span>
          </div>
          <FormDots results={form.results} />
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <ClubMatchups state={state} tid={tid} onPlayer={onPlayer} />
        <div className="peek-five">
          <div className="peek-row peek-row-head" aria-hidden="true">
            <span />
            <span>Player</span>
            <span>GP</span>
            <span>KDA</span>
            <span>Impact</span>
            <span>Last 5</span>
            <span>OVR</span>
          </div>
          {five.map((p) => {
            const now = seasonRow(p, state.season);
            return (
              <button type="button" className="peek-row" key={p.pid} onClick={() => onPlayer(p.pid)}>
                <PlayerChip player={p} size={38} />
                <strong>{p.ign}</strong>
                <span>{now.gp}</span>
                <span>{now.gp > 0 ? now.kda.toFixed(1) : '—'}</span>
                <span>{now.impact?.toFixed(0) ?? '—'}</span>
                <FormDots results={getPlayerLastNStats(state, p.pid, 5).games.map((g) => (g.won ? 'W' : 'L'))} />
                <strong>{p.ratings.ovr}</strong>
              </button>
            );
          })}
        </div>
        {stories.map((s) => (
          <p key={s.id} className="peek-story">
            <strong>{s.headline}</strong> {s.line}
          </p>
        ))}
        {tid !== mine && (meetings.length > 0 || next) && (
          <p className="peek-story">
            {meetings.length > 0 && `You are ${won}-${meetings.length - won} against them this season. `}
            {next && `Next meeting: day ${next.day}.`}
          </p>
        )}
        <button type="button" className="btn btn-primary" onClick={() => onRoster(tid)}>
          Open roster
        </button>
      </div>
    </div>
  );
};
