import { LeagueState, Player, PlayoffSeries, ROLES, WorldsTournament } from '../../types';
import { choiceEdge } from '../decisions';
import { reverseSwept } from '../heirlooms';
import { userActive } from '../memories';
import { calcSkills } from '../ratings';
import { setOvr } from '../storyline';
import { judgeProphecy, lastNight, offerNickname } from './extras';
import { payCases } from './museum';
import { addFamousPlay, keepLegacyPlay } from './playbook';
import { r2 } from './state';
import {
  ageOwner,
  childRemembers,
  classNews,
  kidGrowsUp,
  kidSees,
  learnFromLoss,
  lessonEdge,
  openRivalGm,
  openSchools,
  scarHeirlooms,
  settleBet,
  speak,
  tagClasses,
} from './upgrades';

/** The places where round 2 listens in on the league. */

export function onSeriesDone(state: LeagueState, series: PlayoffSeries): void {
  const winner = series.winnerTid!;
  const loser = winner === series.highSeedTid ? series.lowSeedTid : series.highSeedTid;
  learnFromLoss(state, winner, loser);
  if (winner === state.userTid && series.gids.length === series.bestOf && series.round < 2) {
    const team = state.teams.find((t) => t.tid === loser)!;
    kidSees(state, `you beat ${team.name} in the last game there was.`);
  }
}

export function onConclude(state: LeagueState, championTid: number, runnerUpTid: number, places: number[]): void {
  if (userActive(state)) {
    if (reverseSwept(state)) addFamousPlay(state, state.userTid, `The ${state.season} comeback`);
    if (championTid === state.userTid) {
      addFamousPlay(state, state.userTid, `The ${state.season} final`);
      kidSees(state, 'you lifted the trophy.', true);
    } else if (runnerUpTid === state.userTid) kidSees(state, 'you lost a final, and stayed for the handshakes.', true);
  }
  scarHeirlooms(state, championTid, runnerUpTid);
  settleBet(state, championTid, runnerUpTid, places);
  judgeProphecy(state);
  classNews(state, championTid);
  offerNickname(state);
  payCases(state);
}

/** A friend's club takes the place of the last visiting team. */
export function onWorlds(state: LeagueState, worlds: WorldsTournament, make: (ign: string, role: (typeof ROLES)[number], age: number) => Player): void {
  const club = state.r2?.visitor;
  if (!club) return;
  const seat = [...worlds.participants].reverse().find((p) => p.tid === undefined);
  if (!seat) return;
  seat.name = `${club.name} (visiting)`;
  seat.abbrev = club.abbrev;
  seat.color = club.color;
  seat.secondaryColor = club.secondaryColor;
  seat.city = undefined;
  seat.mascot = undefined;
  seat.icon = undefined;
  seat.blurb = undefined;
  seat.seedLabel = 'Guest';
  seat.starters = club.players.map((v, i) => {
    const p = make(v.ign, ROLES[i], v.age);
    setOvr(p.ratings, p.role, v.ovr);
    p.ratings.pot = Math.max(p.ratings.pot, p.ratings.ovr);
    p.skills = calcSkills(p.ratings);
    p.pid = -1000 - i;
    p.number = v.number;
    return p;
  });
}

export function onRetire(state: LeagueState, p: Player, prevTid: number): void {
  keepLegacyPlay(state, p, prevTid);
  speak(state, p);
  lastNight(state, p);
}

export function onRookies(state: LeagueState, rookiePids: number[]): void {
  childRemembers(state, rookiePids);
  kidGrowsUp(state);
  tagClasses(state);
}

/** Call once the new season has begun, before the owner's meeting. */
export function onNewSeason(state: LeagueState): void {
  tagClasses(state);
  openRivalGm(state);
  openSchools(state);
  ageOwner(state);
  payCases(state);
  delete r2(state).playbook;
}

/** What clubs' own choices, and the user's lessons from losing, add to each side's edge in a match. */
export function extraEdge(state: LeagueState, blueTid: number, redTid: number): [number, number] {
  const side = (tid: number, other: number) => {
    const { now, hold, aim } = choiceEdge(state, tid);
    return now + hold + aim + (tid === state.userTid && userActive(state) ? lessonEdge(state, other) : 0);
  };
  return [side(blueTid, redTid), side(redTid, blueTid)];
}
