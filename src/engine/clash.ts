import { CLASH_PLACES } from '../data/rivals';
import { Clash, ClashPlan, GameRecord, InternationalTeam, LeagueState, TimelineEvent, WorldsSeries } from '../types';
import { getAnalystOdds, openClashDesk } from './analysts';
import { hasBudget } from './budget';
import { cloneState } from './cloneState';
import { clubKey } from './following';
import { simulateGame } from './gameSim';
import { stageEdges, toTempTeam } from './international';
import { ensureTeamStarters } from './league';
import { userActive } from './memories';
import { chanceOfWins, estimateWinChance } from './odds';
import { avgOvr } from './ratings';
import { extraEdge } from './round2/hooks';
import { rollText } from './round2/state';
import { whyLines } from './why';
import { ABROAD, abroadTable, HOME_LEAGUE, homeTable, leagueOfClub, worldClub, worldRanking } from './worldLeagues';

/**
 * The Midseason Clash: the best eight clubs of the five leagues meet after match day 11. The winner's
 * league sends one more club to Worlds, and the winner has the easiest first match there. The user
 * picks before each series between using their best plans and hiding them from the clubs at Worlds.
 */

export const CLASH_DAY = 11;
const ROUNDS = ['Quarterfinal', 'Semifinal', 'Final'];
const BEST_OF = 3;
/** Win chance points for using your best plans now, and what each series of it costs against every visitor at Worlds. */
export const BEST_PLANS = 5;
export const SHOWN_COST = 1;
const MOST_SHOWN = 3;
/** What playing a club teaches the user about it for Worlds. */
export const MET_EDGE = 2;
/** Prize money in $K and fans, for winning and for losing the final. */
export const CLASH_REWARDS = [
  { prize: 100, hype: 0.03 },
  { prize: 50, hype: 0.02 },
];
const OLD_ECONOMY = 0.6;

const involves = (s: WorldsSeries, id: string) => s.blueId === id || s.redId === id;
const isOpen = (s: WorldsSeries) => !s.winnerId && Boolean(s.blueId && s.redId);

/** This season's Clash, from the draw until the season ends. */
export const thisClash = (state: LeagueState): Clash | undefined => (state.clash?.season === state.season ? state.clash : undefined);

/** Whether the league is waiting for the Clash to finish. */
export const clashOn = (state: LeagueState): boolean => Boolean(thisClash(state) && !state.clash!.championId);

/** The user's club as the Clash knows it, or nothing when nobody is playing. */
const userKey = (state: LeagueState) => (userActive(state) ? clubKey(state.userTid) : undefined);

/** The user's series that is being played or comes next. */
export function clashSeries(state: LeagueState): WorldsSeries | undefined {
  const me = userKey(state);
  return me && clashOn(state) ? state.clash!.series.find((s) => isOpen(s) && involves(s, me)) : undefined;
}

export const clashPlan = (state: LeagueState, seriesId: string): ClashPlan => state.clash?.plans[seriesId] ?? 'hidden';

/** Choose how to play a series, until its first match. */
export function setClashPlan(state: LeagueState, seriesId: string, plan: ClashPlan): LeagueState {
  if (state.clash?.series.find((s) => s.id === seriesId)?.gids.length !== 0) return state;
  const next = cloneState(state);
  next.clash!.plans[seriesId] = plan;
  return next;
}

/** The clubs that go, best first. The four best league leaders are seeded and only the fifth can meet one early. */
function entrants(state: LeagueState): string[] {
  const tables = [HOME_LEAGUE, ...ABROAD].map((league) =>
    (league === HOME_LEAGUE ? homeTable(state) : abroadTable(state, league)).slice(0, CLASH_PLACES[league]).map((r) => r.id)
  );
  const ranked = worldRanking(state).map((r) => r.club.id);
  const byRank = (ids: string[]) => ids.sort((a, b) => ranked.indexOf(a) - ranked.indexOf(b));
  const leaders = byRank(tables.map((t) => t[0]));
  const seeds = leaders.slice(0, 4);
  return [...seeds, ...byRank([...leaders.slice(4), ...tables.flatMap((t) => t.slice(1))])];
}

