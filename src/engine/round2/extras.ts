import { LeagueState, Player, ROLES, Role } from '../../types';
import { cloneState } from '../cloneState';
import { remember, userActive } from '../memories';
import { duoIn } from '../duos';
import { SHELF_SIZE, storeHeirloom } from '../heirlooms';
import { hashText, r2 } from './state';
import { VisitorClub } from './types';

/** Nicknames from the analysts, prophecies, the weather in the building, the last night and visitors. */

const roster = (state: LeagueState) => state.players.filter((p) => p.tid === state.userTid);
const userTeam = (state: LeagueState) => state.teams.find((t) => t.tid === state.userTid)!;
const say = (state: LeagueState, id: string, text: string, pids?: number[]) =>
  state.events.push({ id, season: state.season, day: state.day, type: 'league', text, pids });

// Nicknames: nobody types anything

const deciderWins = (state: LeagueState, p: Player) =>
  state.games.filter(
    (g) =>
      g.playoffs &&
      (g.gameNumber ?? 0) >= 5 &&
      [g.blue, g.red].some((box) => box.won && box.players.some((b) => b.pid === p.pid))
  ).length;

function earned(state: LeagueState, p: Player): { nick: string; why: string } | undefined {
  if (deciderWins(state, p) >= 2) return { nick: 'Game Five', why: 'keeps winning deciders' };
  const line = p.stats.filter((s) => s.season === state.season);
  const gp = line.reduce((n, s) => n + s.gp, 0);
  if (gp >= 15) {
    const per = (key: 'deaths' | 'firstBloods' | 'soloKills' | 'wardsPlaced') => line.reduce((n, s) => n + s[key], 0) / gp;
    if (per('deaths') < 1.6) return { nick: 'Untouchable', why: 'barely died all season' };
    if (per('firstBloods') >= 0.35) return { nick: 'First Blood', why: 'kept drawing it' };
    if (per('soloKills') >= 1) return { nick: 'No Help', why: 'kept winning alone' };
    if (p.role === 'SUP' && per('wardsPlaced') >= 40) return { nick: 'Lighthouse', why: 'lit up the whole map' };
  }
  if (p.awards.filter((a) => a.type === 'Champion').length >= 3) return { nick: 'The Ring', why: 'has three titles' };
  return undefined;
}

/** After the playoffs the analysts may coin a name. An unanswered one is left to the fans. */
export function offerNickname(state: LeagueState): void {
  if (!userActive(state)) return;
  if (state.r2?.nickOffer && state.r2.nickOffer.season < state.season) {
    const { pid, nick, season } = state.r2.nickOffer;
    if (hashText(`${pid}-${nick}-${season}`) % 2 === 0) adopt(state, pid, nick);
    delete r2(state).nickOffer;
  }
  const taken = new Set([...Object.values(state.r2?.nicknames ?? {}), ...state.players.flatMap((p) => p.epithet?.name ?? [])]);
  for (const p of roster(state).sort((a, b) => b.ratings.ovr - a.ratings.ovr)) {
    if (state.r2?.nicknames?.[p.pid]) continue;
    const found = earned(state, p);
    if (!found || taken.has(found.nick)) continue;
    r2(state).nickOffer = { pid: p.pid, ...found, season: state.season };
    return;
  }
}

function adopt(state: LeagueState, pid: number, nick: string): void {
  (r2(state).nicknames ??= {})[pid] = nick;
  const p = state.players.find((x) => x.pid === pid);
  if (!p) return;
  // The name the user’s fans settle on outranks any the league gave
  p.epithet = { name: nick, why: 'the fans’ name for them', season: state.season, tier: 9 };
  const text = `They call ${p.ign} “${nick}” now.`;
  say(state, `nick-${pid}`, text, [pid]);
  p.storyline.push({ id: `nick-${pid}`, season: state.season, day: state.day, type: 'feat', text, pids: [pid] });
}

