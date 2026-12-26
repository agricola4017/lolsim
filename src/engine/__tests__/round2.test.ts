import { describe, expect, it } from 'vitest';
import { LeagueState, Player, ROLES } from '../../types';
import { withSeed } from '../../utils/seededRandom';
import { userSeries } from '../elimination';
import { SHELF_SIZE } from '../heirlooms';
import { simRemainingWorlds, simWorldsGame } from '../international';
import { advancePhase, createNewLeague, simNextDay, simToPhaseEnd } from '../league';
import { remember } from '../memories';
import { chooseOrigin, originCard, startOrigin } from '../origin';
import { answerNickname, exportClub, nameProphecy, parseClub, prophecyCandidates, prophecyOpen, setVisitor, weather } from '../round2/extras';
import {
  answerTable,
  fits,
  layToRest,
  planTrip,
  playScrim,
  scrimOpen,
  TABLES_PER_SEASON,
  tableFor,
  tablePrice,
  tripOpen,
  tripStop,
  visit,
} from '../round2/features';
import { museumRooms } from '../round2/museum';
import { PlayCard } from '../round2/types';
import { armPlay, cardEffect, currentBook, handOf, knockoutRound, KNOCKOUT_HAND, nextPlay, ownedPlays, playEffects, runningPlays, togglePlay } from '../round2/playbook';
import { childRemembers, lessonEdge, learnFromLoss, openSchools, noteLesson, placeBet, settleBet } from '../round2/upgrades';

const mine = (s: LeagueState) => s.players.filter((p) => p.tid === s.userTid).sort((a, b) => a.rosterSlot - b.rosterSlot);
const league = (seed = 1) => withSeed(seed, () => createNewLeague());

function playTo(state: LeagueState, phase: LeagueState['phase']): LeagueState {
  let s = state;
  for (let i = 0; i < 30 && s.phase !== phase; i++) {
    if (s.phase === 'REGULAR_SEASON' || s.phase === 'PLAYOFFS') s = simToPhaseEnd(s);
    else if (s.phase === 'WORLDS') s = simRemainingWorlds(s);
    else s = advancePhase(s);
  }
  return s;
}

/** A league in the Worlds knockout, with the user moved to a club that is in it. */
function inKnockout(seed = 3): LeagueState {
  return withSeed(seed, () => {
    let s = playTo(playTo(createNewLeague(), 'REGULAR_SEASON'), 'WORLDS');
    const tidOf = (id?: string) => s.worlds!.participants.find((p) => p.id === id)?.tid;
    for (let i = 0; i < 200; i++) {
      const ready = s.worlds!.series.find((x) => knockoutRound(s, x.id) !== undefined && !x.winnerId && x.blueId && x.redId && !x.gids.length);
      const tid = ready && (tidOf(ready.blueId) ?? tidOf(ready.redId));
      const moved = tid === undefined || tid < 0 ? undefined : { ...s, userTid: tid };
      // Which clubs are left depends on the matches, and the user has to have a series of their own
      if (moved && userSeries(moved)) return moved;
      s = simNextDay(s);
    }
    throw new Error('No league club reached the knockout');
  });
}

