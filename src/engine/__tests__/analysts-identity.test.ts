import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AnalystsPanel } from '../../components/AnalystsPanel';
import { SeasonPreviewPanel } from '../../components/SeasonPreviewPanel';
import { SeriesCallsCard } from '../../components/SeriesCallsCard';
import { LeagueState, Player } from '../../types';
import { withSeed } from '../../utils/seededRandom';
import {
  ANALYSTS,
  buildSeasonPreview,
  explainPick,
  getAnalystOdds,
  openAnalystDesk,
} from '../analysts';
import { createNewLeague, simDays, simNextDay, simToPhaseEnd } from '../league';
import { getTeamStarters } from '../ratings';

const NUMBERS_IDX = ANALYSTS.findIndex((a) => a.id === 'numbers');
const STAR_IDX = ANALYSTS.findIndex((a) => a.id === 'star');
const NUMBERS = ANALYSTS[NUMBERS_IDX];
const STAR = ANALYSTS[STAR_IDX];

function invertStarterOvrs(state: LeagueState): LeagueState {
  const copy = structuredClone(state);
  for (const team of copy.teams) {
    for (const p of getTeamStarters(copy.players, team.tid)) {
      p.ratings.ovr = Math.max(20, Math.min(99, 125 - p.ratings.ovr));
      p.ratings.pot = Math.max(p.ratings.ovr, p.ratings.pot);
    }
  }
  return copy;
}

function equalizeClubOvrs(state: LeagueState): LeagueState {
  const copy = structuredClone(state);
  for (const team of copy.teams) {
    team.history = [];
    team.hype = 0.5;
    for (const p of copy.players.filter((x) => x.tid === team.tid)) {
      p.ratings.ovr = 60;
      p.ratings.pot = 65;
      p.awards = [];
      p.stats = [];
      p.ratingsHistory = [{ ...p.ratings, season: copy.season - 1 }];
    }
  }
  return copy;
}

/** Each club's first-choice five, or the same players as in `like`. */
const firstFives = (state: LeagueState, like?: Map<number, Player[]>) =>
  new Map(
    state.teams.map((t) => [
      t.tid,
      like
        ? like.get(t.tid)!.map((p) => state.players.find((x) => x.pid === p.pid)!)
        : getTeamStarters(state.players, t.tid),
    ])
  );

describe('Analyst identities & zero-OVR copy', () => {
  it('keeps the Numbers analyst 100% OVR-blind across odds, reasons, and preseason picks', () => {
    const mid = withSeed(91, () => {
      let s = createNewLeague();
      s = simDays(s, 11);
      return s;
    });
    const flipped = invertStarterOvrs(mid);

    // Who plays can depend on ratings; what the analysts make of the same five must not
    const fives = firstFives(mid);
    const deskA = openAnalystDesk(mid, fives);
    const deskB = openAnalystDesk(flipped, firstFives(flipped, fives));
    for (let a = 0; a < 4; a++) {
      for (let b = a + 1; b < 4; b++) {
        const oddsA = getAnalystOdds(deskA, a, b)[NUMBERS_IDX];
        const oddsB = getAnalystOdds(deskB, a, b)[NUMBERS_IDX];
        expect(oddsB).toBe(oddsA);
        const fav = oddsA >= 50 ? a : b;
        const dog = fav === a ? b : a;
        expect(explainPick(deskB, NUMBERS, fav, dog)).toBe(
          explainPick(deskA, NUMBERS, fav, dog)
        );
      }
    }

    const previewA = buildSeasonPreview(mid).analysts.find((x) => x.id === 'numbers')!;
    const previewB = buildSeasonPreview(flipped).analysts.find((x) => x.id === 'numbers')!;
    expect(previewB.championTid).toBe(previewA.championTid);
    expect(previewB.mvpPid).toBe(previewA.mvpPid);
    expect(previewB.reason).toBe(previewA.reason);
  });

  it('drives the Star watcher via MVPs and 1st Team All-League honors', () => {
    const base = equalizeClubOvrs(withSeed(92, () => createNewLeague()));
    const starStarter = getTeamStarters(base.players, 0)[2];
    starStarter.awards.push(
      { season: base.season - 1, type: 'Regular Season MVP', tid: 0 },
      { season: base.season - 1, type: '1st Team All-League', tid: 0 }
    );

    const desk = openAnalystDesk(base, firstFives(base));
    const odds = getAnalystOdds(desk, 0, 1)[STAR_IDX];
    expect(odds).toBeGreaterThan(60);

    const reason = explainPick(desk, STAR, 0, 1);
    expect(reason).toMatch(/MVP|1st Team All-League/);
    expect(reason).not.toMatch(/\bOVR\b/i);

    const pick = buildSeasonPreview(base).analysts.find((x) => x.id === 'star')!;
    expect(pick.championTid).toBe(0);
    expect(pick.mvpPid).toBe(starStarter.pid);
  });

  it('never mentions OVR in analyst output, previews, series calls, or rendered panels', () => {
    const { s1, s2 } = withSeed(93, () => {
      const s1 = createNewLeague();
      let s = simToPhaseEnd(s1);
      // Reach playoffs so seriesCalls populate
      s = simNextDay(s);
      const s2 = s;
      return { s1, s2 };
    });

    const p1 = buildSeasonPreview(s1);
    const p2 = buildSeasonPreview(s2);
    const desk1 = openAnalystDesk(s1);
    const desk2 = openAnalystDesk(s2);

    const texts: string[] = [
      ...ANALYSTS.flatMap((a) => [a.voice, a.trusts, a.mistake, ...a.says]),
      ...p1.analysts.map((a) => a.reason),
      ...p1.watch.map((w) => w.reason),
      p1.darkHorse.reason,
      p1.user.strength,
      p1.user.worry,
      ...p2.analysts.map((a) => a.reason),
      ...p2.watch.map((w) => w.reason),
      p2.darkHorse.reason,
      p2.user.strength,
      p2.user.worry,
      ...ANALYSTS.flatMap((a) => [
        explainPick(desk1, a, 0, 1),
        explainPick(desk2, a, 0, 1),
        explainPick(desk2, a, 0),
      ]),
      ...(s2.seriesCalls ?? []).flatMap((c) => c.picks.map((pk) => pk.why)),
    ];

    for (const t of texts) {
      expect(t).not.toMatch(/\bOVR\b/i);
    }

    const noop = () => {};
    const html = [
      renderToStaticMarkup(
        createElement(SeasonPreviewPanel, { state: s1, onSelectTeam: noop, onSelectPlayer: noop })
      ),
      renderToStaticMarkup(createElement(AnalystsPanel, { state: s2 })),
      renderToStaticMarkup(createElement(SeriesCallsCard, { state: s2 })),
    ];
    for (const h of html) {
      expect(h).not.toMatch(/\bOVR\b/i);
    }
  });
});
