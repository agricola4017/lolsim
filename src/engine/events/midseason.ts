import { TEXT } from '../../data/seasonEventText';
import { Player } from '../../types';
import { cheerUp } from '../memories';
import { Ctx, EventModule, regularGames, roster, starters } from './common';

/** Halfway through: every starter grades their own half, and you make one promise about the rest. */
export const REVIEW_DAYS = [12, 16];
export const PLAYOFF_PLACES = 6;

/** A player's average match score this season, or nothing if they haven't played. */
export function averageScore(ctx: Ctx, pid: number): number | undefined {
  let sum = 0;
  let n = 0;
  for (const g of regularGames(ctx.state)) {
    for (const line of [...g.blue.players, ...g.red.players]) {
      if (line.pid !== pid) continue;
      sum += line.mvpScore;
      n++;
    }
  }
  return n > 0 ? sum / n : undefined;
}

/** How a player's half went against everyone else in their role: 0 is best. */
function gradeOf(ctx: Ctx, p: Player): number {
  const mine = averageScore(ctx, p.pid);
  if (mine === undefined) return 2;
  const role = regularGames(ctx.state).flatMap((g) => [...g.blue.players, ...g.red.players]).filter((x) => x.role === p.role);
  const gap = mine - role.reduce((a, x) => a + x.mvpScore, 0) / Math.max(1, role.length);
  return gap >= 4 ? 0 : gap >= 1 ? 1 : gap >= -1 ? 2 : gap >= -4 ? 3 : 4;
}

/** Keep or break the promise made at the review. */
function settle(ctx: Ctx): void {
  const vow = ctx.se.vow;
  if (!vow) return;
  delete ctx.se.vow;
  const tid = ctx.state.userTid;
  if (vow.kind === 'playoffs') {
    const place = ctx.tools.standings(ctx.state).findIndex((t) => t.tid === tid) + 1;
    const kept = place > 0 && place <= PLAYOFF_PLACES;
    for (const p of starters(ctx.state, tid)) cheerUp(p, kept ? 5 : -6);
    ctx.hype(tid, kept ? 0.03 : -0.02);
    ctx.story('midseason', kept ? TEXT.midseason.playoffsKept : TEXT.midseason.playoffsBroken, tid);
    return;
  }
  const p = ctx.state.players.find((x) => x.pid === vow.pid && x.tid === tid);
  if (!p) return;
  const kept = p.rosterSlot < 5;
  cheerUp(p, kept ? 6 : -10);
  ctx.story('midseason', kept ? TEXT.midseason.jobKept(p.ign) : TEXT.midseason.jobBroken(p.ign), tid);
}

export const midseason: EventModule = {
  id: 'midseason',
  afterDay(ctx, day) {
    const tid = ctx.state.userTid;
    if (ctx.isAi(tid)) return;
    const last = ctx.state.schedule[ctx.state.schedule.length - 1].day;
    if (day >= last) settle(ctx);
    if (!REVIEW_DAYS.includes(day) || ctx.se.done.includes('midseason') || !ctx.openDay(day)) return;
    const five = starters(ctx.state, tid);
    if (five.length === 0) return;
    ctx.se.done.push('midseason');
    const graded = five.map((p) => ({ p, grade: gradeOf(ctx, p) }));
    const low = graded.reduce((a, b) => (b.grade > a.grade ? b : a)).p;
    ctx.ask({
      event: 'midseason',
      ...TEXT.midseason.ask(graded.map(({ p, grade }) => TEXT.midseason.grade(p.ign, grade)), low.ign),
      fallback: 'none',
      n: { pid: low.pid },
    });
  },
  resolve(ctx, q, choice) {
    if (choice === 'playoffs') {
      ctx.se.vow = { kind: 'playoffs' };
      for (const p of starters(ctx.state, q.tid)) cheerUp(p, 4);
      ctx.story('midseason', TEXT.midseason.promisedPlayoffs, q.tid);
    } else if (choice === 'back') {
      const p = ctx.state.players.find((x) => x.pid === q.n.pid && x.tid === q.tid);
      if (!p) return;
      ctx.se.vow = { kind: 'job', pid: p.pid };
      cheerUp(p, 10);
      ctx.story('midseason', TEXT.midseason.backed(p.ign), q.tid);
    } else if (choice === 'rest') {
      for (const p of roster(ctx.state, q.tid)) p.fatigue = Math.max(0, (p.fatigue ?? 0) - 20);
      ctx.story('midseason', TEXT.midseason.rested, q.tid);
    }
  },
};
