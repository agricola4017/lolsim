import { describe, expect, it } from 'vitest';
import {
  breakFaPromise,
  buildAdvisorBrief,
  canSignFreeAgentToday,
  FA_WINDOW_DAYS,
  faSigningChance,
  getPrevSeasonMetrics,
  hasScoutAdvisor,
  hireScoutAdvisor,
  makeFaPromise,
  openFreeAgencyWindow,
  projectRosterWithTargets,
  PROMISE_ABANDON_TRUST,
  PROMISE_KEPT_TRUST,
  PROMISE_REVOKE_TRUST,
  SCOUT_ADVISOR_COST,
  settleFreeAgencyPromises,
} from '../freeAgency';
import {
  adjustFaTrust,
  DEFAULT_FA_TRUST,
  getContractRequest,
  getFaTrust,
  judgePromises,
  recordPromise,
} from '../frontOffice';
import {
  advanceFreeAgencyDay,
  advancePhase,
  createNewLeague,
  signFreeAgent,
} from '../league';
import { runOffseasonProgression } from '../progression';
import { rivalsAnswer } from '../rivalClubs';
import { getYearsStarted } from '../veterancy';
import { withSeed } from '../../utils/seededRandom';
import { LeagueState } from '../../types';

function faLeague(competitive = true): LeagueState {
  const s = withSeed(42, () => createNewLeague({ competitive }));
  s.phase = 'FREE_AGENCY';
  s.settings.capType = 'soft';
  for (const t of s.teams) t.cash = 9000;
  openFreeAgencyWindow(s);
  return s;
}

describe('YWT vs Years Started', () => {
  it('increments yearsStarted only when playing starter games, resets on club change, and falls back for legacy saves', () => {
    const s = withSeed(1, () => createNewLeague({ userTid: 0 }));
    const starter = s.players.find((p) => p.tid === 0 && p.rosterSlot === 0)!;
    const bench = s.players.find((p) => p.tid === 0 && p.rosterSlot === 5)!;
    starter.yearsWithTeam = 1;
    starter.yearsStarted = 1;
    bench.yearsWithTeam = 1;
    bench.yearsStarted = 0;

    starter.stats.push({
      season: s.season,
      tid: 0,
      playoffs: false,
      gp: 16,
      wins: 10,
      losses: 6,
      minutes: 480,
      kills: 40,
      deaths: 20,
      assists: 60,
      cs: 3200,
      csAt15: 2000,
      csDiff15: 50,
      gold: 180000,
      goldDiff15: 200,
      damage: 250000,
      damageShareSum: 3.2,
      kpSum: 9.6,
      visionScore: 300,
      wardsPlaced: 120,
      wardsCleared: 40,
      firstBloods: 2,
      soloKills: 4,
      towers: 20,
      dragons: 20,
      heralds: 8,
      barons: 6,
      mvpScoreSum: 100,
      champsPlayed: {},
      impactGp: 16,
      impactSum: 16 * 108,
    });
    bench.stats.push({ ...starter.stats[0], gp: 3, wins: 2, losses: 1, impactGp: 3, impactSum: 300 });

    runOffseasonProgression(s);
    expect(starter.yearsWithTeam).toBe(2);
    expect(getYearsStarted(starter)).toBe(2);
    expect(bench.yearsWithTeam).toBe(2);
    expect(getYearsStarted(bench)).toBe(0);

    // Legacy fallback ignores undefined yearsStarted and derives from stats
    delete starter.yearsStarted;
    expect(getYearsStarted(starter)).toBe(1);

    // Signing resets both
    const fa = s.players.find((p) => p.tid === -1)!;
    fa.yearsWithTeam = 3;
    fa.yearsStarted = 2;
    const signed = signFreeAgent(s, 0, fa.pid);
    expect(signed.ok).toBe(true);
    const landed = signed.state.players.find((p) => p.pid === fa.pid)!;
    expect(landed.yearsWithTeam).toBe(0);
    expect(landed.yearsStarted).toBe(0);
  });
});

