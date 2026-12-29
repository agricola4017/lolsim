import { TEXT } from '../../data/seasonEventText';
import { Player } from '../../types';
import { swapImportProblem } from '../imports';
import { cheerUp } from '../memories';
import { averageScore } from './midseason';
import { atRisk, Ctx, EventModule, roster, starters, subFor } from './common';

/** A bench player asks for three starts. Play better than the starter did and they keep the job. */
export const PROVE_DAYS = [6, 9, 12, 16];
export const TRIAL_MATCHES = 3;
/** How far behind the starter a player can be and still have a case. */
const REACH = 10;

function swap(a: Player, b: Player): void {
  [a.rosterSlot, b.rosterSlot] = [b.rosterSlot, a.rosterSlot];
}

function candidate(ctx: Ctx, tid: number): { sub: Player; starter: Player } | undefined {
  return starters(ctx.state, tid)
    .flatMap((starter) => {
      const sub = subFor(ctx.state, starter);
      if (!sub || sub.ratings.ovr < starter.ratings.ovr - REACH || atRisk(ctx.state, starter)) return [];
      if (swapImportProblem(ctx.state, tid, starter.pid, sub.pid)) return [];
      return [{ sub, starter }];
    })
    .sort((a, b) => b.sub.ratings.ovr - b.starter.ratings.ovr - (a.sub.ratings.ovr - a.starter.ratings.ovr))[0];
}

function judge(ctx: Ctx, day: number): void {
  const trial = ctx.se.trial;
  if (!trial) return;
  const find = (pid: number) => roster(ctx.state, trial.tid).find((p) => p.pid === pid);
  const sub = find(trial.pid);
  const starter = find(trial.forPid);
  const game = ctx.state.games.find(
    (g) => g.season === ctx.state.season && g.day === day && !g.playoffs && (g.blue.tid === trial.tid || g.red.tid === trial.tid)
  );
  if (!game) return;
  // The user moved on: a player left, or the lineup was changed back by hand
  if (!sub || !starter || trial.tid !== ctx.state.userTid || sub.rosterSlot >= 5) {
    delete ctx.se.trial;
    return;
  }
  const line = [...game.blue.players, ...game.red.players].find((x) => x.pid === sub.pid);
  if (!line) return;
  trial.played++;
  trial.total += line.mvpScore;
  if (trial.played < TRIAL_MATCHES) return;
  delete ctx.se.trial;
  if (trial.total / trial.played >= trial.bar) {
    cheerUp(sub, 8);
    cheerUp(starter, -6);
    ctx.story('proveIt', TEXT.proveIt.kept(sub.ign, starter.ign), trial.tid);
  } else {
    swap(sub, starter);
    cheerUp(sub, -2);
    ctx.story('proveIt', TEXT.proveIt.back(sub.ign, starter.ign), trial.tid);
  }
}

export const proveIt: EventModule = {
  id: 'proveIt',
  afterDay(ctx, day) {
    const tid = ctx.state.userTid;
    if (ctx.isAi(tid)) return;
    judge(ctx, day);
    if (!PROVE_DAYS.includes(day) || ctx.se.done.includes('proveIt') || !ctx.openDay(day) || !ctx.mayAsk('proveIt')) return;
    const found = candidate(ctx, tid);
    if (!found) return;
    ctx.se.done.push('proveIt');
    ctx.ask({
      event: 'proveIt',
      ...TEXT.proveIt.ask(found.sub.ign, found.starter.ign),
      fallback: 'no',
      n: { pid: found.sub.pid, forPid: found.starter.pid },
    });
  },
  resolve(ctx, q, choice) {
    if (choice !== 'start') return;
    const mine = roster(ctx.state, q.tid);
    const sub = mine.find((p) => p.pid === q.n.pid);
    const starter = mine.find((p) => p.pid === q.n.forPid);
    if (!sub || !starter || sub.rosterSlot < 5 || starter.rosterSlot >= 5) return;
    if (swapImportProblem(ctx.state, q.tid, starter.pid, sub.pid)) return;
    // The mark to beat is what the starter had been doing
    const bar = averageScore(ctx, starter.pid) ?? averageScore(ctx, sub.pid) ?? 0;
    swap(sub, starter);
    ctx.se.trial = { pid: sub.pid, forPid: starter.pid, tid: q.tid, played: 0, total: 0, bar };
    ctx.story('proveIt', TEXT.proveIt.started(sub.ign, starter.ign), q.tid);
  },
};