export function answerNickname(state: LeagueState, embrace: boolean): LeagueState {
  const offer = state.r2?.nickOffer;
  if (!offer) return state;
  const next = cloneState(state);
  delete r2(next).nickOffer;
  if (!embrace) return next;
  adopt(next, offer.pid, offer.nick);
  const p = next.players.find((x) => x.pid === offer.pid);
  if (p) {
    remember(next, p, { id: `nick-${p.pid}`, good: true, weight: 1, text: `You called me ${offer.nick} before anyone (${next.season}).` });
  }
  return next;
}

// Prophecies: the oldest ghost speaks

interface Riddle {
  id: string;
  line: string;
  /** Who it can be about: a current player of the club, or one sent away. */
  about: 'mine' | 'gone';
  came: (state: LeagueState, pid: number) => boolean;
}

const games = (state: LeagueState) => state.games.filter((g) => g.season === state.season);
type Game = LeagueState['games'][number];
const boxOf = (g: Game, pid: number) => [g.blue, g.red].find((b) => b.players.some((p) => p.pid === pid));
const lineOf = (g: Game, pid: number) => [...g.blue.players, ...g.red.players].find((p) => p.pid === pid);
const someGame = (state: LeagueState, pid: number, test: (g: Game, won: boolean) => boolean) =>
  games(state).some((g) => {
    const box = boxOf(g, pid);
    return box !== undefined && test(g, box.won);
  });
const honoured = (state: LeagueState, pid: number, what: RegExp) =>
  Boolean(state.players.find((p) => p.pid === pid)?.awards.some((a) => a.season === state.season && what.test(a.type)));

/** A run of five wins by the club, ended by a side with the one named. */
function endsStreak(state: LeagueState, pid: number): boolean {
  let run = 0;
  for (const g of games(state)) {
    const mine = g.blue.tid === state.userTid ? g.blue : g.red.tid === state.userTid ? g.red : undefined;
    if (!mine) continue;
    if (!mine.won && run >= 5 && boxOf(g, pid)) return true;
    run = mine.won ? run + 1 : 0;
  }
  return false;
}

export const RIDDLES: Riddle[] = [
  { id: 'streak', line: 'The one you sent away will end a streak.', about: 'gone', came: endsStreak },
  { id: 'gone-crown', line: 'The one you let go will wear a crown.', about: 'gone', came: (s, p) => honoured(s, p, /Champion/) },
  { id: 'gone-mvp', line: 'A door you closed will open on the best night of theirs.', about: 'gone', came: (s, p) => someGame(s, p, (g) => g.mvpPid === p && g.playoffs) },
  { id: 'gone-beat', line: 'What left your house will knock you out of it.', about: 'gone', came: (s, p) => someGame(s, p, (g, won) => won && g.playoffs && (g.blue.tid === s.userTid || g.red.tid === s.userTid)) },
  { id: 'decider', line: 'The quiet one will own the longest night.', about: 'mine', came: (s, p) => someGame(s, p, (g) => g.playoffs && (g.gameNumber ?? 0) >= 5 && g.mvpPid === p) },
  { id: 'crown', line: 'One of yours will be crowned before the snow.', about: 'mine', came: (s, p) => honoured(s, p, /Champion|MVP|All-League/) },
  { id: 'mvp', line: 'One voice will be louder than the league.', about: 'mine', came: (s, p) => honoured(s, p, /Regular Season MVP/) },
  { id: 'clean', line: 'One of yours will walk through fire and not be touched.', about: 'mine', came: (s, p) => someGame(s, p, (g, won) => won && lineOf(g, p)?.deaths === 0 && (lineOf(g, p)?.kills ?? 0) >= 5) },
  { id: 'many', line: 'One of yours will take ten in a single night.', about: 'mine', came: (s, p) => someGame(s, p, (g) => (lineOf(g, p)?.kills ?? 0) >= 10) },
  { id: 'helper', line: 'The one who gives will give twenty.', about: 'mine', came: (s, p) => someGame(s, p, (g) => (lineOf(g, p)?.assists ?? 0) >= 20) },
  { id: 'long', line: 'When the clock forgets to stop, one will be the hero.', about: 'mine', came: (s, p) => someGame(s, p, (g) => g.durationMin >= 40 && g.mvpPid === p) },
  { id: 'fast', line: 'One will finish the job before anyone sits down.', about: 'mine', came: (s, p) => someGame(s, p, (g) => g.durationMin <= 26 && g.mvpPid === p) },
  { id: 'first', line: 'First blood will know one name by heart.', about: 'mine', came: (s, p) => games(s).filter((g) => lineOf(g, p)?.firstBlood).length >= 5 },
  { id: 'five', line: 'Five nights will belong to the same person.', about: 'mine', came: (s, p) => games(s).filter((g) => g.mvpPid === p).length >= 5 },
  { id: 'allstar', line: 'The crowd will choose one of yours.', about: 'mine', came: (s, p) => honoured(s, p, /All-Star/) },
];

