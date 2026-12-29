import { describe, expect, it } from 'vitest';
import { LeagueState } from '../../types';
import { withSeed } from '../../utils/seededRandom';
import {
  ACADEMY_LEVELS,
  ACADEMY_TID,
  academyLevel,
  academyMidseason,
  answerKidOffer,
  callUp,
  getAcademy,
  getProspects,
  graduateAcademies,
  homegrownPrice,
  matchPay,
  openAcademies,
  openKidOffer,
  payAcademies,
  poachFee,
  proPay,
  refreshProspects,
  setAcademyMold,
  setAcademyPlan,
  setAcademyScoutRole,
  settleKids,
  signProDeal,
} from '../academy';
import { draftPlayer, isYouthRound, userPick } from '../draft';
import { advancePhase, createNewLeague, simToPhaseEnd } from '../league';
import { pendingQuestions } from '../pendingQuestions';
import { runOffseasonProgression } from '../progression';

const fresh = withSeed(41, () => createNewLeague());
const find = (s: LeagueState, pid: number) => s.players.find((p) => p.pid === pid)!;
const mine = (s: LeagueState) => s.teams.find((t) => t.tid === s.userTid)!;

/** A league whose user has one kid of this age and POT in the academy. */
function withKid(age: number, pot = 80) {
  const s = structuredClone(fresh);
  const [kid] = getAcademy(s, s.userTid);
  Object.assign(kid, { age, joinedAcademyAge: 15 });
  kid.ratings.pot = pot;
  mine(s).cash = 5000;
  return { s, pid: kid.pid };
}
const offered = () => {
  const { s, pid } = withKid(18);
  s.phase = 'RESIGNING';
  const buyer = s.teams.find((t) => t.tid !== s.userTid)!;
  buyer.cash = 5000;
  s.kidOffer = { season: s.season, pid, tid: buyer.tid };
  return { s, pid, buyer };
};

describe('Academy levels', () => {
  it('start with one kid for every club', () => {
    for (const t of fresh.teams) {
      expect(getAcademy(fresh, t.tid)).toHaveLength(1);
      expect(t.academyLevel).toBe(1);
    }
  });

  it('move one step a season toward what the club pays for', () => {
    const s = setAcademyPlan(fresh, fresh.userTid, 3);
    s.phase = 'PRESEASON';
    mine(s).paidSeason = s.season;
    mine(s).cash = 1000;
    payAcademies(s);
    expect(mine(s).cash).toBe(1000 - ACADEMY_LEVELS[3].cost);
    expect(academyLevel(s, s.userTid)).toBe(2);
    payAcademies(s);
    expect(academyLevel(s, s.userTid)).toBe(3);
    mine(s).cash = 0;
    payAcademies(s);
    expect(mine(s).cash).toBe(0);
    expect(academyLevel(s, s.userTid)).toBe(2);
    expect(s.events.at(-1)!.text).toContain('level 1');
  });

  it('raise kids faster, but only those there for the first half of the season', () => {
    const grown = (level: 1 | 3, trained: boolean) => {
      let total = 0;
      for (let i = 0; i < 40; i++) {
        const { s, pid } = withKid(16, 88);
        mine(s).academyLevel = level;
        if (trained) academyMidseason(s);
        const before = find(s, pid).ratings.ovr;
        withSeed(500 + i, () => runOffseasonProgression(s));
        total += find(s, pid).ratings.ovr - before;
      }
      return total;
    };
    const top = grown(3, true);
    expect(top).toBeGreaterThan(grown(1, true));
    expect(grown(1, true)).toBeGreaterThan(grown(3, false));
  });
});

describe('Professional deals', () => {
  it('pay half in the academy and in full on the roster', () => {
    const { s, pid } = withKid(17);
    const signed = signProDeal(s, pid);
    expect(find(signed, pid).contract).toEqual({ amount: proPay(s) / 2, exp: s.season + 3 });
    const up = callUp(signed, pid);
    expect(find(up, pid)).toMatchObject({ tid: s.userTid, homegrownTid: s.userTid });
    expect(find(up, pid).contract).toEqual({ amount: proPay(s), exp: s.season + 3 });
    expect(homegrownPrice(find(up, pid), s.userTid)).toBeLessThan(1);
  });

  it('are not for 16 year olds', () => {
    const { s, pid } = withKid(16);
    expect(signProDeal(s, pid)).toBe(s);
  });
});

