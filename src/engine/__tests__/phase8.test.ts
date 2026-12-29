import { describe, expect, it } from 'vitest';
import { LeagueState, Player } from '../../types';
import { withSeed } from '../../utils/seededRandom';
import { recordBonds, settleDuos, DUO_BOND } from '../duos';
import { EVENING_DAYS, knock, openEvening } from '../evenings';
import { simulateGame } from '../gameSim';
import { giveHeirloom } from '../heirlooms';
import { goatPillars, goatScoreFor } from '../history';
import { simRemainingWorlds } from '../international';
import {
  advancePhase,
  createNewLeague,
  executeTrade,
  releasePlayer,
  signFreeAgent,
  simNextDay,
  simToPhaseEnd,
  tidyRoster,
  ROOKIE_CLASS_SIZE,
} from '../league';
import { addChild, answerComeback, comebackTerms, offerComeback } from '../legacy';
import { openLetters } from '../letters';
import { feeling, memoryPrice, MEMORY_LIMIT, remember, wontTakeCall } from '../memories';
import { retireNumber, wearRetired } from '../numbers';
import { confront, facts, openMystery } from '../mystery';
import { chooseOrigin, originCard, originResult, startOrigin, originChampions, originOpen, setOriginBuild, swapOriginCard, undoOrigin } from '../origin';
import { playOtherTimelines } from '../timeline';
import { ORIGIN_CARDS, WISH_CARDS } from '../../data/originDeck';

const mine = (s: LeagueState) => s.players.filter((p) => p.tid === s.userTid).sort((a, b) => a.rosterSlot - b.rosterSlot);
const byPid = (s: LeagueState, pid: number) => s.players.find((p) => p.pid === pid)!;
const league = (seed = 1) => withSeed(seed, () => createNewLeague());

/** Play the user's league forward to a phase, answering nothing. */
function playTo(state: LeagueState, phase: LeagueState['phase']): LeagueState {
  let s = state;
  for (let i = 0; i < 30 && s.phase !== phase; i++) {
    if (s.phase === 'REGULAR_SEASON' || s.phase === 'PLAYOFFS') s = simToPhaseEnd(s);
    else if (s.phase === 'WORLDS') s = simRemainingWorlds(s);
    else s = advancePhase(s);
  }
  return s;
}

describe('Memories', () => {
  it('keeps the five that weigh most', () => {
    const s = league();
    const p = mine(s)[0];
    for (let i = 0; i < 8; i++) remember(s, p, { id: `m${i}`, good: true, weight: i < 2 ? 3 : 1, text: `${i}` });
    expect(p.memories).toHaveLength(MEMORY_LIMIT);
    expect(p.memories!.filter((m) => m.weight === 3)).toHaveLength(2);
  });

  it('moves the price, and can stop a call', () => {
    const s = league();
    const p = mine(s)[0];
    remember(s, p, { id: 'a', good: false, weight: 3, text: 'You let me go.' });
    expect(memoryPrice(p, s.userTid)).toBeGreaterThan(1);
    expect(wontTakeCall(p, s.userTid)).toBeUndefined();
    remember(s, p, { id: 'b', good: false, weight: 3, text: 'You traded my best friend.' });
    expect(wontTakeCall(p, s.userTid)).toBeDefined();
    const released = releasePlayer(s, p.pid, true);
    const back = signFreeAgent(released, s.userTid, p.pid);
    expect(back.ok).toBe(false);
    expect(back.error).toContain('take your call');
  });

  it('is remembered by the player you release', () => {
    const s = league();
    const p = mine(s)[0];
    const next = releasePlayer(s, p.pid, true);
    expect(feeling(byPid(next, p.pid), s.userTid)).toBeLessThan(0);
  });
});

