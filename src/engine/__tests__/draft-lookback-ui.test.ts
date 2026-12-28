import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DraftLookBackView } from '../../views/DraftLookBackView';
import { withSeed } from '../../utils/seededRandom';
import { summarizeLookBackPlayer } from '../draftLookBack';
import { createNewLeague } from '../league';
import { LeagueState } from '../../types';

function makeBase(): LeagueState {
  return withSeed(31, () => createNewLeague({ userTid: 0 }));
}

describe('Draft Look-Back delta, placement, milestones & pagination', () => {
  it('summarizes current placement and career milestones accurately', () => {
    const s = makeBase();
    s.season = 2030;
    s.teams[0].wins = 18;
    s.teams[0].losses = 4;
    s.teams[0].history = [
      {
        season: 2030,
        wins: 18,
        losses: 4,
        playoffResult: 'Finals',
        teamOvr: 65,
        payroll: 2000,
        rosterPids: [],
      },
    ];
    s.worlds = {
      season: 2030,
      format: 'swiss',
      participants: [
        {
          id: 'reg-0',
          tid: 0,
          city: s.teams[0].city,
          mascot: s.teams[0].mascot,
          name: s.teams[0].name,
          abbrev: s.teams[0].abbrev,
          region: s.teams[0].region,
          color: s.teams[0].color,
          secondaryColor: s.teams[0].secondaryColor,
          seedLabel: 'PRL #2',
          starters: [],
          rosterPids: [],
          worldsTitles: 0,
        },
      ],
      series: [],
      completed: false,
      games: [],
    };
    const p = s.players.find((x) => x.tid === 0)!;
    s.worlds.participants[0].rosterPids = [p.pid];
    p.hof = true;
    p.awards = [
      { season: 2029, type: 'Champion', tid: 0 },
      { season: 2029, type: 'Regular Season MVP', tid: 0 },
      { season: 2029, type: '1st Team All-League', tid: 0 },
      { season: 2029, type: 'All-Star', tid: 0 },
      { season: 2028, type: 'Rookie of the Year', tid: 0 },
    ];
    p.stats = [
      {
        season: 2029,
        tid: 0,
        playoffs: true,
        gp: 8,
        wins: 6,
        losses: 2,
        minutes: 240,
        kills: 30,
        deaths: 12,
        assists: 40,
        cs: 2000,
        csAt15: 1000,
        csDiff15: 120,
        gold: 95000,
        goldDiff15: 3000,
        damage: 140000,
        damageShareSum: 2,
        kpSum: 5,
        visionScore: 160,
        wardsPlaced: 60,
        wardsCleared: 20,
        firstBloods: 2,
        soloKills: 4,
        towers: 12,
        dragons: 8,
        heralds: 3,
        barons: 2,
        mvpScoreSum: 60,
        champsPlayed: { ahri: 5 },
      },
    ];

    const meta = summarizeLookBackPlayer(s, p);
    expect(meta.clubLabel).toBe(s.teams[0].abbrev);
    expect(meta.placement).toContain('#1 (18–4');
    expect(meta.placement).toContain('Finals');
    expect(meta.placement).toContain('Worlds');
    const labels = meta.milestones.map((m) => m.label);
    expect(labels).toContain('HOF');
    expect(labels).toContain('Champ');
    expect(labels).toContain('MVP');
    expect(labels).toContain('All-League');
    expect(labels).toContain('All-Star');
    expect(labels).toContain('ROY');
    expect(labels).toContain('Worlds');
  });

  it('stacks classes vertically capped at 5 per page, shows combined OVR (Δ), and paginates to initialSeason', () => {
    const s = makeBase();
    s.season = 2034;
    s.draftLog = [];
    const pool = s.players.filter((p) => p.tid >= 0).slice(0, 7);
    pool.forEach((p, idx) => {
      const draftYear = 2026 + idx; // first season = 2027..2033 (7 classes)
      p.ratingsHistory = [{ ...p.ratings, season: draftYear + 1, ovr: 40 }];
      p.ratings = { ...p.ratings, ovr: 40 + idx + 2 };
      p.peakOvr = Math.max(p.peakOvr, p.ratings.ovr);
      p.awards = idx === 6 ? [{ season: 2033, type: 'All-Star', tid: p.tid }] : [];
      s.draftLog!.push({
        season: draftYear,
        pool: [p.pid],
        picks: [{ round: 1, tid: 0, pid: p.pid }],
        next: 1,
      });
    });

    const page1Html = renderToStaticMarkup(
      React.createElement(DraftLookBackView, { state: s, onSelectPlayer: () => {} })
    );
    expect(page1Html).toContain('OVR (Δ)');
    expect(page1Html).toContain('Club &amp; This Year');
    expect(page1Html).toContain('Milestones');
    expect(page1Html).toContain('All-Star');
    expect(page1Html).toContain('(+8)'); // 40 -> 48 on newest class (idx=6)
    expect(page1Html).toContain('Page 1 of 2');
    // Shows 5 newest classes (2033..2029), NOT 2028 or 2027
    expect(page1Html).toContain('Season 2033 Draft');
    expect(page1Html).toContain('Season 2029 Draft');
    expect(page1Html).not.toContain('Season 2028 Draft');
    expect(page1Html).not.toContain('Season 2027 Draft');

    // Deep-link to 2028 class jumps directly to page 2
    const page2Html = renderToStaticMarkup(
      React.createElement(DraftLookBackView, {
        state: s,
        initialSeason: 2028,
        onSelectPlayer: () => {},
      })
    );
    expect(page2Html).toContain('Page 2 of 2');
    expect(page2Html).toContain('Season 2028 Draft');
    expect(page2Html).toContain('Season 2027 Draft');
    expect(page2Html).not.toContain('Season 2033 Draft');
  });
});
