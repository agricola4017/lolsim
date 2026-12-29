import { TEXT } from '../../data/seasonEventText';
import { cheerUp } from '../memories';
import { Ctx, EventModule, starters } from './common';
import { bigOpponent } from './sponsorShoot';

/** A rival's star says something about one of yours, a day before it can be settled on the Rift. */
export const CALL_DAYS = [9, 12, 16, 19];
const best = (ctx: Ctx, tid: number) => [...starters(ctx.state, tid)].sort((a, b) => b.ratings.ovr - a.ratings.ovr)[0];

/** Once the match they were answering for is played, the winner of the argument is clear. */
function afterwards(ctx: Ctx, day: number): void {
  const talk = ctx.se.callout;
  if (!talk) return;
  const game = ctx.state.games.find(
    (g) => g.season === ctx.state.season && g.day === day && [g.blue.tid, g.red.tid].includes(talk.tid) && [g.blue.tid, g.red.tid].includes(talk.vs)
  );
  if (!game) return;
  delete ctx.se.callout;
  const p = ctx.state.players.find((x) => x.pid === talk.pid && x.tid === talk.tid);
  if (!p) return;
  const won = game.winnerTid === talk.tid;
  cheerUp(p, won ? 8 : -8);
  ctx.hype(talk.tid, won ? 0.02 : 0);
  ctx.story('calledOut', won ? TEXT.calledOut.backedIt(p.ign) : TEXT.calledOut.ate(p.ign), talk.tid);
}

export const calledOut: EventModule = {
  id: 'calledOut',
  afterDay(ctx, day) {
    const tid = ctx.state.userTid;
    if (ctx.isAi(tid)) return;
    afterwards(ctx, day);
    if (!CALL_DAYS.includes(day) || ctx.se.done.includes('calledOut') || !ctx.openDay(day)) return;
    const rival = bigOpponent(ctx, tid);
    if (rival === undefined || !ctx.mayAsk('calledOut')) return;
    const star = best(ctx, rival);
    const target = best(ctx, tid);
    if (!star || !target) return;
    ctx.se.done.push('calledOut');
    ctx.ask({
      event: 'calledOut',
      ...TEXT.calledOut.ask(star.ign, ctx.team(rival).abbrev, target.ign),
      fallback: 'quiet',
      n: { vs: rival, pid: target.pid },
    });
  },
  resolve(ctx, q, choice) {
    const p = ctx.state.players.find((x) => x.pid === q.n.pid && x.tid === q.tid);
    if (!p) return;
    if (choice === 'answer') {
      ctx.hype(q.tid, 0.02);
      ctx.se.edges.push({ tid: q.n.vs, vs: q.tid, value: 1, event: 'calledOut' });
      ctx.story('calledOut', TEXT.calledOut.answered(ctx.team(q.n.vs).abbrev), q.tid, q.n.vs);
    } else if (choice === 'let') {
      ctx.se.edges.push({ tid: q.tid, vs: q.n.vs, value: 1, pid: p.pid, event: 'calledOut' });
      ctx.se.callout = { pid: p.pid, tid: q.tid, vs: q.n.vs };
      ctx.story('calledOut', TEXT.calledOut.theirs(p.ign), q.tid, q.n.vs);
    }
  },
};
