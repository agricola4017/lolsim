import { LeagueState, Memory, Player, RetiredNumber, ROLE_LABELS, ROLES, Team, TraitId } from '../../types';
import { cloneState } from '../cloneState';
import { simulateGame } from '../gameSim';
import { giveHeirloom } from '../heirlooms';
import { getTeamPayroll, signFreeAgent } from '../league';
import { langGroup } from '../imports';
import { abroadBuyoutFee, buyOutAbroadPlayer } from '../transfers';
import { cheerUp, feeling, remember, userActive } from '../memories';
import { getStarPromise } from '../frontOffice';
import { isDraftOpen } from '../draft';
import { calcContractDemand } from '../ratings';
import { legendPremium, setOvr } from '../storyline';
import { TRAITS } from '../traits';
import { hashText, r2 } from './state';
import { PlaceId } from './types';

/** The Midnight Scrim, the Kitchen Table and the Road Trip. */

const userTeam = (state: LeagueState) => state.teams.find((t) => t.tid === state.userTid)!;
const roster = (state: LeagueState) => state.players.filter((p) => p.tid === state.userTid);
const starters = (state: LeagueState) => roster(state).filter((p) => p.rosterSlot < 5).sort((a, b) => a.rosterSlot - b.rosterSlot);
const say = (state: LeagueState, id: string, text: string, pids?: number[]) =>
  state.events.push({ id, season: state.season, day: state.day, type: 'league', text, pids });

// The Midnight Scrim

interface Ghost {
  number: RetiredNumber;
  player: Player;
}

const GHOST_LEAD = 2;
const MAX_GHOST_WINS = 6;

/** The newest retired number in each role, for the roles that have one. */
export function ghosts(state: LeagueState): (Ghost | undefined)[] {
  const numbers = userTeam(state).retiredNumbers ?? [];
  return ROLES.map((role) => {
    for (const number of [...numbers].reverse()) {
      const player = state.players.find((p) => p.pid === number.pid && p.role === role);
      if (player) return { number, player };
    }
    return undefined;
  });
}

export const ghostCount = (state: LeagueState) => ghosts(state).filter(Boolean).length;

/** Once each offseason, when the retired numbers cover all five roles. */
export function scrimOpen(state: LeagueState): boolean {
  return (
    userActive(state) &&
    state.phase === 'PRESEASON' &&
    state.r2?.scrim?.season !== state.season &&
    starters(state).length === 5 &&
    ghostCount(state) === 5
  );
}

/**
 * The five as they were at their best, moved together so they average a little above today's
 * starters. Each keeps their own strengths.
 */
function ghostFive(state: LeagueState, five: Ghost[]): Player[] {
  const mean = (values: number[]) => values.reduce((n, v) => n + v, 0) / values.length;
  const peaks = five.map((g) => g.player.ratingsHistory.reduce((a, b) => (b.ovr > a.ovr ? b : a), g.player.ratings));
  const wins = Math.min(MAX_GHOST_WINS, state.r2?.ghostWins ?? 0);
  const shift = mean(starters(state).map((p) => p.ratings.ovr)) + GHOST_LEAD + wins - mean(peaks.map((r) => r.ovr));
  return five.map((g, i) => {
    const p: Player = { ...structuredClone(g.player), ratings: { ...peaks[i] }, tid: -99 };
    delete p.streak;
    delete p.duo;
    setOvr(p.ratings, p.role, Math.round(peaks[i].ovr + shift));
    return p;
  });
}