describe('Multi-day Free Agency & verbal promises', () => {
  it('opens a 5-day window, allows 1 signing per day, resets on advance, and closes cleanly', () => {
    let s = faLeague(false);
    expect(s.freeAgency?.day).toBe(1);
    expect(s.freeAgency?.totalDays).toBe(FA_WINDOW_DAYS);

    const fas = s.players.filter((p) => p.tid === -1).slice(0, 2);
    const first = signFreeAgent(s, s.userTid, fas[0].pid);
    expect(first.ok).toBe(true);
    expect(first.state.freeAgency?.signedToday).toBe(true);
    expect(canSignFreeAgentToday(first.state).ok).toBe(false);

    const blocked = signFreeAgent(first.state, s.userTid, fas[1].pid);
    expect(blocked.ok).toBe(false);

    s = advanceFreeAgencyDay(first.state);
    expect(s.freeAgency?.day).toBe(2);
    expect(s.freeAgency?.signedToday).toBe(false);

    const second = signFreeAgent(s, s.userTid, fas[1].pid);
    expect(second.ok).toBe(true);

    // Advance straight to closing
    s = advancePhase(second.state);
    expect(s.phase).toBe('PRESEASON');
    expect(s.freeAgency).toBeUndefined();
  });

  it('tracks verbal promises, probabilistic rival holds, poach immunity, revoke/abandon penalties, and keep bonus', () => {
    const base = faLeague(true);
    const target = base.players
      .filter((p) => p.tid === -1)
      .sort((a, b) => b.ratings.ovr - a.ratings.ovr)[0];
    target.ratings.ovr = 82;
    target.age = 22;

    const promised = makeFaPromise(base, target.pid);
    expect(promised.ok).toBe(true);
    expect(promised.state.freeAgency!.promises).toHaveLength(1);

    // Probabilistic hold: across 30 seeded trials, some hold and some get poached
    let heldCount = 0;
    let poachedCount = 0;
    let poachedState: LeagueState | undefined;
    for (let seed = 1; seed <= 30; seed++) {
      const trial = structuredClone(promised.state);
      withSeed(seed * 97, () => rivalsAnswer(trial));
      const stillFa = trial.players.find((p) => p.pid === target.pid)!.tid === -1;
      if (stillFa) heldCount++;
      else {
        poachedCount++;
        poachedState = trial;
      }
    }
    expect(heldCount).toBeGreaterThan(0);
    expect(poachedCount).toBeGreaterThan(0);
    // Rival poach does not punish user's FA trust
    expect(getFaTrust(poachedState!.teams[poachedState!.userTid])).toBe(DEFAULT_FA_TRUST);
    expect(poachedState!.freeAgency!.promises).toHaveLength(0);

    // Revoking a promise costs -10 trust
    const revoked = breakFaPromise(promised.state, target.pid);
    expect(revoked.ok).toBe(true);
    expect(getFaTrust(revoked.state.teams[revoked.state.userTid])).toBe(
      DEFAULT_FA_TRUST + PROMISE_REVOKE_TRUST
    );

    // Abandoning an unsigned promise at FA close costs -15 trust
    const abandon = structuredClone(promised.state);
    settleFreeAgencyPromises(abandon);
    expect(getFaTrust(abandon.teams[abandon.userTid])).toBe(
      DEFAULT_FA_TRUST + PROMISE_ABANDON_TRUST
    );
    expect(abandon.freeAgency).toBeUndefined();

    // Signing a promised FA awards +4 trust
    const kept = signFreeAgent(promised.state, promised.state.userTid, target.pid);
    expect(kept.ok).toBe(true);
    expect(getFaTrust(kept.state.teams[kept.state.userTid])).toBe(
      DEFAULT_FA_TRUST + PROMISE_KEPT_TRUST
    );
  });
});

