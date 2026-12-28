import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { OwnerCard } from '../../components/OwnerCard';
import { TeamAnalystCardView } from '../../components/TeamAnalystCard';
import { withSeed } from '../../utils/seededRandom';
import { hireScoutAdvisor, SCOUT_ADVISOR_COST } from '../freeAgency';
import { createNewLeague, simNextDay } from '../league';
import { buildTeamAnalystReport, recommendSeasonAim } from '../teamAnalyst';

describe('Paid Team Analyst integrated with owner plans', () => {
  it('activates when hired with cash or free at Academy Lv 3 / no budget', () => {
    const base = createNewLeague();
    base.settings.realBudget = true;
    base.settings.capType = 'soft';
    const userTeam = base.teams.find((t) => t.tid === base.userTid)!;
    userTeam.academyLevel = 1;
    userTeam.cash = SCOUT_ADVISOR_COST + 50;

    expect(buildTeamAnalystReport(base).active).toBe(false);

    const hired = hireScoutAdvisor(base);
    expect(hired.ok).toBe(true);
    const activeReport = buildTeamAnalystReport(hired.state);
    expect(activeReport.active).toBe(true);
    expect(activeReport.cards.length).toBeGreaterThanOrEqual(3);

    const freeNoBudget = createNewLeague();
    freeNoBudget.settings.realBudget = false;
    const freeReport = buildTeamAnalystReport(freeNoBudget);
    expect(freeReport.active).toBe(true);
    expect(freeReport.freeReason).toContain('no budget');

    const freeAcad = createNewLeague();
    freeAcad.settings.realBudget = true;
    freeAcad.teams.find((t) => t.tid === freeAcad.userTid)!.academyLevel = 3;
    const acadReport = buildTeamAnalystReport(freeAcad);
    expect(acadReport.active).toBe(true);
    expect(acadReport.freeReason).toContain('Academy Lv 3');
  });

  it('recommends build for weak rosters and compete/all_in for strong rosters, and surfaces inside OwnerCard', () => {
    const weak = createNewLeague();
    weak.settings.realBudget = false;
    for (const p of weak.players.filter((x) => x.tid === weak.userTid)) {
      p.ratings.ovr = 36;
      p.ratings.pot = 45;
      p.age = 20;
    }
    const weakAdvice = recommendSeasonAim(weak);
    expect(weakAdvice.aim).toBe('build');

    const ownerHtml = renderToStaticMarkup(
      createElement(OwnerCard, { state: weak, onAim: () => {}, onHireAnalyst: () => {} })
    );
    expect(ownerHtml).toContain('Analyst recommends: Build');

    const strong = createNewLeague();
    strong.settings.realBudget = false;
    for (const p of strong.players.filter((x) => x.tid === strong.userTid)) {
      p.ratings.ovr = 82;
      p.age = 25;
    }
    const strongAdvice = recommendSeasonAim(strong);
    expect(['compete', 'all_in']).toContain(strongAdvice.aim);
  });

  it('surfaces owner, replace, and performing well cards and renders both full and compact modes', () => {
    const s = withSeed(77, () => {
      let cur = createNewLeague();
      cur.settings.realBudget = false;
      for (let i = 0; i < 4; i++) cur = simNextDay(cur);
      return cur;
    });

    const report = buildTeamAnalystReport(s);
    expect(report.active).toBe(true);
    const kinds = new Set(report.cards.map((c) => c.kind));
    expect(kinds.has('owner')).toBe(true);
    expect(kinds.has('replace')).toBe(true);
    expect(kinds.has('performing')).toBe(true);
    for (const c of report.cards) {
      expect(c.title.length).toBeGreaterThan(0);
      expect(c.why.length).toBeGreaterThan(0);
      if (c.actionRoute) expect(c.actionRoute).toMatch(/^[a-z_/0-9]+$/);
    }

    const fullHtml = renderToStaticMarkup(
      createElement(TeamAnalystCardView, {
        state: s,
        onHire: () => {},
        onSelectPlayer: () => {},
        onNavigate: () => {},
      })
    );
    expect(fullHtml).toContain('Team Analyst');
    expect(fullHtml).toContain('Owner Plan');
    expect(fullHtml).toContain('Replace');
    expect(fullHtml).toContain('Performing Well');

    const compactHtml = renderToStaticMarkup(
      createElement(TeamAnalystCardView, {
        state: s,
        compact: true,
        onHire: () => {},
        onSelectPlayer: () => {},
        onNavigate: () => {},
      })
    );
    expect(compactHtml).toContain('Full brief');
  });
});
