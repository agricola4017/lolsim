import { LeagueState, Team } from '../../types';
import { TEXT } from '../../data/seasonEventText';
import { EventModule, roster } from './common';

export const RUMOUR_DAYS = [15, 16];
/** How often a rumour is a real one, when there is real interest to report. */
const REAL_SHARE = 0.65;

export const rumours: EventModule = {
  id: 'rumours',
  afterDay(ctx, day) {
    const tid = ctx.state.userTid;
    if (!RUMOUR_DAYS.includes(day) || ctx.isAi(tid)) return;
    const interest = ctx.tools.tradeInterest(ctx.state);
    const heard = new Set(ctx.se.rumours.map((r) => r.fromTid));
    const fresh = interest.filter((i) => !heard.has(i.fromTid));
    const real = fresh.length > 0 && ctx.roll('rumour', day) < REAL_SHARE;
    let pick: { fromTid: number; pid: number } | undefined;
    if (real) pick = fresh[Math.floor(ctx.roll('rumourWho', day) * fresh.length)];
    else {
      const idle = ctx.state.teams.filter(
        (t) => t.tid !== tid && !heard.has(t.tid) && !interest.some((i) => i.fromTid === t.tid)
      );
      const team = idle[Math.floor(ctx.roll('rumourTeam', day) * idle.length)];
      const mine = roster(ctx.state, tid);
      const player = mine[Math.floor(ctx.roll('rumourPlayer', day) * mine.length)];
      if (team && player) pick = { fromTid: team.tid, pid: player.pid };
    }
    if (!pick) return;
    const player = ctx.state.players.find((p) => p.pid === pick.pid)!;
    ctx.se.rumours.push({ ...pick, real, text: TEXT.rumours.heard(ctx.team(pick.fromTid).name, player.ign, day) });
  },
};

/** The clubs behind real rumours come calling first, so what was heard can come true. */
export function rumouredFirst(state: LeagueState, teams: Team[]): Team[] {
  const se = state.seasonEvents;
  if (se?.season !== state.season) return teams;
  const real = new Set(se.rumours.filter((r) => r.real).map((r) => r.fromTid));
  return [...teams].sort((a, b) => Number(real.has(b.tid)) - Number(real.has(a.tid)));
}
