import { Player } from '../../types';
import { TEXT } from '../../data/seasonEventText';
import { atRisk, Ctx, EventModule, nextDay, starters, subFor } from './common';

export const SICK_EDGE = -1.5;
export const FLU_DAYS = [2, 5, 7, 10];
const AI_CHANCE = 0.45;
/** An AI coach rests a sick starter unless the sub is this much worse. */
const AI_GAP = 6;

const candidates = (ctx: Ctx, tid: number) =>
  starters(ctx.state, tid).filter((p) => subFor(ctx.state, p) && !atRisk(ctx.state, p));

function rest(ctx: Ctx, tid: number, p: Player): void {
  const day = nextDay(ctx.state);
  if (day === undefined) return;
  ctx.se.out.push({ tid, pid: p.pid, day, reason: 'flu' });
  if (!ctx.isAi(tid)) ctx.story('fluWeek', TEXT.fluWeek.rested(p.ign, subFor(ctx.state, p)!.ign), tid);
}

function playSick(ctx: Ctx, tid: number, p: Player): void {
  ctx.se.edges.push({ tid, value: SICK_EDGE, pid: p.pid, event: 'fluWeek' });
  if (!ctx.isAi(tid)) ctx.story('fluWeek', TEXT.fluWeek.played(p.ign), tid);
}

export const fluWeek: EventModule = {
  id: 'fluWeek',
  afterDay(ctx, day) {
    if (!FLU_DAYS.includes(day)) return;
    for (const team of ctx.state.teams) {
      const ai = ctx.isAi(team.tid);
      const key = `flu:${team.tid}`;
      const due = FLU_DAYS[Math.floor(ctx.roll('fluDay', team.tid) * FLU_DAYS.length)];
      if (day < due || ctx.se.done.includes(key) || ctx.se.fired[key] === ctx.state.season - 1) continue;
      // The user's waits for a day with nothing else going on
      if (!ai && !ctx.openDay(day)) continue;
      ctx.se.done.push(key);
      if (ai ? ctx.roll(key) >= AI_CHANCE : !ctx.mayAsk('fluWeek')) continue;
      const pool = candidates(ctx, team.tid);
      const p = pool[Math.floor(ctx.roll('fluWho', team.tid) * pool.length)];
      if (!p) continue;
      ctx.se.fired[key] = ctx.state.season;
      const sub = subFor(ctx.state, p)!;
      if (!ai) {
        ctx.ask({ event: 'fluWeek', ...TEXT.fluWeek.ask(p.ign, sub.ign), fallback: 'rest', n: { pid: p.pid } });
      } else if (sub.ratings.ovr >= p.ratings.ovr - AI_GAP) rest(ctx, team.tid, p);
      else playSick(ctx, team.tid, p);
    }
  },
  resolve(ctx, q, choice) {
    const p = ctx.state.players.find((x) => x.pid === q.n.pid && x.tid === q.tid);
    if (!p) return;
    if (choice === 'play' || !subFor(ctx.state, p)) playSick(ctx, q.tid, p);
    else rest(ctx, q.tid, p);
  },
};
