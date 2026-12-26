import { describe, expect, it } from 'vitest';
import { WORLDS_PLACES } from '../../data/rivals';
import { LeagueState } from '../../types';
import { withSeed } from '../../utils/seededRandom';
import { BEST_PLANS, CLASH_DAY, clashChance, clashEffects, clashGrudge, clashOn, clashSeries, MET_EDGE, myClashRun, plansShown, setClashPlan } from '../clash';
import { clubKey, isFollowing, MAX_FOLLOWS, toggleFollow } from '../following';
import { buildWorldsTournament, simRemainingWorlds, simWorldsGame } from '../international';
import { createNewLeague, getStandings, simNextDay, simToPhaseEnd } from '../league';
import { buildQualifier, finishingOrder, qualifierPlaces, worldsEntrants } from '../qualifier';
import { avgOvr } from '../ratings';
import {
  ABROAD, abroadDay, abroadQualified, abroadTable, extraPlaceLeague, HOME_LEAGUE, homeTable, leagueOfClub, placesFor, playAbroad, seasonStory, worldClub, worldNews, worldRanking,
} from '../worldLeagues';

const seed = <T>(fn: () => T) => withSeed(21, fn);
const playTo = (s: LeagueState, day: number) => {
  while (s.day < day) s = simNextDay(s);
  return s;
};
const opening = seed(() => createNewLeague());
const halfway = seed(() => playTo(opening, CLASH_DAY - 1));
/** The league after the draw, run by the club in `place`. */
const drawn = (place: number) => {
  const s = seed(() => simNextDay(halfway));
  const tid = getStandings(s)[place - 1].tid;
  return seed(() => simNextDay({ ...halfway, userTid: tid }));
};
const inside = drawn(1);
const finish = (s: LeagueState) => {
  while (clashOn(s)) s = simNextDay(s);
  return s;
};

describe('The other leagues', () => {
  it('open with the season and play one match a club each match day', () => {
    expect(opening.abroad).toMatchObject({ season: opening.season, results: [] });
    const s = playTo(opening, 4);
    expect(abroadDay(s)).toBe(4);
    for (const league of ABROAD) for (const row of abroadTable(s, league)) expect(row.wins + row.losses).toBe(4);
  });

  it('have everyone meet everyone the same number of times over a season, give or take one round', () => {
    const s = structuredClone(opening);
    playAbroad(s, 22);
    const met = new Map<string, number>();
    for (const [, a, b] of s.abroad!.results) {
      expect(leagueOfClub(a)).toBe(leagueOfClub(b));
      const key = [a, b].sort().join();
      met.set(key, (met.get(key) ?? 0) + 1);
    }
    const lck = [...met].filter(([key]) => key.includes('lck')).map(([, n]) => n);
    expect(lck).toHaveLength(15);
    expect(Math.max(...lck) - Math.min(...lck)).toBeLessThanOrEqual(1);
  });

  it('give the same results however the days are played, and leave the user’s dice alone', () => {
    const [once, daily] = [structuredClone(opening), structuredClone(opening)];
    playAbroad(once, 22);
    for (let day = 1; day <= 22; day++) playAbroad(daily, day);
    expect(daily.abroad).toEqual(once.abroad);
    const roll = (extra: boolean) =>
      withSeed(3, () => {
        const s = structuredClone(opening);
        delete s.abroad;
        delete s.internationalRivals;
        if (extra) playAbroad(s, 5);
        return Math.random();
      });
    expect(roll(true)).toBe(roll(false));
  });

  it('are won more often by the better clubs', () => {
    let [better, all] = [0, 0];
    for (let season = 0; season < 6; season++) {
      const s = structuredClone(opening);
      s.season += season;
      delete s.abroad;
      playAbroad(s, 22);
      const ovr = (id: string) => avgOvr(s.internationalRivals!.find((r) => r.id === id)!.starters);
      for (const [, w, l] of s.abroad!.results) {
        if (Math.abs(ovr(w) - ovr(l)) < 4) continue;
        all += 1;
        if (ovr(w) > ovr(l)) better += 1;
      }
    }
    expect(better / all).toBeGreaterThan(0.62);
    expect(better / all).toBeLessThan(0.95);
  });

  it('rank every club in the world once, and agree with the user’s table', () => {
    const ranked = worldRanking(halfway);
    expect(ranked).toHaveLength(halfway.teams.length + halfway.internationalRivals!.length);
    expect(new Set(ranked.map((r) => r.club.id)).size).toBe(ranked.length);
    expect(ranked.reduce((sum, r) => sum + r.moved, 0)).toBe(0);
    for (const row of homeTable(halfway)) {
      const team = halfway.teams.find((t) => clubKey(t.tid) === row.id)!;
      expect([row.wins, row.losses]).toEqual([team.wins, team.losses]);
    }
  });

  it('tell short news, with a line for the clubs the user follows', () => {
    const quiet = halfway.internationalRivals!.find((r) => !worldNews(halfway, 3).some((n) => n.club === r.id || n.foe === r.id))!;
    const s = toggleFollow(halfway, quiet.id);
    const news = worldNews(s, 3);
    expect(news.length).toBeLessThanOrEqual(3);
    expect([news[0].club, news[0].foe]).toContain(quiet.id);
    const named = news.flatMap((n) => [n.club, n.foe]).filter(Boolean);
    expect(new Set(named).size).toBe(named.length);
  });

  it('let the user follow two clubs, dropping the oldest', () => {
    let s = halfway;
    for (const id of ['reg-3', 'intl-lck-1', 'intl-lec-2']) s = toggleFollow(s, id);
    expect(s.following).toHaveLength(MAX_FOLLOWS);
    expect(isFollowing(s, 'reg-3')).toBe(false);
    expect(isFollowing(toggleFollow(s, 'intl-lec-2'), 'intl-lec-2')).toBe(false);
  });
});