/** Best of three. Nothing that happens here reaches season stats, bonds or streaks. */
export function playScrim(state: LeagueState): LeagueState {
  if (!scrimOpen(state)) return state;
  const next = cloneState(state);
  const team = userTeam(next);
  const five = ghosts(next) as Ghost[];
  const theirs = ghostFive(next, five);
  const ghostClub: Team = {
    ...structuredClone(team),
    tid: -99,
    name: `${team.name}, all time`,
    abbrev: 'GHO',
    mentorPairs: [],
    history: [],
    gamePlan: undefined,
  };
  let won = 0;
  let lost = 0;
  const gap = ROLES.map(() => 0);
  while (won < 2 && lost < 2) {
    const game = simulateGame({
      gid: -1,
      season: next.season,
      day: next.day,
      blueTeam: team,
      redTeam: ghostClub,
      blueStarters: starters(next).map((p) => structuredClone(p)),
      redStarters: theirs,
      champions: next.champions,
      playoffs: true,
    });
    if (game.winnerTid === team.tid) won += 1;
    else lost += 1;
    ROLES.forEach((role, i) => {
      gap[i] += (game.blue.players.find((p) => p.role === role)?.mvpScore ?? 0) - (game.red.players.find((p) => p.role === role)?.mvpScore ?? 0);
    });
  }
  const scoreLine = `${won}–${lost}.`;
  if (won === 2) {
    r2(next).ghostWins = (next.r2?.ghostWins ?? 0) + 1;
    r2(next).scrim = { season: next.season, choose: true, result: `${scoreLine} You won. Choose one ghost to lay to rest.` };
    say(next, `scrim-${next.season}`, `The Midnight Scrim: your five beat the ghosts ${scoreLine}`);
    return next;
  }
  const lane = gap.indexOf(Math.min(...gap));
  const ghost = five[lane];
  const pupil = starters(next).find((p) => p.role === ROLES[lane]) ?? starters(next)[lane];
  const taught: string[] = [];
  for (const id of [ghost.number.gift, ghost.number.flaw] as TraitId[]) {
    if (pupil.traits?.some((x) => TRAITS[x.id].situation === TRAITS[id].situation)) continue;
    // Hidden until match play or a mentor shows it
    pupil.traits = [...(pupil.traits ?? []), { id, seen: 0 }];
    taught.push(id);
  }
  if (taught.length === 0) {
    remember(next, pupil, { id: `scrim-${next.season}-${pupil.pid}`, good: true, weight: 2, text: `${ghost.player.ign} came to talk to me at midnight (${next.season}).` });
  }
  const text = `${scoreLine} You lost. ${ghost.player.ign} took ${pupil.ign} aside${taught.length ? ', and taught them something. You will find out what' : ''}.`;
  r2(next).scrim = { season: next.season, result: text };
  say(next, `scrim-${next.season}`, `The Midnight Scrim: ${text}`);
  return next;
}

/** After a win, pick the ghost whose number loses its flaw for good. */
export function layToRest(state: LeagueState, number: number): LeagueState {
  const ghost = ghosts(state).find((g) => g?.number.number === number);
  if (!state.r2?.scrim?.choose || !ghost) return state;
  const next = cloneState(state);
  const peace = (r2(next).peaceNumbers ??= []);
  if (!peace.includes(number)) peace.push(number);
  for (const p of next.players) if (p.tid === next.userTid && p.ghost?.number === number) p.ghost.atPeace = true;
  r2(next).scrim = { season: next.season, result: `${ghost.player.ign} is at rest. Number ${number} keeps its gift and loses its flaw.` };
  return next;
}

export function skipScrim(state: LeagueState): LeagueState {
  const next = cloneState(state);
  r2(next).scrim = { season: next.season };
  return next;
}

// The Kitchen Table

/** Signings this good are talked through, at most twice an offseason. */
export const TABLE_OVR = 63;
export const TABLES_PER_SEASON = 2;
const GOOD_ANSWER = -0.06;
const POOR_ANSWER = 0.04;
const MONEY_MORE = 0.1;

export type WorryId = 'win' | 'start' | 'friends' | 'money' | 'trust' | 'abroad';
export type AnswerId = 'memory' | 'promise' | 'heirloom' | 'duo' | 'money' | 'title' | 'spot' | 'compatriot';

export const WORRIES: Record<WorryId, { line: string; best: AnswerId[] }> = {
  win: { line: '“I want to win now.”', best: ['title', 'heirloom'] },
  start: { line: '“Will I actually play?”', best: ['spot', 'promise'] },
  friends: { line: '“Will I know anyone there?”', best: ['duo', 'memory'] },
  money: { line: '“I have people to look after.”', best: ['money'] },
  trust: { line: '“I’ve heard how you treat players.”', best: ['memory', 'promise'] },
  abroad: { line: '“Moving halfway across the world is a huge leap.”', best: ['compatriot', 'money', 'title'] },
};

