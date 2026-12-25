import { TEXT } from '../../data/seasonEventText';
import { teamRivalryKey, heatToTier } from '../rivalries';
import { EventModule, gamesLeft, regularGames } from './common';
import { raceStatus } from './race';

const FIRST_DAY = 15;
const EXTRA_HEAT = 8;

export const spoilers: EventModule = {
  id: 'spoilers',
  afterDay(ctx, day) {
    if (day < FIRST_DAY) return;
    const today = regularGames(ctx.state).filter((g) => g.day === day);
    const winners = new Set(today.map((g) => g.winnerTid));
    // The race as it stood before today's matches
    const before = new Map(
      raceStatus(
        ctx.state.teams.map((t) => ({
          tid: t.tid,
          wins: t.wins - (winners.has(t.tid) ? 1 : 0),
          left: gamesLeft(ctx.state, t.tid) + 1,
        }))
      ).map((r) => [r.tid, r])
    );
    for (const g of today) {
      const loserTid = g.winnerTid === g.blue.tid ? g.red.tid : g.blue.tid;
      const winner = before.get(g.winnerTid);
      const loser = before.get(loserTid);
      if (!winner?.out || !loser || loser.out || loser.clinched) continue;
      ctx.hype(g.winnerTid, 0.01);
      const riv = ctx.state.rivalryTracker?.teamRivalries?.[teamRivalryKey(g.winnerTid, loserTid)];
      if (riv) {
        riv.heat = Math.min(100, riv.heat + EXTRA_HEAT);
        riv.tier = heatToTier(riv.heat);
      }
      ctx.story('spoilers', TEXT.spoilers.story(ctx.team(g.winnerTid).name, ctx.team(loserTid).name), g.winnerTid, loserTid);
    }
  },
};
