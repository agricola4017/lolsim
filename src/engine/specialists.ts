import { LeagueState, Player, SpecialistKind, Team, TeamStrategy } from '../types';
import { canAfford, hasBudget } from './budget';
import { cloneState } from './cloneState';
import { STYLE_NAMES, styleOf } from './meta';
import { isTraitKnown, TRAITS } from './traits';

/** One hire a season who works on one weakness. Few are free, and rivals hire them too. */

export const SPECIALISTS: Record<SpecialistKind, { name: string; covers: string; catch: string }> = {
  psychologist: {
    name: 'Sports psychologist',
    covers: 'Halves bad traits when behind and in deciding games',
    catch: 'Aggressive players’ early strengths weaken too',
  },
  lane_coach: { name: 'Lane coach', covers: 'Weak laning', catch: 'Slower to adapt when the strong style changes' },
  meta_analyst: { name: 'Meta analyst', covers: 'A new style, with a season of experience', catch: 'No help if you keep your style' },
  drill_sergeant: { name: 'Drill sergeant', covers: 'Shorter cold spells', catch: 'Hot streaks get shorter too' },
  mentor_coach: { name: 'Mentor coach', covers: 'Mentoring lessons work more often', catch: 'Only helps players under 22' },
  closer: { name: 'Closer', covers: 'Throwing leads', catch: 'Weaker when behind' },
};

const KINDS = Object.keys(SPECIALISTS) as SpecialistKind[];
const PEOPLE = [
  'Ana Ferreira', 'Joon Park', 'Mira Stahl', 'Theo Grant', 'Lin Wei', 'Sofia Ortiz', 'Ken Mori',
  'Dara Cole', 'Ilya Brun', 'Noor Haddad', 'Pia Lund', 'Rafa Souza',
];
/** A returning specialist costs this share of the asking price. */
const RETURN_PRICE = 0.75;
const POOL_SIZE = 9;

export interface Candidate {
  id: number;
  kind: SpecialistKind;
  name: string;
  cost: number;
}

/** This season's candidates, the same however often they are looked up. */
export function specialistPool(season: number): Candidate[] {
  return Array.from({ length: POOL_SIZE }, (_, id) => {
    const seed = season * 31 + id * 17;
    return {
      id,
      kind: KINDS[(id + season) % KINDS.length],
      // Names stay with a kind of job, so a good one can be hired back
      name: PEOPLE[((id + season) % KINDS.length) + KINDS.length * (id >= KINDS.length ? 1 : 0)],
      cost: 150 + (seed % 7) * 25,
    };
  });
}

export function specialistOf(state: LeagueState, team: Team | undefined): SpecialistKind | undefined {
  return team?.specialist?.season === state.season ? team.specialist.kind : undefined;
}

export function hireCost(state: LeagueState, team: Team, candidate: Candidate): number {
  const back = team.specialist?.name === candidate.name && team.specialist.season === state.season - 1;
  return back ? Math.round((candidate.cost * RETURN_PRICE) / 5) * 5 : candidate.cost;
}

export function hireProblem(state: LeagueState, tid: number, id: number): string | undefined {
  const team = state.teams.find((t) => t.tid === tid);
  const candidate = specialistPool(state.season)[id];
  if (!team || !candidate || !hasBudget(state)) return 'Not available.';
  if (specialistOf(state, team)) return 'You have hired this season’s specialist.';
  if (state.teams.some((t) => specialistOf(state, t) && t.specialist!.name === candidate.name)) {
    return 'Already hired by another club.';
  }
  if (!canAfford(state, tid, hireCost(state, team, candidate))) return 'Not enough cash.';
  return undefined;
}

function take(state: LeagueState, team: Team, id: number): void {
  const candidate = specialistPool(state.season)[id];
  team.cash -= hireCost(state, team, candidate);
  team.specialist = { season: state.season, kind: candidate.kind, name: candidate.name };
}

export function hireSpecialist(state: LeagueState, tid: number, id: number): LeagueState {
  if (hireProblem(state, tid, id)) return state;
  const next = cloneState(state);
  take(next, next.teams.find((t) => t.tid === tid)!, id);
  return next;
}

/** How badly a club needs each kind, from what it could fairly know, and how it suits its plan. */
function needs(state: LeagueState, team: Team): Record<SpecialistKind, { score: number; why: string }> {
  const roster = state.players.filter((p) => p.tid === team.tid);
  const starters = roster.filter((p) => p.rosterSlot < 5);
  const known = (p: Player, situations: string[]) =>
    (p.traits ?? []).filter((t) => isTraitKnown(p, t) && !TRAITS[t.id].good && situations.includes(TRAITS[t.id].situation))
      .length;
  const nervous = starters.reduce((n, p) => n + known(p, ['behind', 'decider']), 0);
  const laning = starters.reduce((n, p) => n + p.ratings.laning, 0) / Math.max(1, starters.length);
  const careless = starters.reduce((n, p) => n + known(p, ['ahead']), 0);
  const young = roster.filter((p) => p.age < 22).length;
  const plan: TeamStrategy = team.strategy ?? 'balanced';
  return {
    psychologist: { score: nervous * 3 + (plan === 'win_now' && nervous > 0 ? 2 : 0), why: 'players who fold under pressure' },
    lane_coach: { score: Math.max(0, (52 - laning) / 3), why: 'a weak laning phase' },
    meta_analyst: { score: 0, why: 'a change of style' },
    drill_sergeant: { score: plan === 'retool_2_3y' ? 1.5 : 0.5, why: 'long cold spells' },
    mentor_coach: { score: plan === 'rebuild_5y' ? young : 0, why: 'a young roster' },
    closer: { score: careless * 3 + (plan === 'win_now' ? 1 : 0), why: 'thrown leads' },
  };
}

