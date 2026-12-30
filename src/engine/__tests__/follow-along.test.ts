import { describe, expect, it } from 'vitest';
import { momentOf } from '../../components/live/moments';
import { LeagueState } from '../../types';
import { eventDelays } from '../../utils/livePace';
import { scoreAt } from '../../utils/liveGame';
import { sameDayGames } from '../../utils/matchLookup';
import { createNewLeague, getStandings, simNextDay } from '../league';
import { matchdayWrap } from '../matchdayWrap';

/** Play league days from a new save until the given match day is done. */
function toDay(day: number): LeagueState {
  let s = createNewLeague();
  s = simNextDay(s); // preseason to the season
  let guard = 0;
  while (s.day < day && guard++ < 60) s = simNextDay(s);
  return s;
}

describe('Match day round-up', () => {
  const state = toDay(7);
  const wrap = matchdayWrap(state)!;
  const table = getStandings(state);

  it('lists every result of the latest day, yours first', () => {
    expect(wrap.day).toBe(state.day);
    expect(wrap.games).toHaveLength(state.teams.length / 2);
    expect(wrap.games[0].mine).toBe(true);
    for (const g of wrap.games) expect([g.blueTid, g.redTid]).toContain(g.winnerTid);
  });

  it('reads moves and the playoff line off the table', () => {
    for (const m of wrap.moves) {
      expect(table[m.to - 1].tid).toBe(m.tid);
      expect(m.from).not.toBe(m.to);
    }
    expect(wrap.into).toHaveLength(wrap.out.length);
    expect(wrap.you!.place).toBe(table.findIndex((t) => t.tid === state.userTid) + 1);
  });

  it('counts runs the way the table does', () => {
    for (const r of wrap.runs) {
      const streak = table.find((t) => t.tid === r.tid)!.streak;
      expect(streak[0]).toBe(r.length > 0 ? 'W' : 'L');
      // The table only looks back six matches
      expect(Math.min(6, Math.abs(r.length))).toBe(Number(streak.slice(1)));
    }
  });

  it('points at the next match day', () => {
    expect(wrap.next!.day).toBeGreaterThan(wrap.day);
    expect(wrap.next!.mine).toBeDefined();
    const own = state.schedule.find((g) => !g.played && g.day === wrap.next!.day && [g.blueTid, g.redTid].includes(state.userTid))!;
    expect([own.blueTid, own.redTid]).toContain(wrap.next!.mine!.tid);
  });

  it('says nothing outside the regular season or before a match', () => {
    expect(matchdayWrap(createNewLeague())).toBeUndefined();
    expect(matchdayWrap({ ...state, phase: 'PLAYOFFS' })).toBeUndefined();
  });

  it('runs the other matches on the watched clock', () => {
    const mine = state.games.find((g) => g.day === state.day && [g.blue.tid, g.red.tid].includes(state.userTid))!;
    const others = sameDayGames(state, mine);
    expect(others).toHaveLength(state.teams.length / 2 - 1);
    for (const g of others) {
      expect(scoreAt(g, 0).final).toBe(false);
      expect(scoreAt(g, 0).winnerTid).toBeUndefined();
      const end = scoreAt(g, g.durationMin);
      expect(end).toMatchObject({ final: true, winnerTid: g.winnerTid, blue: { kills: g.blue.kills }, red: { kills: g.red.kills } });
    }
  });

  it('gives big moments more time than the plays around them', () => {
    const plays = state.games.flatMap((g) => g.playByPlay);
    expect(plays.some((e) => momentOf(e).big)).toBe(true);
    const quiet = { minute: 10, type: 'kill' as const, tid: 0, text: 'A pick.', goldDiff: 0 };
    const [ace, kill] = eventDelays([{ ...quiet, text: 'ACE! All five.' }, quiet, quiet], 1);
    expect(ace).toBeGreaterThan(kill);
  });
});