describe('Playbook', () => {
  it('deals a hand, spends one a game and never changes the other side by saving', () => {
    const s = inKnockout();
    const series = userSeries(s)!;
    const owned = ownedPlays(s, series);
    expect(owned.length).toBeGreaterThanOrEqual(KNOCKOUT_HAND);
    expect(handOf(s, series)).toHaveLength(KNOCKOUT_HAND);

    const saved = armPlay(s);
    expect(nextPlay(saved, userSeries(saved)!)).toBeUndefined();
    expect(playEffects(saved, series.id, series.us.tid, 1)!.edge).toEqual([0, 0]);

    // A basic play always helps. An earned one only does against its own style
    const basic = owned.find((c) => !c.beats)!;
    const held = handOf(s, series).includes(basic.id) ? s : togglePlay(togglePlay(s, handOf(s, series)[0]), basic.id);
    const armed = armPlay(held, basic.id);
    const effects = playEffects(armed, series.id, series.us.tid, 1)!;
    expect(effects.edge[0]).toBeGreaterThan(0);
    expect(effects.edge[1]).toBe(0);

    const after = withSeed(4, () => simNextDay(s));
    const gids = after.worlds!.series.find((x) => x.id === series.id)!.gids.length;
    expect(gids).toBeGreaterThan(0);
    expect(currentBook(after, series.id)!.spent.length).toBeLessThanOrEqual(1);
  });

  it('says what a card did, and lets one that landed keep working', () => {
    const s = inKnockout();
    const series = userSeries(s)!;
    const open = (card: PlayCard) => {
      const next = structuredClone(s);
      next.r2 ??= {};
      next.r2.playbook = { season: s.season, seriesId: `w-${s.season}-knockout`, hand: [card.id], spent: [], armed: card.id };
      return next;
    };
    const card = ownedPlays(s, series).find((c) => c.kind === 'deny')!;
    const after = withSeed(4, () => simWorldsGame(open(card), series.id).nextState);
    const game = after.worlds!.games.at(-1)!;
    expect(game.cards).toHaveLength(1);
    expect(game.cards![0].points).toBeGreaterThan(0);
    expect(runningPlays(after, series.id)).toHaveLength(1);

    // It works once more without being spent again, then it is over
    const saved = armPlay(after);
    const again = withSeed(5, () => simWorldsGame(saved, series.id).nextState);
    expect(again.worlds!.games.at(-1)!.cards![0].text).toContain('still working');
    expect(runningPlays(again, series.id)).toHaveLength(0);
  });

  it('pays more for higher grades', () => {
    const base: PlayCard = { id: 'x', kind: 'signature', grade: 'rare', name: 'X', detail: '', beats: 'lane' };
    expect(cardEffect(base)).toContain('next game');
    expect(cardEffect({ ...base, kind: 'duo', grade: 'legendary' })).toContain('rest of the series');
  });

  it('keeps the hand to its size', () => {
    const s = inKnockout();
    const series = userSeries(s)!;
    const spare = ownedPlays(s, series).find((c) => !handOf(s, series).includes(c.id));
    if (spare) expect(togglePlay(s, spare.id)).toBe(s);
    const fewer = togglePlay(s, handOf(s, series)[0]);
    expect(handOf(fewer, userSeries(fewer)!)).toHaveLength(KNOCKOUT_HAND - 1);
  });
});

describe('Midnight Scrim', () => {
  function haunted(): LeagueState {
    const s = league(2);
    s.phase = 'PRESEASON';
    const team = s.teams.find((t) => t.tid === s.userTid)!;
    team.retiredNumbers = ROLES.map((role, i) => {
      const p = s.players.find((x) => x.tid !== s.userTid && x.tid >= 0 && x.role === role)!;
      p.tid = -2;
      return { number: i + 1, pid: p.pid, ign: p.ign, season: s.season, gift: 'clutch', flaw: 'tilter' };
    });
    return s;
  }

  it('plays once an offseason and leaves no trace in the records', () => {
    const s = haunted();
    expect(scrimOpen(s)).toBe(true);
    const next = withSeed(5, () => playScrim(s));
    expect(next.games).toHaveLength(s.games.length);
    expect(next.r2!.scrim!.result).toBeTruthy();
    expect(scrimOpen(next)).toBe(false);
    if (next.r2!.scrim!.choose) {
      const rested = layToRest(next, 1);
      expect(rested.r2!.peaceNumbers).toEqual([1]);
    }
  });

  it('can be won and lost', () => {
    const results = new Set<boolean>();
    for (let seed = 1; seed < 30 && results.size < 2; seed++) {
      results.add(Boolean(withSeed(seed, () => playScrim(haunted())).r2!.scrim!.choose));
    }
    expect(results.size).toBe(2);
  });
});

