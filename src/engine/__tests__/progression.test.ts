import { describe, it, expect, beforeEach } from 'vitest';
import {
  evaluateMentorCompatibility,
  projectPlayerTrajectory,
  getPlayerDevStatus,
  ARCHETYPE_PROFILES,
} from '../archetypes';
import { runOffseasonProgression } from '../progression';
import { createNewLeague, toggleFocusProspect } from '../league';
import { Player, LeagueState, Team } from '../../types';

describe('Phase 2 Interactive Development & Archetype Engine', () => {
  let state: LeagueState;
  let veteran: Player;
  let newbie: Player;
  let peer: Player;
  let team: Team;

  beforeEach(() => {
    state = createNewLeague();
    team = state.teams[0];
    team.focusPids = [];
    team.mentorPairs = [];

    // Create a high-IQ same-role veteran mentor (Age 28, High-IQ Old Head, Awareness/Leadership 88+)
    veteran = {
      pid: 9001,
      firstName: 'Lee',
      lastName: 'Sang-hyeok',
      ign: 'Faker',
      role: 'MID',
      age: 28,
      bornYear: state.season - 28,
      region: 'KR',
      country: 'South Korea',
      archetype: 'high_iq_vet',
      avatar: { skinTone: '#ffccaa', hairColor: '#111', hairStyle: 1, eyeColor: '#333', glasses: 0, headset: true, expression: 1, facialHair: 0, bgPattern: 0 },
      tid: team.tid,
      rosterSlot: 0,
      contract: { amount: 500, exp: state.season + 1 },
      ratings: {
        season: state.season,
        adaptability: 88,
        fortitude: 85,
        consistency: 90,
        teamPlayer: 92,
        leadership: 94,
        awareness: 92,
        laning: 84,
        teamFighting: 88,
        riskTaking: 65,
        positioning: 89,
        skillShots: 85,
        lastHitting: 88,
        summonerSpells: 86,
        stamina: 80,
        injuryResistance: 85,
        ovr: 88,
        pot: 88,
      },
      ratingsHistory: [],
      skills: ['SC', 'TP', 'TF'],
      champMastery: {},
      stats: [],
      awards: [],
      storyline: [],
      yearsWithTeam: 4,
      peakOvr: 91,
    };

    // Create an exciting newbie mentee (Age 18, Exciting Newbie, Role MID)
    newbie = {
      pid: 9002,
      firstName: 'Jeong',
      lastName: 'Ji-hoon',
      ign: 'Chovy',
      role: 'MID',
      age: 18,
      bornYear: state.season - 18,
      region: 'KR',
      country: 'South Korea',
      archetype: 'exciting_newbie',
      avatar: { skinTone: '#ffccaa', hairColor: '#222', hairStyle: 2, eyeColor: '#333', glasses: 0, headset: true, expression: 0, facialHair: 0, bgPattern: 1 },
      tid: team.tid,
      rosterSlot: 1,
      contract: { amount: 150, exp: state.season + 2 },
      ratings: {
        season: state.season,
        adaptability: 70,
        fortitude: 65,
        consistency: 68,
        teamPlayer: 66,
        leadership: 60,
        awareness: 68,
        laning: 82,
        teamFighting: 78,
        riskTaking: 85,
        positioning: 80,
        skillShots: 91,
        lastHitting: 95,
        summonerSpells: 82,
        stamina: 90,
        injuryResistance: 90,
        ovr: 78,
        pot: 92,
      },
      ratingsHistory: [],
      skills: ['CK', 'Ln'],
      champMastery: {},
      stats: [],
      awards: [],
      storyline: [],
      yearsWithTeam: 1,
      peakOvr: 78,
    };

    // Create a low-leadership peer (Age 22, Mercenary, Role TOP)
    peer = {
      pid: 9003,
      firstName: 'John',
      lastName: 'Smith',
      ign: 'PeerRinger',
      role: 'TOP',
      age: 22,
      bornYear: state.season - 22,
      region: 'NA',
      country: 'United States',
      archetype: 'mercenary',
      avatar: { skinTone: '#ffccaa', hairColor: '#333', hairStyle: 0, eyeColor: '#333', glasses: 0, headset: false, expression: 0, facialHair: 0, bgPattern: 0 },
      tid: team.tid,
      rosterSlot: 2,
      contract: { amount: 200, exp: state.season + 1 },
      ratings: {
        season: state.season,
        adaptability: 60,
        fortitude: 58,
        consistency: 65,
        teamPlayer: 55,
        leadership: 50,
        awareness: 58,
        laning: 70,
        teamFighting: 68,
        riskTaking: 70,
        positioning: 66,
        skillShots: 68,
        lastHitting: 70,
        summonerSpells: 65,
        stamina: 85,
        injuryResistance: 85,
        ovr: 66,
        pot: 70,
      },
      ratingsHistory: [],
      skills: [],
      champMastery: {},
      stats: [],
      awards: [],
      storyline: [],
      yearsWithTeam: 0,
      peakOvr: 66,
    };

    state.players.push(veteran, newbie, peer);
  });

  describe('1. evaluateMentorCompatibility', () => {
    it('scores high-IQ veteran mentoring same-role exciting newbie with S or A grade and detects transferable skills', () => {
      const result = evaluateMentorCompatibility(veteran, newbie);

      expect(result.score).toBeGreaterThanOrEqual(75);
      expect(['S', 'A']).toContain(result.grade);
      expect(result.expectedMentalBoost).toBeGreaterThan(1.0);
      expect(result.expectedOvrBonus).toBeGreaterThan(0.5);

      // Veteran has 'SC', 'TP', 'TF'. Newbie has 'CK', 'Ln'. Transferable should include SC, TP, or TF.
      expect(result.transferableSkills.length).toBeGreaterThan(0);
      expect(result.reasons.some((r) => r.includes('Same Role') || r.includes('Mentor'))).toBe(true);
    });

    it('scores low-leadership peer significantly lower than elite veteran mentor', () => {
      const goodComp = evaluateMentorCompatibility(veteran, newbie);
      const poorComp = evaluateMentorCompatibility(peer, newbie);

      expect(goodComp.score).toBeGreaterThan(poorComp.score);
      expect(goodComp.expectedOvrBonus).toBeGreaterThan(poorComp.expectedOvrBonus);
    });
  });

  describe('2. projectPlayerTrajectory', () => {
    it('returns 6 points (current year + 5 future years) with finite values and upsideOvr >= expectedOvr', () => {
      const trajectory = projectPlayerTrajectory(newbie, true, true);

      expect(trajectory).toHaveLength(6);
      expect(trajectory[0].seasonOffset).toBe(0);
      expect(trajectory[5].seasonOffset).toBe(5);

      for (const pt of trajectory) {
        expect(Number.isFinite(pt.age)).toBe(true);
        expect(Number.isFinite(pt.expectedOvr)).toBe(true);
        expect(Number.isFinite(pt.upsideOvr)).toBe(true);
        expect(pt.upsideOvr).toBeGreaterThanOrEqual(pt.expectedOvr);
      }
    });

    it('handles uncapped God Mode (>100) players safely without breaking or clamping down to 99', () => {
      const godPlayer: Player = {
        ...newbie,
        ratings: {
          ...newbie.ratings,
          ovr: 108,
          pot: 115,
          skillShots: 110,
        },
      };

      const trajectory = projectPlayerTrajectory(godPlayer, false, false);
      expect(trajectory).toHaveLength(6);
      expect(trajectory[0].expectedOvr).toBe(108);
      expect(trajectory[5].expectedOvr).toBeGreaterThan(99);
    });
  });

  describe('3. toggleFocusProspect', () => {
    it('toggles focus prospects on a team and enforces the max-2 cap cleanly', () => {
      const p1 = newbie.pid;
      const p2 = peer.pid;
      const p3 = veteran.pid;

      let next = toggleFocusProspect(state, team.tid, p1);
      expect(next.teams[0].focusPids).toEqual([p1]);

      next = toggleFocusProspect(next, team.tid, p2);
      expect(next.teams[0].focusPids).toEqual([p1, p2]);

      // Adding a 3rd should enforce max-2 cap by shifting out p1
      next = toggleFocusProspect(next, team.tid, p3);
      expect(next.teams[0].focusPids).toEqual([p2, p3]);
      expect(next.teams[0].focusPids?.length).toBe(2);

      // Toggling p2 off
      next = toggleFocusProspect(next, team.tid, p2);
      expect(next.teams[0].focusPids).toEqual([p3]);
    });
  });

  describe('4. Full offseason progression with Scrim Focus + Mentorship + Focus Prospects + Playing Time', () => {
    it('populates progressionHistory/report with detailed entries, preserves God Mode >100 ratings, and classifies dev status accurately', () => {
      newbie.age = 19; // inside exciting_newbie peak window (19..23)
      team.scrimFocus = 'mechanics';
      team.mentorPairs = [{ mentorPid: veteran.pid, menteePid: newbie.pid }];
      team.focusPids = [newbie.pid];

      // Give newbie some stats in regular season
      newbie.stats.push({
        season: state.season,
        tid: team.tid,
        playoffs: false,
        gp: 18,
        wins: 12,
        losses: 6,
        minutes: 540,
        kills: 85,
        deaths: 40,
        assists: 120,
        cs: 4500,
        csAt15: 142,
        csDiff15: 8.5,
        gold: 210000,
        goldDiff15: 1200,
        damage: 180000,
        damageShareSum: 4.8,
        kpSum: 13.5,
        visionScore: 350,
        wardsPlaced: 180,
        wardsCleared: 45,
        firstBloods: 6,
        soloKills: 12,
        towers: 18,
        dragons: 22,
        heralds: 8,
        barons: 10,
        mvpScoreSum: 750,
        champsPlayed: { Ahri: 18 },
      });

      // Also test a God Mode uncapped player (>100)
      const godPlayer: Player = {
        pid: 9999,
        firstName: 'God',
        lastName: 'Mode',
        ign: 'Over100',
        role: 'ADC',
        age: 20,
        bornYear: state.season - 20,
        region: 'KR',
        country: 'Korea',
        archetype: 'mechanical_prodigy',
        avatar: newbie.avatar,
        tid: team.tid,
        rosterSlot: 3,
        contract: { amount: 1000, exp: state.season + 2 },
        ratings: {
          season: state.season,
          adaptability: 105,
          fortitude: 102,
          consistency: 108,
          teamPlayer: 104,
          leadership: 100,
          awareness: 106,
          laning: 110,
          teamFighting: 109,
          riskTaking: 102,
          positioning: 108,
          skillShots: 112,
          lastHitting: 115,
          summonerSpells: 105,
          stamina: 100,
          injuryResistance: 100,
          ovr: 108,
          pot: 115,
        },
        ratingsHistory: [],
        skills: ['SC', 'CK', 'TF'],
        champMastery: {},
        stats: [],
        awards: [],
        storyline: [],
        yearsWithTeam: 2,
        peakOvr: 108,
      };
      state.players.push(godPlayer);

      // Verify getPlayerDevStatus
      const devStatus = getPlayerDevStatus(newbie, state.season, team);
      expect(devStatus.gp).toBe(18);
      expect(devStatus.playingTimeTier).toBe('Heavy Reps');
      expect(devStatus.inPeakWindow).toBe(true);
      expect(devStatus.isFocus).toBe(true);

      // Run offseason progression
      const { report } = runOffseasonProgression(state);

      expect(report.length).toBeGreaterThan(0);
      const newbieReport = report.find((r) => r.pid === newbie.pid);
      expect(newbieReport).toBeDefined();
      expect(newbieReport?.mentorBoost).toBe(true);
      expect(newbieReport?.focusBoost).toBe(true);
      expect(newbieReport?.topGains).toBeDefined();

      // Verify God Mode player ratings were preserved above 100 and didn't produce NaN or clamp to 100
      const updatedGod = state.players.find((p) => p.pid === 9999)!;
      expect(updatedGod.ratings.ovr).toBeGreaterThan(100);
      expect(Number.isNaN(updatedGod.ratings.ovr)).toBe(false);
      expect(updatedGod.ratings.skillShots).toBeGreaterThan(100);
    });
  });
});
