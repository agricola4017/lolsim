import { describe, expect, it } from 'vitest';
import { ACADEMY_TID, callUpProblem } from '../academy';
import {
  concludeSeasonLoans,
  loanFee,
  loanProblem,
  recallLoan,
  sendOnLoan,
} from '../academyLoans';
import { createNewLeague } from '../league';
import { runOffseasonProgression } from '../progression';
import { playAbroad } from '../worldLeagues';

function setupAcademyKid(ovr: number, age = 18, pot = 80) {
  const state = createNewLeague({ userTid: 0 });
  state.phase = 'PRESEASON';
  state.day = 0;
  state.teams[0].cash = 3000;
  const kid = state.players.find((p) => p.tid === ACADEMY_TID && p.academyTid === 0)!;
  kid.age = age;
  kid.ratings = { ...kid.ratings, ovr, pot };
  delete kid.loan;
  delete kid.lastLoan;
  const club = state.internationalRivals!.find((r) => r.id.startsWith('intl-lck-'))!;
  return { state, kid, club };
}

describe('Academy overseas loans', () => {
  it('enforces age, window day, one loanee per host club, and cash checks', () => {
    const { state, kid, club } = setupAcademyKid(45, 16);
    expect(loanProblem(state, 0, kid.pid, club.id)).toMatch(/Too young/);

    kid.age = 18;
    state.phase = 'REGULAR_SEASON';
    state.day = 15;
    expect(loanProblem(state, 0, kid.pid, club.id)).toMatch(/close after/);

    state.day = 2;
    state.teams[0].cash = 10;
    state.settings.realBudget = false;
    expect(loanProblem(state, 0, kid.pid, club.id)).toMatch(/Not enough cash/);

    state.teams[0].cash = 3000;
    expect(loanProblem(state, 0, kid.pid, club.id)).toBeUndefined();

    const sent = sendOnLoan(state, 0, kid.pid, club.id);
    expect(sent.ok).toBe(true);
    const otherKid = sent.state.players.find(
      (p) => p.tid === ACADEMY_TID && p.academyTid === 1
    )!;
    otherKid.age = 18;
    otherKid.ratings = { ...otherKid.ratings, ovr: 50 };
    expect(loanProblem(sent.state, 1, otherKid.pid, club.id)).toMatch(/already hosts/);
  });

  it('charges dev fee for raw kids, pays rental fee for 48+ kids, and blocks call-up until recalled', () => {
    const raw = setupAcademyKid(42, 18);
    expect(loanFee(raw.state, raw.kid, raw.club)).toBeGreaterThan(0);
    const cashBeforeRaw = raw.state.teams[0].cash;
    const sentRaw = sendOnLoan(raw.state, 0, raw.kid.pid, raw.club.id);
    expect(sentRaw.ok).toBe(true);
    expect(sentRaw.state.teams[0].cash).toBeLessThan(cashBeforeRaw);

    const loanedKid = sentRaw.state.players.find((p) => p.pid === raw.kid.pid)!;
    expect(callUpProblem(sentRaw.state, loanedKid)).toMatch(/Recall them first/);

    const recalled = recallLoan(sentRaw.state, raw.kid.pid);
    const backKid = recalled.players.find((p) => p.pid === raw.kid.pid)!;
    expect(backKid.loan).toBeUndefined();
    expect(backKid.lastLoan).toBeDefined();
    expect(callUpProblem(recalled, backKid)).toBeUndefined();

    const ready = setupAcademyKid(54, 18);
    expect(loanFee(ready.state, ready.kid, ready.club)).toBeLessThan(0);
    const cashBeforeReady = ready.state.teams[0].cash;
    const sentReady = sendOnLoan(ready.state, 0, ready.kid.pid, ready.club.id);
    expect(sentReady.ok).toBe(true);
    expect(sentReady.state.teams[0].cash).toBeGreaterThan(cashBeforeReady);
  });

  it('tracks real abroad matches in playAbroad and boosts progression ceiling', () => {
    const { state, kid, club } = setupAcademyKid(48, 18, 84);
    const sent = sendOnLoan(state, 0, kid.pid, club.id);
    expect(sent.ok).toBe(true);

    const afterGames = sent.state;
    playAbroad(afterGames, 14);
    const loaned = afterGames.players.find((p) => p.pid === kid.pid)!;
    expect(loaned.loan!.matchesPlayed).toBe(14);
    expect(loaned.loan!.wins + loaned.loan!.losses).toBe(14);

    concludeSeasonLoans(afterGames);
    expect(loaned.loan).toBeUndefined();
    expect(loaned.lastLoan?.matchesPlayed).toBe(14);
    expect(loaned.lastLoan?.season).toBe(afterGames.season);

    const prog = runOffseasonProgression(afterGames);
    const entry = prog.report.find((r) => r.pid === kid.pid);
    expect(entry).toBeDefined();
    expect(entry!.note).toContain('Loan at');
  });
});
