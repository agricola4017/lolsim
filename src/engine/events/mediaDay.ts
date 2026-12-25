import { TEXT } from '../../data/seasonEventText';
import { Ctx, EventModule } from './common';

const HYPE = 0.01;

/** The team the club has most heat with, or failing that the strongest of the others. */
export function topRival(ctx: Ctx, tid: number): number {
  const heat = Object.values(ctx.state.rivalryTracker?.teamRivalries ?? {})
    .filter((r) => r.heat > 0 && (r.tidA === tid || r.tidB === tid))
    .sort((a, b) => b.heat - a.heat)[0];
  if (heat) return heat.tidA === tid ? heat.tidB : heat.tidA;
  return ctx.tools.standings(ctx.state).filter((t) => t.tid !== tid).sort((a, b) => b.teamOvr - a.teamOvr)[0].tid;
}

function bold(ctx: Ctx, tid: number): void {
  const rival = topRival(ctx, tid);
  ctx.hype(tid, HYPE);
  ctx.se.edges.push({ tid: rival, vs: tid, value: 1, event: 'mediaDay' });
  if (!ctx.isAi(tid) || !ctx.isAi(rival)) {
    ctx.story('mediaDay', TEXT.mediaDay.story(ctx.team(tid).name, ctx.team(rival).name), tid, rival);
  }
}

export const mediaDay: EventModule = {
  id: 'mediaDay',
  start(ctx) {
    for (const team of ctx.state.teams) {
      if (ctx.isAi(team.tid)) {
        if (ctx.roll('media', team.tid) < (team.strategy === 'win_now' ? 0.35 : 0.15)) bold(ctx, team.tid);
        continue;
      }
      ctx.ask({ event: 'mediaDay', ...TEXT.mediaDay.ask(ctx.team(topRival(ctx, team.tid)).name), fallback: 'modest' });
    }
  },
  resolve(ctx, q, choice) {
    if (choice === 'bold') bold(ctx, q.tid);
  },
};
