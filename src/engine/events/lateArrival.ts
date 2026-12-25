import { Player } from '../../types';
import { TEXT } from '../../data/seasonEventText';
import { atRisk, Ctx, EventModule, nextDay, starters, subFor } from './common';

export const RUSH_COST = 50;
const AI_CHANCE = 0.1;
/** Cash an AI team wants in hand before paying to rush paperwork. */
const AI_COMFORT = 500;

/** Starters who joined this offseason and have a sub in the same role. */
const arrivals = (ctx: Ctx, tid: number): Player[] =>
  starters(ctx.state, tid).filter(
    (p) =>
      p.yearsWithTeam === 0 &&
      p.storyline.some((e) => (e.type === 'signing' || e.type === 'trade') && e.season >= ctx.state.season - 1) &&
      subFor(ctx.state, p) &&
      !atRisk(ctx.state, p)
  );

function miss(ctx: Ctx, tid: number, p: Player): void {
  const day = nextDay(ctx.state);
  if (day === undefined) return;
  ctx.se.out.push({ tid, pid: p.pid, day, reason: 'paperwork' });
  if (!ctx.isAi(tid)) ctx.story('lateArrival', TEXT.lateArrival.missed(p.ign), tid);
}

export const lateArrival: EventModule = {
  id: 'lateArrival',
  start(ctx) {
    for (const team of ctx.state.teams) {
      const ai = ctx.isAi(team.tid);
      const p = arrivals(ctx, team.tid)[0];
      if (!p) continue;
      const key = `late:${team.tid}`;
      if (ctx.se.fired[key] === ctx.state.season - 1) continue;
      if (ai ? ctx.roll(key) >= AI_CHANCE : !ctx.mayAsk('lateArrival')) continue;
      ctx.se.fired[key] = ctx.state.season;
      if (!ai) {
        ctx.ask({
          event: 'lateArrival',
          ...TEXT.lateArrival.ask(p.ign, subFor(ctx.state, p)!.ign, RUSH_COST, !ctx.canPay(team.tid, RUSH_COST)),
          fallback: 'wait',
          n: { pid: p.pid },
        });
      } else if (ctx.canPay(team.tid, AI_COMFORT)) team.cash -= RUSH_COST;
      else miss(ctx, team.tid, p);
    }
  },
  resolve(ctx, q, choice) {
    const p = ctx.state.players.find((x) => x.pid === q.n.pid && x.tid === q.tid);
    if (!p) return;
    if (choice === 'pay' && ctx.canPay(q.tid, RUSH_COST)) ctx.team(q.tid).cash -= RUSH_COST;
    else if (subFor(ctx.state, p)) miss(ctx, q.tid, p);
  },
};