export interface TableAnswer {
  id: AnswerId;
  label: string;
}

export interface Table {
  player: Player;
  worries: WorryId[];
  answers: TableAnswer[];
  /** The club that needs the role most and can pay. Missing when nobody can. */
  rival?: Team;
  asking: { amount: number; years: number };
  abroad?: { clubId: string; clubName: string; fee: number };
}

const tablesUsed = (state: LeagueState) => (state.r2?.tables?.season === state.season ? state.r2.tables.used : 0);
export const tablesRemaining = (state: LeagueState) => Math.max(0, TABLES_PER_SEASON - tablesUsed(state));

export function tableNeeded(state: LeagueState, pid: number): boolean {
  const p = state.players.find((x) => x.pid === pid);
  if (!userActive(state) || !p || p.ratings.ovr < TABLE_OVR || tablesUsed(state) >= TABLES_PER_SEASON) return false;
  if (p.refusesTid === state.userTid) return false;
  if (isDraftOpen(state) && state.draft!.pool.includes(pid)) return false;
  if (p.tid === state.userTid) return state.phase === 'RESIGNING';
  return p.tid === -1 && ['RESIGNING', 'FREE_AGENCY', 'PRESEASON'].includes(state.phase);
}

function rivalFor(state: LeagueState, player: Player, amount: number): Team | undefined {
  const at = (tid: number) =>
    Math.max(0, ...state.players.filter((p) => p.tid === tid && p.role === player.role).map((p) => p.ratings.ovr));
  return state.teams
    .filter((t) => t.tid !== state.userTid)
    .filter((t) => state.settings.capType !== 'hard' || getTeamPayroll(state, t.tid) + amount <= state.settings.salaryCap)
    .sort((a, b) => at(a.tid) - at(b.tid))[0];
}

export function tableFor(state: LeagueState, pid: number): Table | undefined {
  const player = state.players.find((p) => p.pid === pid);
  if (!player || !tableNeeded(state, pid)) return undefined;
  const team = userTeam(state);
  // This talk replaces the usual memory discount, so the two never stack
  const demand = calcContractDemand(player, state.settings.minContract, state.settings.maxContract);
  const premium = player.legend ? 1 + legendPremium(player.age) : 1;
  const asking = { years: demand.years, amount: Math.round((demand.amount * premium) / 5) * 5 };

  // Worries come from the player's own past
  const mine = (player.memories ?? []).filter((m: Memory) => m.tid === state.userTid);
  const hope = player.letter?.hope;
  const star = getStarPromise(state, player);
  const last = team.history[team.history.length - 1];
  const found: WorryId[] = [];
  if (feeling(player, state.userTid) < 0) found.push('trust');
  if (mine.some((m) => !m.good && m.about !== undefined)) found.push('friends');
  if (hope === 'title_friends') found.push('friends');
  if (star === 'starter' || hope === 'starter') found.push('start');
  if (star === 'playoffs' || hope === 'title' || last?.playoffResult.startsWith('Missed')) found.push('win');
  const spare: WorryId[] = ['money', 'friends', 'start', 'win'];
  const roll = hashText(`${state.season}-${pid}`);
  const worries = [...new Set([...found, spare[roll % 4], spare[(roll + 1) % 4]])].slice(0, 2);

  const answers: TableAnswer[] = [];
  const good = mine.find((m) => m.good);
  if (good) answers.push({ id: 'memory', label: `Remind them: “${good.text}”` });
  const report = state.owner?.reports[state.owner.reports.length - 1];
  if (report && report.promises > 0) answers.push({ id: 'promise', label: 'Point to the promises you kept last season' });
  const thing = state.heirlooms?.find((h) => h.holder === undefined);
  if (thing) answers.push({ id: 'heirloom', label: `Hand them ${thing.name}` });
  const friend = roster(state).find(
    (p) => p.pid !== pid && (team.bonds?.[`${Math.min(p.pid, pid)}-${Math.max(p.pid, pid)}`] ?? 0) >= 20
  );
  if (friend) answers.push({ id: 'duo', label: `${friend.ign}, who they played with, is here` });
  if (team.history.slice(-2).some((h) => h.playoffResult === 'Champion' || h.playoffResult === 'Finals')) {
    answers.push({ id: 'title', label: 'Show them the recent finals' });
  }
  const starter = starters(state).find((p) => p.role === player.role && p.pid !== pid);
  if (!starter || starter.ratings.ovr < player.ratings.ovr) {
    answers.push({ id: 'spot', label: `The ${ROLE_LABELS[player.role]} spot is theirs` });
  }
  answers.push({ id: 'money', label: 'Pay 10% more' });

  return { player, worries, answers, rival: rivalFor(state, player, asking.amount), asking };
}

