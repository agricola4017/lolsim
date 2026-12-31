import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { withSeed } from '../../utils/seededRandom';
import { ClubRivalCard } from '../../components/ClubRivalCard';
import { joinAcademy, getProspects } from '../academy';
import { sessionDone, spendTime } from '../academyLife';
import { clubRivals, rivalDossier } from '../clubRivals';
import { createNewLeague, simToPhaseEnd, advancePhase } from '../league';

const nothing = () => {};

describe('Club rivals', () => {
  it('builds a dossier on the hottest feud once games are played', () => {
    withSeed(5, () => {
      const start = createNewLeague();
      expect(clubRivals(start)).toEqual([]);
      const s = simToPhaseEnd(advancePhase(start));
      const [rival] = clubRivals(s);
      expect(rival).toBeDefined();
      const d = rivalDossier(s, rival);
      expect(d.wins + d.losses).toBeGreaterThan(0);
      expect(d.lanes).toHaveLength(5);
      const html = renderToStaticMarkup(
        React.createElement(ClubRivalCard, { state: s, onSelectPlayer: nothing, onSelectTeam: nothing, onSelectGame: nothing })
      );
      expect(html).toContain('Your rival:');
    });
  }, 60_000);
});

describe('Time with an academy kid', () => {
  it('can be spent once in a window', () => {
    withSeed(6, () => {
      let s = createNewLeague();
      let kid = s.players.find((p) => p.academyTid === s.userTid);
      if (!kid) {
        kid = getProspects(s)[0];
        s = joinAcademy(s, s.userTid, kid.pid);
      }
      const before = s.players.find((p) => p.pid === kid!.pid)!;
      expect(before.academyTid).toBe(s.userTid);
      const after = spendTime(s, before.pid, 'review');
      const now = after.players.find((p) => p.pid === before.pid)!;
      expect(now.ratings.awareness).toBeGreaterThanOrEqual(before.ratings.awareness);
      expect(sessionDone(after, now)).toBe(true);
      expect(spendTime(after, before.pid, 'talk')).toBe(after);
    });
  });
});
