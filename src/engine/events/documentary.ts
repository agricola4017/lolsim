import { TEXT } from '../../data/seasonEventText';
import { cheerUp } from '../memories';
import { Ctx, EventModule, starters } from './common';

/** A camera crew follows one player for five matches, and the last scene decides how it lands. */
export const FILM_DAYS = [3, 6, 9, 12];
export const FILM_MATCHES = 5;
const WINS_FOR_A_HIT = 3;

function shoot(ctx: Ctx, day: number): void {
  const film = ctx.se.film;
  if (!film) return;
  const game = ctx.state.games.find(
    (g) => g.season === ctx.state.season && g.day === day && !g.playoffs && (g.blue.tid === film.tid || g.red.tid === film.tid)
  );
  if (!game) return;
  const p = ctx.state.players.find((x) => x.pid === film.pid);
  if (!p || p.tid !== film.tid || film.tid !== ctx.state.userTid) {
    delete ctx.se.film;
    return;
  }
  const box = game.blue.tid === film.tid ? game.blue : game.red;
  const line = box.players.find((x) => x.pid === p.pid);
  const won = game.winnerTid === film.tid;
  film.scenes++;
  if (won && line) film.wins++;
  ctx.story(
    'documentary',
    line ? TEXT.documentary.scene(film.scenes, p.ign, `${line.kills}/${line.deaths}/${line.assists}`, won) : TEXT.documentary.benched(film.scenes, p.ign),
    film.tid
  );
  if (film.scenes < FILM_MATCHES) return;
  const hit = film.wins >= WINS_FOR_A_HIT;
  delete ctx.se.film;
  ctx.hype(p.tid, hit ? 0.04 : -0.01);
  cheerUp(p, hit ? 6 : -8);
  ctx.story('documentary', hit ? TEXT.documentary.hit(p.ign) : TEXT.documentary.flop(p.ign), p.tid);
}

export const documentary: EventModule = {
  id: 'documentary',
  afterDay(ctx, day) {
    const tid = ctx.state.userTid;
    if (ctx.isAi(tid)) return;
    shoot(ctx, day);
    if (!FILM_DAYS.includes(day) || ctx.se.done.includes('documentary') || !ctx.openDay(day) || !ctx.mayAsk('documentary')) return;
    const picks = [...starters(ctx.state, tid)].sort((a, b) => b.ratings.ovr - a.ratings.ovr).slice(0, 3);
    if (picks.length === 0) return;
    ctx.se.done.push('documentary');
    ctx.ask({ event: 'documentary', ...TEXT.documentary.ask(picks.map((p) => ({ pid: p.pid, ign: p.ign }))), fallback: 'no' });
  },
  resolve(ctx, q, choice) {
    const p = ctx.state.players.find((x) => `p${x.pid}` === choice && x.tid === q.tid);
    if (!p) return;
    ctx.se.film = { pid: p.pid, tid: q.tid, scenes: 0, wins: 0 };
    ctx.story('documentary', TEXT.documentary.started(p.ign), q.tid);
  },
};
