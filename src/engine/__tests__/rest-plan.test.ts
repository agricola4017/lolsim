import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { RestPlanCard } from '../../components/RestPlanCard';
import { withSeed } from '../../utils/seededRandom';
import { PlayoffSeries } from '../../types';
import { seriesLineup, toggleRestNextGame } from '../benchCalls';
import { openAnalystDesk } from '../analysts';
import { expectedFive, firstFive } from '../expectedFive';
import { createNewLeague, simDays, simNextDay, simToPhaseEnd } from '../league';
import { restingNext, restPlan, setRestCall, PLAY_SHARE, REST_DAY_SHARE } from '../restPlan';
import { regularGames, seasonLength, clubRecord, workload } from '../workload';

const league = () => withSeed(7, () => createNewLeague({ userTid: 0 }));

describe('rest plan', () => {
  /** The league with five subs on the user's club, so a whole five can rest at once. */
  const deep = () => {
    const s = league();
    const five = firstFive(s, 0);
    const have = s.players.filter((p) => p.tid === 0).length - five.length;
    s.players
      .filter((p) => p.tid === -1)
      .slice(0, Math.max(0, five.length - have))
      .forEach((p) => {
        p.tid = 0;
        p.rosterSlot = 9;
        p.ratings.ovr = 1;
        p.region = s.teams.find((t) => t.tid === 0)!.region;
      });
    return s;
  };

  it('rests the five together, on rest days in the most one-sided matches', () => {
    const s = deep();
    const five = firstFive(s, 0);
    const plan = restPlan(s, 0, five);
    const season = seasonLength(s, 0);
    const need = season - Math.floor(season * PLAY_SHARE);
    for (const p of five) {
      expect([...plan.rests.values()].filter((r) => r.has(p.pid))).toHaveLength(need);
    }
    expect(plan.over.size).toBe(0);
    const busy = plan.fixtures.filter((f) => plan.rests.get(f.day)!.size > 0);
    const full = plan.fixtures.filter((f) => plan.rests.get(f.day)!.size === 0);
    expect(busy).toHaveLength(need);
    expect(Math.min(...busy.map((f) => Math.abs(f.gap)))).toBeGreaterThanOrEqual(Math.max(...full.map((f) => Math.abs(f.gap))));
    for (const r of plan.rests.values()) expect(new Set(r.values()).size).toBe(r.size);
  });

  it('keeps rest days to four in ten when the bench is short', () => {
    const s = league();
    const five = firstFive(s, 0);
    const subs = s.players.filter((p) => p.tid === 0 && !five.some((x) => x.pid === p.pid));
    for (const p of subs.slice(1)) p.tid = -1;
    const plan = restPlan(s, 0, five);
    const busy = [...plan.rests.values()].filter((r) => r.size > 0);
    expect(busy).toHaveLength(Math.round(seasonLength(s, 0) * REST_DAY_SHARE));
    expect(plan.over.size).toBeGreaterThan(0);
  });

  it('plays the first five together in most matches over a season', () => {
    const s = withSeed(11, () => simToPhaseEnd(createNewLeague({ userTid: 0 })));
    const games = s.games.filter((g) => !g.playoffs && g.season === s.season);
    const boxes = games.flatMap((g) => [g.blue, g.red]);
    const whole = boxes.filter((b) => b.players.every((p) => !p.sub)).length / boxes.length;
    expect(whole).toBeGreaterThanOrEqual(0.5);
    const share = 1 - boxes.flatMap((b) => b.players).filter((p) => p.sub).length / (boxes.length * 5);
    expect(share).toBeGreaterThan(0.72);
    expect(share).toBeLessThan(0.86);
  });

  it('follows the user’s calls, both ways', () => {
    const s = league();
    const day = restPlan(s, 0, firstFive(s, 0)).fixtures[0].day;
    for (const p of firstFive(s, 0)) {
      const rested = setRestCall(s, p.pid, day, true);
      expect(expectedFive(rested, 0).map((x) => x.pid)).not.toContain(p.pid);
      const played = setRestCall(s, p.pid, day, false);
      expect(expectedFive(played, 0).map((x) => x.pid)).toContain(p.pid);
      const after = withSeed(3, () => simNextDay(rested));
      const game = after.games.find((g) => g.blue.tid === 0 || g.red.tid === 0)!;
      const box = game.blue.tid === 0 ? game.blue : game.red;
      expect(box.players.map((x) => x.pid)).not.toContain(p.pid);
      expect(box.players.some((x) => x.sub && x.subFor === p.ign)).toBe(true);
      expect(after.players.find((x) => x.pid === p.pid)!.restCalls).toBeUndefined();
    }
  });

  it('keeps the roster’s Rest button in step with a call for the next match', () => {
    const s = league();
    const p = firstFive(s, 0)[0];
    const day = restPlan(s, 0, firstFive(s, 0)).fixtures[0].day;
    const called = setRestCall(s, p.pid, day, true);
    const mine = (state: typeof s) => state.players.find((x) => x.pid === p.pid)!;
    expect(restingNext(called, mine(called))).toBe(true);
    const off = toggleRestNextGame(called, p.pid);
    expect(restingNext(off, mine(off))).toBe(false);
  });

  it('gives analysts the five that will play', () => {
    const s = league();
    const day = restPlan(s, 0, firstFive(s, 0)).fixtures[0].day;
    const out = firstFive(s, 0)[2];
    const rested = setRestCall(s, out.pid, day, true);
    const seen = openAnalystDesk(rested).views.get(0)!.starters.map((p) => p.pid);
    expect(seen).toEqual(expectedFive(rested, 0).map((p) => p.pid));
    expect(seen).not.toContain(out.pid);
  });

  it('rests everyone with a substitute, and counts wins for the roster', () => {
    const s = withSeed(11, () => simToPhaseEnd(createNewLeague({ userTid: 0 })));
    for (const t of s.teams) {
      for (const p of s.players.filter((x) => x.tid === t.tid)) {
        expect(workload(s, p).share).toBeLessThan(0.95);
        expect(clubRecord(p, s.season, t.tid).gp).toBeLessThanOrEqual(regularGames(p, s.season));
      }
      const five = s.players.filter((p) => p.tid === t.tid).reduce((n, p) => n + clubRecord(p, s.season, t.tid).wins, 0);
      expect(five).toBeLessThanOrEqual(t.wins * 5);
    }
  });

  it('rests nobody in a Worlds qualifier, though the playoffs still rotate', () => {
    const s = league();
    const five = firstFive(s, 1);
    const bench = s.players.find((p) => p.tid === 1 && !five.some((x) => x.pid === p.pid))!;
    bench.role = five[0].role;
    bench.region = five[0].region;
    bench.ratings.ovr = five[0].ratings.ovr + 20;
    const series = { id: 'x', gids: [], highSeedTid: 1, lowSeedTid: 2 } as unknown as PlayoffSeries;
    expect(seriesLineup({ ...s, phase: 'PLAYOFFS' }, 1, series, five)[0].pid).toBe(bench.pid);
    expect(seriesLineup({ ...s, phase: 'WORLDS_QUALIFIER' }, 1, series, five)[0].pid).toBe(five[0].pid);
  });

  it('shows the matches ahead on the home page', () => {
    const s = withSeed(5, () => simDays(league(), 4));
    const html = renderToStaticMarkup(createElement(RestPlanCard, { state: s, onChange: () => {} }));
    expect(html).toContain('Rest days');
    expect(html.match(/class="rest-row"/g)).toHaveLength(3);
    expect(html.match(/class="rest-chip[ "]/g)).toHaveLength(15);
  });
});
