import React from 'react';
import {
  historyVerdict,
  historyVsYou,
  howToGet,
  isRival,
  Line,
  matchups,
  threadsOf,
  versus,
} from '../engine/rivalView';
import { isUnseenProspect } from '../engine/origin';
import { LeagueState, Player } from '../types';

const COLUMNS: { label: string; of: (l: Line) => number | undefined; show?: (v: number) => string }[] = [
  { label: 'Age', of: (l) => l.age },
  { label: 'OVR', of: (l) => l.ovr },
  { label: 'KDA', of: (l) => l.kda, show: (v) => v.toFixed(1) },
  { label: 'Impact', of: (l) => l.impact, show: (v) => v.toFixed(0) },
  { label: 'Lane', of: (l) => l.lane },
  { label: 'Fight', of: (l) => l.fight },
  { label: 'Macro', of: (l) => l.macro },
];

/** Another club's player beside your starter in the same role, and how you could get them. */
export const VersusYours: React.FC<{ state: LeagueState; player: Player }> = ({ state, player }) => {
  if (!isRival(state, player) || isUnseenProspect(state, player)) return null;
  const { them, you } = versus(state, player);
  const cell = (line: Line, col: (typeof COLUMNS)[number], other?: Line) => {
    const v = col.of(line);
    const o = other && col.of(other);
    // Green where they are ahead of yours, red where they trail. Age isn't better either way.
    const tone = col.label === 'Age' || v === undefined || o === undefined || v === o ? undefined : v > o ? 'up' : 'down';
    return (
      <td key={col.label} className={tone}>
        {v === undefined ? '—' : col.show ? col.show(v) : v}
      </td>
    );
  };
  return (
    <div className="rival-versus">
      <div className="peek-label">{you ? `Against your ${player.role}` : `You have no starting ${player.role}`}</div>
      <div className="glance-perf">
        <table>
          <thead>
            <tr>
              <th />
              {COLUMNS.map((c) => (
                <th key={c.label}>{c.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">{them.player.ign}</th>
              {COLUMNS.map((c) => cell(them, c, you))}
            </tr>
            {you && (
              <tr className="rival-mine">
                <th scope="row">{you.player.ign}</th>
                {COLUMNS.map((c) => cell(you, c))}
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="rival-line">{howToGet(state, player)}</p>
    </div>
  );
};

/** What the player is after, and how they have done against you. */
export const RivalStory: React.FC<{ state: LeagueState; player: Player }> = ({ state, player }) => {
  if (player.tid === -2) return null;
  const rival = isRival(state, player);
  const threads = threadsOf(state, player).slice(0, 2);
  const h = rival ? historyVsYou(state, player) : undefined;
  if (threads.length === 0 && !h) return null;
  const verdict = h && historyVerdict(h);
  return (
    <div className="rival-story">
      {threads.map((t) => (
        <p key={t.kind} className="rival-line">
          <strong>{t.title}.</strong> {t.line}
        </p>
      ))}
      {h &&
        (h.games === 0 ? (
          <p className="rival-line preview-sub">You haven’t faced them yet.</p>
        ) : (
          <p className="rival-line">
            <strong>
              Won {h.wins} of {h.games} against you.
            </strong>{' '}
            {h.kda.toFixed(1)} KDA in those ({h.usualKda.toFixed(1)} overall)
            {h.mvps > 0 && ` · match MVP ${h.mvps === 1 ? 'once' : `${h.mvps} times`}`}
            {verdict && `. ${verdict}`}
          </p>
        ))}
    </div>
  );
};

/** Who to fear at a club, and which lane to go after. */
export const ClubMatchups: React.FC<{ state: LeagueState; tid: number; onPlayer: (pid: number) => void }> = ({
  state,
  tid,
  onPlayer,
}) => {
  const { threat, lane } = matchups(state, tid);
  if (state.settings.spectatorMode || tid === state.userTid) return null;
  const row = (label: string, tone: string, pid: number, ign: string, detail: string) => (
    <button type="button" className="rival-call" onClick={() => onPlayer(pid)}>
      <span className={`rival-call-tag ${tone}`}>{label}</span>
      <strong>{ign}</strong>
      <span>{detail}</span>
    </button>
  );
  const vs = (a: Line, b: Line) => {
    const impact = (l: Line) => (l.impact === undefined ? '' : `, ${l.impact.toFixed(0)} impact`);
    return `${a.ovr} OVR${impact(a)} · your ${b.player.ign} ${b.ovr}${impact(b)}`;
  };
  return (
    <div className="rival-calls">
      {threat
        ? row('Watch out', 'down', threat.them.player.pid, threat.them.player.ign, `${threat.role} · ${vs(threat.them, threat.you)}`)
        : <p className="rival-line">Nobody there is clearly ahead of your starter.</p>}
      {lane &&
        row(
          lane.ahead ? `Beat ${lane.role}` : `Softest: ${lane.role}`,
          lane.ahead ? 'up' : '',
          lane.them.player.pid,
          lane.them.player.ign,
          `lane ${lane.them.lane} · your ${lane.you.player.ign} ${lane.you.lane}`
        )}
    </div>
  );
};
