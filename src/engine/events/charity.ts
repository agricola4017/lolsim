import { TEXT } from '../../data/seasonEventText';
import { Ctx, EventModule, starters } from './common';
import { exhibition, mvpOf } from './exhibition';

export const CHARITY_CASH = 75;
const CHARITY_HYPE = 0.01;
const AI_CHANCE = 0.2;
const AI_SHORT = 600;

function reward(ctx: Ctx, tid: number, choice: string): void {
  if (choice === 'cash') ctx.team(tid).cash += CHARITY_CASH;
  else ctx.hype(tid, CHARITY_HYPE);
}

function play(ctx: Ctx, tid: number, choice: string): void {
  const others = ctx.state.teams.filter((t) => t.tid !== tid && starters(ctx.state, t.tid).length === 5);
  const foe = others[Math.floor(ctx.roll('charityFoe') * others.length)];
  reward(ctx, tid, choice);
  if (!foe || starters(ctx.state, tid).length < 5) return;
  const game = exhibition(
    ctx.state,
    ctx.roll('charity'),
    { team: ctx.team(tid), players: starters(ctx.state, tid) },
    { team: foe, players: starters(ctx.state, foe.tid) }
  );
  const mvp = ctx.state.players.find((p) => p.pid === mvpOf(game));
  ctx.story('charity', TEXT.charity.story(ctx.team(game.winnerTid).name, foe.name, mvp?.ign), tid, foe.tid);
}

/** Called as free agency opens. */
export function holdCharity(ctx: Ctx): void {
  for (const team of ctx.state.teams) {
    const key = `charity:${team.tid}`;
    if (ctx.se.done.includes(key) || ctx.se.fired[key] === ctx.state.season - 1) continue;
    const ai = ctx.isAi(team.tid);
    if (ai ? ctx.roll(key) >= AI_CHANCE : !ctx.mayAsk('charity')) continue;
    ctx.se.done.push(key);
    ctx.se.fired[key] = ctx.state.season;
    if (ai) reward(ctx, team.tid, team.cash < AI_SHORT ? 'cash' : 'hype');
    else ctx.ask({ event: 'charity', ...TEXT.charity.ask(CHARITY_CASH), fallback: 'hype' });
  }
}

export const charity: EventModule = {
  id: 'charity',
  resolve(ctx, q, choice) {
    play(ctx, q.tid, choice);
  },
};
