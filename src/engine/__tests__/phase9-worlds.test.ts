import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { WorldsTrophy } from '../../components/WorldsTrophy';
import { LeagueState, ROLES } from '../../types';
import { withSeed } from '../../utils/seededRandom';
import { simRemainingWorlds, simWorldsGame } from '../international';
import { createNewLeague, simToPhaseEnd } from '../league';
import { teamEdge, visitorEdge } from '../meta';
import { hydrateLeague } from '../storage';
import { payWorlds, userWorldsRun, worldsPlace, wonWorlds } from '../worldsFinish';

const atWorlds = withSeed(71, () => {
  let s = createNewLeague();
  while (s.phase !== 'WORLDS') s = simToPhaseEnd(s);
  return s;
});
const clubs = atWorlds.worlds!.participants.filter((p) => p.tid !== undefined);
const tid = clubs[0].tid!;
/** The same Worlds, seen by the club that opens as champion of the league. */
const mine: LeagueState = { ...atWorlds, userTid: tid };
const opener = atWorlds.worlds!.series.find((s) => s.blueId === clubs[0].id || s.redId === clubs[0].id)!;

/** Worlds played out with one club made unbeatable. */
function winWith(state: LeagueState, club: number): LeagueState {
  const s = structuredClone(state);
  for (const p of s.players.filter((x) => x.tid === club)) {
    for (const key of Object.keys(p.ratings) as (keyof typeof p.ratings)[]) if (key !== 'season') p.ratings[key] = 400;
  }
  return withSeed(5, () => simRemainingWorlds(s));
}
const won = winWith(mine, tid);

/** The players one club fielded in a game. */
const fielded = (s: LeagueState, club: number) => {
  const g = s.worlds!.games[s.worlds!.games.length - 1];
  return (g.blue.tid === club ? g.blue : g.red).players.map((p) => p.pid);
};
const play = (s: LeagueState) => withSeed(9, () => simWorldsGame(s, opener.id).nextState);

describe('Worlds prize money', () => {
  it('gives every club a place, with one champion and one runner-up', () => {
    const places = won.worlds!.participants.map((p) => worldsPlace(won.worlds!, p.id)!).sort((a, b) => a - b);
    expect(places).toEqual([1, 2, 3, 3, 5, 5, 5, 5, ...Array(8).fill(9)]);
    expect(worldsPlace(atWorlds.worlds!, clubs[0].id)).toBeUndefined();
  });

  it('pays each league club once, by its place, and nobody else', () => {
    const prize: Record<number, number> = { 1: 400, 2: 250, 3: 150, 4: 150, 5: 75, 9: 40 };
    const scale = atWorlds.settings.realBudget ? 1 : 0.6;
    for (const team of won.teams) {
      const before = atWorlds.teams.find((t) => t.tid === team.tid)!;
      const club = clubs.find((c) => c.tid === team.tid);
      const due = club ? Math.round(prize[worldsPlace(won.worlds!, club.id)!] * scale) : 0;
      expect(team.cash - before.cash).toBe(due);
      if (club) expect(team.hype).toBeGreaterThanOrEqual(before.hype);
      else expect(team.hype).toBe(before.hype);
    }
    const again = withSeed(5, () => simRemainingWorlds(won));
    expect(again.teams.map((t) => t.cash)).toEqual(won.teams.map((t) => t.cash));
    expect(won.events.filter((e) => e.id === `worlds-prize-${won.season}`)).toHaveLength(1);
  });

  it('never lifts hype past full', () => {
    const s = structuredClone(won);
    for (const t of s.teams) t.hype = 0.99;
    payWorlds(s, s.worlds!);
    expect(Math.max(...s.teams.map((t) => t.hype))).toBe(1);
  });

  it('claims no prize for a Worlds that ended before there was one', () => {
    const old = { ...won, events: won.events.filter((e) => !e.id.startsWith('worlds-prize-')) };
    expect(userWorldsRun(old)!.prize).toBe(0);
  });
});

describe('Your club at Worlds', () => {
  it('plays the lineup you set after Worlds began', () => {
    const s = structuredClone(mine);
    const mid = s.players.find((p) => p.tid === tid && p.rosterSlot === 2)!;
    const top = s.players.find((p) => p.tid === tid && p.rosterSlot === 0)!;
    [mid.rosterSlot, top.rosterSlot] = [0, 2];
    const next = play(s);
    expect(fielded(next, tid)[0]).toBe(mid.pid);
    expect(fielded(next, tid)[2]).toBe(top.pid);
    expect(next.worlds!.participants[0].starters.map((p) => p.pid)).toEqual(fielded(next, tid));
  });

  it('leaves out players who joined after Worlds began', () => {
    const s = structuredClone(mine);
    const mid = s.players.find((p) => p.tid === tid && p.rosterSlot === 2)!;
    const signing = s.players.find((p) => p.tid === -1 && p.role === ROLES[2])!;
    mid.rosterSlot = 5;
    signing.tid = tid;
    signing.rosterSlot = 2;
    const five = fielded(play(s), tid);
    expect(five).toContain(mid.pid);
    expect(five).not.toContain(signing.pid);
  });

  it('still fields five different players when starters have left', () => {
    const s = structuredClone(mine);
    for (const p of s.players.filter((x) => x.tid === tid && x.rosterSlot !== 1)) p.tid = -1;
    const five = fielded(play(s), tid);
    expect(new Set(five).size).toBe(5);
  });

  it('plays its own style, with visitors as well prepared as the league', () => {
    const next = play(mine);
    const g = next.worlds!.games[next.worlds!.games.length - 1];
    expect(g).toBeDefined();
    const visitor = atWorlds.worlds!.participants.find((p) => p.tid === undefined)!;
    const plain = visitorEdge(atWorlds, visitor.starters, 0);
    expect(visitorEdge(atWorlds, visitor.starters, 2).edge).toBeCloseTo(plain.edge + 2);
    // Neither side can bring more than the strong style, five who suit it and full practice
    expect(plain.edge).toBeLessThanOrEqual(6);
    expect(teamEdge(atWorlds, tid).playoffs).toBeLessThanOrEqual(9);
  });

  it('finishes a Worlds saved without the entered roster', () => {
    const old = structuredClone(mine);
    for (const p of old.worlds!.participants) delete p.rosterPids;
    const done = withSeed(6, () => simRemainingWorlds(hydrateLeague(old)));
    expect(done.phase).toBe('RESIGNING');
    expect(done.worlds!.championId).toBeDefined();
  });
});

describe('The trophy screen', () => {
  const html = (s: LeagueState) => renderToStaticMarkup(createElement(WorldsTrophy, { state: s, onClose: () => {} }));

  it('shows the five, the final and the run when you win', () => {
    expect(wonWorlds(won)).toBe(true);
    const page = html(won);
    const run = userWorldsRun(won)!;
    for (const p of run.club.starters) expect(page).toContain(p.ign);
    expect(page).toContain(won.worlds!.finalsMvpIgn!);
    expect(run.series[run.series.length - 1].name).toBe('Grand Final');
    expect(page.match(/<li>/g)).toHaveLength(run.series.length);
  });

  it('stays closed for everyone else', () => {
    const loser = { ...won, userTid: clubs[1].tid! };
    expect(wonWorlds(loser)).toBe(false);
    expect(html(loser)).toBe('');
    expect(html(mine)).toBe('');
    expect(wonWorlds({ ...won, settings: { ...won.settings, spectatorMode: true } })).toBe(false);
  });
});
