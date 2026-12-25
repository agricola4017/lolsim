import { CareerChapter, DynastyTier, LeagueState, Player, TimelineEvent } from '../types';
import { cloneState } from './cloneState';
import { summarizeImpact } from './impact';
import { calcContractDemand } from './ratings';
import { remember } from './memories';

/**
 * Titles earn a tier, your two best players pass through career chapters that each ask one question,
 * and a retiring player gets a card that sets rings beside Impact.
 */

export const TIER_NAMES: Record<DynastyTier, string> = {
  champion: 'Champion',
  repeat: 'Repeat champion',
  dynasty: 'Dynasty',
  reign: 'Reign',
};

const titlesOf = (state: LeagueState, tid: number) =>
  state.awards.filter((a) => a.championTid === tid).map((a) => a.season);

/** The tier a club stands at in a season, or undefined without a title that season. */
export function tierFor(titles: number[], season: number): DynastyTier | undefined {
  if (!titles.includes(season)) return undefined;
  const within = (years: number) => titles.filter((s) => s > season - years && s <= season).length;
  if (within(7) >= 5) return 'reign';
  if (within(5) >= 3) return 'dynasty';
  return titles.includes(season - 1) ? 'repeat' : 'champion';
}

/** After a final: name the champion's tier. Dynasties and Reigns stay in history. Mutates the state. */
export function honourChampion(state: LeagueState, championTid: number): void {
  const tier = tierFor(titlesOf(state, championTid), state.season);
  const team = state.teams.find((t) => t.tid === championTid);
  if (!team || !tier || tier === 'champion') return;
  let text = `${team.name} are back-to-back champions.`;
  if (tier === 'dynasty' || tier === 'reign') {
    const name = `The ${team.mascot || team.abbrev} ${TIER_NAMES[tier]}`;
    const banners = (state.dynasties ??= []);
    // One banner per tier per run of titles
    const recent = banners.some((b) => b.tid === championTid && b.tier === tier && b.season >= state.season - 3);
    if (recent) return;
    banners.push({ tid: championTid, season: state.season, tier, name });
    text = `${name} begins: ${team.name} have won ${tier === 'reign' ? 'five titles in seven' : 'three titles in five'} seasons.`;
  }
  const ev: TimelineEvent = {
    id: `tier-${state.season}`,
    season: state.season,
    day: state.day,
    type: 'league',
    text,
    tids: [championTid],
  };
  state.events.push(ev);
}

export const CHAPTER_NAMES: Record<CareerChapter, string> = {
  prospect: 'Prospect',
  breakout: 'Breakout',
  star: 'Star',
  icon: 'Icon',
  twilight: 'Twilight',
};
const ORDER = Object.keys(CHAPTER_NAMES) as CareerChapter[];

export function chapterOf(state: LeagueState, p: Player): CareerChapter {
  const honours = p.awards.filter((a) => a.type !== 'All-Star').length;
  if (p.age >= 29) return 'twilight';
  if (honours >= 4 && p.ratings.ovr >= 65) return 'icon';
  if (p.ratings.ovr >= 68 || p.awards.some((a) => a.type.includes('All-League'))) return 'star';
  if (p.ratings.ovr >= 56) return 'breakout';
  return 'prospect';
}

interface Choice {
  label: string;
  detail: string;
  years?: number;
  /** Share of today's asking salary, for a new contract. */
  price?: number;
  mood: number;
}

export const CHAPTER_QUESTIONS: Record<Exclude<CareerChapter, 'prospect'>, { ask: string; choices: [Choice, Choice] }> = {
  breakout: {
    ask: 'has broken out. A long deal now, or a cheap year first?',
    choices: [
      { label: 'Long deal now', detail: 'Three years at today’s price', years: 3, price: 1, mood: 6 },
      { label: 'Cheap year first', detail: 'Keep the current deal', mood: -4 },
    ],
  },
  star: {
    ask: 'is a star now and expects to be paid like one.',
    choices: [
      { label: 'Give the raise', detail: 'Two years, 15% above the asking price', years: 2, price: 1.15, mood: 12 },
      { label: 'Hold the line', detail: 'Keep the current deal', mood: -8 },
    ],
  },
  icon: {
    ask: 'is the face of your club. Offer a loyalty deal?',
    choices: [
      { label: 'Loyalty deal', detail: 'Two years at 85% of the asking price', years: 2, price: 0.85, mood: 8 },
      { label: 'Let it play out', detail: 'Keep the current deal', mood: -3 },
    ],
  },
  twilight: {
    ask: 'is near the end. One more year?',
    choices: [
      { label: 'One more year', detail: 'A one-year deal at 70% of the asking price', years: 1, price: 0.7, mood: 8 },
      { label: 'No promises', detail: 'Keep the current deal', mood: 0 },
    ],
  },
};