describe('Midseason Clash', () => {
  it('draws eight clubs by their tables, with no league meeting itself first', () => {
    const { clubs, series } = inside.clash!;
    const count = (league: string) => clubs.filter((id) => leagueOfClub(id) === league).length;
    expect(new Set(clubs).size).toBe(8);
    expect(['PRL', 'LCK', 'LPL', 'LEC', 'PCS'].map(count)).toEqual([2, 2, 2, 1, 1]);
    for (const s of series.filter((x) => x.round === 0)) expect(leagueOfClub(s.blueId)).not.toBe(leagueOfClub(s.redId));
  });

  it('waits for the user’s matches, one a day, before the league goes on', () => {
    expect(clashSeries(inside)).toBeDefined();
    const next = seed(() => simNextDay(inside));
    expect(next.day).toBe(CLASH_DAY);
    expect(next.clash!.games).toHaveLength(1);
    expect(next.clash!.games[0].why).toBeDefined();
    expect(next.games).toHaveLength(inside.games.length);
    const over = seed(() => finish(next));
    expect(over.clash!.championId).toBeDefined();
    expect(over.clash!.series.every((s) => s.winnerId)).toBe(true);
    expect(seed(() => simNextDay(over)).day).toBe(CLASH_DAY + 1);
  });

  it('is played at once when the user isn’t in it, or is only watching', () => {
    const outside = drawn(6);
    expect(clashOn(outside)).toBe(false);
    expect(outside.clash!.games).toHaveLength(0);
    expect(outside.clashHistory).toHaveLength(1);
    const watching = seed(() => simNextDay({ ...halfway, settings: { ...halfway.settings, spectatorMode: true } }));
    expect(clashOn(watching)).toBe(false);
  });

  it('gives better odds with the best plans, which can’t change once a series starts', () => {
    const s = clashSeries(inside)!;
    expect(clashChance(inside, s.id, 'best')).toBeGreaterThan(clashChance(inside, s.id, 'hidden'));
    const open = setClashPlan(inside, s.id, 'best');
    const played = seed(() => simNextDay(open));
    expect(setClashPlan(played, s.id, 'hidden')).toBe(played);
    expect(plansShown(played)).toBe(1);
    expect(plansShown(seed(() => simNextDay(inside)))).toBe(0);
    expect(BEST_PLANS).toBeGreaterThan(0);
  });

  it('gives the winner’s league one more place, and pays the user', () => {
    const over = seed(() => finish(inside));
    const league = extraPlaceLeague(over)!;
    expect(league).toBe(leagueOfClub(over.clash!.championId!));
    expect(placesFor(over, league)).toBe((WORLDS_PLACES[league] ?? 3) + 1);
    expect(over.events.some((e) => e.id === `clash-${over.season}-won`)).toBe(true);
    expect(seasonStory(over, over.clash!.championId!)).toBe(`Won the Midseason Clash on day ${CLASH_DAY}.`);
  });
});

/** A finished Clash that `id` won, after the user lost to `foe` with their best plans. */
function decided(s: LeagueState, id: string, foe: string): LeagueState {
  const next = structuredClone(s);
  const first = clashSeries(next)!;
  const me = clubKey(next.userTid);
  Object.assign(first, first.blueId === me ? { redId: foe } : { blueId: foe }, { winnerId: foe, gids: [1] });
  next.clash!.plans[first.id] = 'best';
  next.clash!.championId = id;
  return next;
}