/** AI clubs hire once the user has had first pick. Mutates the state. */
export function hireAiSpecialists(state: LeagueState): void {
  if (!hasBudget(state)) return;
  for (const team of state.teams) {
    if (team.tid === state.userTid && !state.settings.spectatorMode) continue;
    const want = needs(state, team);
    const pick = specialistPool(state.season)
      .filter((c) => !hireProblem(state, team.tid, c.id) && canAfford(state, team.tid, c.cost + 200))
      .filter((c) => want[c.kind].score >= 1)
      .sort((a, b) => want[b.kind].score - want[a.kind].score || a.cost - b.cost)[0];
    if (!pick) continue;
    take(state, team, pick.id);
    state.events.push({
      id: `spec-${state.season}-${team.tid}`,
      season: state.season,
      day: state.day,
      type: 'league',
      text: `${team.name} hired ${pick.name} as ${SPECIALISTS[pick.kind].name.toLowerCase()} because of ${want[pick.kind].why}.`,
      tids: [team.tid],
    });
  }
}

interface TeamRecord {
  behind: [number, number];
  ahead: [number, number];
  laning: number;
}

/** Wins and games when behind or ahead at 15 minutes, and average lane Impact. */
export function teamRecord(state: LeagueState, tid: number, season: number): TeamRecord {
  const record: TeamRecord = { behind: [0, 0], ahead: [0, 0], laning: 0 };
  let rated = 0;
  for (const g of state.games) {
    if (g.season !== season) continue;
    const box = g.blue.tid === tid ? g.blue : g.red.tid === tid ? g.red : undefined;
    if (!box) continue;
    const lead = box.players.reduce((n, p) => n + (p.goldDiff15 ?? 0), 0);
    const side = lead < 0 ? record.behind : record.ahead;
    side[0] += g.winnerTid === tid ? 1 : 0;
    side[1] += 1;
    for (const p of box.players) {
      if (p.laningImpact === undefined) continue;
      record.laning += p.laningImpact;
      rated += 1;
    }
  }
  record.laning = rated > 0 ? record.laning / rated : 100;
  return record;
}

/** The two biggest weaknesses in last season's numbers (or this one's, in a first season). */
export function weaknesses(state: LeagueState, tid: number): string[] {
  const last = state.games.some((g) => g.season === state.season - 1) ? state.season - 1 : state.season;
  const r = teamRecord(state, tid, last);
  if (r.behind[1] + r.ahead[1] === 0) return [];
  const share = ([won, of]: [number, number]) => (of > 0 ? won / of : 0.5);
  return [
    { score: 0.35 - share(r.behind), text: `You won ${r.behind[0]} of ${r.behind[1]} games when behind at 15 minutes.` },
    { score: 0.65 - share(r.ahead), text: `You won ${r.ahead[0]} of ${r.ahead[1]} games when ahead at 15 minutes.` },
    { score: (100 - r.laning) / 50, text: `Your lane Impact averaged ${Math.round(r.laning)}.` },
  ]
    .sort((a, b) => b.score - a.score)
    .slice(0, 2)
    .map((w) => w.text);
}

/** At season end, say whether the user's specialist made a difference. */
export function reportSpecialist(state: LeagueState): void {
  const team = state.teams.find((t) => t.tid === state.userTid);
  const kind = specialistOf(state, team);
  if (!team || !kind || state.settings.spectatorMode) return;
  const now = teamRecord(state, team.tid, state.season);
  const before = teamRecord(state, team.tid, state.season - 1);
  const had = before.behind[1] + before.ahead[1] > 0;
  const line = (label: string, a: [number, number], b: [number, number]) =>
    `${label}: ${had ? `${b[0]} of ${b[1]}, now ` : ''}${a[0]} of ${a[1]}`;
  const pupils = team.mentorPairs.filter((m) => (state.players.find((p) => p.pid === m.menteePid)?.age ?? 99) < 22).length;
  const newStyle = team.styleRecord?.style !== styleOf(team);
  const saved = team.specialist!.saved ?? 0;
  const result: Record<SpecialistKind, string> = {
    psychologist: line('Games won from behind', now.behind, before.behind),
    closer: line('Games won from ahead', now.ahead, before.ahead),
    lane_coach: `Lane Impact: ${had ? `${Math.round(before.laning)}, now ` : ''}${Math.round(now.laning)}`,
    drill_sergeant: `Cold spells cut short by ${saved} ${saved === 1 ? 'match' : 'matches'} in all`,
    meta_analyst: newStyle
      ? `Your new ${STYLE_NAMES[styleOf(team)]} style played as if you had a season of practice`
      : 'You kept your style, so there was nothing to teach',
    mentor_coach: pupils
      ? `${pupils} of your mentored players ${pupils === 1 ? 'is' : 'are'} under 22 and more likely to learn this offseason`
      : 'Nobody under 22 had a mentor, so there was nobody to help',
  };
  state.events.push({
    id: `specreport-${state.season}`,
    season: state.season,
    day: state.day,
    type: 'league',
    text: `${team.specialist!.name}, your ${SPECIALISTS[kind].name.toLowerCase()}. ${result[kind]}.`,
    tids: [team.tid],
  });
}
