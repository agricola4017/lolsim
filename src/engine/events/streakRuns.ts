import { TEXT } from '../../data/seasonEventText';
import { EventModule, regularGames } from './common';

/** Too early for a perfect record to mean much. */
const FIRST_DAY = 4;

export const streakRuns: EventModule = {
  id: 'streakRuns',
  afterDay(ctx, day) {
    if (day < FIRST_DAY) return;
    const today = regularGames(ctx.state).filter((g) => g.day === day);
    const lost = new Set(today.map((g) => (g.winnerTid === g.blue.tid ? g.red.tid : g.blue.tid)));
    const won = new Set(today.map((g) => g.winnerTid));
    for (const kind of ['unbeaten', 'winless'] as const) {
      if (ctx.se.done.includes(kind)) continue;
      const broke = kind === 'unbeaten' ? lost : won;
      const perfect = ctx.state.teams.filter((t) => (kind === 'unbeaten' ? t.losses : t.wins) === 0);
      // Teams that were perfect until today
      const ended = ctx.state.teams.filter(
        (t) => broke.has(t.tid) && (kind === 'unbeaten' ? t.losses : t.wins) === 1
      );
      if (perfect.length > 0 || ended.length === 0) continue;
      ctx.se.done.push(kind);
      const names = ended.map((t) => t.name).join(' and ');
      ctx.story('streakRuns', TEXT.streakRuns[kind](names, day), ...ended.map((t) => t.tid));
    }
  },
};