/** The lower half in the order it meets the top four, keeping clubs of one league apart. */
function opponents(top: string[], low: string[]): string[] {
  const search = (left: string[], at: number): string[] | undefined => {
    if (at === top.length) return [];
    for (const id of left) {
      if (leagueOfClub(id) === leagueOfClub(top[at])) continue;
      const rest = search(left.filter((x) => x !== id), at + 1);
      if (rest) return [id, ...rest];
    }
    return undefined;
  };
  // The first seed gets the last club, if the leagues allow it
  return search([...low].reverse(), 0) ?? [...low].reverse();
}

function tell(state: LeagueState, key: string, text: string, tids?: number[]): void {
  const event: TimelineEvent = { id: `clash-${state.season}-${key}`, season: state.season, day: state.day, type: 'league', text, tids };
  state.events.push(event);
}

/** Draw the Clash after the halfway match day. It is played at once unless the user is in it. Mutates. */
export function openClash(state: LeagueState): void {
  const clubs = entrants(state);
  if (clubs.length < 8) return;
  const id = (key: string) => `c-${state.season}-${key}`;
  const series = (key: string, round: number, blueId: string, redId: string, next?: string, slot?: 'blue' | 'red'): WorldsSeries => ({
    id: id(key),
    round,
    roundName: `Clash ${ROUNDS[round]}`,
    bestOf: BEST_OF,
    blueId,
    redId,
    blueWins: 0,
    redWins: 0,
    gids: [],
    ...(next ? { nextSeriesId: id(next), nextSlot: slot } : { final: true }),
  });
  const top = clubs.slice(0, 4);
  const low = opponents(top, clubs.slice(4));
  state.clash = {
    season: state.season,
    clubs: [...top, ...[...low].reverse()],
    series: [
      series('q1', 0, top[0], low[0], 's1', 'blue'),
      series('q4', 0, top[3], low[3], 's1', 'red'),
      series('q2', 0, top[1], low[1], 's2', 'blue'),
      series('q3', 0, top[2], low[2], 's2', 'red'),
      series('s1', 1, '', '', 'f', 'blue'),
      series('s2', 1, '', '', 'f', 'red'),
      series('f', 2, '', ''),
    ],
    plans: {},
    games: [],
  };
  const me = userKey(state);
  if (me && clubs.includes(me)) {
    tell(state, 'in', `${worldClub(state, me)!.name} are going to the Midseason Clash, where eight clubs play for an extra Worlds place.`, [state.userTid]);
  }
  catchUp(state);
}

const fiveOf = (state: LeagueState, id: string) => {
  const team = state.teams.find((t) => clubKey(t.tid) === id);
  return team ? ensureTeamStarters(state, team.tid).slice(0, 5) : state.internationalRivals!.find((r) => r.id === id)!.starters;
};

/** A match without the user, decided by rating. */
function quickGame(state: LeagueState, s: WorldsSeries): void {
  const chance = estimateWinChance(avgOvr(fiveOf(state, s.blueId)) - avgOvr(fiveOf(state, s.redId)));
  const roll = rollText(`${s.id}-${s.blueWins + s.redWins}-${fiveOf(state, s.blueId)[0].ign}-${fiveOf(state, s.redId)[0].ign}`);
  finishGame(state, s, roll < chance);
}

/** Two clubs in the shape Worlds uses. */
function clashClub(state: LeagueState, id: string): InternationalTeam {
  const team = state.teams.find((t) => clubKey(t.tid) === id);
  const starters = fiveOf(state, id).map((p) => structuredClone(p));
  if (!team) return { ...state.internationalRivals!.find((r) => r.id === id)!, starters };
  const { tid, name, abbrev, region, color, secondaryColor, icon } = team;
  return { id, tid, name, abbrev, region, color, secondaryColor, icon, seedLabel: HOME_LEAGUE, starters, worldsTitles: 0 };
}

