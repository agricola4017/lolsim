import React from 'react';
import { atRisk, subFor } from '../engine/events/common';
import { RACE_DAY, raceFor } from '../engine/events/race';
import { eventTools, getStandings } from '../engine/league';
import { answerQuestion, openQuestion } from '../engine/seasonEvents';
import { LeagueState } from '../types';

interface Props {
  state: LeagueState;
  onChange: (change: (state: LeagueState) => LeagueState) => void;
}

const STORIES_SHOWN = 3;

export interface SeasonEventBuzz {
  absent: string[];
  tags: string[];
  raceLines: [string, string][];
  rumours: { text: string }[];
  stories: { season: number; day: number; text: string }[];
  latest?: string;
}

/** Pure selector returning urgent match tags, absences, playoff race lines, rumours, and event stories. */
export function getSeasonEventBuzz(state: LeagueState): SeasonEventBuzz | null {
  const events = state.seasonEvents;
  if (!events) return null;
  const current = events.season === state.season;
  const regular = state.phase === 'REGULAR_SEASON';
  const stories = events.stories
    .filter((s) => s.season === state.season || (s.season === state.season - 1 && state.day === 0))
    .slice(-STORIES_SHOWN)
    .reverse();

  const race = regular && state.day >= RACE_DAY ? raceFor(state, getStandings(state)) : [];
  const names = (pick: (r: (typeof race)[number]) => boolean) =>
    race
      .filter(pick)
      .map((r) => state.teams.find((t) => t.tid === r.tid)?.abbrev)
      .filter((x): x is string => Boolean(x))
      .join(', ');
  const raceLines: [string, string][] = [
    ['Clinched', names((r) => r.clinched)] as [string, string],
    ['Must win', names((r) => r.mustWin)] as [string, string],
    ['Out', names((r) => r.out)] as [string, string],
  ].filter(([, teams]) => Boolean(teams));

  const rumours = current && regular && state.day <= 17 ? events.rumours.slice(-3).reverse() : [];
  const absent =
    current && regular
      ? events.out.flatMap((a) => {
          const p = state.players.find((x) => x.pid === a.pid && x.tid === state.userTid);
          if (!p || a.tid !== state.userTid || atRisk(state, p)) return [];
          const sub = subFor(state, p);
          return sub ? [`${p.ign} misses the next match. ${sub.ign} starts.`] : [];
        })
      : [];

  const next = regular
    ? state.schedule.find((g) => !g.played && [g.blueTid, g.redTid].includes(state.userTid))
    : undefined;
  const rival = next && (next.blueTid === state.userTid ? next.redTid : next.blueTid);
  const tags = [
    current && rival !== undefined && events.bounty.includes(rival) ? 'Bounty' : undefined,
    current && next && events.billed?.day === next.day && events.billed.tids.includes(state.userTid)
      ? 'Rivalry Week'
      : undefined,
  ].filter((x): x is string => Boolean(x));

  if (
    absent.length === 0 &&
    stories.length === 0 &&
    raceLines.length === 0 &&
    rumours.length === 0 &&
    tags.length === 0
  ) {
    return null;
  }

  const latest = absent[0] ?? stories[0]?.text ?? rumours[0]?.text;
  return { absent, tags, raceLines, rumours, stories, latest };
}

/** The one season event question waiting on the user. Nothing shows when there is none. */
export const SeasonQuestionCard: React.FC<Props> = ({ state, onChange }) => {
  const question = openQuestion(state);
  if (!question) return null;
  return (
    <div className="card">
      <div className="card-title">{question.title}</div>
      <p style={{ margin: '0 0 8px', fontSize: 13 }}>{question.text}</p>
      <div className="row-wrap">
        {question.choices.map((c) => (
          <button
            key={c.id}
            type="button"
            className="btn btn-sm"
            disabled={c.disabled}
            title={c.disabled ? 'No room for it in the budget or roster' : undefined}
            onClick={() => onChange((s) => answerQuestion(s, c.id, eventTools))}
          >
            {c.label}
          </button>
        ))}
      </div>
      <p className="preview-sub" style={{ margin: '4px 0 0' }}>
        If you leave it, the default is taken at the next match.
      </p>
    </div>
  );
};

/** What has been happening: the race, rumours and stories. Folded to its latest line until opened. */
export const SeasonEventsCard: React.FC<{ state: LeagueState; title?: string }> = ({
  state,
  title = 'Season events & rumours',
}) => {
  const buzz = getSeasonEventBuzz(state);
  if (!buzz) return null;

  return (
    <details className="card fold">
      <summary>
        <strong>{title}</strong>
        {buzz.tags.length > 0 && (
          <strong style={{ color: 'var(--accent-blue)' }}> · Next match: {buzz.tags.join(', ')}</strong>
        )}
        {buzz.latest && <span className="preview-sub"> · {buzz.latest}</span>}
      </summary>
      {buzz.absent.map((line) => (
        <p key={line} style={{ margin: '0 0 6px', fontSize: 13, fontWeight: 700 }}>
          {line}
        </p>
      ))}
      {buzz.raceLines.length > 0 && (
        <div style={{ marginBottom: 8, fontSize: 13 }}>
          <p style={{ margin: '0 0 2px', fontWeight: 700 }}>The race</p>
          {buzz.raceLines.map(([label, teams]) => (
            <p key={label} style={{ margin: 0 }}>
              <span className="preview-sub">{label}:</span> {teams}
            </p>
          ))}
        </div>
      )}
      {buzz.rumours.length > 0 && (
        <div style={{ marginBottom: 8, fontSize: 13 }}>
          <p style={{ margin: '0 0 2px', fontWeight: 700 }}>Rumours</p>
          {buzz.rumours.map((r) => (
            <p key={r.text} style={{ margin: 0 }}>
              {r.text}
            </p>
          ))}
        </div>
      )}
      {buzz.stories.map((s) => (
        <p key={`${s.season}-${s.day}-${s.text}`} style={{ margin: '0 0 4px', fontSize: 13 }}>
          <span className="preview-sub">{s.day ? `Day ${s.day}` : 'Preseason'}: </span>
          {s.text}
        </p>
      ))}
    </details>
  );
};
