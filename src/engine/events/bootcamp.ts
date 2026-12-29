import { TEXT } from '../../data/seasonEventText';
import { cheerUp } from '../memories';
import { EventModule, nextMatch, roster, starters } from './common';

/** A week away: sharpen champions, pull the room together or study the next opponent. */
export const BOOTCAMP_DAYS = [9];
export const SOLOQ_MASTERY = 5;
export const SOLOQ_FATIGUE = 18;

export const bootcamp: EventModule = {
  id: 'bootcamp',
  afterDay(ctx, day) {
    const tid = ctx.state.userTid;
    if (!BOOTCAMP_DAYS.includes(day) || ctx.isAi(tid) || ctx.se.done.includes('bootcamp')) return;
    const match = nextMatch(ctx.state, tid);
    if (!match || !ctx.openDay(day) || !ctx.mayAsk('bootcamp')) return;
    ctx.se.done.push('bootcamp');
    const other = match.blueTid === tid ? match.redTid : match.blueTid;
    ctx.ask({ event: 'bootcamp', ...TEXT.bootcamp.ask(ctx.team(other).abbrev), fallback: 'stay', n: { vs: other } });
  },
  resolve(ctx, q, choice) {
    if (choice === 'soloq') {
      for (const p of starters(ctx.state, q.tid)) {
        // Their two best champions that still have room to grow
        const pool = ctx.state.champions.filter((c) => c.roles.includes(p.role) && (p.champMastery[c.id] ?? 0) < 99)
          .sort((a, b) => (p.champMastery[b.id] ?? 0) - (p.champMastery[a.id] ?? 0))
          .slice(0, 2);
        for (const c of pool) p.champMastery[c.id] = Math.min(99, (p.champMastery[c.id] ?? 55) + SOLOQ_MASTERY);
        p.fatigue = Math.min(100, (p.fatigue ?? 0) + SOLOQ_FATIGUE);
      }
      ctx.story('bootcamp', TEXT.bootcamp.soloq, q.tid);
    } else if (choice === 'retreat') {
      for (const p of roster(ctx.state, q.tid)) cheerUp(p, 8);
      ctx.story('bootcamp', TEXT.bootcamp.retreat, q.tid);
    } else if (choice === 'film') {
      ctx.se.edges.push({ tid: q.tid, vs: q.n.vs, value: 1, event: 'bootcamp' });
      ctx.story('bootcamp', TEXT.bootcamp.film(ctx.team(q.n.vs).abbrev), q.tid);
    }
  },
};
