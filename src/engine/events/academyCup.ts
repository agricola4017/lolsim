import { Player } from '../../types';
import { TEXT } from '../../data/seasonEventText';
import { Ctx, EventModule } from './common';

export const ACADEMY_CUP_DAY = 15;
const LUCK = 15;

const academy = (ctx: Ctx, tid: number): Player[] =>
  ctx.state.players
    .filter((p) => p.tid === -3 && p.academyTid === tid)
    .sort((a, b) => b.ratings.pot - a.ratings.pot || a.pid - b.pid);

/** Every academy sends one prospect; form on the day decides it. */
function play(ctx: Ctx, pick?: number): void {
  const entries = ctx.state.teams.flatMap((t) => {
    const squad = academy(ctx, t.tid);
    const featured = (!ctx.isAi(t.tid) && squad.find((p) => p.pid === pick)) || squad[0];
    return featured ? [{ tid: t.tid, p: featured, score: featured.ratings.ovr + ctx.roll('academy', t.tid) * LUCK }] : [];
  });
  const best = entries.sort((a, b) => b.score - a.score)[0];
  if (!best) return;
  ctx.hype(best.tid, 0.02);
  ctx.story('academyCup', TEXT.academyCup.won(ctx.team(best.tid).name, best.p.ign), best.tid);

  const mine = entries.find((e) => !ctx.isAi(e.tid));
  // Without a real budget every potential is already shown exactly
  if (!mine || !ctx.state.settings.realBudget || ctx.state.scouted?.includes(mine.p.pid)) return;
  // A scouted player's potential is shown as a narrow range
  ctx.state.scouted = [...(ctx.state.scouted ?? []), mine.p.pid];
  ctx.story('academyCup', TEXT.academyCup.learned(mine.p.ign), mine.tid);
}

export const academyCup: EventModule = {
  id: 'academyCup',
  afterDay(ctx, day) {
    if (day !== ACADEMY_CUP_DAY) return;
    const tid = ctx.state.userTid;
    const squad = academy(ctx, tid);
    if (!ctx.isAi(tid) && squad.length > 1 && ctx.openDay(day) && ctx.mayAsk('academyCup')) {
      ctx.ask({
        event: 'academyCup',
        ...TEXT.academyCup.ask(squad.map((p) => ({ id: String(p.pid), label: `${p.ign} (${p.role}, ${p.age})` }))),
        fallback: String(squad[0].pid),
      });
      return;
    }
    play(ctx);
  },
  resolve(ctx, _q, choice) {
    play(ctx, Number(choice));
  },
};
