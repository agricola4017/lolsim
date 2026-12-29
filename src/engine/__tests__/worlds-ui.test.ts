import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { WorldsAwardsCard } from '../../components/WorldsAwardsCard';
import { WorldsBracket } from '../../components/WorldsBracket';
import { WorldsPreview } from '../../components/WorldsPreview';
import { WorldsStage } from '../../components/WorldsStage';
import { WorldsTeamCards } from '../../components/WorldsTeamCards';
import { withSeed } from '../../utils/seededRandom';
import {
  collectWorldsPlayersStats,
  formatWorldsSeed,
  getWorldsKnockoutMvps,
  worldsSeedNumber,
} from '../../utils/worldsDisplay';
import { simWorldsGame } from '../international';
import { advancePhase, createNewLeague, simDays, simToPhaseEnd } from '../league';
import { SWISS_ROUNDS } from '../worldsFormat';

function reachWorlds(seed = 21) {
  return withSeed(seed, () => {
    let s = createNewLeague({ userTid: 0 });
    for (let i = 0; i < 60 && !s.worlds; i++) {
      s = simToPhaseEnd(s);
      if (!s.worlds) s = advancePhase(s);
    }
    return s;
  });
}

describe('Worlds UI seeds, analyst odds, knockout MVPs & Meet the Players', () => {
  it('formats Worlds seeds and wildcard labels cleanly', () => {
    expect(formatWorldsSeed({ id: 'reg-0', tid: 0, seedLabel: 'PRL #1' })).toBe('PRL #1');
    expect(formatWorldsSeed({ id: 'intl-lpl-1', seedLabel: 'LPL #2' })).toBe('LPL #2');
    expect(formatWorldsSeed({ id: 'wild-vn', seedLabel: 'VCS' })).toBe('VCS WC');
    expect(formatWorldsSeed({ id: 'guest-1', seedLabel: 'Guest' })).toBe('Guest');
    expect(worldsSeedNumber({ seedLabel: 'LCK #3' })).toBe(3);
    expect(worldsSeedNumber({ seedLabel: 'VCS' })).toBe(99);
  });

  it('shows seeds, analyst win odds, SF/Finals MVPs, and Meet the Players during Worlds', () => {
    let s = reachWorlds(22);
    expect(s.worlds).toBeDefined();

    // Advance until at least the knockout semifinal finishes so we can assert SF MVP appears before Finals finish
    s = withSeed(22, () => {
      let cur = s;
      for (let i = 0; i < 200; i++) {
        const open = cur.worlds!.series.find(
          (sr) => !sr.winnerId && sr.blueId && sr.redId && !sr.id.endsWith('-fin')
        );
        if (!open) break;
        cur = simWorldsGame(cur, open.id).nextState;
      }
      return cur;
    });

    const worlds = s.worlds!;
    const ko = getWorldsKnockoutMvps(worlds);
    expect(ko.semifinals.length).toBeGreaterThanOrEqual(1);
    expect(ko.finals).toBeUndefined();

    // Stats collector captures played tournament matches
    const statsMap = collectWorldsPlayersStats(worlds);
    expect(statsMap.size).toBeGreaterThan(0);

    // Bracket displays seeds, analyst odds, and explicit SF MVP label
    const bracketHtml = renderToStaticMarkup(
      React.createElement(WorldsBracket, {
        worlds,
        state: s,
        userTid: s.userTid,
        canPlay: true,
        onSimGame: () => {},
        onSimSeries: () => {},
        onSelectGame: () => {},
        onSelectTeam: () => {},
        onSelectPlayer: () => {},
      })
    );
    expect(bracketHtml).toContain('Analysts');
    expect(bracketHtml).toContain('SF MVP:');
    expect(bracketHtml).toContain('#1');

    // Stage displays league seeds instead of raw region codes
    const stageHtml = renderToStaticMarkup(
      React.createElement(WorldsStage, { worlds, userTid: s.userTid, spectating: false })
    );
    expect(worlds.participants.some((p) => formatWorldsSeed(p) === 'PRL #1')).toBe(true);
    expect(stageHtml).toMatch(/(PRL|LCK|LPL|LEC|PCS) #\d+/);
    expect(stageHtml).toContain('worlds-stage-seed');

    // Awards card shows SF MVPs even before Grand Final finishes
    const awardsBeforeFinal = renderToStaticMarkup(
      React.createElement(WorldsAwardsCard, { worlds, state: s, onSelectPlayer: () => {} })
    );
    expect(awardsBeforeFinal).toContain('Semifinal');
    expect(awardsBeforeFinal).toContain('Awarded after the Grand Final');

    // Finish the Grand Final -> Finals MVP appears in both bracket and awards card
    const fin = worlds.series.find((sr) => sr.round >= SWISS_ROUNDS && sr.id.endsWith('-fin'))!;
    s = withSeed(23, () => {
      let cur = s;
      while (!cur.worlds!.completed) {
        cur = simWorldsGame(cur, fin.id).nextState;
      }
      return cur;
    });
    const doneWorlds = s.worlds!;
    expect(getWorldsKnockoutMvps(doneWorlds).finals).toBeDefined();

    const finalBracketHtml = renderToStaticMarkup(
      React.createElement(WorldsBracket, {
        worlds: doneWorlds,
        state: s,
        userTid: s.userTid,
        canPlay: false,
        onSimGame: () => {},
        onSimSeries: () => {},
        onSelectGame: () => {},
        onSelectTeam: () => {},
      })
    );
    expect(finalBracketHtml).toContain('Finals MVP:');

    const finalAwardsHtml = renderToStaticMarkup(
      React.createElement(WorldsAwardsCard, {
        awards: doneWorlds.awards,
        worlds: doneWorlds,
        state: s,
      })
    );
    expect(finalAwardsHtml).toContain('Finals MVP');
    expect(finalAwardsHtml).toContain(doneWorlds.finalsMvpIgn!);

    // WorldsTeamCards renders seeds and Meet the players tab button
    const teamCardsHtml = renderToStaticMarkup(
      React.createElement(WorldsTeamCards, {
        state: s,
        worlds: doneWorlds,
        userTid: s.userTid,
        onSelectTeam: () => {},
        onSelectPlayer: () => {},
      })
    );
    expect(teamCardsHtml).toContain('Meet the teams');
    expect(teamCardsHtml).toContain('Meet the players');
    expect(teamCardsHtml).toContain('PRL #1');
  });

  it('renders WorldsPreview with league seeds, strength snapshot, and Meet the Players tab', () => {
    const s = withSeed(25, () => simDays(createNewLeague({ userTid: 0 }), 8));
    const html = renderToStaticMarkup(
      React.createElement(WorldsPreview, {
        state: s,
        onSelectTeam: () => {},
        onSelectPlayer: () => {},
        onNavigate: () => {},
      })
    );
    expect(html).toContain('Meet the Worlds');
    expect(html).toContain('Meet the Players');
    expect(html).toContain('League strength:');
    expect(html).toContain('Star to Watch');
    expect(html).toContain('LCK #1');
  });
});
