import React, { useState } from 'react';
import { EVENING_DAYS } from '../engine/evenings';
import { TRADE_DAY_LIST } from '../engine/events/days';
import { BOOTCAMP_DAYS } from '../engine/events/bootcamp';
import { REVIEW_DAYS } from '../engine/events/midseason';
import { RUMOUR_DAYS } from '../engine/events/rumours';
import { OPTIONAL_QUESTIONS } from '../engine/seasonEvents';
import { LeagueState } from '../types';

interface Pin {
  day: number;
  mark: string;
  name: string;
}

/** The dates of the season that are known ahead of time. */
function pinsOf(state: LeagueState): Pin[] {
  const se = state.seasonEvents?.season === state.season ? state.seasonEvents : undefined;
  const pins: Pin[] = [
    ...EVENING_DAYS.map((day) => ({ day, mark: 'E', name: 'Free evening' })),
    ...TRADE_DAY_LIST.map((day) => ({ day, mark: 'T', name: 'Trade day' })),
    { day: REVIEW_DAYS[0], mark: 'R', name: 'Midseason review' },
    ...RUMOUR_DAYS.slice(0, 1).map((day) => ({ day, mark: '?', name: 'Deadline rumours' })),
  ];
  if (se?.plan.slice(0, OPTIONAL_QUESTIONS).includes('bootcamp')) {
    pins.push({ day: BOOTCAMP_DAYS[0], mark: 'B', name: 'Bootcamp week' });
  }
  if (se?.billed) pins.push({ day: se.billed.day, mark: '★', name: 'Rivalry Week' });
  const last = state.schedule[state.schedule.length - 1]?.day ?? 0;
  return pins.filter((p) => p.day <= last).sort((a, b) => a.day - b.day);
}

/** The season as a strip of match days, with what is coming pinned to it. */
export const SeasonCalendar: React.FC<{ state: LeagueState }> = ({ state }) => {
  const [picked, setPicked] = useState<number | null>(null);
  if (state.phase !== 'REGULAR_SEASON' || state.settings.spectatorMode || state.schedule.length === 0) return null;
  const last = state.schedule[state.schedule.length - 1].day;
  const first = state.schedule[0].day;
  const pins = pinsOf(state);
  const next = state.schedule.find((g) => !g.played)?.day ?? last;
  const coming = pins.filter((p) => p.day >= next).slice(0, 2);
  const left = Math.max(0, OPTIONAL_QUESTIONS - (state.seasonEvents?.season === state.season ? state.seasonEvents.asked : 0));
  const chosen = picked === null ? [] : pins.filter((p) => p.day === picked);

  return (
    <div className="card season-calendar">
      <div className="card-title">Season calendar</div>
      <div className="season-strip">
        {Array.from({ length: last - first + 1 }, (_, i) => first + i).map((day) => {
          const here = pins.filter((p) => p.day === day);
          return (
            <button
              type="button"
              key={day}
              className={`season-day${day < next ? ' past' : ''}${day === next ? ' now' : ''}${here.length ? ' pinned' : ''}`}
              aria-label={`Day ${day}${here.length ? `: ${here.map((p) => p.name).join(', ')}` : ''}`}
              onClick={() => setPicked(picked === day ? null : day)}
            >
              <span className="season-mark">{here[0]?.mark ?? ''}</span>
              <span className="season-num">{day}</span>
            </button>
          );
        })}
      </div>
      <p className="preview-sub">
        {picked !== null
          ? `Day ${picked}: ${chosen.length ? chosen.map((p) => p.name).join(', ') : 'matches only'}`
          : coming.map((p) => `Day ${p.day} ${p.name.toLowerCase()}`).join(' · ') || 'Nothing else is pinned.'}
        {left > 0 && ` · up to ${left} more surprise${left === 1 ? '' : 's'}`}
      </p>
    </div>
  );
};
