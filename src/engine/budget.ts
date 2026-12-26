import { LeagueState, SponsorGoal, SponsorId, Team, TimelineEvent } from '../types';
import { cloneState } from './cloneState';
import { STAR_OVR } from './frontOffice';

/**
 * The real budget: salaries are paid from cash when a season starts, and income arrives when it
 * ends. More than half of a middling team's money is an equal league share, so a loser can recover.
 * Leagues from before this stay on the old rules until they accept the change.
 */

const LEAGUE_SHARE = 1600;
/** Safe sponsor money, by where the team finished. */
const SAFE_SPONSOR = { champion: 700, mid: 600, last: 500 };
const PRIZE = { champion: 500, finals: 300, playoffs: 150 };
/** Cash a new real budget starts with beyond the salaries already owed. */
const STARTING_SPARE = 500;
export const STARTING_CASH = 2750;
/** Under the Competitive rules, the most income can bring a club's cash to. */
export const MAX_CARRIED = 3500;

export const hasBudget = (state: LeagueState) => Boolean(state.settings.realBudget);

const contracted = (state: LeagueState, tid: number, afterSeason: number) =>
  state.players
    .filter((p) => (p.tid === tid || (p.tid === -3 && p.academyTid === tid)) && p.contract.exp > afterSeason)
    .reduce((sum, p) => sum + p.contract.amount, 0);

const isOffseason = (state: LeagueState) => state.phase === 'RESIGNING' || state.phase === 'FREE_AGENCY';

/** Next season's salaries already promised. */
export const owedNextSeason = (state: LeagueState, tid: number) => contracted(state, tid, state.season);

/** Salaries the team has promised but not yet paid. */
export function committedSalaries(state: LeagueState, tid: number): number {
  if (isOffseason(state)) return contracted(state, tid, state.season);
  const team = state.teams.find((t) => t.tid === tid);
  return team?.paidSeason === state.season ? 0 : contracted(state, tid, state.season - 1);
}

/** Cash still free to spend. Negative when the salaries can't be covered. */
export function spendable(state: LeagueState, tid: number): number {
  const team = state.teams.find((t) => t.tid === tid);
  return team ? team.cash - committedSalaries(state, tid) : 0;
}

export function canAfford(state: LeagueState, tid: number, amount: number): boolean {
  return !hasBudget(state) || spendable(state, tid) >= amount;
}

/** A salary agreed while the season's wages are already paid comes straight out of cash. */
export function chargeIfSeasonPaid(state: LeagueState, team: Team, amount: number): void {
  if (hasBudget(state) && !isOffseason(state) && team.paidSeason === state.season) team.cash -= amount;
}

/** Pay every team's salaries as the season starts. The owner covers a shortfall once. */
export function paySalaries(state: LeagueState): void {
  if (!hasBudget(state)) return;
  for (const team of state.teams) {
    if (team.paidSeason === state.season) continue;
    team.cash -= contracted(state, team.tid, state.season - 1);
    team.paidSeason = state.season;
    if (team.cash >= 0 || team.bailedOut) continue;
    const short = -team.cash;
    team.cash = 0;
    team.bailedOut = true;
    if (team.tid === state.userTid) {
      state.events.push({
        id: `bailout-${state.season}`,
        season: state.season,
        day: 0,
        type: 'league',
        text: `The owner covered a $${short}K shortfall in salaries. It will not happen again.`,
        tids: [team.tid],
      });
    }
  }
}

export const SPONSOR_GOALS: Record<SponsorGoal, string> = {
  rookie: 'a rookie plays 15 games',
  rival: 'you beat your sponsor’s rival twice',
  allstar: 'you have an All-Star',
  playoffs: 'you make the playoffs',
};

export interface SponsorOffer {
  id: SponsorId;
  name: string;
  base: number;
  bonus: number;
  goal?: SponsorGoal;
  rivalTid?: number;
}

const SPONSOR_NAMES = ['Northline', 'Kestrel Energy', 'Bluepeak', 'Orbit Mobile', 'Harbor Bank', 'Volt Gear'];
const GOALS: SponsorGoal[] = ['rookie', 'rival', 'allstar', 'playoffs'];

/** Three offers a season: one safe, and two that pay less now and more for a goal. */
export function sponsorOffers(state: LeagueState, tid: number): SponsorOffer[] {
  const best = state.teams
    .filter((t) => t.tid !== tid)
    .map((t) => ({ tid: t.tid, wins: t.history.find((h) => h.season === state.season - 1)?.wins ?? 0 }))
    .sort((a, b) => b.wins - a.wins || a.tid - b.tid)[0];
  const name = (i: number) => SPONSOR_NAMES[(state.season + tid + i) % SPONSOR_NAMES.length];
  const goal = (i: number) => GOALS[(state.season + tid + i) % GOALS.length];
  const offer = (id: SponsorId, i: number, base: number, bonus: number): SponsorOffer => ({
    id,
    name: name(i),
    base,
    bonus,
    goal: goal(i),
    ...(goal(i) === 'rival' && best && { rivalTid: best.tid }),
  });
  return [
    { id: 'safe', name: name(0), base: SAFE_SPONSOR.mid, bonus: 0 },
    offer('goal_a', 1, 450, 350),
    offer('goal_b', 2, 400, 450),
  ];
}

/** Sponsors are signed before a season's first match. */
export const canChooseSponsor = (state: LeagueState) =>
  state.phase === 'PRESEASON' || (state.phase === 'REGULAR_SEASON' && state.day === 0);

