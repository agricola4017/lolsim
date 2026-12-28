import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TradeView } from '../../views/TradeView';
import {
  calcTradeContextAdjustment,
  findTradeCounterOffers,
  getTeamTradeProfile,
} from '../aiStrategy';
import { createNewLeague, evaluateTrade } from '../league';

describe('Trade outlook, budget/cap desperation & vertical selector', () => {
  it('assigns higher desperation to over-cap low-cash mid-season teams than rich cap-room teams', () => {
    const s = createNewLeague({ userTid: 0, competitive: false });
    s.settings.realBudget = true;
    s.settings.capType = 'soft';
    s.settings.salaryCap = 2000;
    s.phase = 'REGULAR_SEASON';
    s.day = 10;

    // Team 1: over cap, low cash, losing record
    s.teams[1].cash = 80;
    s.teams[1].wins = 2;
    s.teams[1].losses = 8;
    s.teams[1].strategy = 'rebuild_5y';
    for (const p of s.players.filter((x) => x.tid === 1)) {
      p.contract.amount = 450;
    }

    // Team 2: under cap, rich, contending
    s.teams[2].cash = 2000;
    s.teams[2].wins = 8;
    s.teams[2].losses = 2;
    s.teams[2].strategy = 'win_now';
    for (const p of s.players.filter((x) => x.tid === 2)) {
      p.contract.amount = 150;
    }

    const despProfile = getTeamTradeProfile(s, 1);
    const richProfile = getTeamTradeProfile(s, 2);

    expect(despProfile.overCap).toBe(true);
    expect(despProfile.desperation).toBeGreaterThanOrEqual(2);
    expect(despProfile.desperationScore).toBeGreaterThan(richProfile.desperationScore);
    expect(richProfile.desperation).toBe(0);
    expect(richProfile.stance).toBe('buying');
  });

  it('rewards salary relief for desperate sellers and resists adding payroll to tight budgets', () => {
    const s = createNewLeague({ userTid: 0, competitive: false });
    s.settings.realBudget = true;
    s.settings.capType = 'soft';
    s.settings.salaryCap = 2000;
    s.phase = 'REGULAR_SEASON';
    s.day = 10;

    const userTeam = s.teams[0];
    const partner = s.teams[1];
    partner.cash = 60;
    partner.wins = 3;
    partner.losses = 8;
    partner.strategy = 'rebuild_5y';
    const partnerPlayers = s.players.filter((p) => p.tid === partner.tid);
    partnerPlayers.forEach((p) => {
      p.contract.amount = 420;
    });

    const giveOut = partnerPlayers[0];
    giveOut.ratings.ovr = 58;
    giveOut.ratings.pot = 60;
    giveOut.age = 26;
    giveOut.contract = { amount: 650, exp: s.season };

    const userPlayers = s.players.filter((p) => p.tid === userTeam.tid);
    const cheapReturn = userPlayers[0];
    cheapReturn.role = giveOut.role;
    cheapReturn.ratings = { ...giveOut.ratings, ovr: 55, pot: 57 };
    cheapReturn.age = 25;
    cheapReturn.contract = { amount: 120, exp: s.season + 1 };

    const profile = getTeamTradeProfile(s, partner.tid);
    expect(profile.desperation).toBe(3);

    const reliefEval = evaluateTrade(s, userTeam.tid, partner.tid, [cheapReturn.pid], [giveOut.pid]);
    expect((reliefEval.contextDelta ?? 0)).toBeGreaterThan(0);
    expect(reliefEval.contextNotes?.some((n) => n.toLowerCase().includes('salary relief'))).toBe(true);
    expect(reliefEval.accepted).toBe(true);

    // Reverse salary: partner resists taking on big extra salary
    const expensiveReturn = userPlayers[1];
    expensiveReturn.role = giveOut.role;
    expensiveReturn.ratings = { ...giveOut.ratings };
    expensiveReturn.age = 25;
    expensiveReturn.contract = { amount: 950, exp: s.season + 2 };
    const ctxAdd = calcTradeContextAdjustment(s, profile, [expensiveReturn], [giveOut]);
    expect(ctxAdd.delta).toBeLessThan(0);
    expect(ctxAdd.notes.some((n) => n.toLowerCase().includes('tight budget'))).toBe(true);
  });

  it('generates counter-offers accepted by evaluateTrade under budget desperation', () => {
    const s = createNewLeague({ userTid: 0, competitive: false });
    s.settings.realBudget = true;
    s.settings.capType = 'soft';
    s.settings.salaryCap = 2000;
    s.teams[1].cash = 90;
    s.teams[1].strategy = 'rebuild_5y';
    for (const p of s.players.filter((x) => x.tid === 1)) {
      p.contract.amount = 400;
    }
    const target = s.players.filter((x) => x.tid === 1)[0];
    target.ratings.ovr = 62;
    target.ratings.pot = 64;
    target.age = 26;
    target.contract.amount = 650;

    const counters = findTradeCounterOffers(s, 0, 1, [], [target.pid]);
    expect(counters.length).toBeGreaterThanOrEqual(1);
    for (const c of counters) {
      expect(evaluateTrade(s, 0, 1, c.userGivesPids, c.partnerGivesPids).accepted).toBe(true);
    }
  });

  it('renders vertical scrollable Trade Partner rail instead of select dropdown', () => {
    const s = createNewLeague({ userTid: 0 });
    const html = renderToStaticMarkup(
      createElement(TradeView, {
        state: s,
        onExecuteTrade: () => ({ ok: true }),
        onSelectPlayer: () => {},
        onComparePlayers: () => {},
      })
    );
    expect(html).not.toContain('id="trade-partner-select"');
    expect(html).toContain('trade-partner-list');
    expect(html).toContain('trade-outlook-banner');
    expect(html).toContain(`Trade Partners (${s.teams.length - 1})`);
  });

  it('penalizes leaving a starter hole unless replaced, backed up, tanking, or dumping salary', () => {
    const s = createNewLeague({ userTid: 0, competitive: false });
    s.settings.realBudget = true;
    s.settings.capType = 'soft';
    s.settings.salaryCap = 3000;
    s.teams[1].strategy = 'win_now';
    s.teams[1].cash = 1500;
    s.teams[1].wins = 8;
    s.teams[1].losses = 2;

    // Strip team 1 down to exactly 5 starters with no secondary roles or backups
    const t1Starters = s.players.filter((p) => p.tid === 1).sort((a, b) => a.rosterSlot - b.rosterSlot);
    t1Starters.slice(5).forEach((p) => (p.tid = -1));
    t1Starters.slice(0, 5).forEach((p, idx) => {
      p.rosterSlot = idx;
      p.role = (['TOP', 'JGL', 'MID', 'ADC', 'SUP'] as const)[idx];
      p.secondaryRole = undefined;
      p.tradeRequested = false;
      p.contract.amount = 200;
      p.ratings.ovr = 58;
      p.ratings.pot = 60;
      p.age = 24;
    });

    const outgoingTop = t1Starters[0];
    const userMid = s.players.filter((p) => p.tid === 0)[0];
    userMid.role = 'MID';
    userMid.secondaryRole = undefined;
    userMid.contract.amount = 200;
    userMid.ratings.ovr = 58;
    userMid.ratings.pot = 60;
    userMid.age = 24;

    const winNowProf = getTeamTradeProfile(s, 1);
    const holeCtx = calcTradeContextAdjustment(s, winNowProf, [userMid], [outgoingTop]);
    expect(holeCtx.delta).toBeLessThan(0);
    expect(holeCtx.notes.some((n) => n.toLowerCase().includes('starter hole'))).toBe(true);

    // Same role back removes the penalty
    const userTop = { ...userMid, role: 'TOP' as const };
    const sameRoleCtx = calcTradeContextAdjustment(s, winNowProf, [userTop], [outgoingTop]);
    expect(sameRoleCtx.notes.some((n) => n.toLowerCase().includes('starter hole'))).toBe(false);

    // Backup in role removes the penalty
    const backupTop = s.players.find((p) => p.tid === -1)!;
    backupTop.tid = 1;
    backupTop.rosterSlot = 5;
    backupTop.role = 'TOP';
    const backupCtx = calcTradeContextAdjustment(s, winNowProf, [userMid], [outgoingTop]);
    expect(backupCtx.notes.some((n) => n.toLowerCase().includes('starter hole'))).toBe(false);
    backupTop.tid = -1;

    // Tanking (rebuild_5y) ignores starter hole penalty
    s.teams[1].strategy = 'rebuild_5y';
    const tankProf = getTeamTradeProfile(s, 1);
    const tankCtx = calcTradeContextAdjustment(s, tankProf, [userMid], [outgoingTop]);
    expect(tankCtx.notes.some((n) => n.toLowerCase().includes('starter hole'))).toBe(false);

    // Desperate salary dump (>= $100K saved) ignores starter hole penalty
    s.teams[1].strategy = 'win_now';
    s.teams[1].cash = 50;
    s.teams[1].wins = 3;
    s.teams[1].losses = 8;
    s.settings.salaryCap = 900;
    outgoingTop.contract.amount = 500;
    const cheapMid = { ...userMid, contract: { ...userMid.contract, amount: 120 } };
    const despProf = getTeamTradeProfile(s, 1);
    expect(despProf.desperation).toBeGreaterThanOrEqual(2);
    const despCtx = calcTradeContextAdjustment(s, despProf, [cheapMid], [outgoingTop]);
    expect(despCtx.notes.some((n) => n.toLowerCase().includes('starter hole'))).toBe(false);
  });
});
