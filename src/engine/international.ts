import {
  GameRecord,
  InternationalTeam,
  LeagueState,
  Player,
  Region,
  ROLES,
  Team,
  TeamIconId,
  WorldsSeries,
  WorldsTournament,
} from '../types';
import { cloneState } from './cloneState';
import { styleOf, teamEdge, visitorEdge } from './meta';
import { extraEdge } from './round2/hooks';
import { calledPlay, playEffects, spendPlay } from './round2/playbook';
import { whyLines } from './why';
import { simulateGame } from './gameSim';
import { ensureTeamStarters, eventTools, generatePlayer } from './league';
import { worldsEdge } from './seasonEvents';
import { calcOvr, calcSkills, calcTeamOvr, getTeamStarters, limitRating, RATING_KEYS } from './ratings';
import { addWorldsBlurbs } from './worldsBlurbs';
import { payWorlds } from './worldsFinish';

export const INTERNATIONAL_PRESETS: {
  id: string;
  city: string;
  mascot: string;
  name: string;
  abbrev: string;
  region: Region;
  color: string;
  secondaryColor: string;
  icon: TeamIconId;
  seedLabel: string;
  targetOvr: number;
}[] = [
  {
    id: 'intl-lck-1',
    city: 'Gwangju',
    mascot: 'Zenith',
    name: 'Gwangju Zenith',
    abbrev: 'GWJ',
    region: 'KR',
    color: '#dc2626',
    secondaryColor: '#facc15',
    icon: 'zenith',
    seedLabel: 'LCK #1',
    targetOvr: 63,
  },
  {
    id: 'intl-lck-2',
    city: 'Busan',
    mascot: 'Vipers',
    name: 'Busan Vipers',
    abbrev: 'BSN',
    region: 'KR',
    color: '#ea580c',
    secondaryColor: '#fef08a',
    icon: 'viper',
    seedLabel: 'LCK #2',
    targetOvr: 59,
  },
  {
    id: 'intl-lpl-1',
    city: 'Shanghai',
    mascot: 'Redstars',
    name: 'Shanghai Redstars',
    abbrev: 'SHA',
    region: 'CN',
    color: '#991b1b',
    secondaryColor: '#fde047',
    icon: 'redstar',
    seedLabel: 'LPL #1',
    targetOvr: 62,
  },
  {
    id: 'intl-lec-1',
    city: 'Berlin',
    mascot: 'Knights',
    name: 'Berlin Knights',
    abbrev: 'BER',
    region: 'EU',
    color: '#1d4ed8',
    secondaryColor: '#e2e8f0',
    icon: 'knight',
    seedLabel: 'LEC #1',
    targetOvr: 58,
  },
  {
    id: 'intl-pcs-1',
    city: 'Taipei',
    mascot: 'Lotus',
    name: 'Taipei Lotus',
    abbrev: 'TPE',
    region: 'TW',
    color: '#0e7490',
    secondaryColor: '#f9a8d4',
    icon: 'lotus',
    seedLabel: 'PCS #1',
    targetOvr: 55,
  },
];

/**
 * Ensure persistent International Rival orgs exist in the league (evolveInternationalRivals ages them).
 */
export function ensureInternationalRivals(state: LeagueState): InternationalTeam[] {
  if (state.internationalRivals && state.internationalRivals.length === 5) {
    return state.internationalRivals;
  }

  const usedIgns = new Set(state.players.map((p) => p.ign.toLowerCase()));
  let synthPid = 800_000;

  const rivals: InternationalTeam[] = INTERNATIONAL_PRESETS.map((preset) => {
    const starters = ROLES.map((role, slot) => {
      const starBump = slot === 2 || slot === 3 ? 6 : 0; // iconic Mid/ADC carries!
      return generatePlayer({
        pid: synthPid++,
        season: state.season,
        role,
        region: preset.region,
        age: 19 + ((synthPid + slot) % 7),
        targetOvr: preset.targetOvr + starBump + (slot === 4 ? -2 : 0),
        tid: -1,
        rosterSlot: slot,
        champions: state.champions,
        settings: state.settings,
        usedIgns,
      });
    });

    return {
      id: preset.id,
      city: preset.city,
      mascot: preset.mascot,
      name: preset.name,
      abbrev: preset.abbrev,
      region: preset.region,
      color: preset.color,
      secondaryColor: preset.secondaryColor,
      icon: preset.icon,
      seedLabel: preset.seedLabel,
      starters,
      worldsTitles: 0,
    };
  });

  state.internationalRivals = rivals;
  return rivals;
}