/** Both clubs of a series of the user's, with the win chance points each brings. */
function prepare(state: LeagueState, s: WorldsSeries) {
  const [blue, red] = [clashClub(state, s.blueId), clashClub(state, s.redId)];
  const [blueTid, redTid] = [blue.tid ?? 5000, red.tid ?? 6000];
  const others = state.clash!.clubs.flatMap((id) => worldClub(state, id)?.tid ?? []).filter((tid) => tid !== state.userTid);
  const sides = stageEdges(state, [blue, red], others);
  const lessons = extraEdge(state, blueTid, redTid);
  const edges = [sides[0].edge + lessons[0], sides[1].edge + lessons[1]];
  return { blue, red, blueTid, redTid, sides, edges, weBlue: blue.tid === state.userTid };
}

/** The user's chance of winning a whole series with a plan, in percent. */
export function clashChance(state: LeagueState, seriesId: string, plan: ClashPlan): number {
  const { blue, red, edges, weBlue } = prepare(cloneState(state), state.clash!.series.find((s) => s.id === seriesId)!);
  const [us, them] = weBlue ? [blue, red] : [red, blue];
  const edge = (weBlue ? edges[0] - edges[1] : edges[1] - edges[0]) + (plan === 'best' ? BEST_PLANS : 0);
  const game = Math.min(0.95, Math.max(0.05, estimateWinChance(avgOvr(us.starters) - avgOvr(them.starters)) + edge / 100));
  return Math.round(100 * chanceOfWins(game, BEST_OF, Math.ceil(BEST_OF / 2)));
}

/** The user's next match, in full. */
function playGame(state: LeagueState, s: WorldsSeries): void {
  const clash = state.clash!;
  const { blue, red, blueTid, redTid, sides, edges, weBlue } = prepare(state, s);
  const best = clashPlan(state, s.id) === 'best' ? BEST_PLANS : 0;
  const gameNumber = s.blueWins + s.redWins + 1;
  const analystOdds = getAnalystOdds(openClashDesk(state), blue.id, red.id);
  const game: GameRecord = simulateGame({
    gid: state.nextGid++,
    season: state.season,
    day: state.day,
    blueTeam: { ...toTempTeam(blue, blueTid), style: sides[0].style },
    redTeam: { ...toTempTeam(red, redTid), style: sides[1].style },
    blueStarters: blue.starters,
    redStarters: red.starters,
    champions: state.champions,
    playoffs: true,
    seriesId: s.id,
    roundName: s.roundName,
    gameNumber,
    context: {
      seriesGame: gameNumber,
      decider: s.blueWins === 1 && s.redWins === 1,
      styleShift: Boolean(state.meta?.previousStrong && state.meta.previousStrong !== state.meta.strong),
      edge: [edges[0] + (weBlue ? best : 0), edges[1] + (weBlue ? 0 : best)],
    },
  });
  const [us, foe] = weBlue ? [blue, red] : [red, blue];
  game.why = whyLines(state, {
    foeTid: weBlue ? redTid : blueTid,
    foe: foe.abbrev,
    ours: us.starters,
    theirs: foe.starters,
    playoffs: true,
    seriesId: s.id,
    visitor: foe.tid === undefined ? sides[weBlue ? 1 : 0] : undefined,
    ...(best && { extra: [{ text: 'You used your best plans', points: best }] }),
  });
  game.analystOdds = analystOdds;
  clash.games.push(game);
  s.gids.push(game.gid);
  finishGame(state, s, game.winnerTid === blueTid);
}

function finishGame(state: LeagueState, s: WorldsSeries, blueWon: boolean): void {
  if (blueWon) s.blueWins += 1;
  else s.redWins += 1;
  if (Math.max(s.blueWins, s.redWins) <= BEST_OF / 2) return;
  s.winnerId = s.blueWins > s.redWins ? s.blueId : s.redId;
  const next = state.clash!.series.find((x) => x.id === s.nextSeriesId);
  if (next) next[s.nextSlot === 'blue' ? 'blueId' : 'redId'] = s.winnerId;
  else closeClash(state, s);
}

/** Play whatever the user has no part in, up to their next match. */
function catchUp(state: LeagueState): void {
  for (;;) {
    const mine = clashSeries(state);
    // The rest of the round keeps pace with the user's series, and finishes with it
    const other = state.clash!.series.find((s) => isOpen(s) && s !== mine && (!mine || s.blueWins + s.redWins < mine.gids.length));
    if (!other) return;
    quickGame(state, other);
  }
}