export function chooseSponsor(state: LeagueState, tid: number, id: SponsorId): LeagueState {
  if (!hasBudget(state) || !canChooseSponsor(state)) return state;
  const next = cloneState(state);
  const team = next.teams.find((t) => t.tid === tid);
  if (team) team.sponsor = { season: next.season, id };
  return next;
}

export function sponsorGoalMet(state: LeagueState, team: Team, offer: SponsorOffer): boolean {
  const roster = state.players.filter((p) => p.tid === team.tid);
  if (offer.goal === 'rookie') {
    return roster.some(
      (p) =>
        p.stats.every((s) => s.season >= state.season) &&
        p.age <= 21 &&
        p.stats.filter((s) => s.season === state.season && !s.playoffs).reduce((n, s) => n + s.gp, 0) >= 15
    );
  }
  if (offer.goal === 'rival') {
    return (
      state.games.filter(
        (g) =>
          g.season === state.season &&
          g.winnerTid === team.tid &&
          (g.blue.tid === offer.rivalTid || g.red.tid === offer.rivalTid)
      ).length >= 2
    );
  }
  if (offer.goal === 'allstar') {
    const awards = state.awards.find((a) => a.season === state.season);
    return Boolean(awards && [...awards.allStarBlue, ...awards.allStarRed].some((r) => r.tid === team.tid));
  }
  const finish = team.history.find((h) => h.season === state.season)?.playoffResult;
  return Boolean(finish) && !finish!.startsWith('Missed');
}

export function fanIncome(hype: number): number {
  return Math.round(80 + Math.max(0, Math.min(1, hype)) * 720);
}

export interface Income {
  share: number;
  sponsor: number;
  fans: number;
  prize: number;
}

/** Winning, stars and a title raise hype; it drifts back without them. */
function updateHype(state: LeagueState, team: Team, finish: string): void {
  const wins = team.wins / Math.max(1, team.wins + team.losses);
  const stars = state.players.filter((p) => p.tid === team.tid && p.ratings.ovr >= STAR_OVR).length;
  const trophy = finish === 'Champion' ? 0.2 : finish === 'Finals' ? 0.1 : 0;
  const earned = 0.1 + wins * 0.6 + trophy + stars * 0.06;
  team.hype = Math.round(Math.max(0.05, Math.min(1, (team.hype + earned) / 2)) * 100) / 100;
}

/** Pay a finished season's income and move hype. Call after team records are final. */
export function payBudgetIncome(state: LeagueState): void {
  const events: TimelineEvent[] = [];
  for (const team of state.teams) {
    const finish = team.history.find((h) => h.season === state.season)?.playoffResult ?? '';
    const last = [...state.teams].sort((a, b) => a.wins - b.wins || b.losses - a.losses)[0].tid === team.tid;
    const chosen = team.sponsor?.season === state.season ? team.sponsor.id : 'safe';
    const offer = sponsorOffers(state, team.tid).find((o) => o.id === chosen)!;
    const met = offer.goal !== undefined && sponsorGoalMet(state, team, offer);
    const income: Income = {
      share: LEAGUE_SHARE,
      sponsor:
        offer.id === 'safe'
          ? finish === 'Champion'
            ? SAFE_SPONSOR.champion
            : last
              ? SAFE_SPONSOR.last
              : SAFE_SPONSOR.mid
          : offer.base + (met ? offer.bonus : 0),
      fans: fanIncome(team.hype),
      prize:
        finish === 'Champion'
          ? PRIZE.champion
          : finish === 'Finals'
            ? PRIZE.finals
            : finish.startsWith('Missed')
              ? 0
              : PRIZE.playoffs,
    };
    const total = team.cash + income.share + income.sponsor + income.fans + income.prize;
    // Money already saved is never taken away, but income stops adding to it at the limit
    const kept = state.settings.toughRivals ? Math.min(total, Math.max(MAX_CARRIED, team.cash)) : total;
    const lost = total - kept;
    team.cash = kept;
    updateHype(state, team, finish);
    if (team.tid !== state.userTid) continue;
    events.push({
      id: `income-${state.season}`,
      season: state.season,
      day: state.day,
      type: 'league',
      text: `Season income: $${income.share}K league share, $${income.sponsor}K from ${offer.name}${offer.goal ? (met ? ' (goal met)' : ' (goal missed)') : ''}, $${income.fans}K from fans and $${income.prize}K prize money.${lost > 0 ? ` The owner kept $${lost}K, because a club can save at most $${MAX_CARRIED}K.` : ''}`,
      tids: [team.tid],
    });
  }
  state.events.push(...events);
}

/** Take up the real budget, offered once to a league that started without it. */
export function answerBudgetOffer(state: LeagueState, accept: boolean): LeagueState {
  const next = cloneState(state);
  next.budgetOffer = false;
  if (!accept) return next;
  next.settings.realBudget = true;
  for (const team of next.teams) {
    // A season under way was never charged, so it isn't charged now
    if (!isOffseason(next) && next.phase !== 'PRESEASON') team.paidSeason = next.season;
    team.cash = Math.max(team.cash, committedSalaries(next, team.tid) + STARTING_SPARE);
  }
  return next;
}

/** Whether an older league is being offered the real budget now. */
export const offersBudget = (state: LeagueState): boolean =>
  Boolean(state.budgetOffer) && ['PRESEASON', 'RESIGNING', 'FREE_AGENCY'].includes(state.phase);
