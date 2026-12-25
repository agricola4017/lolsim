import { PlayoffSeries } from '../../types';
import { TEXT } from '../../data/seasonEventText';
import { Ctx, EventModule } from './common';

/** The #1 seed chooses its semifinal once both quarterfinals are done. */

const bySuffix = (ctx: Ctx, suffix: string) => ctx.state.playoffs.find((s) => s.id.endsWith(`-${suffix}`));

function insult(ctx: Ctx, tid: number, series: PlayoffSeries): void {
  ctx.se.edges.push({ tid, value: 1, series: series.id, event: 'pickOpponent' });
}

/** Send `tid` to the #1 seed's semifinal and the other quarterfinal winner to the #2 seed's. */
function sendToTopSeed(ctx: Ctx, tid: number): void {
  const [sf1, sf2] = [bySuffix(ctx, 'sf1')!, bySuffix(ctx, 'sf2')!];
  if (sf1.lowSeedTid !== tid) {
    if (sf2.lowSeedTid !== tid || sf1.gids.length > 0 || sf2.gids.length > 0) return;
    [sf1.lowSeedTid, sf2.lowSeedTid] = [sf2.lowSeedTid, sf1.lowSeedTid];
    [sf1.lowSeed, sf2.lowSeed] = [sf2.lowSeed, sf1.lowSeed];
    for (const qf of ctx.state.playoffs.filter((s) => s.round === 0)) {
      qf.nextSeriesId = qf.winnerTid === sf1.lowSeedTid ? sf1.id : sf2.id;
    }
  }
}

function choose(ctx: Ctx, tid: number): void {
  const sf1 = bySuffix(ctx, 'sf1')!;
  sendToTopSeed(ctx, tid);
  if (sf1.lowSeedTid !== tid) return;
  insult(ctx, tid, sf1);
  ctx.story('pickOpponent', TEXT.pickOpponent.story(ctx.team(sf1.highSeedTid).name, ctx.team(tid).name), sf1.highSeedTid, tid);
}

/**
 * Called when a quarterfinal ends. Returns true when this bracket places its semifinalists here,
 * false for a bracket set before the rule, which keeps the old one.
 */
export function placeSemifinalists(ctx: Ctx, series: PlayoffSeries): boolean {
  if (series.round !== 0 || ctx.se.pickSeason !== ctx.state.season) return false;
  const [qf1, qf2] = [bySuffix(ctx, 'qf1'), bySuffix(ctx, 'qf2')];
  const [sf1, sf2] = [bySuffix(ctx, 'sf1'), bySuffix(ctx, 'sf2')];
  if (!qf1 || !qf2 || !sf1 || !sf2) return false;
  if (qf1.winnerTid === undefined || qf2.winnerTid === undefined) return true;
  const seed = (s: PlayoffSeries) => (s.winnerTid === s.highSeedTid ? s.highSeed : s.lowSeed);
  [sf1.lowSeedTid, sf1.lowSeed, qf2.nextSeriesId] = [qf2.winnerTid, seed(qf2), sf1.id];
  [sf2.lowSeedTid, sf2.lowSeed, qf1.nextSeriesId] = [qf1.winnerTid, seed(qf1), sf2.id];

  const top = sf1.highSeedTid;
  const table = ctx.tools.standings(ctx.state);
  const ovr = (tid: number) => table.find((t) => t.tid === tid)?.teamOvr ?? 0;
  const [usual, other] = [sf1.lowSeedTid, sf2.lowSeedTid];
  if (ctx.isAi(top)) choose(ctx, ovr(other) < ovr(usual) ? other : usual);
  else {
    ctx.ask({
      event: 'pickOpponent',
      ...TEXT.pickOpponent.ask(
        { tid: usual, name: ctx.team(usual).name, seed: sf1.lowSeed },
        { tid: other, name: ctx.team(other).name, seed: sf2.lowSeed }
      ),
      fallback: String(usual),
    });
  }
  return true;
}

export const pickOpponent: EventModule = {
  id: 'pickOpponent',
  resolve(ctx, _q, choice) {
    if (bySuffix(ctx, 'sf1')) choose(ctx, Number(choice));
  },
};