describe('Kitchen Table', () => {
  function freeStar(): { s: LeagueState; p: Player } {
    const s = league(1);
    s.phase = 'FREE_AGENCY';
    s.draft = undefined;
    s.settings.capType = 'soft';
    const p = s.players.filter((x) => x.tid !== s.userTid && x.tid >= 0).sort((a, b) => b.ratings.ovr - a.ratings.ovr)[0];
    p.tid = -1;
    // Make room on the roster
    const spare = mine(s).find((x) => x.role === p.role)!;
    spare.tid = -1;
    s.teams.find((t) => t.tid === s.userTid)!.cash = 100_000;
    return { s, p };
  }

  it('is cheaper for good answers and loses them on two poor ones', () => {
    const { s, p } = freeStar();
    const table = tableFor(s, p.pid)!;
    expect(table.worries).toHaveLength(2);
    const pick = (good: boolean, i: number) => table.answers.find((a) => fits(table.worries[i], a.id) === good)?.id;
    const bad = [pick(false, 0)!, pick(false, 1)!];
    const lost = answerTable(s, p.pid, bad);
    expect(lost.ok).toBe(false);
    expect(lost.state.players.find((x) => x.pid === p.pid)!.tid).toBe(table.rival!.tid);
    expect(lost.state.r2!.tables!.used).toBe(1);

    const good = table.worries.map((_, i) => pick(true, i) ?? pick(false, i)!);
    expect(tablePrice(s, table, good)).toBeLessThanOrEqual(tablePrice(s, table, bad));
  });

  it('happens at most twice an offseason', () => {
    const { s, p } = freeStar();
    s.r2 = { tables: { season: s.season, used: TABLES_PER_SEASON } };
    expect(tableFor(s, p.pid)).toBeUndefined();
  });
});

describe('Road Trip', () => {
  it('is open to staff who worked on growth, and has three stops', () => {
    let s = league(1);
    s.phase = 'FREE_AGENCY';
    s.draft = undefined;
    s.teams.find((t) => t.tid === s.userTid)!.choices = { season: s.season, staff: 'grow', growPids: [mine(s)[0].pid] };
    expect(tripOpen(s)).toBe(true);
    s = planTrip(s);
    for (let i = 0; i < 3; i++) s = visit(s, tripStop(s)![i % 2]);
    expect(s.r2!.trip!.notes).toHaveLength(3);
    expect(tripStop(s)).toBeUndefined();
    expect(tripOpen(s)).toBe(false);
  });
});