describe('A rival’s offer', () => {
  it('is asked about, and matched at a higher price', () => {
    const { s, pid } = offered();
    expect(pendingQuestions(s).map((q) => q.id)).toContain('kid');
    const kept = answerKidOffer(s, true);
    expect(find(kept, pid)).toMatchObject({ academyTid: s.userTid, proDeal: true, rosterPay: matchPay(s) });
    expect(openKidOffer(kept)).toBeUndefined();
  });

  it('takes the kid for a fee when it isn’t matched', () => {
    const { s, pid, buyer } = offered();
    const sold = answerKidOffer(s, false);
    expect(find(sold, pid).academyTid).toBe(buyer.tid);
    expect(mine(sold).cash).toBe(5000 + poachFee(s));
  });

  it('left unanswered is matched if there is the cash, and lost if not', () => {
    const { s, pid, buyer } = offered();
    settleKids(s);
    expect(find(s, pid).academyTid).toBe(s.userTid);
    const broke = offered();
    mine(broke.s).cash = 0;
    settleKids(broke.s);
    expect(find(broke.s, broke.pid).academyTid).toBe(buyer.tid);
  });
});

describe('Turning 20', () => {
  it('moves a promising player up and lets the others go', () => {
    const good = withKid(20, 75);
    graduateAcademies(good.s);
    expect(find(good.s, good.pid).tid).toBe(good.s.userTid);
    const poor = withKid(20, 50);
    graduateAcademies(poor.s);
    expect(find(poor.s, poor.pid)).toMatchObject({ tid: -1, academyTid: undefined });
  });
});

describe('The youth round', () => {
  it('fills academies, and passes when yours is full', () => {
    let s = withSeed(42, () => {
      let x: LeagueState = structuredClone(fresh);
      while (x.phase !== 'FREE_AGENCY') x = x.phase === 'REGULAR_SEASON' || x.phase === 'PLAYOFFS' ? simToPhaseEnd(x) : advancePhase(x);
      return x;
    });
    while (userPick(s) && !isYouthRound(userPick(s))) s = draftPlayer(s);
    expect(isYouthRound(userPick(s))).toBe(true);
    const kids = s.players.filter((p) => p.tid === ACADEMY_TID && p.academyTid === undefined);
    for (const k of kids.slice(0, 3)) k.academyTid = s.userTid;
    const last = kids.at(-1)!;
    expect(draftPlayer(s, last.pid)).toBe(s);
    expect(userPick(draftPlayer(s))).toBeUndefined();
    for (const k of kids.slice(0, 3)) k.academyTid = undefined;
    const done = draftPlayer(s, last.pid);
    expect(find(done, last.pid)).toMatchObject({ tid: ACADEMY_TID, academyTid: s.userTid });
  }, 30_000);
});

describe('An older league', () => {
  it('opens at level 1 and keeps this year’s training, once', () => {
    const { s, pid } = withKid(17);
    for (const t of s.teams) delete t.academyLevel;
    openAcademies(s);
    expect(find(s, pid).academySeason).toBe(s.season);
    find(s, pid).academySeason = undefined;
    openAcademies(s);
    expect(find(s, pid).academySeason).toBeUndefined();
  });
});

describe('Academy scouting focus and molds', () => {
  it('biases incoming youth prospects toward the club’s scouted role', () => {
    const s = setAcademyScoutRole(fresh, fresh.userTid, 'ADC');
    expect(mine(s).academyScoutRole).toBe('ADC');
    refreshProspects(s, s.season + 1);
    const adcCount = getProspects(s).filter((p) => p.role === 'ADC').length;
    expect(adcCount).toBeGreaterThanOrEqual(7); // 3 base slots + 5 scout-biased slots (10..14)
    const cleared = setAcademyScoutRole(s, s.userTid, undefined);
    expect(mine(cleared).academyScoutRole).toBeUndefined();
  });

  it('unlocks secondaryRole via flex_sub mold and evolves archetype after 2 years under lane_bully', () => {
    const flex = withKid(16, 85);
    const flexKid = find(flex.s, flex.pid);
    flexKid.role = 'MID';
    delete flexKid.secondaryRole;
    const molded = setAcademyMold(flex.s, flex.pid, 'flex_sub', 'TOP');
    academyMidseason(molded);
    withSeed(77, () => runOffseasonProgression(molded));
    expect(find(molded, flex.pid).secondaryRole).toBe('TOP');
    expect(find(molded, flex.pid).academyMoldYears).toBe(1);

    const bully = withKid(16, 85);
    const bullyKid = find(bully.s, bully.pid);
    bullyKid.archetype = 'exciting_newbie';
    const b = setAcademyMold(bully.s, bully.pid, 'lane_bully');
    academyMidseason(b);
    withSeed(78, () => runOffseasonProgression(b));
    expect(find(b, bully.pid).academyMoldYears).toBe(1);
    b.season += 1;
    academyMidseason(b);
    withSeed(79, () => runOffseasonProgression(b));
    expect(find(b, bully.pid).academyMoldYears).toBe(2);
    expect(find(b, bully.pid).archetype).toBe('lane_bully');
  });
});