/** Run matches between two starting fives until the first team's bonds are full. */
function bond(s: LeagueState, matches: number): void {
  const players = new Map(s.players.map((p) => [p.pid, p]));
  const box = (tid: number) => ({
    tid,
    won: true,
    players: s.players.filter((p) => p.tid === tid && p.rosterSlot < 5).map((p) => ({ pid: p.pid })),
  });
  const game = { blue: box(s.userTid), red: { ...box((s.userTid + 1) % s.teams.length), won: false }, playoffs: false };
  for (let i = 0; i < matches; i++) recordBonds(s, game as never, players);
}

describe('Duos', () => {
  it('forms one duo a team, and ends it when they part', () => {
    const s = league();
    bond(s, DUO_BOND);
    const pair = mine(s).filter((p) => p.duo);
    expect(pair).toHaveLength(2);
    expect(pair[0].duo!.pid).toBe(pair[1].pid);
    expect(pair[0].duo!.play).toBe(pair[1].duo!.play);
    pair[1].tid = -1;
    settleDuos(s);
    expect(pair[0].duo).toBeUndefined();
    expect(pair[0].memories!.some((m) => !m.good)).toBe(true);
  });

  it('hits its play in some big games and no ordinary ones', () => {
    const s = league();
    bond(s, DUO_BOND);
    const other = (s.userTid + 1) % s.teams.length;
    const five = (tid: number) => s.players.filter((p) => p.tid === tid && p.rosterSlot < 5);
    const play = mine(s).find((p) => p.duo)!.duo!.play;
    const hits = (playoffs: boolean) =>
      withSeed(5, () =>
        Array.from({ length: 40 }, (_, gid) =>
          simulateGame({
            gid,
            season: s.season,
            day: 1,
            blueTeam: s.teams[s.userTid],
            redTeam: s.teams[other],
            blueStarters: five(s.userTid),
            redStarters: five(other).map((p) => ({ ...p, duo: undefined })),
            champions: s.champions,
            playoffs,
          })
        ).filter((g) => g.playByPlay.some((e) => e.text.includes(play))).length
      );
    expect(hits(false)).toBe(0);
    expect(hits(true)).toBeGreaterThan(5);
    expect(hits(true)).toBeLessThan(30);
  });
});

describe('Heirlooms and letters', () => {
  it('opens a letter at retirement and leaves something behind', () => {
    const s = league();
    const p = mine(s)[0];
    expect(p.letter).toBeDefined();
    p.letter = { ...p.letter!, hope: 'title', text: 'A trophy.' };
    p.awards.push({ season: s.season, type: 'Champion', tid: s.userTid });
    p.tid = -2;
    p.retiredYear = s.season;
    openLetters(s);
    expect(s.openedLetters).toHaveLength(1);
    expect(s.openedLetters![0].granted).toBe(true);
    expect(s.heirlooms).toHaveLength(1);

    const holder = mine(s)[0];
    const given = giveHeirloom(s, s.heirlooms![0].id, holder.pid);
    expect(byPid(given, holder.pid).heirloom?.id).toBe(s.heirlooms![0].id);
    const gone = releasePlayer(given, holder.pid, true);
    expect(gone.heirlooms![0].holder).toBeUndefined();
    expect(byPid(gone, holder.pid).heirloom).toBeUndefined();
    expect(gone.heirlooms![0].carriers[0].to).toBe(gone.season);
  });
});

describe('Numbers', () => {
  it('gives teammates different numbers and lets a youngster wear a retired one', () => {
    const s = league();
    for (const t of s.teams) {
      const numbers = s.players.filter((p) => p.tid === t.tid).map((p) => p.number);
      expect(numbers.every((n) => n !== undefined && n > 0)).toBe(true);
      expect(new Set(numbers).size).toBe(numbers.length);
    }
    const legend = mine(s)[0];
    legend.hof = true;
    legend.stats = [2023, 2024, 2025].map((season) => ({ season, tid: s.userTid, gp: 20 }) as never);
    const number = legend.number!;
    retireNumber(s, legend, s.userTid);
    legend.tid = -2;
    const rookie = mine(s)[0];
    rookie.age = 18;
    tidyRoster(s, s.userTid);
    expect(mine(s).some((p) => p.number === number)).toBe(false);
    const worn = wearRetired(s, rookie.pid, number);
    expect(byPid(worn, rookie.pid).number).toBe(number);
    expect(byPid(worn, rookie.pid).ghost?.ign).toBe(legend.ign);
  });
});