export const fits = (worry: WorryId, answer: AnswerId) => WORRIES[worry].best.includes(answer);

/** The yearly price the picks add up to. */
export function tablePrice(state: LeagueState, table: Table, picks: AnswerId[]): number {
  let share = 1;
  table.worries.forEach((worry, i) => {
    if (picks[i]) share += fits(worry, picks[i]) ? GOOD_ANSWER : POOR_ANSWER;
  });
  if (picks.includes('money')) share += MONEY_MORE;
  return Math.max(state.settings.minContract, Math.round((table.asking.amount * share) / 5) * 5);
}

/** Answer both worries. Two poor answers lose them to the rival. */
export function answerTable(
  state: LeagueState,
  pid: number,
  picks: AnswerId[]
): { ok: boolean; message: string; state: LeagueState } {
  const table = tableFor(state, pid);
  if (!table || picks.filter(Boolean).length < 2) return { ok: false, message: 'There is nobody to sit down with.', state };
  const count = (next: LeagueState) => {
    r2(next).tables = { season: next.season, used: tablesUsed(next) + 1 };
  };
  const rival = table.rival;
  if (rival && table.worries.every((w, i) => !fits(w, picks[i]))) {
    const next = cloneState(state);
    count(next);
    const p = next.players.find((x) => x.pid === pid)!;
    p.tid = rival.tid;
    p.rosterSlot = 99;
    p.yearsWithTeam = 0;
    p.contract = { amount: table.asking.amount, exp: next.season + table.asking.years };
    const message = `${p.ign} listened, thanked you, and signed with ${rival.name}.`;
    say(next, `table-${next.season}-${pid}`, message, [pid]);
    return { ok: false, message, state: next };
  }
  const amount = tablePrice(state, table, picks);
  const signed = signFreeAgent(state, state.userTid, pid, amount, table.asking.years);
  if (!signed.ok) return { ok: false, message: signed.error ?? 'The deal fell through.', state: signed.state };
  let next = signed.state;
  count(next);
  const thing = state.heirlooms?.find((h) => h.holder === undefined);
  if (picks.includes('heirloom') && thing) next = giveHeirloom(next, thing.id, pid);
  const p = next.players.find((x) => x.pid === pid)!;
  remember(next, p, {
    id: `table-${next.season}-${pid}`,
    good: true,
    weight: 2,
    text: `We talked it through before I signed (${next.season}).`,
  });
  return { ok: true, message: `${p.ign} signed for $${amount}K a year.`, state: next };
}