export const oldestGhost = (state: LeagueState) => userTeam(state).retiredNumbers?.[0];

const isSentAway = (state: LeagueState, p: Player) =>
  p.tid >= 0 && p.tid !== state.userTid && p.stats.some((s) => s.tid === state.userTid);

export function riddleFor(state: LeagueState): Riddle {
  const sent = state.players.some((p) => isSentAway(state, p));
  const open = RIDDLES.filter((x) => x.about === 'mine' || sent);
  return open[hashText(`${state.season}-${state.userTid}`) % open.length];
}

export const riddleLine = (id: string) => RIDDLES.find((x) => x.id === id)?.line ?? '';

export function prophecyOpen(state: LeagueState): boolean {
  return Boolean(
    userActive(state) &&
      oldestGhost(state) &&
      (state.phase === 'PRESEASON' || (state.phase === 'REGULAR_SEASON' && state.day <= 1)) &&
      state.r2?.prophecy?.season !== state.season
  );
}

export function prophecyCandidates(state: LeagueState): Player[] {
  const gone = riddleFor(state).about === 'gone';
  return (gone ? state.players.filter((p) => isSentAway(state, p)) : roster(state))
    .sort((a, b) => b.ratings.ovr - a.ratings.ovr)
    .slice(0, 8);
}

export function nameProphecy(state: LeagueState, pid?: number): LeagueState {
  if (!prophecyOpen(state)) return state;
  const next = cloneState(state);
  r2(next).prophecy = { season: next.season, kind: riddleFor(next).id, pid };
  return next;
}

export function judgeProphecy(state: LeagueState): void {
  const prophecy = state.r2?.prophecy;
  if (!prophecy || prophecy.season !== state.season || prophecy.pid === undefined || prophecy.result) return;
  const riddle = RIDDLES.find((x) => x.id === prophecy.kind);
  const name = state.players.find((p) => p.pid === prophecy.pid)?.ign ?? 'They';
  if (!riddle?.came(state, prophecy.pid)) {
    prophecy.result = `“${riddle?.line}” It did not come to pass as you read it.`;
    return;
  }
  prophecy.result = `“${riddle.line}” It was ${name}. Something from a season that never happened is on your shelf.`;
  const shelf = (state.heirlooms ??= []);
  shelf.push({ id: `prophecy-${state.season}`, name: `A ticket to the ${state.season + 100} final`, trait: 'clutch', season: state.season, carriers: [] });
  if (shelf.length > SHELF_SIZE) {
    const oldest = shelf.findIndex((h) => h.holder === undefined);
    storeHeirloom(state, shelf.splice(oldest, 1)[0]);
  }
  say(state, `prophecy-${state.season}`, prophecy.result);
}

// Weather in the building

export interface Weather {
  sky: 'Clear' | 'Fair' | 'Cloudy' | 'Rain' | 'Storm';
  line: string;
}

