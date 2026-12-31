import { GameRecord, LeagueState, Player, RatingKey, ROLES, Team } from '../types';
import { ACADEMY_TID, CALL_UP_AGE, getAcademy } from './academy';
import { CLASH_DAY } from './clash';
import { cloneState } from './cloneState';
import { exhibition } from './events/exhibition';
import { cheerUp, remember } from './memories';
import { ORIGIN_AREAS } from './origin';
import { calcOvr } from './ratings';

/**
 * What ties the academy to the first team: a big sibling, scrims against the starters, a named heir and
 * a one-match debut. All of it is the user's alone.
 */

export const SCRIM_EVERY = 5;
const HALF_DAY = 15;
export const VETERAN_AGE = 27;
export const HEIR_AGE = 20;
/** A challenger this close in OVR puts the starter on notice. */
const PRESSURE_GAP = 5;
const SCRIMS_KEPT = 8;
const SKILL_CHANCE = 0.3;

const active = (state: LeagueState) => !state.settings.spectatorMode;
const userTeam = (state: LeagueState): Team | undefined =>
  active(state) ? state.teams.find((t) => t.tid === state.userTid) : undefined;
const mine = (state: LeagueState) => state.players.filter((p) => p.tid === state.userTid);
export const fiveOf = (state: LeagueState) =>
  mine(state).filter((p) => p.rosterSlot < 5).sort((a, b) => a.rosterSlot - b.rosterSlot);
/** Academy players at home, not out on loan. */
export const kidsAtHome = (state: LeagueState) => getAcademy(state, state.userTid).filter((p) => !p.loan);

export function veterans(state: LeagueState): Player[] {
  return mine(state).filter((p) => p.age >= VETERAN_AGE);
}

export function heirCandidates(state: LeagueState): Player[] {
  return [...kidsAtHome(state), ...mine(state).filter((p) => p.age <= HEIR_AGE)];
}

function note(state: LeagueState, p: Player, id: string, type: 'mentor' | 'debut', text: string): void {
  if (p.storyline.some((e) => e.id === id)) return;
  const event = { id, season: state.season, day: state.day, type, text, pids: [p.pid], tids: [state.userTid] };
  p.storyline.push(event);
  state.events.push(event);
}

/** A change to the user's team, or the same state when it can't be made. */
function change(state: LeagueState, make: (next: LeagueState, team: Team) => boolean): LeagueState {
  const next = cloneState(state);
  const team = userTeam(next);
  return team && make(next, team) ? next : state;
}

export function setSibling(state: LeagueState, kidPid: number, starterPid: number | undefined): LeagueState {
  return change(state, (next, team) => {
    const kid = kidsAtHome(next).find((p) => p.pid === kidPid);
    if (!kid) return false;
    const rest = (team.siblings ?? []).filter((s) => s.kidPid !== kidPid && s.starterPid !== starterPid);
    if (starterPid === undefined) team.siblings = rest;
    else {
      if (!fiveOf(next).some((p) => p.pid === starterPid)) return false;
      team.siblings = [...rest, { starterPid, kidPid }];
    }
    return true;
  });
}

export function nameHeir(state: LeagueState, veteranPid: number, heirPid: number | undefined): LeagueState {
  return change(state, (next, team) => {
    if (!veterans(next).some((p) => p.pid === veteranPid)) return false;
    const rest = (team.heirs ?? []).filter((h) => h.veteranPid !== veteranPid && h.heirPid !== heirPid);
    if (heirPid === undefined) team.heirs = rest;
    else {
      if (heirPid === veteranPid || !heirCandidates(next).some((p) => p.pid === heirPid)) return false;
      team.heirs = [...rest, { veteranPid, heirPid }];
    }
    return true;
  });
}

/** Why an academy player can't be given a one-match debut. */
export function debutProblem(state: LeagueState, kid: Player): string | undefined {
  if (kid.tid !== ACADEMY_TID || kid.academyTid !== state.userTid || kid.loan) return 'Not in your academy.';
  if (kid.age < CALL_UP_AGE) return `Has to be ${CALL_UP_AGE} to play a league match.`;
  if (kid.storyline.some((e) => e.id === `debut-once-${kid.pid}`)) return 'Has already had a one-match debut.';
  if (state.phase !== 'REGULAR_SEASON' && state.phase !== 'PRESEASON') return 'Only in the regular season.';
  return undefined;
}

/** Choose who debuts in the next match, or nobody. */
export function setDebut(state: LeagueState, pid: number | undefined): LeagueState {
  return change(state, (next, team) => {
    if (pid === undefined) {
      delete team.debut;
      return true;
    }
    const kid = next.players.find((p) => p.pid === pid);
    if (!kid || debutProblem(next, kid)) return false;
    team.debut = pid;
    return true;
  });
}

