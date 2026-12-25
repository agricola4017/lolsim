import { AwardRecipient, Player, ROLES, Team } from '../../types';
import { TEXT } from '../../data/seasonEventText';
import { Ctx, EventModule } from './common';
import { exhibition, mvpOf } from './exhibition';

export const SHOWMATCH_DAY = 12;
export const ALL_OUT_EDGE = -0.5;

const allStars = (ctx: Ctx) => (ctx.state.midseason?.season === ctx.state.season ? ctx.state.midseason : undefined);

function side(ctx: Ctx, list: AwardRecipient[]): Player[] {
  const named = list.flatMap((r) => ctx.state.players.find((p) => p.pid === r.pid) ?? []);
  return ROLES.flatMap((role) => named.find((p) => p.role === role) ?? []);
}

function allOut(ctx: Ctx, tid: number, hype: number): void {
  ctx.hype(tid, hype);
  ctx.se.edges.push({ tid, value: ALL_OUT_EDGE, event: 'showmatch' });
}

function play(ctx: Ctx, userAllOut: boolean): void {
  const stars = allStars(ctx);
  if (!stars) return;
  const [blue, red] = [side(ctx, stars.allStarBlue), side(ctx, stars.allStarRed)];
  if (blue.length < 5 || red.length < 5) return;
  const named = new Set([...blue, ...red].map((p) => p.tid));
  for (const tid of named) {
    if (tid < 0) continue;
    if (!ctx.isAi(tid)) {
      if (userAllOut) allOut(ctx, tid, 0.03);
    } else if (ctx.team(tid).hype < 0.45) allOut(ctx, tid, 0.02);
  }
  const base = ctx.state.teams[0];
  const shirt = (tid: number, name: string, abbrev: string): Team => ({ ...base, tid, name, abbrev, gamePlan: undefined });
  const game = exhibition(
    ctx.state,
    ctx.roll('showmatch'),
    { team: shirt(-10, 'Blue All-Stars', 'BLU'), players: blue },
    { team: shirt(-11, 'Red All-Stars', 'RED'), players: red }
  );
  const mvp = ctx.state.players.find((p) => p.pid === mvpOf(game));
  if (!mvp) return;
  if (mvp.tid >= 0) ctx.hype(mvp.tid, 0.01);
  ctx.story('showmatch', TEXT.showmatch.story(game.blue.won ? 'Blue' : 'Red', mvp.ign), mvp.tid);
}

export const showmatch: EventModule = {
  id: 'showmatch',
  afterDay(ctx, day) {
    const stars = allStars(ctx);
    if (day !== SHOWMATCH_DAY || !stars) return;
    const tid = ctx.state.userTid;
    const mine = [...stars.allStarBlue, ...stars.allStarRed].filter((r) => r.tid === tid);
    if (mine.length > 0 && !ctx.isAi(tid) && ctx.openDay(day) && ctx.mayAsk('showmatch')) {
      ctx.ask({ event: 'showmatch', ...TEXT.showmatch.ask(mine.map((r) => r.ign)), fallback: 'easy' });
      return;
    }
    play(ctx, false);
  },
  resolve(ctx, _q, choice) {
    play(ctx, choice === 'allout');
  },
};
