import { describe, expect, it } from 'vitest';
import { answerBid, buyoutProblem, buyOut } from '../buyouts';
import { bonusTerms, likesBonus } from '../contracts';
import { createNewLeague, signFreeAgent, tidyRoster } from '../league';

const window = () => {
  const s = createNewLeague();
  s.day = 11;
  s.teams[s.userTid].cash = 5000;
  const target = s.players.find((p) => p.tid === 1 && p.rosterSlot === 0)!;
  target.tradeRequested = true;
  return { s, target };
};

describe('Buyouts', () => {
  it('move a willing player for a fee, once a season', () => {
    const { s, target } = window();
    const next = buyOut(s, s.userTid, target.pid, tidyRoster);
    expect(next.players.find((p) => p.pid === target.pid)!.tid).toBe(s.userTid);
    expect(next.teams[s.userTid].cash).toBe(5000 - target.contract.amount);
    expect(next.teams[1].cash).toBe(s.teams[1].cash + target.contract.amount);
    const another = next.players.find((p) => p.tid === 2)!;
    expect(buyoutProblem(next, s.userTid, another.pid)).toContain('used');
  });

  it('are refused outside the window or when the player is happy', () => {
    const { s, target } = window();
    target.tradeRequested = false;
    target.happiness = 90;
    expect(buyoutProblem(s, s.userTid, target.pid)).toContain('doesn’t want to move');
    s.day = 3;
    expect(buyoutProblem(s, s.userTid, target.pid)).toContain('around game 11');
  });

  it('sell your player only if you accept the bid', () => {
    const { s } = window();
    const mine = s.players.find((p) => p.tid === s.userTid && p.rosterSlot === 0)!;
    s.buyoutBid = { pid: mine.pid, tid: 1, fee: 300 };
    expect(answerBid(s, false, tidyRoster).players.find((p) => p.pid === mine.pid)!.tid).toBe(s.userTid);
    const sold = answerBid(s, true, tidyRoster);
    expect(sold.players.find((p) => p.pid === mine.pid)!.tid).toBe(1);
    expect(sold.teams[s.userTid].cash).toBe(5300);
  });
});

describe('Bonus deals', () => {
  it('pay less up front, and older players turn them down', () => {
    expect(bonusTerms(400, 50)).toEqual({ amount: 340, bonus: 120 });
    const s = createNewLeague();
    s.teams[s.userTid].cash = 9000;
    const agent = s.players.find((p) => p.tid === -1)!;
    agent.age = 29;
    expect(likesBonus(s, agent)).toBe(false);
    expect(signFreeAgent(s, s.userTid, agent.pid, 200, 1, true).error).toContain('safe money');
    agent.age = 20;
    const signed = signFreeAgent(s, s.userTid, agent.pid, 200, 1, true);
    expect(signed.state.players.find((p) => p.pid === agent.pid)!.contract).toMatchObject({ amount: 170, bonus: 60 });
  });
});
