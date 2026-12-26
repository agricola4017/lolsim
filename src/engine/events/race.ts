import { LeagueState } from '../../types';
import { TEXT } from '../../data/seasonEventText';
import { EventModule, gamesLeft, TableRow } from './common';

export const RACE_DAY = 16;
export const PLAYOFF_PLACES = 6;
/** The champion skips the Worlds qualifier; everyone else down to here plays in it. */
export const QUALIFIER_PLACES = 8;

export interface RaceLine {
  tid: number;
  clinched: boolean;
  out: boolean;
  /** Losing the next match would end it. */
  mustWin: boolean;
}

/**
 * Who is safe and who is gone, counting only what no run of results can change. A tie counts
 * against a team, since tiebreaks could go either way.
 */
export function raceStatus(records: { tid: number; wins: number; left: number }[]): RaceLine[] {
  const gone = (tid: number, ceiling: number) =>
    records.filter((r) => r.tid !== tid && r.wins > ceiling).length >= PLAYOFF_PLACES;
  return records.map((me) => {
    const clinched = records.filter((r) => r.tid !== me.tid && r.wins + r.left >= me.wins).length < PLAYOFF_PLACES;
    const out = !clinched && gone(me.tid, me.wins + me.left);
    return { tid: me.tid, clinched, out, mustWin: !clinched && !out && me.left > 0 && gone(me.tid, me.wins + me.left - 1) };
  });
}

/** The race as it stands. Once the season is over the table itself decides. */
export function raceFor(state: LeagueState, table: TableRow[]): RaceLine[] {
  const records = table.map((t) => ({ tid: t.tid, wins: t.wins, left: gamesLeft(state, t.tid) }));
  if (records.every((r) => r.left === 0)) {
    return table.map((t, i) => ({ tid: t.tid, clinched: i < PLAYOFF_PLACES, out: i >= PLAYOFF_PLACES, mustWin: false }));
  }
  return raceStatus(records);
}

export const race: EventModule = {
  id: 'race',
  afterDay(ctx, day) {
    if (day < RACE_DAY || ctx.isAi(ctx.state.userTid)) return;
    const mine = raceFor(ctx.state, ctx.tools.standings(ctx.state)).find((r) => r.tid === ctx.state.userTid);
    const news = mine?.clinched ? 'clinched' : mine?.out ? 'out' : undefined;
    if (!news || ctx.se.done.includes('race')) return;
    ctx.se.done.push('race');
    ctx.story('race', TEXT.race[news](ctx.team(ctx.state.userTid).name), ctx.state.userTid);
  },
};

export interface TableMark {
  clinched: boolean;
  out: boolean;
  /** In a playoff place if the table stopped here. */
  playoffs: boolean;
  /** Outside the playoffs, but in the last places of the Worlds qualifier. */
  qualifier: boolean;
  /** Actually going to Worlds, once that is known. */
  worlds: boolean;
}

/**
 * How the standings are marked. Before the playoffs it is "if it ended today"; afterwards it is who
 * is really in them. Worlds places are only marked once they are won.
 */
export function tableMarks(state: LeagueState, table: TableRow[], worldsTids: number[]): Map<number, TableMark> {
  const played = state.teams.some((t) => t.wins + t.losses > 0);
  const regular = state.phase === 'REGULAR_SEASON' || state.phase === 'PRESEASON';
  const race = raceFor(state, table);
  return new Map(
    table.map((t, i) => [
      t.tid,
      {
        clinched: played && regular && Boolean(race.find((r) => r.tid === t.tid)?.clinched),
        out: played && (regular ? Boolean(race.find((r) => r.tid === t.tid)?.out) : i >= PLAYOFF_PLACES),
        playoffs: played && i < PLAYOFF_PLACES,
        qualifier: played && i >= PLAYOFF_PLACES && i < QUALIFIER_PLACES,
        worlds: worldsTids.includes(t.tid),
      },
    ])
  );
}