/** Move every rating by the same amount, keeping the player's shape. */
function shiftRatings(p: Player, delta: number): void {
  for (const key of RATING_KEYS) {
    p.ratings[key] = limitRating(p.ratings[key] + delta + (Math.random() - 0.5) * 4, false);
  }
  p.ratings.ovr = calcOvr(p.ratings, p.role);
  p.ratings.pot = Math.max(p.ratings.ovr, p.ratings.pot);
  p.skills = [...new Set([...calcSkills(p.ratings, p.role), ...(p.learnedSkills ?? [])])];
  p.peakOvr = Math.max(p.peakOvr, p.ratings.ovr);
}

/**
 * Offseason for the international teams: everyone ages a year, older players retire, a few leave,
 * and prospects replace them. Each team then trains toward a strength set by the league's three
 * best teams, so Worlds stays hard as the league gets better or worse. Call before `season` advances.
 */
export function evolveInternationalRivals(state: LeagueState): void {
  const rivals = ensureInternationalRivals(state);
  const nextSeason = state.season + 1;
  const topThree = state.teams
    .map((t) => calcTeamOvr(state.players, t.tid))
    .sort((a, b) => b - a)
    .slice(0, 3);
  const leagueTop = topThree.reduce((s, v) => s + v, 0) / Math.max(1, topThree.length);
  const usedIgns = new Set([
    ...state.players.map((p) => p.ign.toLowerCase()),
    ...rivals.flatMap((r) => r.starters.map((p) => p.ign.toLowerCase())),
  ]);
  let nextPid = Math.max(799_999, ...rivals.flatMap((r) => r.starters.map((p) => p.pid))) + 1;

  for (const rival of rivals) {
    const preset = INTERNATIONAL_PRESETS.find((p) => p.id === rival.id);
    // Presets run from 55 to 63. The strongest sit just above the league's best, the weakest below.
    const targetOvr = Math.max(50, Math.min(92, leagueTop + ((preset?.targetOvr ?? 59) - 60)));

    rival.starters = rival.starters.map((p, slot) => {
      const age = p.age + 1;
      const leaves = age >= 30 || Math.random() < (age >= 27 ? 0.35 : 0.08);
      if (leaves) {
        return generatePlayer({
          pid: nextPid++,
          season: nextSeason,
          role: ROLES[slot],
          region: rival.region,
          age: 18 + Math.floor(Math.random() * 4),
          targetOvr: Math.round(targetOvr - 2 + Math.random() * 5),
          tid: -1,
          rosterSlot: slot,
          champions: state.champions,
          settings: state.settings,
          usedIgns,
        });
      }
      p.age = age;
      p.ratings = { ...p.ratings, season: nextSeason };
      return p;
    });

    const current = rival.starters.reduce((s, p) => s + p.ratings.ovr, 0) / rival.starters.length;
    const delta = targetOvr - current;
    for (const p of rival.starters) {
      shiftRatings(p, delta + (Math.random() - 0.5) * 5);
      const last = p.ratingsHistory[p.ratingsHistory.length - 1];
      if (last?.season === nextSeason) p.ratingsHistory.pop();
      p.ratingsHistory.push({ ...p.ratings });
    }
  }
}

type BracketSlot = [key: string, slot: 'blue' | 'red'];

/**
 * Eight teams, double elimination, 14 series: a first loss drops a team to the lower bracket and a
 * second knocks it out. The grand final is a single series. Upper-bracket semifinal losers cross
 * over, so they don't meet the team they just beat in round 1.
 */
