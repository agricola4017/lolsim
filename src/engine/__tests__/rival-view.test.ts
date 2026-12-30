import { describe, expect, it } from 'vitest';
import { historyVsYou, howToGet, matchups, playersToWatch, threadsOf, versus } from '../rivalView';
import { createNewLeague, simNextDay } from '../league';

let cached: ReturnType<typeof createNewLeague> | undefined;
const played = () => {
  if (!cached) {
    cached = createNewLeague();
    for (let i = 0; i < 12; i++) cached = simNextDay(cached);
  }
  return cached;
};

describe('other clubs’ players', () => {
  it('puts a rival beside your starter in the same role', () => {
    const state = played();
    const rival = state.players.find((p) => p.tid >= 0 && p.tid !== state.userTid && p.rosterSlot === 2)!;
    const v = versus(state, rival);
    expect(v.you?.player.tid).toBe(state.userTid);
    expect(v.you?.player.role).toBe(rival.role);
    expect(howToGet(state, rival).length).toBeGreaterThan(0);
  });

  it('only counts matches against your club', () => {
    const state = played();
    const other = state.teams.find((t) => t.tid !== state.userTid)!;
    for (const p of state.players.filter((x) => x.tid === other.tid)) {
      const h = historyVsYou(state, p);
      const met = state.games.filter(
        (g) =>
          [g.blue.tid, g.red.tid].includes(state.userTid) &&
          [g.blue, g.red].some((box) => box.tid !== state.userTid && box.players.some((x) => x.pid === p.pid))
      );
      expect(h.games).toBe(met.length);
      expect(h.wins).toBeLessThanOrEqual(h.games);
    }
  });

  it('names their threat and marks a lane as yours only when you lead it', () => {
    const state = played();
    for (const team of state.teams.filter((t) => t.tid !== state.userTid)) {
      const { threat, lane } = matchups(state, team.tid);
      if (threat) expect(threat.them.player.tid).toBe(team.tid);
      if (lane) expect(lane.ahead).toBe(lane.you.lane - lane.them.lane >= 2);
    }
    expect(matchups(state, state.userTid)).toEqual({});
  });

  it('watches players at different clubs, never yours, and changes nothing', () => {
    const state = played();
    const before = JSON.stringify(state);
    const watched = playersToWatch(state, 3);
    expect(watched.length).toBeGreaterThan(0);
    expect(watched.every((w) => w.player.tid !== state.userTid)).toBe(true);
    expect(new Set(watched.map((w) => w.player.tid)).size).toBe(watched.length);
    state.players.forEach((p) => threadsOf(state, p));
    expect(JSON.stringify(state)).toBe(before);
  });
});
