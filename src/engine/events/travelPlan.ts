import { TEXT } from '../../data/seasonEventText';
import { Ctx, EventModule } from './common';

export const TRAVEL_COST = 100;

function flyEarly(ctx: Ctx, tid: number): void {
  ctx.team(tid).cash -= TRAVEL_COST;
  ctx.se.edges.push({ tid, value: 1, worlds: true, event: 'travelPlan' });
  if (!ctx.isAi(tid)) ctx.story('travelPlan', TEXT.travelPlan.story(), tid);
}

/** No longer asked, since the roster window is how a club prepares. Kept for saves with the question open. */
export const travelPlan: EventModule = {
  id: 'travelPlan',
  resolve(ctx, q, choice) {
    if (choice === 'early' && ctx.canPay(q.tid, TRAVEL_COST)) flyEarly(ctx, q.tid);
  },
};