const WORLDS_BRACKET: {
  key: string;
  round: number;
  name: string;
  win?: BracketSlot;
  lose?: BracketSlot;
}[] = [
  { key: 'u1', round: 0, name: 'Upper Round 1', win: ['us1', 'blue'], lose: ['l1', 'blue'] },
  { key: 'u2', round: 0, name: 'Upper Round 1', win: ['us1', 'red'], lose: ['l1', 'red'] },
  { key: 'u3', round: 0, name: 'Upper Round 1', win: ['us2', 'blue'], lose: ['l2', 'blue'] },
  { key: 'u4', round: 0, name: 'Upper Round 1', win: ['us2', 'red'], lose: ['l2', 'red'] },
  { key: 'us1', round: 1, name: 'Upper Semifinals', win: ['uf', 'blue'], lose: ['m2', 'blue'] },
  { key: 'us2', round: 1, name: 'Upper Semifinals', win: ['uf', 'red'], lose: ['m1', 'blue'] },
  { key: 'l1', round: 2, name: 'Lower Round 1', win: ['m1', 'red'] },
  { key: 'l2', round: 2, name: 'Lower Round 1', win: ['m2', 'red'] },
  { key: 'm1', round: 3, name: 'Lower Round 2', win: ['ls', 'blue'] },
  { key: 'm2', round: 3, name: 'Lower Round 2', win: ['ls', 'red'] },
  { key: 'uf', round: 4, name: 'Upper Final', win: ['gf', 'blue'], lose: ['lf', 'blue'] },
  { key: 'ls', round: 5, name: 'Lower Semifinal', win: ['lf', 'red'] },
  { key: 'lf', round: 6, name: 'Lower Final', win: ['gf', 'red'] },
  { key: 'gf', round: 7, name: 'Grand Final' },
];

/** The series that decides Worlds, in both the current format and older single-elimination saves. */
export function getWorldsFinal(worlds: WorldsTournament): WorldsSeries | undefined {
  return worlds.series.find((s) => !s.nextSeriesId);
}

/** Past Worlds that keep every match. Older ones keep only the final's, so saves stay small. */
const FULL_WORLDS_KEPT = 3;

function trimOldWorlds(history: WorldsTournament[]): WorldsTournament[] {
  return history.map((w, i) => {
    const isOld = i < history.length - FULL_WORLDS_KEPT;
    // Single-elimination saves stay as they are
    if (!isOld || !w.series.some((s) => s.loserSeriesId)) return w;
    const finalGids = new Set(getWorldsFinal(w)?.gids);
    return { ...w, games: w.games.filter((g) => finalGids.has(g.gid)) };
  });
}

/**
 * Build the 8-Team International Worlds Bracket at the end of regional Playoffs:
 * Top 3 from your regional league (Champion, Runner-Up, top SF loser) + 5 International Champions!
 */
export function buildWorldsTournament(
  state: LeagueState,
  championTid: number,
  runnerUpTid: number,
  thirdSeedTid: number
): WorldsTournament {
  const rivals = ensureInternationalRivals(state).map((r) => structuredClone(r));
  const makeRegional = (tid: number, seedLabel: string): InternationalTeam => {
    const t = state.teams.find((x) => x.tid === tid)!;
    const starters = getTeamStarters(state.players, tid).map((p) => structuredClone(p));
    const prevTitles = (state.worldsHistory ?? []).filter((w) => w.championId === `reg-${tid}`).length;
    return {
      id: `reg-${tid}`,
      tid,
      city: t.city,
      mascot: t.mascot,
      name: t.name,
      abbrev: t.abbrev,
      region: t.region,
      color: t.color,
      secondaryColor: t.secondaryColor,
      icon: t.icon,
      seedLabel,
      starters,
      rosterPids: state.players.filter((p) => p.tid === tid).map((p) => p.pid),
      worldsTitles: prevTitles,
    };
  };

  const reg1 = makeRegional(championTid, 'PRL #1');
  const reg2 = makeRegional(runnerUpTid, 'PRL #2');
  const reg3 = makeRegional(thirdSeedTid, 'PRL #3');

  // 8 participants: PRL #1, PRL #2, PRL #3 + LCK #1, LCK #2, LPL #1, LEC #1, PCS #1
  const lck1 = rivals[0];
  const lck2 = rivals[1];
  const lpl1 = rivals[2];
  const lec1 = rivals[3];
  const pcs1 = rivals[4];

  const participants = [reg1, lck1, lpl1, reg2, lec1, lck2, reg3, pcs1];
  addWorldsBlurbs(state, participants);

  // First-round pairings keep teams from the same region apart
  const pairs = [
    [reg1, pcs1],
    [lpl1, lec1],
    [lck1, reg3],
    [reg2, lck2],
  ];
  const sid = (key: string) => `w-${state.season}-${key}`;
  const series = WORLDS_BRACKET.map(({ key, round, name, win, lose }): WorldsSeries => {
    const pair = round === 0 ? pairs[Number(key.slice(1)) - 1] : undefined;
    return {
      id: sid(key),
      round,
      roundName: `Worlds ${name}`,
      bestOf: 5,
      blueId: pair?.[0].id ?? '',
      redId: pair?.[1].id ?? '',
      blueWins: 0,
      redWins: 0,
      gids: [],
      ...(win ? { nextSeriesId: sid(win[0]), nextSlot: win[1] } : {}),
      ...(lose ? { loserSeriesId: sid(lose[0]), loserSlot: lose[1] } : {}),
    };
  });

  return {
    season: state.season,
    participants,
    series,
    completed: false,
    games: [],
  };
}

