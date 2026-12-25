import { TEXT } from '../../data/seasonEventText';
import { teamRivalryKey } from '../rivalries';
import { Ctx, EventModule, nextMatch } from './common';

export const SHOOT_DAYS = [10, 12, 15];
export const SHOOT_CASH = 75;
const AI_DAY = 12;
/** AI teams take the money when they are short of it. */
const AI_SHORT = 600;

/** The next opponent, if it is a match that matters: a top four side or a heated rival. */
export function bigOpponent(ctx: Ctx, tid: number): number | undefined {
  const match = nextMatch(ctx.state, tid);
  if (!match) return undefined;
  const other = match.blueTid === tid ? match.redTid : match.blueTid;
  const top = ctx.tools.standings(ctx.state).slice(0, 4).some((t) => t.tid === other);
  const heat = ctx.state.rivalryTracker?.teamRivalries?.[teamRivalryKey(tid, other)]?.heat ?? 0;
  return top || heat >= 45 ? other : undefined;
}

function take(ctx: Ctx, tid: number): void {
  ctx.team(tid).cash += SHOOT_CASH;
  ctx.se.edges.push({ tid, value: -1, event: 'sponsorShoot' });
  if (!ctx.isAi(tid)) ctx.story('sponsorShoot', TEXT.sponsorShoot.story(SHOOT_CASH), tid);
}

export const sponsorShoot: EventModule = {
  id: 'sponsorShoot',
  afterDay(ctx, day) {
    if (!SHOOT_DAYS.includes(day)) return;
    for (const team of ctx.state.teams) {
      const rival = bigOpponent(ctx, team.tid);
      if (rival === undefined) continue;
      if (ctx.isAi(team.tid)) {
        if (day === AI_DAY && team.cash < AI_SHORT && ctx.roll('shoot', team.tid) < 0.5) take(ctx, team.tid);
      } else if (!ctx.se.done.includes('sponsorShoot') && ctx.openDay(day) && ctx.mayAsk('sponsorShoot')) {
        ctx.se.done.push('sponsorShoot');
        ctx.ask({ event: 'sponsorShoot', ...TEXT.sponsorShoot.ask(ctx.team(rival).name, SHOOT_CASH), fallback: 'decline' });
      }
    }
  },
  resolve(ctx, q, choice) {
    if (choice === 'take') take(ctx, q.tid);
  },
};
