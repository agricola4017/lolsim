import { describe, expect, it } from 'vitest';
import { Player } from '../../types';
import { withSeed } from '../../utils/seededRandom';
import { evaluateMentorCompatibility, getYearOdds } from '../archetypes';
import { createNewLeague, setMentorPair } from '../league';
import { applyLesson, chooseLesson, getLessonOptions, rollLesson } from '../mentoring';
import { runOffseasonProgression } from '../progression';
import { isTraitKnown } from '../traits';

const pair = () => {
  const s = createNewLeague();
  const [mentor, mentee] = s.players.filter((p) => p.tid === s.userTid);
  mentor.age = 28;
  mentee.age = 19;
  mentor.skills = ['SC', 'TF'];
  mentee.skills = [];
  mentor.traits = [{ id: 'comeback_king', seen: 0 }];
  mentee.traits = [{ id: 'tilter', seen: 10 }];
  return { s, mentor, mentee };
};

const share = (mentor: Player, mentee: Player, wanted: 'skill' | 'flaw' | 'strength') => {
  let hits = 0;
  for (let i = 0; i < 4000; i++) {
    const r = rollLesson(mentor, mentee, wanted);
    if (r.skill || r.fixed || r.gained) hits += 1;
  }
  return hits / 4000;
};

describe('Mentoring lessons', () => {
  it('work as often as they say', () => {
    withSeed(7, () => {
      const { mentor, mentee } = pair();
      expect(share(mentor, mentee, 'skill')).toBeCloseTo(0.35, 1);
      // The mentor has Comeback King, the cure for Tilter
      expect(share(mentor, mentee, 'flaw')).toBeCloseTo(0.4, 1);
      mentor.traits = [];
      expect(share(mentor, mentee, 'flaw')).toBeCloseTo(0.25, 1);
      mentor.traits = [{ id: 'gamer', seen: 0 }];
      expect(share(mentor, mentee, 'strength')).toBeCloseTo(0.15, 1);
    });
  });

  it('only offer what can happen, and default to the likeliest', () => {
    const { mentor, mentee } = pair();
    // Comeback King shares a situation with Tilter, so it can't be passed on beside it
    expect(getLessonOptions(mentor, mentee).map((o) => o.available)).toEqual([true, true, false]);
    expect(chooseLesson(mentor, mentee)).toBe('flaw');
    mentee.traits = [{ id: 'tilter', seen: 0 }];
    expect(chooseLesson(mentor, mentee, 'flaw')).toBe('skill');
  });

  it('reveal a hidden trait even when they fail', () => {
    const { mentee } = pair();
    mentee.traits = [{ id: 'slow_starter', seen: 0 }];
    const lines = applyLesson(mentee, { lesson: 'skill' });
    expect(isTraitKnown(mentee, mentee.traits[0])).toBe(true);
    expect(lines).toEqual(["Teach a skill: didn't take", 'Showed the mentor they are Slow Starter']);
  });

  it('keep a taught skill through later offseasons', () => {
    withSeed(3, () => {
      const { s, mentee } = pair();
      applyLesson(mentee, { lesson: 'skill', skill: 'SC' });
      runOffseasonProgression(s);
      s.season += 1;
      runOffseasonProgression(s);
      expect(mentee.skills).toContain('SC');
    });
  });

  it('use the lesson stored on the pair', () => {
    const { s, mentor, mentee } = pair();
    const next = setMentorPair(s, s.userTid, mentor.pid, mentee.pid, 'skill');
    expect(next.teams[next.userTid].mentorPairs).toEqual([
      { mentorPid: mentor.pid, menteePid: mentee.pid, lesson: 'skill' },
    ]);
  });

  it('lift the odds of a gain by about a quarter of a token', () => {
    const { mentor, mentee } = pair();
    const base = { age: 20, archetype: 'lane_bully' as const, ovr: 48, pot: 70, gp: 22 };
    const plain = getYearOdds(base).gain;
    const token = getYearOdds({ ...base, token: true }).gain - plain;
    const mentored =
      getYearOdds({ ...base, mentorScore: evaluateMentorCompatibility(mentor, mentee).score }).gain - plain;
    expect(mentored / token).toBeGreaterThan(0.15);
    expect(mentored / token).toBeLessThan(0.35);
  });
});
