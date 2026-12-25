import { TEXT } from '../../data/seasonEventText';
import { Ctx, EventModule } from './common';

export const NEW_MONEY_CASH = 1000;
const EVERY = 6;
/** Seasons the new owner insists on winning now. */
const YEARS = 3;

/** Called before free agents are sorted out, so the money can be spent. */
export function newOwner(ctx: Ctx): void {
  if ((ctx.state.season + ctx.se.seed) % EVERY !== 0 || ctx.se.done.includes('newMoney')) return;
  ctx.se.done.push('newMoney');
  const team = ctx.state.teams
    .filter((t) => ctx.isAi(t.tid) && t.tid !== ctx.state.userTid)
    .sort((a, b) => a.hype - b.hype || a.tid - b.tid)[0];
  if (!team) return;
  team.cash += NEW_MONEY_CASH;
  ctx.hype(team.tid, 0.08);
  ctx.se.newMoney = { tid: team.tid, until: ctx.state.season + YEARS };
  keepWinNow(ctx.state);
  ctx.story('newMoney', TEXT.newMoney.story(team.name, NEW_MONEY_CASH), team.tid);
}

/** The new owner's plan outlasts the usual reviews. */
export function keepWinNow(state: Ctx['state']): void {
  const deal = state.seasonEvents?.newMoney;
  if (!deal || state.season > deal.until) return;
  const team = state.teams.find((t) => t.tid === deal.tid);
  if (team && team.strategy !== 'win_now') {
    team.strategy = 'win_now';
    team.planSince = state.season;
  }
}

export const newMoney: EventModule = { id: 'newMoney' };
