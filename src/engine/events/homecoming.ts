import { TEXT } from '../../data/seasonEventText';
import { Ctx, EventModule, regularGames, starters } from './common';

/** How good a former player has to be to count as a star. */
const STAR = 60;
const TRIBUTE_HYPE = 0.03;

function tribute(ctx: Ctx, host: number, visitor: number): void {
  ctx.hype(host, TRIBUTE_HYPE);
  ctx.se.edges.push({ tid: visitor, vs: host, value: 1, event: 'homecoming' });
}

/** The first meeting, on the next match day, of a club and a star who used to play for it. */
function look(ctx: Ctx): void {
  const day = ctx.state.schedule.find((g) => !g.played)?.day;
  if (day === undefined) return;
  const former = ctx.state.rivalryTracker?.formerTeamMap ?? {};
  for (const g of ctx.state.schedule.filter((x) => x.day === day && !x.played)) {
    for (const [host, visitor] of [[g.blueTid, g.redTid], [g.redTid, g.blueTid]]) {
      const mine = !ctx.isAi(host) || !ctx.isAi(visitor);
      const key = mine ? 'homecoming:user' : 'homecoming';
      if (ctx.se.done.includes(key)) continue;
      const met = regularGames(ctx.state).some(
        (x) => [x.blue.tid, x.red.tid].includes(host) && [x.blue.tid, x.red.tid].includes(visitor)
      );
      const star = starters(ctx.state, visitor)
        .filter((p) => p.ratings.ovr >= STAR && former[p.pid]?.includes(host))
        .sort((a, b) => b.ratings.ovr - a.ratings.ovr)[0];
      if (met || !star) continue;
      ctx.se.done.push(key);
      const club = ctx.team(host);
      if (mine) ctx.story('homecoming', TEXT.homecoming.story(star.ign, club.name, day), host, visitor);
      if (ctx.isAi(host)) {
        if (club.hype < 0.5) tribute(ctx, host, visitor);
      } else if (ctx.openDay(ctx.state.day) && ctx.mayAsk('homecoming')) {
        ctx.ask({
          event: 'homecoming',
          ...TEXT.homecoming.ask(star.ign, ctx.team(visitor).name),
          fallback: 'business',
          n: { visitor },
        });
      }
    }
  }
}

export const homecoming: EventModule = {
  id: 'homecoming',
  start: look,
  afterDay: look,
  resolve(ctx, q, choice) {
    if (choice === 'tribute') tribute(ctx, q.tid, q.n.visitor);
  },
};
