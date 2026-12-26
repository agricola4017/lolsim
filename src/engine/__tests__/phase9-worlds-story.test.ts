import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FinalBuildUp } from '../../components/FinalBuildUp';
import { LeagueState, WorldsTournament } from '../../types';
import { withSeed } from '../../utils/seededRandom';
import { userSeries, usualStyle } from '../elimination';
import { evolveInternationalRivals, simRemainingWorlds, simWorldsGame, simWorldsRound, simWorldsSeries } from '../international';
import { createNewLeague, eventTools, simToPhaseEnd } from '../league';
import { avgOvr } from '../ratings';
import { nameStars, restlessStar, RIVAL_STARS } from '../rivalStars';
import { armPlay, currentBook, handOf, KNOCKOUT_HAND, nextPlay, ownedPlays } from '../round2/playbook';
import { museumRooms } from '../round2/museum';
import { askingPrice } from '../storyline';
import { eventsFreeAgencyOpen, ensureEvents } from '../seasonEvents';
import { grudgeLine, pastMeetings, worldsRevenge } from '../worldsStory';
import { getWorldsFinal, SWISS_ROUNDS } from '../worldsFormat';

const atWorlds = withSeed(51, () => {
  let s = createNewLeague();
  while (s.phase !== 'WORLDS') s = simToPhaseEnd(s);
  return s;
});
const over = withSeed(52, () => simRemainingWorlds(atWorlds));

/** A Worlds at the quarterfinals, managed by a league club that is in them. */
function atQuarters(): LeagueState {
  for (let seed = 1; seed < 40; seed++) {
    let s = withSeed(seed, () => {
      let x = atWorlds;
      for (let i = 0; i < SWISS_ROUNDS; i++) x = simWorldsRound(x);
      return x;
    });
    const ours = s.worlds!.series.filter((x) => x.round === SWISS_ROUNDS).flatMap((x) => [x.blueId, x.redId]).find((id) => id.startsWith('reg-'));
    if (ours) return (s = { ...s, userTid: Number(ours.slice(4)), r2: {} });
  }
  throw new Error('no league club got through');
}

describe('Rival stars', () => {
  it('stand out at five clubs without making them stronger', () => {
    const rivals = structuredClone(atWorlds.internationalRivals!);
    expect(rivals.filter((r) => r.star)).toHaveLength(RIVAL_STARS);
    for (const r of rivals) delete r.star;
    const before = rivals.map((r) => avgOvr(r.starters));
    nameStars(rivals, 2030);
    for (const [i, r] of rivals.entries()) {
      expect(Math.abs(avgOvr(r.starters) - before[i])).toBeLessThanOrEqual(1);
      if (!r.star) continue;
      const star = r.starters.find((p) => p.pid === r.star!.pid)!;
      expect(star.ratings.ovr).toBeGreaterThan(avgOvr(r.starters) + 3);
    }
  });

  it('stay with their club until they retire, and are then replaced', () => {
    withSeed(6, () => {
      const s = structuredClone(atWorlds);
      let farewells = 0;
      for (let i = 0; i < 12; i++) {
        const stars = s.internationalRivals!.flatMap((r) => r.starters.filter((p) => p.pid === r.star?.pid));
        const events = s.events.filter((e) => e.id.startsWith('rival-star-')).length;
        evolveInternationalRivals(s);
        s.season += 1;
        const now = new Set(s.internationalRivals!.flatMap((r) => r.starters.map((p) => p.pid)));
        const gone = stars.filter((p) => !now.has(p.pid));
        for (const p of gone) expect(p.age).toBeGreaterThanOrEqual(29);
        expect(s.events.filter((e) => e.id.startsWith('rival-star-')).length - events).toBe(gone.length);
        farewells += gone.length;
        expect(s.internationalRivals!.filter((r) => r.star).length).toBeGreaterThanOrEqual(RIVAL_STARS);
      }
      expect(farewells).toBeGreaterThan(0);
    });
  });

  it('can come to the league as the Worlds star on the market', () => {
    const s = structuredClone(over);
    const club = s.internationalRivals!.find((r) => r.star)!;
    const star = club.starters.find((p) => p.pid === club.star!.pid)!;
    star.age = 25;
    star.ratings.ovr = 72;
    for (const r of s.internationalRivals!) if (r !== club) delete r.star;
    expect(restlessStar(s)?.star).toBe(star);
    ensureEvents(s).seed = 3 - (s.season % 3);
    eventsFreeAgencyOpen(s, eventTools);
    expect(s.seasonEvents!.star?.ign).toBe(star.ign);
    expect(club.starters.map((p) => p.ign)).not.toContain(star.ign);
    expect(new Set(club.starters.map((p) => p.pid)).size).toBe(5);
    expect(club.star).toBeUndefined();
  });
});

describe('Worlds awards', () => {
  it('name an MVP, a five with one in each role, and a young breakout player', () => {
    const { mvp, five, breakout } = over.worlds!.awards!;
    expect(five.map((a) => a.role)).toEqual(['TOP', 'JGL', 'MID', 'ADC', 'SUP']);
    expect(five).toContainEqual(mvp);
    if (breakout) {
      const age = over.worlds!.participants.flatMap((p) => p.starters).find((p) => p.pid === breakout.pid)!.age;
      expect(age).toBeLessThanOrEqual(21);
    }
    expect(over.worldsHistory![0].awards).toEqual(over.worlds!.awards);
    for (const a of five) {
      const player = over.players.find((p) => p.pid === a.pid);
      const theirs = a.clubId.startsWith('reg-');
      expect(Boolean(player?.awards.some((x) => x.type === 'All-Worlds'))).toBe(theirs);
    }
  });

  it('raise the asking price until the next season', () => {
    const s = structuredClone(over);
    const p = s.players.find((x) => x.tid === s.userTid)!;
    const plain = askingPrice({ ...s, worlds: undefined }, p).amount;
    s.worlds!.awards!.mvp.pid = p.pid;
    expect(askingPrice(s, p).amount).toBeGreaterThan(plain);
    expect(askingPrice({ ...s, season: s.season + 1 }, p).amount).toBe(plain);
  });
});

