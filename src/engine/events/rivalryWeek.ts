import { TEXT } from '../../data/seasonEventText';
import { heatToTier } from '../rivalries';
import { Ctx, EventModule, regularGames } from './common';

/** Heat a feud needs before the league bills it, and the last day it will. */
const MIN_HEAT = 22;
const LAST_BILLING_DAY = 10;
const EXTRA_HEAT = 8;

function bill(ctx: Ctx): void {
  if (ctx.se.done.includes('rivalryWeek') || ctx.state.day > LAST_BILLING_DAY) return;
  const feuds = Object.values(ctx.state.rivalryTracker?.teamRivalries ?? {})
    .filter((r) => r.heat >= MIN_HEAT)
    .sort((a, b) => b.heat - a.heat || a.key.localeCompare(b.key));
  const hottest = feuds[0];
  if (!hottest) return;
  const meeting = ctx.state.schedule.find(
    (g) => !g.played && [g.blueTid, g.redTid].includes(hottest.tidA) && [g.blueTid, g.redTid].includes(hottest.tidB)
  );
  if (!meeting) return;
  ctx.se.done.push('rivalryWeek');
  ctx.se.billed = { day: meeting.day, tids: [hottest.tidA, hottest.tidB] };
  const [a, b] = [ctx.team(hottest.tidA), ctx.team(hottest.tidB)];
  ctx.story('rivalryWeek', TEXT.rivalryWeek.billed(a.name, b.name, meeting.day), a.tid, b.tid);
}

export const rivalryWeek: EventModule = {
  id: 'rivalryWeek',
  start: bill,
  afterDay(ctx, day) {
    const billed = ctx.se.billed;
    if (billed?.day === day) {
      delete ctx.se.billed;
      const game = regularGames(ctx.state).find(
        (g) => g.day === day && billed.tids.includes(g.blue.tid) && billed.tids.includes(g.red.tid)
      );
      if (!game) return;
      const winner = ctx.team(game.winnerTid);
      const loser = ctx.team(billed.tids.find((t) => t !== game.winnerTid)!);
      ctx.hype(winner.tid, 0.02);
      ctx.hype(loser.tid, 0.01);
      const riv = ctx.state.rivalryTracker?.teamRivalries?.[`${billed.tids[0]}-${billed.tids[1]}`];
      if (riv) {
        riv.heat = Math.min(100, riv.heat + EXTRA_HEAT);
        riv.tier = heatToTier(riv.heat);
      }
      ctx.story('rivalryWeek', TEXT.rivalryWeek.result(winner.name, loser.name), winner.tid, loser.tid);
      return;
    }
    bill(ctx);
  },
};