describe('What reaches Worlds', () => {
  const tids = getStandings(inside).map((t) => t.tid);

  it('sends the clubs that finished highest abroad, with their real records', () => {
    const s = structuredClone(halfway);
    const worlds = seed(() => buildWorldsTournament(s, tids[0], tids[1], tids[2]));
    expect(worlds.participants).toHaveLength(16);
    const abroad = worlds.participants.filter((p) => p.id.startsWith('intl-'));
    expect(abroad.map((p) => p.id)).toEqual(abroadQualified(s));
    for (const p of abroad) {
      const row = abroadTable(s, leagueOfClub(p.id)).find((r) => r.id === p.id)!;
      expect(row.wins + row.losses).toBe(22);
      expect(p.blurb!.record).toBe(`${row.wins}–${row.losses}`);
    }
    expect(worlds.participants.at(-1)!.id.startsWith('wild')).toBe(true);
  });

  it('gives the Clash winner’s league the wildcard’s place, and the winner an easy first match', () => {
    const champion = abroadTable(inside, 'LPL')[0].id;
    const s = decided(inside, champion, champion);
    const worlds = seed(() => buildWorldsTournament(s, tids[0], tids[1], tids[2]));
    expect(worlds.participants.filter((p) => leagueOfClub(p.id) === 'LPL')).toHaveLength(5);
    expect(worlds.participants.some((p) => p.id.startsWith('wild'))).toBe(false);
    if (!worlds.participants.some((p) => p.id === champion)) return;
    expect(worlds.topSeed).toBe(champion);
    const first = worlds.series.find((x) => [x.blueId, x.redId].includes(champion))!;
    const foe = first.blueId === champion ? first.redId : first.blueId;
    const weakest = worlds.participants.filter((p) => p.id !== champion).sort((a, b) => avgOvr(a.starters) - avgOvr(b.starters)).slice(0, 4);
    expect(weakest.map((p) => p.id)).toContain(foe);
  });

  it('sends a fourth club from the user’s league when that league won', () => {
    let s = decided(inside, clubKey(tids[0]), abroadTable(inside, 'LCK')[0].id);
    s = seed(() => {
      while (s.phase !== 'WORLDS') s = simToPhaseEnd(s);
      return s;
    });
    expect(s.qualifier!.extraPlace).toBe(true);
    expect(qualifierPlaces(s.qualifier!)).toBe(4);
    const there = s.worlds!.participants.flatMap((p) => p.tid ?? []);
    expect(there).toEqual(worldsEntrants(s.qualifier!));
    expect(new Set(there).size).toBe(4);
    expect(s.worlds!.participants).toHaveLength(16);
    expect(buildQualifier(s, finishingOrder(s)).extraPlace).toBeUndefined();
  }, 60_000);

  it('carries what was shown and learned into the user’s matches there', () => {
    const foe = abroadTable(inside, 'LCK')[0].id;
    const s = decided(inside, foe, foe);
    expect(clashEffects(s, foe).map((e) => e.points)).toEqual([MET_EDGE, -1]);
    expect(clashEffects(s, 'intl-pcs-4').map((e) => e.points)).toEqual([-1]);
    expect(clashGrudge(s, foe)).toBe('They knocked you out of the Midseason Clash.');
    expect(clashGrudge(s, 'intl-pcs-4')).toBeUndefined();
    s.userTid = tids[0];
    s.clash!.series.forEach((x) => expect(x.id.startsWith('c-')).toBe(true));
    const at = structuredClone(s);
    at.phase = 'WORLDS';
    at.worlds = seed(() => buildWorldsTournament(at, tids[0], tids[1], tids[2]));
    const mine = at.worlds.series.find((x) => [x.blueId, x.redId].includes(clubKey(tids[0])))!;
    expect(seed(() => simWorldsGame(at, mine.id)).game).toBeDefined();
  });

  it('works in a save from before the other leagues played', () => {
    let s = structuredClone(halfway);
    delete s.abroad;
    s.internationalRivals = s.internationalRivals!.filter((r) => ['intl-lck-1', 'intl-lck-2', 'intl-lpl-1', 'intl-lpl-2', 'intl-lec-1'].includes(r.id));
    s = seed(() => {
      s = simNextDay(s);
      expect(abroadDay(s)).toBe(CLASH_DAY);
      while (s.phase !== 'WORLDS') s = simToPhaseEnd(s);
      return simRemainingWorlds(s);
    });
    expect(s.worlds!.completed).toBe(true);
    expect(s.internationalRivals).toHaveLength(22);
  }, 60_000);

  it('starts again the next season', () => {
    let s = inside;
    s = seed(() => {
      while (s.season === inside.season) s = simToPhaseEnd(s);
      return s;
    });
    expect(s.clash).toBeUndefined();
    expect(s.clashHistory).toHaveLength(1);
    expect(myClashRun(s)).toHaveLength(0);
    expect(abroadTable(s, 'LCK').every((r) => r.wins + r.losses === 0)).toBe(true);
    expect(worldClub(s, 'intl-lck-1')!.league).toBe('LCK');
    expect(homeTable(s)).toHaveLength(s.teams.length);
    expect(HOME_LEAGUE).toBe('PRL');
  }, 60_000);
});
