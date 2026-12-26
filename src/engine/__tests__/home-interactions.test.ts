import { describe, expect, it } from 'vitest';
import { LeagueState } from '../../types';
import { withSeed } from '../../utils/seededRandom';
import { sightsOf } from '../explore';
import { createNewLeague, simNextDay } from '../league';
import { starters, talksOf } from '../lockerRoom';
import { answerCall, callResult, callScore, callWaiting, openCall } from '../quickCall';
import { GROUPS } from '../stages';
import { hydrateLeague } from '../storage';

const league = (seed = 1) => withSeed(seed, () => createNewLeague());

describe('Quick call', () => {
  it('asks who wins a match elsewhere, waits for it and keeps score', () => {
    const s = league(3);
    const call = openCall(s)!;
    const game = s.schedule.find((g) => g.id === call.pick?.match)!;
    expect([game.blueTid, game.redTid]).not.toContain(s.userTid);

    const said = answerCall(s, call.options[0].id);
    expect(openCall(said)).toBeUndefined();
    expect(callWaiting(said)).toBe(true);
    expect(callScore(said)).toEqual({ right: 0, total: 0 });

    const next = withSeed(3, () => simNextDay(said));
    const right = String(next.games.find((g) => g.gid === next.schedule.find((x) => x.id === game.id)!.gid)!.winnerTid) === call.options[0].id;
    expect(callResult(next, next.r2!.call!)?.right).toBe(right);
    expect(callScore(next)).toEqual({ right: right ? 1 : 0, total: 1 });
    // The next guess keeps that point and doesn't count it twice
    const again = answerCall(next, openCall(next)!.options[0].id);
    const known = again.r2!.call!.known;
    expect(callScore(again).total).toBe(known ? 2 : 1);
    expect(hydrateLeague(structuredClone(again)).r2?.callScore).toEqual(again.r2!.callScore);
  });

  it('answers a question about the league on the spot, and changes nothing else', () => {
    const s = league(4);
    s.day = 2; // every third day asks about the league
    const call = openCall(s)!;
    expect(call.answer).toBeDefined();
    const said = answerCall(s, call.answer!.id);
    expect(said.r2!.call!.known!.right).toBe(true);
    expect(callScore(said)).toEqual({ right: 1, total: 1 });
    expect({ ...said, r2: undefined }).toEqual({ ...s, r2: undefined });
    expect(answerCall(said, call.options[0].id)).toBe(said);
  });

  it('always has something valid to say through two seasons, and never gets stuck', () => {
    withSeed(9, () => {
      let s: LeagueState = createNewLeague();
      const asked = new Set<string>();
      let waited = 0;
      for (let i = 0; i < 400 && s.season < 2028; i++) {
        const call = openCall(s);
        if (call) {
          waited = 0;
          asked.add(call.ask.replace(/^.*:/, ''));
          expect(call.options.length).toBeGreaterThan(1);
          expect(new Set(call.options.map((o) => o.id)).size).toBe(call.options.length);
          s = answerCall(s, call.options[i % call.options.length].id);
        } else waited += 1;
        // The longest wait is one series of five games
        expect(waited).toBeLessThan(12);
        for (const p of starters(s)) {
          const talks = talksOf(s, p);
          expect(talks.length).toBeGreaterThan(0);
          for (const t of talks) expect(t.text).not.toMatch(/undefined|NaN/);
        }
        s = simNextDay(s);
      }
      const { right, total } = callScore(s);
      expect(total).toBeGreaterThan(30);
      expect(right).toBeGreaterThan(5);
      expect(right).toBeLessThan(total);
      expect(asked.size).toBeGreaterThan(5);
    });
  });
});

describe('Locker room', () => {
  it('talks about the match just played and the next opponent', () => {
    const s = withSeed(5, () => simNextDay(league(5)));
    const all = starters(s).flatMap((p) => talksOf(s, p));
    expect(all.find((t) => t.id === 'last')?.lead).toMatchObject({ to: 'game' });
    expect(all.some((t) => t.id === 'foe')).toBe(true);
    // They don't all open with the same thing
    expect(new Set(starters(s).map((p) => talksOf(s, p)[0].id)).size).toBeGreaterThan(1);
    const p = starters(s)[2];
    p.tradeRequested = true;
    expect(talksOf(s, p)[0].id).toBe('out');
  });
});

describe('Things to explore', () => {
  it('has pages for every part of the year, each once', () => {
    const s = league();
    for (const g of GROUPS) {
      const views = sightsOf(s, g.id).sights.map((x) => x.view);
      expect(views.length).toBeGreaterThan(2);
      expect(new Set(views).size).toBe(views.length);
    }
    expect(sightsOf(s, 'offseason').sights.some((x) => x.view === 'draft')).toBe(Boolean(s.draft));
  });
});