/** A description of the roster's mood and memories. It changes nothing. */
export function weather(state: LeagueState): Weather | undefined {
  const five = roster(state).filter((p) => p.rosterSlot < 5);
  if (!userActive(state) || five.length === 0) return undefined;
  const mood = five.reduce((n, p) => n + (p.happiness ?? 65), 0) / five.length;
  const bitter = five.find(
    (p) => p.age >= 26 && (p.memories ?? []).some((m) => m.tid === state.userTid && !m.good && m.weight >= 3)
  );
  const score = mood + (duoIn(five) ? 4 : 0) - (bitter ? 14 : 0);
  if (score >= 78) return { sky: 'Clear', line: 'Clear skies. People are early to practice.' };
  if (score >= 66) return { sky: 'Fair', line: 'Fair. Nothing to report.' };
  if (score >= 54) return { sky: 'Cloudy', line: bitter ? `Cloudy. ${bitter.ign} is quiet.` : 'Cloudy. Short answers at breakfast.' };
  if (score >= 40) return { sky: 'Rain', line: bitter ? `Rain. It follows ${bitter.ign} around.` : 'Rain. Nobody is enjoying this.' };
  return { sky: 'Storm', line: 'Storm. Doors are closing loudly.' };
}

// The last night

const LONG_STAY = 10;

/** Ten seasons at the club earns one more evening. Call as the player retires. */
export function lastNight(state: LeagueState, p: Player): void {
  if (!userActive(state)) return;
  const seasons = new Set(p.stats.filter((s) => s.tid === state.userTid).map((s) => s.season)).size;
  if (seasons < LONG_STAY) return;
  const lines = (p.memories ?? []).map((m) => m.text);
  (r2(state).lastNights ??= []).push({ pid: p.pid, ign: p.ign, season: state.season, lines });
}

export function endNight(state: LeagueState, pid: number): LeagueState {
  const next = cloneState(state);
  r2(next).lastNights = next.r2!.lastNights?.filter((n) => n.pid !== pid);
  return next;
}

// A friend's club

export function exportClub(state: LeagueState): string {
  const team = userTeam(state);
  const five = roster(state).filter((p) => p.rosterSlot < 5);
  const club: VisitorClub = {
    name: team.name,
    abbrev: team.abbrev,
    color: team.color,
    secondaryColor: team.secondaryColor,
    players: five.map((p) => ({ ign: p.ign, role: p.role, age: p.age, ovr: p.ratings.ovr, number: p.number })),
    plays: [...new Set(five.flatMap((p) => (p.duo ? [p.duo.play] : [])))],
  };
  return JSON.stringify({ lolsimClub: 1, ...club });
}

export function parseClub(text: string): VisitorClub | undefined {
  try {
    const raw = JSON.parse(text);
    if (raw.lolsimClub !== 1 || !Array.isArray(raw.players)) return undefined;
    const players = ROLES.map((role) => raw.players.find((p: { role: Role }) => p.role === role));
    if (players.some((p) => !p || typeof p.ign !== 'string' || !Number.isFinite(p.ovr))) return undefined;
    const str = (v: unknown, fallback: string) => (typeof v === 'string' && v ? v.slice(0, 40) : fallback);
    const colour = (v: unknown, fallback: string) => (typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v) ? v : fallback);
    return {
      name: str(raw.name, 'Visitors'),
      abbrev: str(raw.abbrev, 'VIS').slice(0, 4),
      color: colour(raw.color, '#7c3aed'),
      secondaryColor: colour(raw.secondaryColor, '#111827'),
      players: players.map((p) => ({
        ign: p.ign.slice(0, 20),
        role: p.role,
        age: Math.max(16, Math.min(40, Math.round(p.age) || 22)),
        ovr: Math.max(25, Math.min(99, Math.round(p.ovr))),
        number: Number.isInteger(p.number) ? p.number : undefined,
      })),
      plays: Array.isArray(raw.plays) ? raw.plays.filter((x: unknown) => typeof x === 'string').slice(0, 5) : [],
    };
  } catch {
    return undefined;
  }
}

export function setVisitor(state: LeagueState, club?: VisitorClub): LeagueState {
  const next = cloneState(state);
  r2(next).visitor = club;
  return next;
}
