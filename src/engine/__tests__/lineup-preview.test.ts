import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LineupPreview } from '../../components/LineupPreview';
import { LeagueState } from '../../types';
import { withSeed } from '../../utils/seededRandom';
import { expectedSeats, firstFive } from '../expectedFive';
import { createNewLeague, simDays, simNextDay } from '../league';
import { setRestCall, upcomingFixtures } from '../restPlan';

const league = () => withSeed(5, () => createNewLeague({ userTid: 0 }));
const html = (state: LeagueState) => renderToStaticMarkup(createElement(LineupPreview, { state, onSelectPlayer: () => {} }));

describe('Lineup preview', () => {
  it('shows the five that goes on to play, for both clubs, over several match days', () => {
    let s = withSeed(5, () => simDays(league(), 3));
    for (let i = 0; i < 6; i++) {
      const next = s.schedule.find((g) => !g.played && [g.blueTid, g.redTid].includes(1))!;
      const shown = new Map([next.blueTid, next.redTid].map((tid) => [tid, expectedSeats(s, tid)]));
      const after = withSeed(20 + i, () => simNextDay(s));
      const game = after.games.find((g) => g.season === s.season && g.day === next.day && g.blue.tid === next.blueTid)!;
      for (const box of [game.blue, game.red]) {
        const seats = shown.get(box.tid)!;
        expect(box.players.map((p) => p.pid)).toEqual(seats.map((x) => x.player.pid));
        box.players.forEach((p, i) => expect(Boolean(p.sub)).toBe(Boolean(seats[i].inFor)));
      }
      s = after;
    }
  });

  it('marks a substitute with who they are on for', () => {
    const s = league();
    const day = upcomingFixtures(s, 0)[0].day;
    const out = firstFive(s, 0)[2];
    const rested = setRestCall(s, out.pid, day, true);
    const seat = expectedSeats(rested, 0)[2];
    expect(seat.inFor?.pid).toBe(out.pid);
    const page = html(rested);
    expect(page).toContain('SUB');
    expect(page).toContain(out.ign);
    expect(page).toContain('(you)');
    expect(page.match(/class="lineup-cell"/g)).toHaveLength(10);
  });

  it('stays away when there is no match to preview', () => {
    const s = league();
    expect(html({ ...s, settings: { ...s.settings, spectatorMode: true } })).toBe('');
    expect(html({ ...s, phase: 'FREE_AGENCY' })).toBe('');
  });
});