function toTempTeam(p: InternationalTeam, syntheticTid: number): Team {
  return {
    tid: syntheticTid,
    name: p.name,
    abbrev: p.abbrev,
    region: p.region,
    color: p.color,
    secondaryColor: p.secondaryColor,
    wins: 0,
    losses: 0,
    cash: 1500,
    hype: 0.85,
    scrimFocus: 'balanced',
    mentorPairs: [],
    focusPids: [],
    history: [],
  };
}

/**
 * The five a club fields now. League clubs play their current lineup, but only with players who were
 * on the roster when Worlds began, so nobody can be signed for the final.
 */
function worldsFive(state: LeagueState, club: InternationalTeam): Player[] {
  const entered = club.rosterPids;
  if (club.tid === undefined || !entered) return club.starters;
  const squad = state.players.filter((p) => p.tid === club.tid && entered.includes(p.pid));
  const five = ROLES.map((_, slot) => squad.find((p) => p.rosterSlot === slot));
  const used = new Set(five.flatMap((p) => (p ? [p.pid] : [])));
  return ROLES.map((role, slot) => {
    let pick = five[slot];
    if (!pick) {
      const free = squad.filter((p) => !used.has(p.pid)).sort((a, b) => b.ratings.ovr - a.ratings.ovr);
      // With no one left at the club, whoever last played the role sees the event out
      pick =
        free.find((p) => p.role === role) ??
        free[0] ??
        [club.starters[slot], ...club.starters].find((p) => !used.has(p.pid))!;
      used.add(pick.pid);
    }
    return structuredClone(pick);
  });
}

/** Each club's style and edge. Visitors are as well prepared as the average league club that qualified. */
function worldsEdges(state: LeagueState, clubs: [InternationalTeam, InternationalTeam]) {
  const league = state.worlds!.participants.filter((p) => p.tid !== undefined && p.tid !== state.userTid);
  const prepared =
    league.reduce((sum, p) => {
      const e = teamEdge(state, p.tid!);
      return sum + e.experience + e.studied;
    }, 0) / Math.max(1, league.length);
  return clubs.map((club) =>
    club.tid === undefined
      ? visitorEdge(state, club.starters, prepared)
      : { style: styleOf(state.teams.find((t) => t.tid === club.tid)!), edge: teamEdge(state, club.tid).playoffs }
  );
}

/**
 * Simulate a single Worlds game inside a specific Worlds series!
 */