/** The five for the next match, with the debut in the place of the starter in their role. */
export function debutLineup(state: LeagueState, tid: number, lineup: Player[]): Player[] {
  const pid = state.teams.find((t) => t.tid === tid)?.debut;
  if (pid === undefined || tid !== state.userTid || !active(state)) return lineup;
  const kid = state.players.find((p) => p.pid === pid);
  if (!kid || debutProblem(state, kid)) return lineup;
  const slot = ROLES.indexOf(kid.role);
  return lineup.map((p, i) => (i === slot ? kid : p));
}

function settleDebut(state: LeagueState, team: Team, game: GameRecord): void {
  const pid = team.debut;
  if (pid === undefined) return;
  const box = game.blue.tid === team.tid ? game.blue : game.red;
  const line = box.players.find((p) => p.pid === pid);
  const kid = state.players.find((p) => p.pid === pid);
  delete team.debut;
  if (!line || !kid) return;
  const won = game.winnerTid === team.tid;
  note(state, kid, `debut-once-${pid}`, 'debut', `${kid.ign}, ${kid.age}, made a one-match debut: ${line.kills}/${line.deaths}/${line.assists} in a ${won ? 'win' : 'loss'}.`);
  cheerUp(kid, won ? 12 : 4);
  if (won) {
    remember(state, kid, { id: `debut-${pid}`, good: true, weight: 3, text: `You gave me a debut at ${kid.age}, and we won (${state.season}).` });
    team.hype = Math.min(1, Math.round((team.hype + 0.03) * 100) / 100);
  }
}

/** The academy, filled out from the bench, plays the starters behind closed doors. */
export function houseScrim(state: LeagueState): void {
  const team = userTeam(state);
  const five = fiveOf(state);
  const kids = kidsAtHome(state);
  if (!team || five.length < 5 || kids.length === 0) return;
  const bench = mine(state).filter((p) => p.rosterSlot >= 5);
  const best = (list: Player[], role: Player['role']) => list.filter((p) => p.role === role).sort((a, b) => b.ratings.ovr - a.ratings.ovr)[0];
  const challengers = ROLES.map((role, i): Player => {
    const found = best(kids, role) ?? best(bench, role);
    if (found) return found;
    // Nobody for the role: a stand-in a step behind the starter
    const ratings = { ...five[i].ratings };
    for (const key of Object.keys(ratings) as (keyof typeof ratings)[]) {
      if (key !== 'season') ratings[key] = Math.round(ratings[key] * 0.75);
    }
    return { ...five[i], pid: -100 - i, ign: 'Stand-in', ratings };
  });
  const seed = ((state.season * 31 + state.day) % 97) / 97;
  const game = exhibition(state, seed, { team, players: five }, { team: { ...team, name: 'Academy', abbrev: 'ACA' }, players: challengers });
  const average = (list: Player[]) => list.reduce((a, p) => a + p.ratings.ovr, 0) / list.length;
  const chasers = kids
    .map((kid) => ({ kid, starter: five[ROLES.indexOf(kid.role)] }))
    .sort((a, b) => a.starter.ratings.ovr - a.kid.ratings.ovr - (b.starter.ratings.ovr - b.kid.ratings.ovr));
  const closest = chasers[0];
  const won = game.red.won;
  team.scrims = [
    ...(team.scrims ?? []),
    {
      season: state.season,
      day: state.day,
      gap: Math.round(average(five) - average(challengers)),
      won,
      score: `${game.blue.kills}-${game.red.kills}`,
      closestPid: closest.kid.pid,
    },
  ].slice(-SCRIMS_KEPT);
  if (closest.starter.ratings.ovr - closest.kid.ratings.ovr <= PRESSURE_GAP) {
    cheerUp(closest.starter, -2);
    cheerUp(closest.kid, 3);
  }
  if (won) {
    for (const p of five) cheerUp(p, -3);
    for (const p of kids) cheerUp(p, 5);
  }
}

const areaOf = (p: Player) =>
  Object.values(ORIGIN_AREAS)
    .map((a) => ({ ...a, score: a.keys.reduce((n, k) => n + p.ratings[k], 0) / a.keys.length }))
    .sort((a, b) => b.score - a.score)[0];