describe('Free evenings', () => {
  it('cheers the player visited and leaves their ratings alone', () => {
    const s = league();
    s.day = EVENING_DAYS[0];
    openEvening(s);
    expect(s.evening!.pids).toHaveLength(3);
    const pid = s.evening!.pids[0];
    const before = byPid(s, pid);
    const next = knock(s, pid);
    const after = byPid(next, pid);
    expect(after.ratings).toEqual(before.ratings);
    expect(after.happiness!).toBeGreaterThan(before.happiness ?? 65);
    expect(next.evening!.result).toBeTruthy();
    expect(knock(next, pid)).toBe(next);
  });
});

describe('Locker room mystery', () => {
  /** A league on a late enough match day to have a case. */
  const withCase = (season: number) => {
    const s = league();
    s.phase = 'REGULAR_SEASON';
    s.season = season;
    s.day = 20;
    openMystery(s);
    return s;
  };

  it('gives three clues that fit exactly one suspect', () => {
    for (let season = 2026; season < 2046; season++) {
      const s = withCase(season);
      const m = s.mystery!;
      expect(m.clues).toHaveLength(3);
      expect(m.suspects).toHaveLength(4);
      expect(m.suspects).toContain(m.culprit);
      expect(new Set(m.clues).size).toBe(3);
      const stated = facts(s).filter((f) => m.clues.includes(`The one you want ${f.text}.`));
      const fitting = m.suspects.filter((pid) => stated.every((f) => f.fits(byPid(s, pid))));
      expect(fitting).toEqual([m.culprit]);
    }
  });

  it('rewards the right conversation and remembers a wrong one', () => {
    const s = withCase(2026);
    const { culprit, suspects } = s.mystery!;
    const right = confront(s, culprit);
    expect(byPid(right, culprit).happiness!).toBeGreaterThan(byPid(s, culprit).happiness ?? 65);
    expect(feeling(byPid(right, culprit), s.userTid)).toBeGreaterThan(0);
    const other = suspects.find((pid) => pid !== culprit)!;
    const wrong = confront(s, other);
    expect(feeling(byPid(wrong, other), s.userTid)).toBeLessThan(0);
    expect(feeling(byPid(wrong, culprit), s.userTid)).toBeLessThan(0);
    expect(confront(wrong, culprit)).toBe(wrong);
    const passed = confront(s);
    expect(passed.players).toEqual(s.players);
  });

  it('comes once a season during play', () => {
    let s = league();
    let cases = 0;
    withSeed(2, () => {
      for (let day = 0; day < 30; day++) {
        s = simNextDay(s);
        if (s.mystery && s.mystery.season === s.season) cases = 1;
      }
    });
    expect(cases).toBe(1);
  }, 60_000);
});

describe('Origin Run', () => {
  it('has a deep enough deck', () => {
    expect(ORIGIN_CARDS.length + WISH_CARDS.length).toBeGreaterThanOrEqual(60);
  });

  it('puts the child you raised into the draft class', () => {
    const at = withSeed(3, () => playTo(playTo(createNewLeague(), 'REGULAR_SEASON'), 'RESIGNING'));
    let s = startOrigin(at, 11);
    expect(s.originRun!.cards).toHaveLength(8);
    while (originCard(s)) s = chooseOrigin(s, 0);
    const result = originResult(s)!;
    const next = withSeed(4, () => advancePhase(s));
    const kid = byPid(next, next.originRun!.pid!);
    expect(kid.role).toBe(result.role);
    expect(kid.origin!.wish).toBe(result.wish);
    expect(kid.traits!.map((t) => t.id)).toEqual(result.traits);
    expect(next.draft!.pool).toContain(kid.pid);
    expect(next.draft!.pool).toHaveLength(ROOKIE_CLASS_SIZE);
    expect(new Set(next.players.map((p) => p.pid)).size).toBe(next.players.length);
  }, 60_000);
});

