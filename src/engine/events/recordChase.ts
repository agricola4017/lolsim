import { Player } from '../../types';
import { TEXT } from '../../data/seasonEventText';
import { Ctx, EventModule, gamesLeft, gamesPlayed } from './common';

export const RECORD_DAY = 18;
/** How close to the record counts as chasing it. */
const NEAR = 0.85;

const kills = (p: Player, season: number) =>
  p.stats.filter((s) => s.season === season && !s.playoffs).reduce((n, s) => n + s.kills, 0);

/** Most kills and most wins in any earlier regular season. */
export function seasonRecords(ctx: Ctx): { kills: number; wins: number } {
  const past = new Set(ctx.state.players.flatMap((p) => p.stats.map((s) => s.season)));
  past.delete(ctx.state.season);
  let best = 0;
  for (const p of ctx.state.players) for (const season of past) best = Math.max(best, kills(p, season));
  const wins = Math.max(0, ...ctx.state.teams.flatMap((t) => t.history.map((h) => (h.season < ctx.state.season ? h.wins : 0))));
  return { kills: best, wins };
}

function once(ctx: Ctx, key: string, run: () => void): void {
  if (ctx.se.done.includes(key)) return;
  ctx.se.done.push(key);
  run();
}

export const recordChase: EventModule = {
  id: 'recordChase',
  afterDay(ctx, day) {
    if (day < RECORD_DAY) return;
    const record = seasonRecords(ctx);
    // No finished season, no record to chase
    if (record.wins === 0 || record.kills === 0) return;

    const leader = ctx.state.players
      .filter((p) => p.tid >= 0)
      .map((p) => ({ p, k: kills(p, ctx.state.season) }))
      .sort((a, b) => b.k - a.k)[0];
    if (leader) {
      const { p, k } = leader;
      const pace = k + (k / Math.max(1, gamesPlayed(ctx.state, p))) * gamesLeft(ctx.state, p.tid);
      if (k > record.kills) {
        once(ctx, 'record:kills', () => {
          ctx.hype(p.tid, 0.01);
          ctx.story('recordChase', TEXT.recordChase.killsFell(p.ign, record.kills), p.tid);
        });
      } else if (k >= record.kills * NEAR && pace > record.kills) {
        once(ctx, 'chase:kills', () =>
          ctx.story('recordChase', TEXT.recordChase.killsNear(p.ign, record.kills - k + 1), p.tid)
        );
      }
    }
    for (const team of ctx.state.teams) {
      if (team.wins > record.wins) {
        once(ctx, 'record:wins', () => {
          ctx.hype(team.tid, 0.01);
          ctx.story('recordChase', TEXT.recordChase.winsFell(team.name, record.wins), team.tid);
        });
      } else if (team.wins >= record.wins * NEAR && team.wins + gamesLeft(ctx.state, team.tid) > record.wins) {
        once(ctx, `chase:wins`, () =>
          ctx.story('recordChase', TEXT.recordChase.winsNear(team.name, record.wins - team.wins + 1), team.tid)
        );
      }
    }
  },
};