describe('Small upgrades and long shots', () => {
  it('lets a child remember how the parent was treated', () => {
    const s = league(1);
    const [parent, child] = [s.players.find((p) => p.tid !== s.userTid && p.tid >= 0)!, s.players.find((p) => p.tid === -1)!];
    remember(s, parent, { id: 'a', good: false, weight: 3, text: 'You let me go.' });
    child.parentPid = parent.pid;
    childRemembers(s, [child.pid]);
    expect(child.refusesTid).toBe(s.userTid);
  });

  it('learns from losing to a dynasty, to a limit', () => {
    const s = league(1);
    const them = s.teams.find((t) => t.tid !== s.userTid)!.tid;
    s.dynasties = [{ tid: them, season: s.season, name: 'x', tier: 'x' } as never];
    for (let i = 0; i < 5; i++) learnFromLoss(s, them, s.userTid);
    expect(lessonEdge(s, them)).toBe(3);
  });

  it('opens a school after three generations', () => {
    const s = league(1);
    const [a, b, c] = s.players;
    noteLesson(s, a.pid, b.pid);
    noteLesson(s, b.pid, c.pid);
    openSchools(s);
    expect(s.r2!.schools![0].pids).toEqual(expect.arrayContaining([a.pid, b.pid, c.pid]));
  });

  it('settles an analyst bet', () => {
    const s = league(1);
    const preview = s.seasonPreviews?.find((x) => x.season === s.season);
    const pick = preview?.analysts.find((a) => a.championTid !== s.userTid);
    if (!pick) return;
    const bet = placeBet(s, pick.id);
    settleBet(bet, s.userTid, pick.championTid, []);
    expect(bet.r2!.betWins![pick.id]).toBe(1);
  });

  it('offers a nickname and can be embraced', () => {
    const s = league(1);
    const p = mine(s)[0];
    s.r2 = { nickOffer: { pid: p.pid, nick: 'Lighthouse', why: 'x', season: s.season } };
    expect(answerNickname(s, true).r2!.nicknames![p.pid]).toBe('Lighthouse');
    expect(answerNickname(s, false).r2!.nicknames).toBeUndefined();
  });

  it('speaks a prophecy only when a number is retired', () => {
    const s = league(1);
    expect(prophecyOpen(s)).toBe(false);
    const p = mine(s)[0];
    s.teams.find((t) => t.tid === s.userTid)!.retiredNumbers = [
      { number: 1, pid: p.pid, ign: p.ign, season: s.season, gift: 'clutch', flaw: 'tilter' },
    ];
    expect(prophecyOpen(s)).toBe(true);
    const named = nameProphecy(s, prophecyCandidates(s)[0].pid);
    expect(named.r2!.prophecy!.pid).toBeDefined();
    expect(prophecyOpen(named)).toBe(false);
  });

  it('reads the weather, the museum and a friend’s club', () => {
    const s = league(1);
    expect(weather(s)).toBeDefined();
    expect(museumRooms(s).map((r) => r.name)).toHaveLength(7);
    const club = parseClub(exportClub(s))!;
    expect(club.players).toHaveLength(5);
    expect(parseClub('not a club')).toBeUndefined();
    expect(parseClub('{"lolsimClub":1,"players":[]}')).toBeUndefined();
    const visited = withSeed(2, () => playTo(playTo(playTo(setVisitor(s, club), 'REGULAR_SEASON'), 'PLAYOFFS'), 'WORLDS'));
    expect(visited.worlds!.participants.filter((p) => p.seedLabel === 'Guest')).toHaveLength(1);
    const done = withSeed(3, () => simRemainingWorlds(visited));
    expect(done.worlds!.championId ?? done.phase).toBeDefined();
  });
});

describe('Many seasons with round 2', () => {
  it('stays consistent', async () => {
    let s = league(11);
    for (let season = 0; season < 12; season++) {
      await new Promise((done) => setTimeout(done));
      withSeed(12 + season, () => {
        s = playTo(playTo(s, 'REGULAR_SEASON'), 'RESIGNING');
        s = startOrigin(s, season);
        while (originCard(s)) s = chooseOrigin(s, (season % 2) as 0 | 1);
        s = playTo(s, 'FREE_AGENCY');
        s = playTo(s, 'PRESEASON');
        if (prophecyOpen(s)) s = nameProphecy(s, prophecyCandidates(s)[0]?.pid);
      });
    }
    const saved = JSON.parse(JSON.stringify(s)) as LeagueState;
    expect(saved.r2).toEqual(JSON.parse(JSON.stringify(s.r2)));
    expect((s.heirlooms ?? []).length).toBeLessThanOrEqual(SHELF_SIZE);
    expect((s.r2!.speeches ?? []).length).toBeLessThanOrEqual(40);
    for (const p of s.players) expect(Number.isFinite(p.ratings.ovr)).toBe(true);
    console.log(
      'round 2 after 12 seasons:',
      JSON.stringify({
        schools: s.r2!.schools?.length ?? 0,
        speeches: s.r2!.speeches?.length ?? 0,
        famous: s.r2!.famousPlays?.length ?? 0,
        legacy: s.r2!.legacyPlays?.length ?? 0,
        lessons: s.r2!.lessons,
        gm: s.r2!.rivalGm,
        owner: s.r2!.owner,
        cases: s.r2!.cases,
        kid: s.r2!.crowdKid?.name,
        nick: s.r2!.nicknames,
        prophecy: s.r2!.prophecy?.result,
        lastNights: s.r2!.lastNights?.length ?? 0,
        numbers: s.teams.find((t) => t.tid === s.userTid)!.retiredNumbers?.length ?? 0,
      })
    );
  }, 300_000);
});