describe('Origin Run, finishing', () => {
  it('lets the user undo, swap a day, then name and shape the child without changing how good they are', () => {
    const at = withSeed(3, () => playTo(playTo(createNewLeague(), 'REGULAR_SEASON'), 'RESIGNING'));
    let s = startOrigin(at, 11);
    s = chooseOrigin(s, 0);
    expect(undoOrigin(s).originRun!.picks).toHaveLength(0);
    const day = originCard(s)!.id;
    s = swapOriginCard(s);
    expect(originCard(s)!.id).not.toBe(day);
    expect(swapOriginCard(s)).toBe(s);
    while (originCard(s)) s = chooseOrigin(s, 0);
    expect(originOpen(s)).toBe(true);

    const plain = withSeed(4, () => advancePhase(s));
    const champion = originChampions(s)[2];
    s = setOriginBuild(s, { ign: 'Zephyrine', champion: champion.id, strength: 'laning', weakness: 'nerve', done: true });
    expect(originOpen(s)).toBe(false);
    const next = withSeed(4, () => advancePhase(s));
    const kid = byPid(next, next.originRun!.pid!);
    const before = byPid(plain, plain.originRun!.pid!);
    expect(kid.ign).toBe('Zephyrine');
    expect(kid.champMastery[champion.id]).toBeGreaterThan(0);
    expect([kid.ratings.ovr, kid.ratings.pot]).toEqual([before.ratings.ovr, before.ratings.pot]);
    expect(kid.ratings.laning).toBeGreaterThan(before.ratings.laning);
    expect(kid.ratings.consistency).toBeLessThan(before.ratings.consistency);
    expect(kid.origin!.debutOvr).toBe(kid.ratings.ovr);
  }, 60_000);
});

describe('Careers that don’t end', () => {
  it('can send the child of a retired great to the draft', () => {
    const s = league();
    const parent = mine(s)[0];
    parent.tid = -2;
    parent.retiredYear = s.season - 12;
    parent.peakOvr = 80;
    const rookies = s.players.filter((p) => p.tid === -1).slice(0, 10).map((p) => p.pid);
    withSeed(1, () => {
      for (let i = 0; i < 10; i++) addChild(s, rookies);
    });
    const children = s.players.filter((p) => p.parentPid === parent.pid);
    expect(children).toHaveLength(1);
    expect(children[0].ign).toBe(`${parent.ign}Jr`);
  });

  it('brings a great back to a club that needs them, once', () => {
    const s = league();
    const great = mine(s)[0];
    great.tid = -2;
    great.retiredYear = s.season - 1;
    great.age = 30;
    great.peakOvr = 75;
    great.ratings.ovr = 70;
    great.stats = [{ season: s.season - 2, tid: s.userTid, gp: 30 } as never];
    for (const p of mine(s)) if (p.role === great.role) p.ratings.ovr = 35;
    tidyRoster(s, s.userTid);
    withSeed(1, () => {
      for (let i = 0; i < 20 && !s.comebackOffer; i++) offerComeback(s, tidyRoster);
    });
    s.season += 1;
    expect(comebackTerms(s)!.player.pid).toBe(great.pid);
    const back = answerComeback(s, true, () => true, tidyRoster);
    expect(byPid(back, great.pid).tid).toBe(s.userTid);
    expect(byPid(back, great.pid).retiredYear).toBeUndefined();
    expect(byPid(back, great.pid).age).toBe(31);
    expect(back.season).toBe(s.season);
  });
});

