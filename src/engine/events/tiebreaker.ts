import { LeagueState } from '../../types';
import { TEXT } from '../../data/seasonEventText';
import { Ctx, starters, TableRow } from './common';
import { exhibition } from './exhibition';
import { teamEdge } from '../meta';
import { PLAYOFF_PLACES } from './race';

/**
 * Level on wins for the last playoff place, the two best placed of the teams on that line play one
 * game. It counts for seeding only, never for records or stats.
 */
export function tiebreaker(ctx: Ctx, edge: (tid: number, other: number) => number): void {
  if (ctx.se.tiebreaker?.season === ctx.state.season) return;
  const table = ctx.tools.standings(ctx.state);
  const [inside, outside] = [table[PLAYOFF_PLACES - 1], table[PLAYOFF_PLACES]];
  if (!inside || !outside || inside.wins !== outside.wins) return;
  for (const tid of [inside.tid, outside.tid]) if (starters(ctx.state, tid).length < 5) return;
  const full = (tid: number, other: number) => teamEdge(ctx.state, tid).season + edge(tid, other);
  const game = exhibition(
    ctx.state,
    ctx.roll('tiebreaker'),
    { team: ctx.team(inside.tid), players: starters(ctx.state, inside.tid) },
    { team: ctx.team(outside.tid), players: starters(ctx.state, outside.tid) },
    [full(inside.tid, outside.tid), full(outside.tid, inside.tid)]
  );
  const loserTid = game.winnerTid === inside.tid ? outside.tid : inside.tid;
  const [w, l] = game.blue.won ? [game.blue.kills, game.red.kills] : [game.red.kills, game.blue.kills];
  ctx.se.tiebreaker = { season: ctx.state.season, winnerTid: game.winnerTid, loserTid, score: `${w}–${l}` };
  ctx.story(
    'tiebreaker',
    TEXT.tiebreaker.story(ctx.team(game.winnerTid).name, ctx.team(loserTid).name, `${w}–${l}`),
    game.winnerTid,
    loserTid
  );
}

/** Put the tiebreaker's winner above its loser. */
export function applyTiebreaker<T extends Pick<TableRow, 'tid'>>(state: LeagueState, table: T[]): T[] {
  const played = state.seasonEvents?.tiebreaker;
  if (played?.season !== state.season) return table;
  const w = table.findIndex((t) => t.tid === played.winnerTid);
  const l = table.findIndex((t) => t.tid === played.loserTid);
  if (w < 0 || l < 0 || w < l) return table;
  const out = [...table];
  [out[w], out[l]] = [out[l], out[w]];
  return out;
}