export function simWorldsGame(
  state: LeagueState,
  seriesId: string
): { nextState: LeagueState; game?: GameRecord } {
  if (!state.worlds || state.worlds.completed) return { nextState: state };
  const next = cloneState(state);
  const worlds = next.worlds!;
  const ser = worlds.series.find((s) => s.id === seriesId);
  if (!ser || ser.winnerId || !ser.blueId || !ser.redId) {
    return { nextState: state };
  }

  const pMap = new Map(worlds.participants.map((p) => [p.id, p]));
  const blueP = pMap.get(ser.blueId);
  const redP = pMap.get(ser.redId);
  if (!blueP || !redP) return { nextState: state };

  // Older saves can hold a team that entered Worlds with fewer than 5 players
  for (const team of [blueP, redP]) {
    if (team.starters.length < 5 && team.tid !== undefined) {
      team.starters = ensureTeamStarters(next, team.tid).map((p) => structuredClone(p));
    }
  }

  const blueTid = blueP.tid ?? 5000;
  const redTid = redP.tid ?? 6000;
  const gameNum = ser.blueWins + ser.redWins + 1;

  blueP.starters = worldsFive(next, blueP);
  redP.starters = worldsFive(next, redP);

  next.day += 1;
  const [blueSide, redSide] = worldsEdges(next, [blueP, redP]);
  const hired = (club: InternationalTeam) => next.teams.find((t) => t.tid === club.tid)?.specialist;
  const lessons = extraEdge(next, blueTid, redTid);
  const play = playEffects(next, ser.id, blueTid, gameNum);
  const travel = worldsEdge(next, ser.id, [blueP.tid, redP.tid], eventTools);
  const game = simulateGame({
    gid: next.nextGid++,
    season: next.season,
    day: next.day,
    blueTeam: { ...toTempTeam(blueP, blueTid), style: blueSide.style, specialist: hired(blueP) },
    redTeam: { ...toTempTeam(redP, redTid), style: redSide.style, specialist: hired(redP) },
    blueStarters: blueP.starters.slice(0, 5),
    redStarters: redP.starters.slice(0, 5),
    champions: next.champions,
    playoffs: true,
    seriesId: ser.id,
    roundName: ser.roundName,
    gameNumber: gameNum,
    context: {
      seriesGame: gameNum,
      decider: ser.blueWins === ser.redWins && ser.blueWins === Math.ceil(ser.bestOf / 2) - 1,
      styleShift: Boolean(next.meta?.previousStrong && next.meta.previousStrong !== next.meta.strong),
      ...play,
      edge: [
        blueSide.edge + lessons[0] + (play?.edge[0] ?? 0) + travel[0],
        redSide.edge + lessons[1] + (play?.edge[1] ?? 0) + travel[1],
      ],
    },
  });
  const own = [blueP, redP].findIndex((p) => p.tid === next.userTid);
  if (own >= 0 && !next.settings.spectatorMode) {
    const [us, foe] = own === 0 ? [blueP, redP] : [redP, blueP];
    game.why = whyLines(next, {
      foeTid: own === 0 ? redTid : blueTid,
      foe: foe.abbrev,
      ours: us.starters.slice(0, 5),
      theirs: foe.starters.slice(0, 5),
      playoffs: true,
      seriesId: ser.id,
      play: calledPlay(next, ser.id, blueTid, gameNum),
      visitor: foe.tid === undefined ? (own === 0 ? redSide : blueSide) : undefined,
    });
  }
  spendPlay(next, ser.id);

  worlds.games.push(game);
  ser.gids.push(game.gid);

  if (game.winnerTid === blueTid) ser.blueWins += 1;
  else ser.redWins += 1;

  const needed = Math.ceil(ser.bestOf / 2);
  if (ser.blueWins >= needed || ser.redWins >= needed) {
    const winId = ser.blueWins >= needed ? ser.blueId : ser.redId;
    const winP = pMap.get(winId)!;
    const winTid = winP.tid ?? (winId === ser.blueId ? blueTid : redTid);
    ser.winnerId = winId;

    // Series MVP
    const sGames = worlds.games.filter((g) => ser.gids.includes(g.gid));
    const scores = new Map<string, { pid: number; score: number }>();
    for (const g of sGames) {
      const box = g.blue.tid === winTid ? g.blue : g.red;
      for (const pb of box.players) {
        const prev = scores.get(pb.ign);
        scores.set(pb.ign, { pid: pb.pid, score: (prev?.score ?? 0) + pb.mvpScore });
      }
    }
    let mvpIgn = winP.starters[0]?.ign ?? 'MVP';
    let mvpPid: number | undefined;
    let best = -1;
    for (const [ign, entry] of scores.entries()) {
      if (entry.score > best) {
        best = entry.score;
        mvpIgn = ign;
        mvpPid = entry.pid;
      }
    }
    ser.mvpIgn = mvpIgn;

    // Advance winner
    if (ser.nextSeriesId) {
      const nextSer = worlds.series.find((s) => s.id === ser.nextSeriesId);
      if (nextSer) {
        if (ser.nextSlot === 'blue') nextSer.blueId = winId;
        else nextSer.redId = winId;
      }
      const loserSer = worlds.series.find((s) => s.id === ser.loserSeriesId);
      if (loserSer) {
        const loserId = winId === ser.blueId ? ser.redId : ser.blueId;
        if (ser.loserSlot === 'blue') loserSer.blueId = loserId;
        else loserSer.redId = loserId;
      }
    } else {
      // WORLDS CHAMPION CROWNED!
      worlds.completed = true;
      worlds.championId = winId;
      worlds.championName = winP.name;
      worlds.finalsMvpIgn = mvpIgn;

      // Update international rival trophy count if international winner
      const intl = next.internationalRivals?.find((r) => r.id === winId);
      if (intl) intl.worldsTitles += 1;

      // Stamp Worlds Champion & Worlds Finals MVP awards onto real regional players!
      if (winP.tid !== undefined) {
        // The trophy goes to the squad that entered Worlds and anyone who played in it
        const squad = new Set(
          winP.rosterPids ?? next.players.filter((p) => p.tid === winP.tid).map((p) => p.pid)
        );
        for (const g of worlds.games) {
          for (const box of [g.blue, g.red]) {
            if (box.tid === winP.tid) box.players.forEach((pb) => squad.add(pb.pid));
          }
        }
        for (const pl of next.players.filter((p) => squad.has(p.pid))) {
          pl.awards.push({ season: next.season, type: 'Worlds Champion', tid: winP.tid });
          pl.storyline.push({
            id: `wchamp-${next.season}-${pl.pid}`,
            season: next.season,
            day: next.day,
            type: 'championship',
            text: `Lifted the Season ${next.season} WORLDS TROPHY with ${winP.name}!`,
            pids: [pl.pid],
            tids: [winP.tid],
          });
        }
        const mvpPlayer = next.players.find((p) => p.pid === mvpPid);
        if (mvpPlayer) {
          mvpPlayer.awards.push({ season: next.season, type: 'Worlds Finals MVP', tid: winP.tid });
        }
      }

      next.events.push({
        id: `worlds-champ-${next.season}`,
        season: next.season,
        day: next.day,
        type: 'championship',
        text: `WORLDS CHAMPIONS! ${winP.name} (${winP.region}) wins the Season ${next.season} Worlds Championship! Finals MVP: ${mvpIgn}.`,
        tids: winP.tid !== undefined ? [winP.tid] : undefined,
      });

      payWorlds(next, worlds);
      next.worldsHistory = trimOldWorlds([...(next.worldsHistory ?? []), structuredClone(worlds)]);
      next.phase = 'RESIGNING';
    }
  }

  return { nextState: next, game };
}

export function simWorldsSeries(state: LeagueState, seriesId: string): LeagueState {
  let cur = state;
  for (let i = 0; i < 5; i++) {
    const ser = cur.worlds?.series.find((s) => s.id === seriesId);
    if (!ser || ser.winnerId || cur.worlds?.completed) break;
    cur = simWorldsGame(cur, seriesId).nextState;
  }
  return cur;
}

export function simRemainingWorlds(state: LeagueState): LeagueState {
  let cur = state;
  let guard = 0;
  const mostGames = (state.worlds?.series.length ?? 0) * 5;
  while (cur.phase === 'WORLDS' && cur.worlds && !cur.worlds.completed && guard < mostGames) {
    const active = cur.worlds.series.find((s) => !s.winnerId && s.blueId && s.redId);
    if (!active) break;
    cur = simWorldsGame(cur, active.id).nextState;
    guard++;
  }
  if (cur.phase === 'WORLDS') {
    const next = cloneState(cur);
    next.phase = 'RESIGNING';
    return next;
  }
  return cur;
}