describe('FA Trust, appeal balancing, contract requests, cart projections & advisor', () => {
  it('balances low FA trust with contender prestige and development appeal', () => {
    const s = faLeague(false);
    const vet = { ...s.players.find((p) => p.tid === -1)!, age: 27, ratings: { ...s.players.find((p) => p.tid === -1)!.ratings, ovr: 65, pot: 65 } };
    const kid = { ...vet, pid: 99999, age: 19, ratings: { ...vet.ratings, ovr: 56, pot: 74 } };

    // Clean reputation gives 100%
    expect(faSigningChance(s, vet).chance).toBe(100);

    // Tank FA trust
    const userTeam = s.teams[s.userTid];
    adjustFaTrust(userTeam, -45); // 30
    expect(faSigningChance(s, vet).chance).toBeLessThan(100);

    // High dev appeal (Academy Lv3 + Build aim) boosts youth more than veterans
    userTeam.academyLevel = 3;
    s.owner = { type: 'youth', security: 60, reports: [], meeting: { season: s.season, type: 'youth', expectedRank: 6, aim: 'build', imperative: { kind: 'budget' }, teamGoal: { kind: 'beat_rank', value: 6 }, playerGoal: { kind: 'rookie_impact' } } };
    const vetOdds = faSigningChance(s, vet);
    const kidOdds = faSigningChance(s, kid);
    expect(kidOdds.devBonus).toBeGreaterThan(vetOdds.devBonus);
  });

  it('generates and judges growth_team and combo_sign promises', () => {
    const s = faLeague(false);
    const youth = s.players.find((p) => p.tid === -1)!;
    youth.age = 20;
    youth.ratings.ovr = 58;
    youth.ratings.pot = 74;
    // Pick a pid matching (pid + season) % 3 === 0
    while ((youth.pid + s.season) % 3 !== 0) youth.pid += 1000;
    const req = getContractRequest(s, youth);
    expect(req?.kind).toBe('growth_team');

    // Kept when Build aim set
    youth.tid = s.userTid;
    youth.contract = { amount: 400, exp: s.season };
    recordPromise(s, youth, s.userTid);
    s.promises![0].season = s.season;
    s.owner = { type: 'youth', security: 60, reports: [], meeting: { season: s.season, type: 'youth', expectedRank: 6, aim: 'build', imperative: { kind: 'budget' }, teamGoal: { kind: 'beat_rank', value: 6 }, playerGoal: { kind: 'rookie_impact' } } };
    const trustBefore = getFaTrust(s.teams[s.userTid]);
    judgePromises(s);
    expect(getFaTrust(s.teams[s.userTid])).toBeGreaterThan(trustBefore);

    // Combo promise kept when partner on roster, broken otherwise
    const s2 = faLeague(false);
    const p1 = s2.players.filter((p) => p.tid === -1)[0];
    const p2 = s2.players.filter((p) => p.tid === -1 && p.role !== p1.role)[0];
    p1.tid = s2.userTid;
    p1.contract = { amount: 500, exp: s2.season };
    s2.promises = [{ pid: p1.pid, tid: s2.userTid, kind: 'combo_sign', season: s2.season, salary: 500, partnerPid: p2.pid, partnerIgn: p2.ign }];
    const cashBefore = s2.teams[s2.userTid].cash;
    withSeed(12, () => judgePromises(s2));
    expect(s2.teams[s2.userTid].cash).toBeLessThan(cashBefore);
    expect(getFaTrust(s2.teams[s2.userTid])).toBe(DEFAULT_FA_TRUST - 18);
  });

  it('projects multi-player cart impact, fetches prev-season metrics, and powers the paid Scout Advisor', () => {
    const s = faLeague(true);
    const topFas = s.players.filter((p) => p.tid === -1).sort((a, b) => b.ratings.ovr - a.ratings.ovr).slice(0, 2);
    topFas[0].ratings.ovr = 78;
    topFas[1].ratings.ovr = 76;
    if (topFas[1].role === topFas[0].role) {
      topFas[1].role = topFas[0].role === 'MID' ? 'ADC' : 'MID';
    }
    const proj = projectRosterWithTargets(s, [topFas[0].pid, topFas[1].pid]);
    expect(proj.ovrDelta).toBeGreaterThan(0);
    expect(proj.projectedRank).toBeLessThanOrEqual(proj.currentRank);
    expect(proj.totalCost).toBeGreaterThan(0);

    // Prev-season metrics
    expect(getPrevSeasonMetrics(s, topFas[0])).toBeUndefined();
    topFas[0].stats.push({
      season: s.season,
      tid: 1,
      playoffs: false,
      gp: 10,
      wins: 7,
      losses: 3,
      minutes: 300,
      kills: 40,
      deaths: 10,
      assists: 40,
      cs: 2400,
      csAt15: 1400,
      csDiff15: 20,
      gold: 120000,
      goldDiff15: 100,
      damage: 180000,
      damageShareSum: 2.5,
      kpSum: 7.0,
      visionScore: 200,
      wardsPlaced: 80,
      wardsCleared: 20,
      firstBloods: 1,
      soloKills: 2,
      towers: 10,
      dragons: 10,
      heralds: 4,
      barons: 3,
      mvpScoreSum: 80,
      champsPlayed: {},
      impactGp: 10,
      impactSum: 1120,
    });
    const m = getPrevSeasonMetrics(s, topFas[0]);
    expect(m?.gp).toBe(10);
    expect(m?.kda).toBe(8);
    expect(m?.dpm).toBe(600);
    expect(m?.impact).toBe(112);

    // Paid Scout Advisor
    s.teams[s.userTid].academyLevel = 1;
    expect(hasScoutAdvisor(s)).toBe(false);
    const cash = s.teams[s.userTid].cash;
    const hired = hireScoutAdvisor(s);
    expect(hired.ok).toBe(true);
    expect(hired.state.teams[hired.state.userTid].cash).toBe(cash - SCOUT_ADVISOR_COST);
    expect(hasScoutAdvisor(hired.state)).toBe(true);
    const brief = buildAdvisorBrief(hired.state, [topFas[0].pid]);
    expect(brief.length).toBeGreaterThanOrEqual(2);
    expect(brief.some((idea) => idea.pids.length > 0)).toBe(true);
  });
});
