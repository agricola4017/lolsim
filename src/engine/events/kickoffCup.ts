import { Player, ROLES } from '../../types';
import { TEXT } from '../../data/seasonEventText';
import { Ctx, EventModule, roster, starters } from './common';
import { exhibition } from './exhibition';

const PRIZE = 75;
const HYPE = 0.01;
const KID_AGE = 21;
const REVEAL_CHANCE = 0.5;

/** Every second year. */
const cupYear = (ctx: Ctx) => (ctx.state.season + ctx.se.seed) % 2 === 0;

/** The youngest reserve or academy player for each role, where there is one. */
function kids(ctx: Ctx, tid: number): (Player | undefined)[] {
  const pool = ctx.state.players.filter(
    (p) =>
      p.age <= KID_AGE &&
      ((p.tid === tid && p.rosterSlot >= 5) || (p.academyTid === tid && p.tid === -3 && p.age >= 17))
  );
  return ROLES.map((role) => pool.filter((p) => p.role === role).sort((a, b) => a.age - b.age || b.ratings.pot - a.ratings.pot)[0]);
}

const lineup = (ctx: Ctx, tid: number, young: boolean): Player[] => {
  const first = starters(ctx.state, tid);
  if (!young) return first;
  const bench = kids(ctx, tid);
  return first.map((p) => bench[p.rosterSlot] ?? p);
};

/** A knockout of single games between every club. */
function play(ctx: Ctx, userKids: boolean): void {
  const young = new Map(
    ctx.state.teams.map((t) => [t.tid, ctx.isAi(t.tid) ? t.strategy === 'rebuild_5y' : userKids])
  );
  let field = ctx.state.teams
    .map((t) => t.tid)
    .filter((tid) => roster(ctx.state, tid).length >= 5)
    .sort((a, b) => ctx.roll('cup', a) - ctx.roll('cup', b));
  let round = 0;
  while (field.length > 1) {
    const next: number[] = [];
    // Byes bring the field down to a power of two in the first round
    const byes = 2 ** Math.ceil(Math.log2(field.length)) - field.length;
    next.push(...field.slice(0, byes));
    const rest = field.slice(byes);
    for (let i = 0; i + 1 < rest.length; i += 2) {
      const [a, b] = [rest[i], rest[i + 1]];
      const game = exhibition(
        ctx.state,
        ctx.roll('cup', round, a, b),
        { team: ctx.team(a), players: lineup(ctx, a, young.get(a)!) },
        { team: ctx.team(b), players: lineup(ctx, b, young.get(b)!) }
      );
      next.push(game.winnerTid);
    }
    field = next;
    round++;
  }
  const winner = ctx.team(field[0]);
  winner.cash += PRIZE;
  ctx.hype(winner.tid, HYPE);
  ctx.story('kickoffCup', TEXT.kickoffCup.won(winner.name, PRIZE), winner.tid);

  if (!userKids || ctx.isAi(ctx.state.userTid)) return;
  for (const kid of kids(ctx, ctx.state.userTid)) {
    const hidden = kid?.traits?.find((t) => !t.revealed);
    if (!kid || !hidden || ctx.roll('reveal', kid.pid) >= REVEAL_CHANCE) continue;
    hidden.revealed = true;
    ctx.story('kickoffCup', TEXT.kickoffCup.reveal(kid.ign, hidden.id), ctx.state.userTid);
    break;
  }
}

export const kickoffCup: EventModule = {
  id: 'kickoffCup',
  start(ctx) {
    if (!cupYear(ctx)) return;
    const tid = ctx.state.userTid;
    if (!ctx.isAi(tid) && kids(ctx, tid).some(Boolean) && ctx.mayAsk('kickoffCup')) {
      ctx.ask({ event: 'kickoffCup', ...TEXT.kickoffCup.ask(kids(ctx, tid).flatMap((k) => k?.ign ?? [])), fallback: 'starters' });
      return;
    }
    play(ctx, false);
  },
  resolve(ctx, _q, choice) {
    play(ctx, choice === 'kids');
  },
};
