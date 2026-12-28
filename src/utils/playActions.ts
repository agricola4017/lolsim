import { clashOn } from '../engine/clash';
import { isMultiDayFaActive } from '../engine/freeAgency';
import { canSkipToFinal, finalName, waitingForMatch } from '../engine/skips';
import { userPlace, windowOpen } from '../engine/worldsPrep';
import { LeagueState } from '../types';
import { PlayAction } from '../components/PlayButton';

export interface PlayActionHandlers {
  simNextDay: () => void;
  liveSimNextGame: () => void;
  simDays: (days: number) => void;
  simToPhaseEnd: () => void;
  simToSeasonEnd: () => void;
  simToMyMatch: () => void;
  simToFinal: () => void;
  simWorldsRound: () => void;
  advancePhase: () => void;
}

/** What the Play button can do in this phase. The first action is the fallback default. */
export function getPlayActions(state: LeagueState, handlers: PlayActionHandlers): PlayAction[] {
  const skips = (): PlayAction[] => [
    ...(waitingForMatch(state)
      ? [{ id: 'next_match', label: 'To my next match', short: 'My match', run: handlers.simToMyMatch }]
      : []),
    ...(canSkipToFinal(state)
      ? [
          {
            id: 'final',
            label: `Skip to ${finalName(state)}`,
            short: state.phase === 'WORLDS_QUALIFIER' ? 'To Worlds' : 'To final',
            run: handlers.simToFinal,
          },
        ]
      : []),
  ];
  const season: PlayAction = {
    id: 'season',
    label: 'Sim to season end',
    short: 'Season end',
    run: handlers.simToSeasonEnd,
  };
  const day: PlayAction = {
    id: 'day',
    label: clashOn(state) ? 'Play the next Clash match' : 'Advance 1 day',
    short: '1 day',
    hint: 'S',
    run: handlers.simNextDay,
  };
  const live: PlayAction = {
    id: 'live',
    label: 'Watch next match',
    short: 'Watch',
    run: handlers.liveSimNextGame,
  };
  const rest = (label: string, short: string): PlayAction => ({
    id: 'phase',
    label,
    short,
    run: handlers.simToPhaseEnd,
  });

  switch (state.phase) {
    case 'PRESEASON':
      return [{ id: 'start', label: 'Start season', short: 'Start', run: handlers.advancePhase }];
    case 'REGULAR_SEASON':
      return [
        day,
        live,
        { id: 'days3', label: 'Advance 3 days', short: '3 days', run: () => handlers.simDays(3) },
        {
          id: 'days6',
          label: 'Advance 6 days',
          short: '6 days',
          hint: 'Alt+W',
          run: () => handlers.simDays(6),
        },
        rest('Sim to playoffs', 'To playoffs'),
        season,
      ];
    case 'PLAYOFFS':
      return [day, live, ...skips(), rest('Finish the playoffs', 'Finish'), season];
    case 'WORLDS_PREP':
      return [
        windowOpen(state)
          ? { id: 'next', label: 'Start the qualifier', short: 'Start', run: handlers.advancePhase }
          : userPlace(state) !== undefined
            ? { id: 'next', label: 'Open the roster window', short: 'Next', run: handlers.advancePhase }
            : { id: 'next', label: 'On to the Worlds qualifier', short: 'Next', run: handlers.advancePhase },
        season,
      ];
    case 'WORLDS_QUALIFIER':
      return [day, live, ...skips(), rest('Sim to Worlds', 'To Worlds'), season];
    case 'WORLDS':
      return [
        day,
        live,
        { id: 'round', label: 'Play the whole round', short: 'Round', run: handlers.simWorldsRound },
        ...skips(),
        season,
      ];
    case 'RESIGNING':
      return [{ id: 'next', label: 'Move on to free agency', short: 'Next', run: handlers.advancePhase }];
    case 'FREE_AGENCY':
      if (isMultiDayFaActive(state) && state.freeAgency!.day < state.freeAgency!.totalDays) {
        const fa = state.freeAgency!;
        return [
          {
            id: 'fa_day',
            label: `Next FA Day (Day ${fa.day + 1}/${fa.totalDays})`,
            short: `Day ${fa.day + 1}/${fa.totalDays}`,
            run: handlers.simNextDay,
          },
          {
            id: 'next',
            label: `Finish FA → Season ${state.season + 1}`,
            short: 'Finish FA',
            run: handlers.advancePhase,
          },
        ];
      }
      return [
        {
          id: 'next',
          label: `Advance to Season ${state.season + 1}`,
          short: 'Next',
          run: handlers.advancePhase,
        },
      ];
  }
}

export function getPlayLinks(
  state: LeagueState,
  navigate: (target: string) => void
): { label: string; run: () => void }[] {
  if (state.phase === 'PLAYOFFS') {
    return [{ label: 'Open playoffs bracket', run: () => navigate('playoffs') }];
  }
  if (state.phase === 'WORLDS_QUALIFIER') {
    return [{ label: 'Open the qualifier', run: () => navigate('playoffs') }];
  }
  if (state.phase === 'WORLDS') {
    return [{ label: 'Open Worlds bracket', run: () => navigate('playoffs') }];
  }
  if (state.phase === 'RESIGNING') {
    return [{ label: 'Re-sign expiring players', run: () => navigate('dashboard') }];
  }
  if (state.phase === 'FREE_AGENCY') {
    return [{ label: 'Browse free agents', run: () => navigate('free_agents') }];
  }
  return [];
}