export function abroadTableFor(state: LeagueState, clubId: string, rivalPid: number): Table | undefined {
  if (!userActive(state) || tablesRemaining(state) <= 0) return undefined;
  const club = state.internationalRivals?.find((r) => r.id === clubId);
  const player = club?.starters.find((s) => s.pid === rivalPid);
  if (!club || !player || player.ratings.ovr < TABLE_OVR) return undefined;

  const team = userTeam(state);
  const demand = calcContractDemand(player, state.settings.minContract, state.settings.maxContract);
  const asking = { years: demand.years, amount: Math.round(demand.amount / 5) * 5 };
  const fee = abroadBuyoutFee(state, club, player);

  const spare: WorryId[] = ['win', 'start', 'money'];
  const worries: WorryId[] = ['abroad', spare[hashText(`${state.season}-${rivalPid}`) % spare.length]];

  const answers: TableAnswer[] = [];
  const pLang = langGroup(player.region);
  const compatriot = roster(state).find((p) => langGroup(p.region) === pLang);
  if (compatriot) answers.push({ id: 'compatriot', label: `${compatriot.ign} speaks their language` });
  const thing = state.heirlooms?.find((h) => h.holder === undefined);
  if (thing) answers.push({ id: 'heirloom', label: `Hand them ${thing.name}` });
  if (team.history.slice(-2).some((h) => h.playoffResult === 'Champion' || h.playoffResult === 'Finals')) {
    answers.push({ id: 'title', label: 'Show them the recent finals' });
  }
  const starter = starters(state).find((p) => p.role === player.role);
  if (!starter || starter.ratings.ovr < player.ratings.ovr) {
    answers.push({ id: 'spot', label: `The ${ROLE_LABELS[player.role]} spot is theirs` });
  }
  const report = state.owner?.reports[state.owner.reports.length - 1];
  if (report && report.promises > 0) answers.push({ id: 'promise', label: 'Point to the promises you kept last season' });
  answers.push({ id: 'money', label: 'Pay 10% more' });

  return {
    player,
    worries,
    answers,
    asking,
    abroad: { clubId, clubName: club.name, fee },
  };
}

export function answerAbroadTable(
  state: LeagueState,
  clubId: string,
  rivalPid: number,
  picks: AnswerId[]
): { ok: boolean; message: string; state: LeagueState } {
  const table = abroadTableFor(state, clubId, rivalPid);
  if (!table || picks.filter(Boolean).length < 2) {
    return { ok: false, message: 'There is nobody to sit down with.', state };
  }
  const count = (next: LeagueState) => {
    r2(next).tables = { season: next.season, used: tablesUsed(next) + 1 };
  };
  if (table.worries.every((w, i) => !fits(w, picks[i]))) {
    const next = cloneState(state);
    count(next);
    next.intlDeclined = [
      ...(next.intlDeclined ?? []),
      { season: next.season, clubId, pid: rivalPid },
    ];
    const message = `${table.player.ign} thanked you, decided against moving, and stayed at ${table.abroad!.clubName}.`;
    say(next, `table-abroad-${next.season}-${rivalPid}`, message);
    return { ok: false, message, state: next };
  }

  const amount = tablePrice(state, table, picks);
  const bought = buyOutAbroadPlayer(state, state.userTid, clubId, rivalPid, {
    customAmount: amount,
    customYears: table.asking.years,
  });
  if (!bought.ok || !bought.pid) {
    return { ok: false, message: bought.error ?? 'The buyout fell through.', state: bought.state };
  }
  let next = bought.state;
  count(next);
  const thing = state.heirlooms?.find((h) => h.holder === undefined);
  if (picks.includes('heirloom') && thing) next = giveHeirloom(next, thing.id, bought.pid);
  const p = next.players.find((x) => x.pid === bought.pid);
  if (p) {
    remember(next, p, {
      id: `table-abroad-${next.season}-${p.pid}`,
      good: true,
      weight: 2,
      text: `You flew out to talk with me before my move (${next.season}).`,
    });
  }
  return {
    ok: true,
    message: `${table.player.ign} agreed to join from ${table.abroad!.clubName} for $${amount}K/yr.`,
    state: next,
  };
}

// The Road Trip

export const PLACES: Record<PlaceId, { name: string; detail: string }> = {
  seoul: { name: 'Seoul', detail: 'Hard scrims: the players your staff worked on are more likely to grow (+5 points), but one starter comes home cold.' },
  home: { name: 'A player’s home town', detail: 'You meet the family, and they never forget it.' },
  beach: { name: 'The beach', detail: 'No practice. The two who talk least get to know each other.' },
  mountain: { name: 'A cabin in the mountains', detail: 'Sleep and long walks. Everyone comes back happier.' },
  arena: { name: 'The old arena', detail: 'Stand where finals are played. One player finds a new champion.' },
  expo: { name: 'A fan expo', detail: 'Signatures all day. More fans and a little money.' },
};

