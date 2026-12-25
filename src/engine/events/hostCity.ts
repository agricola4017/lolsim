import { TEXT } from '../../data/seasonEventText';
import { Ctx, EventModule } from './common';

const HYPE = 0.02;

/** Announce the final's city once both finalists are known. */
export function announceFinal(ctx: Ctx): void {
  const final = ctx.state.playoffs.find((s) => s.round === 2);
  if (!final || final.highSeedTid < 0 || final.lowSeedTid < 0 || ctx.se.done.includes('hostCity')) return;
  ctx.se.done.push('hostCity');
  const host = ctx.state.teams[Math.floor(ctx.roll('host') * ctx.state.teams.length)];
  const city = host.city || host.name;
  const finalists = [final.highSeedTid, final.lowSeedTid];
  const home = finalists.find((tid) => (ctx.team(tid).city || ctx.team(tid).name) === city);
  if (home !== undefined) ctx.hype(home, HYPE);
  ctx.story(
    'hostCity',
    TEXT.hostCity.story(city, home === undefined ? undefined : ctx.team(home).name),
    ...finalists
  );
}

export const hostCity: EventModule = { id: 'hostCity' };