/** Play one match of every series still open. Mutates. */
export function playClashDay(state: LeagueState): void {
  const mine = clashSeries(state);
  if (mine) playGame(state, mine);
  catchUp(state);
}

const loserOf = (s: WorldsSeries) => (s.winnerId === s.blueId ? s.redId : s.blueId);
const scoreOf = (s: WorldsSeries) => `${Math.max(s.blueWins, s.redWins)}–${Math.min(s.blueWins, s.redWins)}`;

/** Pay the finalists and tell the news. */
function closeClash(state: LeagueState, final: WorldsSeries): void {
  const clash = state.clash!;
  clash.championId = final.winnerId!;
  const [champion, second] = [worldClub(state, clash.championId)!, worldClub(state, loserOf(final))!];
  const league = champion.league;
  [champion, second].forEach((club, i) => {
    const team = state.teams.find((t) => t.tid === club.tid);
    if (!team) return;
    team.cash += clashPrize(state, i);
    team.hype = Math.min(1, Math.round((team.hype + CLASH_REWARDS[i].hype) * 100) / 100);
  });
  const text = `${champion.name} won the Midseason Clash, beating ${second.name} ${scoreOf(final)}.`;
  tell(state, 'won', `${text} The ${league} sends one more club to Worlds.`, [champion, second].flatMap((c) => c.tid ?? []));
  const news = state.abroad!.news;
  const day = state.day;
  news.push({ day, club: champion.id, foe: second.id, text, past: 'Won the Midseason Clash', size: 40 });
  const me = userKey(state);
  const mine = me ? clash.series.filter((s) => s.winnerId && involves(s, me)) : [];
  const lost = mine.find((s) => s.winnerId !== me);
  if (lost && lost !== final) {
    const club = worldClub(state, lost.winnerId!)!;
    news.push({ day, club: club.id, text: `${club.name} knocked you out of the Midseason Clash.`, past: 'Knocked you out of the Midseason Clash', size: 35 });
  }
  (state.clashHistory ??= []).push({
    season: state.season,
    championId: champion.id,
    champion: champion.name,
    league,
    mine: mine.map((s) => ({
      foe: s.blueId === me ? s.redId : s.blueId,
      round: s.roundName.replace('Clash ', ''),
      won: s.winnerId === me,
      score: s.blueId === me ? `${s.blueWins}–${s.redWins}` : `${s.redWins}–${s.blueWins}`,
    })),
  });
}

export const clashPrize = (state: LeagueState, place: number) =>
  hasBudget(state) ? CLASH_REWARDS[place].prize : Math.round(CLASH_REWARDS[place].prize * OLD_ECONOMY);

/** The user's series at this season's Clash, in order. */
export function myClashRun(state: LeagueState): WorldsSeries[] {
  const me = userKey(state);
  const clash = thisClash(state);
  return me && clash ? clash.series.filter((s) => involves(s, me) && s.gids.length > 0) : [];
}

/** Series in which the user has used their best plans, up to the most that Worlds clubs can use. */
export const plansShown = (state: LeagueState): number =>
  Math.min(MOST_SHOWN, myClashRun(state).filter((s) => clashPlan(state, s.id) === 'best').length);

/** What the Clash changes in a match between the user and a visiting club at Worlds. */
export function clashEffects(state: LeagueState, foeId: string): { text: string; points: number }[] {
  const met = myClashRun(state).some((s) => involves(s, foeId));
  const shown = plansShown(state);
  return [
    ...(met ? [{ text: 'You learned how they play at the Midseason Clash', points: MET_EDGE }] : []),
    ...(shown ? [{ text: 'They studied the plans you used at the Midseason Clash', points: -shown * SHOWN_COST }] : []),
  ];
}

/** "They knocked you out of the Midseason Clash." For the match against a club the user met there. */
export function clashGrudge(state: LeagueState, foeId: string): string | undefined {
  const me = userKey(state);
  const met = me && myClashRun(state).find((s) => s.winnerId && involves(s, foeId));
  if (!met) return undefined;
  if (met.winnerId === me) return met.final ? 'You beat them in the Midseason Clash final.' : 'You knocked them out of the Midseason Clash.';
  return met.final ? 'They beat you in the Midseason Clash final.' : 'They knocked you out of the Midseason Clash.';
}