const STOPS: [PlaceId, PlaceId][] = [
  ['seoul', 'home'],
  ['beach', 'mountain'],
  ['arena', 'expo'],
];

/** Staff who spent the year on growth take the players on a trip in free agency once the draft is over. */
export function tripOpen(state: LeagueState): boolean {
  const choices = userTeam(state).choices;
  return Boolean(
    userActive(state) &&
      state.phase === 'FREE_AGENCY' &&
      !isDraftOpen(state) &&
      choices?.season === state.season &&
      choices.staff === 'grow' &&
      state.r2?.trip?.season !== state.season
  );
}

export function planTrip(state: LeagueState): LeagueState {
  if (!tripOpen(state)) return state;
  const next = cloneState(state);
  r2(next).trip = { season: next.season, stops: STOPS, notes: [] };
  return next;
}

export const tripStop = (state: LeagueState) => {
  const trip = state.r2?.trip;
  return trip && trip.season === state.season && state.phase === 'FREE_AGENCY' ? trip.stops[trip.notes.length] : undefined;
};

export function visit(state: LeagueState, place: PlaceId): LeagueState {
  if (!tripStop(state)?.includes(place)) return state;
  const next = cloneState(state);
  const trip = r2(next).trip!;
  const five = starters(next);
  if (five.length < 2) return state;
  const pick = (salt: string, list = five) => list[hashText(`${next.season}-${salt}`) % list.length];
  const cheer = (p: Player, by: number) => (p.happiness = Math.max(0, Math.min(100, (p.happiness ?? 65) + by)));
  let note: string;
  if (place === 'seoul') {
    trip.seoul = true;
    const tired = pick('seoul');
    tired.streak = { hot: false, left: 4 };
    note = `Seoul: the scrims were brutal. ${tired.ign} comes home cold.`;
  } else if (place === 'home') {
    const raised = five.filter((x) => x.origin);
    const p = pick('home', raised.length ? raised : five);
    cheer(p, 10);
    remember(next, p, { id: `home-${next.season}-${p.pid}`, good: true, weight: 3, text: `You came to meet my family (${next.season}).` });
    note = `${p.country}: dinner with ${p.ign}’s family ran very late.`;
  } else if (place === 'beach') {
    const bonds = (userTeam(next).bonds ??= {});
    const key = (a: Player, b: Player) => `${Math.min(a.pid, b.pid)}-${Math.max(a.pid, b.pid)}`;
    const pairs = five.flatMap((a, i) => five.slice(i + 1).map((b) => [a, b] as [Player, Player]));
    const [a, b] = pairs.sort((x, y) => (bonds[key(...x)] ?? 0) - (bonds[key(...y)] ?? 0))[0];
    bonds[key(a, b)] = (bonds[key(a, b)] ?? 0) + 10;
    note = `The beach: ${a.ign} and ${b.ign} talked for about six hours.`;
  } else if (place === 'mountain') {
    for (const p of roster(next)) cheerUp(p, 6);
    note = 'The cabin: no signal, a lot of soup, and everyone slept.';
  } else if (place === 'arena') {
    const p = pick('arena');
    const pool = next.champions.filter((c) => c.primaryRole === p.role);
    const champ = pool[hashText(`${next.season}-${p.pid}`) % pool.length];
    if (champ) p.champMastery[champ.id] = Math.min(100, Math.max(p.champMastery[champ.id] ?? 50, p.ratings.ovr) + 10);
    note = `The old arena: ${p.ign} stood on the stage for a while, then asked to practise ${champ?.name ?? 'something new'}.`;
  } else {
    const team = userTeam(next);
    team.hype = Math.min(1, team.hype + 0.03);
    team.cash += 60;
    note = 'The fan expo: sore hands, and the club shop sold out.';
  }
  trip.notes.push(note);
  say(next, `trip-${next.season}-${trip.notes.length}`, note);
  return next;
}
