import { TEXT } from '../../data/seasonEventText';
import { Ctx, EventModule } from './common';

export const TRAVEL_COST = 100;
const AI_COMFORT = 600;

function flyEarly(ctx: Ctx, tid: number): void {
  ctx.team(tid).cash -= TRAVEL_COST;
  ctx.se.edges.push({ tid, value: 1, worlds: true, event: 'travelPlan' });
  if (!ctx.isAi(tid)) ctx.story('travelPlan', TEXT.travelPlan.story(), tid);
}

/** Called when the Worlds field is set. */
export function bookTravel(ctx: Ctx): void {
  for (const entry of ctx.state.worlds?.participants ?? []) {
    const tid = entry.tid;
    if (tid === undefined || !ctx.state.teams.some((t) => t.tid === tid)) continue;
    if (ctx.isAi(tid)) {
      if (ctx.canPay(tid, AI_COMFORT)) flyEarly(ctx, tid);
    } else {
      ctx.ask({
        event: 'travelPlan',
        ...TEXT.travelPlan.ask(TRAVEL_COST, !ctx.canPay(tid, TRAVEL_COST)),
        fallback: 'normal',
      });
    }
  }
}

export const travelPlan: EventModule = {
  id: 'travelPlan',
  resolve(ctx, q, choice) {
    if (choice === 'early' && ctx.canPay(q.tid, TRAVEL_COST)) flyEarly(ctx, q.tid);
  },
};
