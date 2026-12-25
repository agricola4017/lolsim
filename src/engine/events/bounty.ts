import { TEXT } from '../../data/seasonEventText';
import { Ctx, EventModule, regularGames } from './common';

export const BOUNTY_STREAK = 5;
export const BOUNTY_CASH = 60;
const BOUNTY_HYPE = 0.02;

export function winStreak(ctx: Ctx, tid: number): number {
  const mine = regularGames(ctx.state).filter((g) => g.blue.tid === tid || g.red.tid === tid);
  let n = 0;
  for (let i = mine.length - 1; i >= 0 && mine[i].winnerTid === tid; i--) n++;
  return n;
}

export const bounty: EventModule = {
  id: 'bounty',
  afterDay(ctx, day) {
    for (const g of regularGames(ctx.state).filter((x) => x.day === day)) {
      const loser = g.winnerTid === g.blue.tid ? g.red.tid : g.blue.tid;
      if (!ctx.se.bounty.includes(loser)) continue;
      ctx.se.bounty = ctx.se.bounty.filter((t) => t !== loser);
      const winner = ctx.team(g.winnerTid);
      winner.cash += BOUNTY_CASH;
      ctx.hype(winner.tid, BOUNTY_HYPE);
      ctx.story('bounty', TEXT.bounty.claimed(winner.name, ctx.team(loser).name, BOUNTY_CASH), winner.tid, loser);
    }
    for (const team of ctx.state.teams) {
      if (ctx.se.bounty.includes(team.tid) || winStreak(ctx, team.tid) < BOUNTY_STREAK) continue;
      ctx.se.bounty.push(team.tid);
      ctx.story('bounty', TEXT.bounty.posted(team.name, winStreak(ctx, team.tid)), team.tid);
    }
  },
};