describe('The other timeline', () => {
  it('reports how a season would have gone without a big trade', () => {
    let s = withSeed(6, () => playTo(createNewLeague(), 'REGULAR_SEASON'));
    const other = (s.userTid + 1) % s.teams.length;
    const give = mine(s)[0];
    const get = s.players.find((p) => p.tid === other && p.role === give.role)!;
    give.ratings.ovr = 75;
    get.ratings.ovr = 50;
    s.settings = { ...s.settings, enabled: true, forceTrades: true };
    const traded = executeTrade(s, s.userTid, other, [give.pid], [get.pid]);
    expect(traded.ok).toBe(true);
    expect(traded.state.timelines).toHaveLength(1);
    s = withSeed(7, () => playTo(traded.state, 'WORLDS'));
    const [report] = s.timelines![0].reports;
    expect(report.otherWins).toBeGreaterThanOrEqual(report.actualWins);
    expect(report.text).toContain('In the other timeline');
    playOtherTimelines(s);
    expect(s.timelines![0].reports).toHaveLength(1);
  }, 60_000);
});

describe('GOAT measures', () => {
  it('leans each measure towards its own part of a career', () => {
    const s = league();
    const [ringer, veteran] = mine(s);
    ringer.stats = [{ season: 2024, tid: s.userTid, gp: 20, kills: 60, deaths: 40, assists: 90 } as never];
    ringer.awards = [{ season: 2024, type: 'Champion' }];
    veteran.stats = [2019, 2020, 2021, 2022, 2023, 2024].map((season) => ({ season, tid: s.userTid, gp: 8, kills: 20, deaths: 20, assists: 40 }) as never);
    veteran.awards = [];
    const a = goatPillars(s, ringer);
    const b = goatPillars(s, veteran);
    expect(goatScoreFor(a, 'rings')).toBeGreaterThan(goatScoreFor(b, 'rings'));
    expect(goatScoreFor(b, 'longevity')).toBeGreaterThan(goatScoreFor(a, 'longevity'));
  });
});

describe('Many seasons with a manager', () => {
  it('stays consistent', async () => {
    let s = withSeed(9, () => createNewLeague());
    for (let season = 0; season < 8; season++) {
      await new Promise((done) => setTimeout(done));
      withSeed(10 + season, () => {
        s = playTo(playTo(s, 'REGULAR_SEASON'), 'RESIGNING');
        s = startOrigin(s, season);
        while (originCard(s)) s = chooseOrigin(s, (season % 2) as 0 | 1);
        s = playTo(s, 'FREE_AGENCY');
        s = playTo(s, 'PRESEASON');
      });
    }
    expect(s.season).toBe(2034);
    for (const t of s.teams) {
      const numbers = s.players.filter((p) => p.tid === t.tid).map((p) => p.number);
      expect(new Set(numbers).size).toBe(numbers.length);
    }
    for (const p of s.players) {
      expect((p.memories ?? []).length).toBeLessThanOrEqual(MEMORY_LIMIT);
      if (p.duo) {
        const partner = byPid(s, p.duo.pid);
        expect(partner.duo?.pid).toBe(p.pid);
        expect(partner.tid).toBe(p.tid);
      }
    }
    for (const h of s.heirlooms ?? []) if (h.holder !== undefined) expect(byPid(s, h.holder).tid).toBe(s.userTid);
    console.log(
      'phase 8 after 8 seasons: duos', s.players.filter((p) => p.duo).length / 2,
      'remembering', s.players.filter((p) => p.memories?.length).length,
      'letters', s.openedLetters?.length ?? 0,
      'heirlooms', s.heirlooms?.length ?? 0,
      'retired numbers', s.teams.reduce((n, t) => n + (t.retiredNumbers?.length ?? 0), 0),
      'comebacks', s.players.filter((p) => p.comeback !== undefined).length
    );
  }, 180_000);
});