describe('Grudges', () => {
  const me = `reg-${over.userTid}`;
  /** A past Worlds with one knockout series between the user and a rival. */
  const past = (season: number, weWon: boolean): WorldsTournament => ({
    ...over.worlds!,
    season,
    series: [
      { id: `w-${season}-qf1`, round: SWISS_ROUNDS, roundName: 'Worlds Quarterfinals', bestOf: 5, blueId: me, redId: 'intl-lck-1', blueWins: weWon ? 3 : 1, redWins: weWon ? 1 : 3, gids: [], winnerId: weWon ? me : 'intl-lck-1' },
    ],
  });
  const withPast = (...worlds: WorldsTournament[]): LeagueState => ({ ...over, worlds: undefined, worldsHistory: worlds });

  it('remember every meeting and who ended whose run', () => {
    const s = withPast(past(2027, false), past(2028, false));
    expect(pastMeetings(s, 'intl-lck-1').map((m) => m.score)).toEqual(['1–3', '1–3']);
    expect(grudgeLine(s, 'intl-lck-1')).toBe('Third meeting at Worlds. They ended your 2028 run.');
    expect(grudgeLine(s, 'intl-lck-1', 'past')).toBe('You have won 0 of 2 meetings at Worlds. They ended your 2028 run.');
    expect(grudgeLine(s, 'intl-lck-2')).toBeUndefined();
  });

  it('are settled by sending them home', () => {
    const s = withPast(past(2027, false), past(2028, true));
    expect(worldsRevenge(s, 2028)).toBe('Gwangju Zenith');
    expect(worldsRevenge(withPast(past(2028, true)), 2028)).toBeUndefined();
    expect(grudgeLine(s, 'intl-lck-1')).toContain('You ended their 2028 run.');
  });

  it('fill the museum’s Worlds room', () => {
    const club = over.worlds!.participants[0].tid!;
    const room = museumRooms({ ...over, userTid: club }).find((r) => r.name === 'Worlds')!;
    expect(room.exhibits).toHaveLength(1);
    expect(room.cases.find((c) => c.id === 'worlds')!.filled).toBe(true);
    const outsider = over.teams.find((t) => !over.worlds!.participants.some((p) => p.tid === t.tid))!.tid;
    expect(museumRooms({ ...over, userTid: outsider }).find((r) => r.name === 'Worlds')!.exhibits).toHaveLength(0);
  });
});

describe('Playbook calls for the knockout', () => {
  /** Play the user's series out, winning it whatever happens on the way. */
  const winSeries = (s: LeagueState, seed: number): LeagueState => {
    const id = userSeries(s)!.id;
    const strong = structuredClone(s);
    for (const p of strong.players.filter((x) => x.tid === s.userTid)) {
      for (const key of Object.keys(p.ratings) as (keyof typeof p.ratings)[]) if (key !== 'season') p.ratings[key] = 400;
    }
    return withSeed(seed, () => simWorldsSeries(strong, id));
  };

  it('are three for all of it, and the coach saves some for later rounds', () => {
    let s = atQuarters();
    const quarter = userSeries(s)!;
    expect(ownedPlays(s, quarter).length).toBeGreaterThanOrEqual(KNOCKOUT_HAND);
    const hand = handOf(s, quarter);
    expect(hand).toHaveLength(KNOCKOUT_HAND);

    s = winSeries(s, 3);
    expect(currentBook(s, quarter.id)!.spent.length).toBeLessThanOrEqual(1);
    s = withSeed(4, () => simWorldsRound(s));
    const semi = userSeries(s)!;
    expect(semi.id).not.toBe(quarter.id);
    expect(handOf(s, semi)).toEqual(hand);
    s = winSeries(s, 5);
    expect(currentBook(s, semi.id)!.spent.length).toBeLessThanOrEqual(2);
    s = withSeed(6, () => simWorldsRound(s));

    const final = userSeries(s)!;
    expect(final.id).toBe(getWorldsFinal(s.worlds!)!.id);
    // The coach would rather hold an earned play than spend it on a style it isn't made for
    const next = nextPlay(s, final);
    if (next?.beats) expect(next.beats).toBe(usualStyle(final.them));
    const w = s.worlds!;
    const { blueId, redId } = getWorldsFinal(w)!;
    const foe = w.participants.find((p) => p.id === (blueId === `reg-${s.userTid}` ? redId : blueId))!;
    const page = renderToStaticMarkup(createElement(FinalBuildUp, { state: s, foe }));
    expect(page).toContain(`Playbook card${KNOCKOUT_HAND - currentBook(s, final.id)!.spent.length === 1 ? '' : 's'} left`);
    expect(page).toContain('in the Swiss rounds, beat');
  }, 30_000);

  it('can be burned early, and then they are gone', () => {
    let s = atQuarters();
    const { id } = userSeries(s)!;
    const hand = handOf(s, userSeries(s)!);
    for (let i = 0; i < 3; i++) {
      s = armPlay(s, hand[i]);
      s = withSeed(7 + i, () => simWorldsGame(s, id).nextState);
      expect(currentBook(s, id)!.spent).toEqual(hand.slice(0, i + 1));
      if (s.worlds!.series.find((x) => x.id === id)!.winnerId) break;
    }
  });
});