/** Each kid with a big sibling leans toward what that starter does best. Twice a season. */
export function growSiblings(state: LeagueState): void {
  const team = userTeam(state);
  if (!team) return;
  for (const pair of team.siblings ?? []) {
    const starter = fiveOf(state).find((p) => p.pid === pair.starterPid);
    const kid = kidsAtHome(state).find((p) => p.pid === pair.kidPid);
    if (!starter || !kid) continue;
    const area = areaOf(starter);
    for (const key of area.keys.slice(0, 2) as RatingKey[]) kid.ratings[key] = Math.min(99, kid.ratings[key] + 1);
    kid.ratings.ovr = Math.max(kid.ratings.ovr, Math.min(kid.ratings.pot, Math.round(calcOvr(kid.ratings, kid.role))));
    const [champ, mastery] = Object.entries(starter.champMastery).sort((a, b) => b[1] - a[1])[0] ?? [];
    if (champ) kid.champMastery[champ] = Math.max(kid.champMastery[champ] ?? 0, mastery - 15);
    const skill = starter.skills.find((s) => !kid.skills.includes(s));
    const roll = ((kid.pid * 37 + starter.pid * 101 + state.season * 13 + state.day) % 100) / 100;
    if (skill && roll < SKILL_CHANCE) kid.skills = [...kid.skills, skill];
    note(state, kid, `sibling-${state.season}-${kid.pid}-${starter.pid}`, 'mentor', `${starter.ign} took ${kid.ign} under their wing, working on ${area.label.toLowerCase()}.`);
    remember(state, kid, { id: `sib-${kid.pid}-${starter.pid}`, good: true, weight: 2, about: starter.pid, text: `${starter.ign} showed me how it’s done (${state.season}).` });
    remember(state, starter, { id: `sib-${starter.pid}-${kid.pid}`, good: true, weight: 1, about: kid.pid, text: `I took ${kid.ign} under my wing (${state.season}).` });
  }
}

/** When a veteran is gone, their heir takes the number and the story. */
export function settleHeirs(state: LeagueState): void {
  const team = userTeam(state);
  if (!team?.heirs?.length) return;
  team.heirs = team.heirs.filter((pair) => {
    const veteran = state.players.find((p) => p.pid === pair.veteranPid);
    if (veteran && veteran.tid === team.tid) return true;
    const heir = heirCandidates(state).find((p) => p.pid === pair.heirPid);
    if (!veteran || !heir) return false;
    const retired = team.retiredNumbers?.some((r) => r.number === veteran.number);
    const taken = mine(state).some((p) => p.pid !== heir.pid && p.number === veteran.number);
    if (veteran.number !== undefined && !retired && !taken) heir.number = veteran.number;
    const worn = heir.number !== undefined && heir.number === veteran.number ? ` and wears number ${heir.number}` : '';
    note(state, heir, `heir-${veteran.pid}-${heir.pid}`, 'mentor', `${heir.ign} takes the torch from ${veteran.ign}${worn}.`);
    cheerUp(heir, 10);
    remember(state, heir, { id: `torch-${veteran.pid}`, good: true, weight: 3, about: veteran.pid, text: `You trusted me to follow ${veteran.ign} (${state.season}).` });
    return false;
  });
}

export type KidSession = 'review' | 'grind' | 'talk';

export const KID_SESSIONS: { id: KidSession; label: string; effect: string; keys: RatingKey[]; mood: number }[] = [
  { id: 'review', label: 'Review games', effect: '+1 awareness and team play', keys: ['awareness', 'teamPlayer'], mood: 0 },
  { id: 'grind', label: 'Grind drills', effect: '+1 skill shots and farming, lower mood', keys: ['skillShots', 'lastHitting'], mood: -4 },
  { id: 'talk', label: 'Sit and talk', effect: 'Better mood, and they remember it', keys: [], mood: 10 },
];

/** Once per half of a season, and once in the offseason. */
export const sessionWindow = (state: LeagueState): string => {
  const half = state.phase === 'REGULAR_SEASON' ? (state.day < HALF_DAY ? '1' : '2') : state.phase;
  return `${state.season}-${half}`;
};

export const sessionDone = (state: LeagueState, kid: Player) => kid.academyCheckIn === sessionWindow(state);

export function spendTime(state: LeagueState, pid: number, session: KidSession): LeagueState {
  return change(state, (next) => {
    const kid = kidsAtHome(next).find((p) => p.pid === pid);
    const plan = KID_SESSIONS.find((s) => s.id === session);
    if (!kid || !plan || sessionDone(next, kid)) return false;
    kid.academyCheckIn = sessionWindow(next);
    for (const key of plan.keys) kid.ratings[key] = Math.min(99, kid.ratings[key] + 1);
    kid.ratings.ovr = Math.max(kid.ratings.ovr, Math.min(kid.ratings.pot, Math.round(calcOvr(kid.ratings, kid.role))));
    if (plan.mood) cheerUp(kid, plan.mood);
    if (session === 'talk') {
      remember(next, kid, { id: `talk-${kid.pid}-${next.season}`, good: true, weight: 1, text: `You made time for me (${next.season}).` });
    }
    return true;
  });
}

/** Call after every match day. */
export function academyAfterDay(state: LeagueState, day: number): void {
  const team = userTeam(state);
  if (!team) return;
  const game = state.games.find(
    (g) => g.season === state.season && g.day === day && !g.playoffs && (g.blue.tid === team.tid || g.red.tid === team.tid)
  );
  if (game) settleDebut(state, team, game);
  settleHeirs(state);
  if (day % SCRIM_EVERY === 0) houseScrim(state);
  if (day === CLASH_DAY || day === state.schedule[state.schedule.length - 1].day) growSiblings(state);
}
