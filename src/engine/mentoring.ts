import { MentorLesson, Player, PlayerTrait, SkillBadge, TraitId } from '../types';
import { isTraitKnown, TRAITS } from './traits';

/**
 * A mentor pair works on one lesson a season, chosen in the preseason. The lesson either works or
 * doesn't when the season ends, and either way the pair finds out one of the mentee's hidden traits.
 */

export const LESSON_NAMES: Record<MentorLesson, string> = {
  skill: 'Teach a skill',
  flaw: 'Fix a flaw',
  strength: 'Pass on a strength',
};

/** A school teaches its skill more reliably. */
const SCHOOL_SKILL_CHANCE = 0.5;
/** Added by a mentor coach, for mentees under 22. */
const MENTOR_COACH_LIFT = 0.15;

export const LESSON_CHANCE = { skill: 0.35, flaw: 0.25, flawWithStrength: 0.4, strength: 0.15 };

export interface LessonOption {
  lesson: MentorLesson;
  name: string;
  chance: number;
  available: boolean;
  /** What would be passed on or fixed, or why the lesson can't be chosen. */
  detail: string;
}

/** Bad traits the pair knows about. A lesson can only fix one of these. */
function knownFlaws(mentee: Player): PlayerTrait[] {
  return (mentee.traits ?? []).filter((t) => !TRAITS[t.id].good && isTraitKnown(mentee, t));
}

/** True when the mentor has the good trait for the same situation as the flaw. */
function hasCure(mentor: Player, flaw: TraitId): boolean {
  return Boolean(
    mentor.traits?.some((t) => TRAITS[t.id].good && TRAITS[t.id].situation === TRAITS[flaw].situation)
  );
}

/** The mentor's known good traits the mentee has room for: one trait per situation. */
function teachableStrengths(mentor: Player, mentee: Player): TraitId[] {
  return (mentor.traits ?? [])
    .filter((t) => TRAITS[t.id].good && isTraitKnown(mentor, t))
    .map((t) => t.id)
    .filter((id) => !mentee.traits?.some((t) => TRAITS[t.id].situation === TRAITS[id].situation));
}

export function getLessonOptions(mentor: Player, mentee: Player): LessonOption[] {
  const skills = mentor.skills.filter((sk) => !mentee.skills.includes(sk));
  const flaws = knownFlaws(mentee);
  const cured = flaws.some((f) => hasCure(mentor, f.id));
  const strengths = teachableStrengths(mentor, mentee);
  return [
    {
      lesson: 'skill',
      name: LESSON_NAMES.skill,
      chance: LESSON_CHANCE.skill,
      available: skills.length > 0,
      detail: skills.length > 0 ? `Can teach ${skills.join(', ')}` : 'No skill badge left to teach',
    },
    {
      lesson: 'flaw',
      name: LESSON_NAMES.flaw,
      chance: cured ? LESSON_CHANCE.flawWithStrength : LESSON_CHANCE.flaw,
      available: flaws.length > 0,
      detail:
        flaws.length > 0
          ? `Can fix ${flaws.map((f) => TRAITS[f.id].name).join(' or ')}`
          : 'No known bad trait to fix',
    },
    {
      lesson: 'strength',
      name: LESSON_NAMES.strength,
      chance: LESSON_CHANCE.strength,
      available: strengths.length > 0,
      detail:
        strengths.length > 0
          ? `Can pass on ${strengths.map((id) => TRAITS[id].name).join(' or ')}`
          : 'The mentor has no known good trait the mentee can take',
    },
  ];
}

/** The lesson used when none was picked, or the pick is no longer possible: the likeliest to work. */
export function chooseLesson(mentor: Player, mentee: Player, wanted?: MentorLesson): MentorLesson | undefined {
  const open = getLessonOptions(mentor, mentee).filter((o) => o.available);
  return (open.find((o) => o.lesson === wanted) ?? open.sort((a, b) => b.chance - a.chance)[0])?.lesson;
}

export interface LessonResult {
  lesson?: MentorLesson;
  skill?: SkillBadge;
  fixed?: TraitId;
  gained?: TraitId;
}

const pick = <T>(from: T[]): T => from[Math.floor(Math.random() * from.length)];

/** Roll a season's lesson. Call before either player's offseason changes. */
export function rollLesson(
  mentor: Player,
  mentee: Player,
  wanted?: MentorLesson,
  coached = false,
  school = false
): LessonResult {
  const lesson = chooseLesson(mentor, mentee, wanted);
  const option = getLessonOptions(mentor, mentee).find((o) => o.lesson === lesson);
  const base = lesson === 'skill' && school ? SCHOOL_SKILL_CHANCE : option?.chance ?? 0;
  if (!lesson || !option || Math.random() >= base + (coached && mentee.age < 22 ? MENTOR_COACH_LIFT : 0)) return { lesson };
  if (lesson === 'skill') {
    return { lesson, skill: pick(mentor.skills.filter((sk) => !mentee.skills.includes(sk))) };
  }
  if (lesson === 'flaw') {
    const flaws = knownFlaws(mentee).map((t) => t.id);
    const curable = flaws.filter((id) => hasCure(mentor, id));
    return { lesson, fixed: pick(curable.length > 0 ? curable : flaws) };
  }
  return { lesson, gained: pick(teachableStrengths(mentor, mentee)) };
}

/**
 * Change the mentee's traits and skills for a rolled lesson and reveal one hidden trait. Returns
 * short lines saying what happened.
 */
export function applyLesson(mentee: Player, result: LessonResult): string[] {
  const lines: string[] = [];
  mentee.traits ??= [];
  if (result.skill) {
    mentee.learnedSkills = [...new Set([...(mentee.learnedSkills ?? []), result.skill])];
    if (!mentee.skills.includes(result.skill)) mentee.skills = [...mentee.skills, result.skill];
    lines.push(`Learned the ${result.skill} skill`);
  }
  if (result.fixed) {
    mentee.traits = mentee.traits.filter((t) => t.id !== result.fixed);
    if (mentee.rumor === result.fixed) delete mentee.rumor;
    lines.push(`Shook off ${TRAITS[result.fixed].name}`);
  }
  if (result.gained) {
    mentee.traits.push({ id: result.gained, seen: 0, revealed: true });
    lines.push(`Picked up ${TRAITS[result.gained].name}`);
  }
  if (lines.length === 0 && result.lesson) lines.push(`${LESSON_NAMES[result.lesson]}: didn't take`);
  const hidden = mentee.traits.find((t) => !isTraitKnown(mentee, t));
  if (hidden) {
    hidden.revealed = true;
    lines.push(`Showed the mentor they are ${TRAITS[hidden.id].name}`);
  }
  return lines;
}