/** In the preseason, see whether one of your two best players has started a new chapter. */
export function openChapter(state: LeagueState): void {
  delete state.chapterQuestion;
  if (state.settings.spectatorMode) return;
  const top = state.players
    .filter((p) => p.tid === state.userTid)
    .sort((a, b) => b.ratings.ovr - a.ratings.ovr)
    .slice(0, 2);
  for (const p of top) {
    const now = chapterOf(state, p);
    const before = p.chapter;
    if (before && ORDER.indexOf(now) <= ORDER.indexOf(before)) continue;
    p.chapter = now;
    // Nothing is asked when a player is first seen, or of a prospect
    if (before && now !== 'prospect' && !state.chapterQuestion) state.chapterQuestion = { pid: p.pid, chapter: now };
  }
}

/** How each answer is remembered. */
const CHAPTER_MEMORY: Record<Exclude<CareerChapter, 'prospect'>, [string, string]> = {
  breakout: ['You gave me a long deal when I broke out', 'You made me prove it on a cheap year'],
  star: ['You paid me like a star', 'You wouldn’t give me the raise'],
  icon: ['You offered me a loyalty deal', 'You let my deal play out'],
  twilight: ['You gave me one more year', ''],
};

export function answerChapter(state: LeagueState, choice: 0 | 1): LeagueState {
  const next = cloneState(state);
  const question = next.chapterQuestion;
  delete next.chapterQuestion;
  const p = next.players.find((x) => x.pid === question?.pid && x.tid === next.userTid);
  if (!p || !question || question.chapter === 'prospect') return next;
  const picked = CHAPTER_QUESTIONS[question.chapter].choices[choice];
  p.happiness = Math.max(0, Math.min(100, (p.happiness ?? 65) + picked.mood));
  if (picked.mood !== 0) {
    remember(next, p, {
      id: `chapter-${next.season}-${p.pid}`,
      good: picked.mood > 0,
      weight: Math.abs(picked.mood) >= 12 ? 3 : Math.abs(picked.mood) >= 8 ? 2 : 1,
      text: `${CHAPTER_MEMORY[question.chapter][choice]} (${next.season}).`,
    });
  }
  if (picked.years && picked.price) {
    const demand = calcContractDemand(p, next.settings.minContract, next.settings.maxContract);
    const amount = Math.round((demand.amount * picked.price) / 5) * 5;
    const team = next.teams.find((t) => t.tid === next.userTid)!;
    // The extra salary for a season already paid comes out of cash
    if (next.settings.realBudget && team.paidSeason === next.season) team.cash -= amount - p.contract.amount;
    p.contract = { amount, exp: Math.max(p.contract.exp, next.season + picked.years - 1) };
  }
  return next;
}

export interface RetirementCard {
  pid: number;
  ign: string;
  rings: number;
  impact: number;
  allLeague: number;
  mvps: number;
}

/** Players who retired after last season and either played for you or were great. */
export function retirementCards(state: LeagueState): RetirementCard[] {
  return state.players
    .filter(
      (p) =>
        p.tid === -2 &&
        p.retiredYear === state.season - 1 &&
        (p.hof || p.stats.some((s) => s.tid === state.userTid))
    )
    .map((p) => ({
      pid: p.pid,
      ign: p.ign,
      rings: p.awards.filter((a) => a.type === 'Champion').length,
      impact: Math.round(summarizeImpact(p.stats)?.impact ?? 100),
      allLeague: p.awards.filter((a) => a.type.includes('All-League')).length,
      mvps: p.awards.filter((a) => a.type === 'Regular Season MVP').length,
    }))
    .sort((a, b) => b.rings - a.rings || b.impact - a.impact);
}
