import {
  GameRecord,
  LeagueState,
  Player,
  PlayoffSeries,
  PressChoice,
  PressChoiceId,
  PressEdge,
  PressPrompt,
  PressReaction,
  PressState,
  PressTrigger,
  Team,
  TimelineEvent,
  WhyLine,
  WorldsSeries,
  WorldsTournament,
} from '../types';
import { getOddsFor } from './analysts';
import { cloneState } from './cloneState';
import { EVENING_DAYS } from './evenings';
import { cheerUp, remember, userActive } from './memories';
import { evaluateMatchStakes, heatToTier, teamRivalryKey } from './rivalries';
import { hashText } from './round2/state';
import { openQuestion } from './seasonEvents';
import { TRADE_DAYS } from './tradeOffers';
import { getWorldsFinal, isSwiss, SWISS_ROUNDS } from './worldsFormat';

export const MAX_REG_PRESS = 3;
export const REG_COOLDOWN_DAYS = 4;
export const MAX_POST_PRESS = 2;
export const PRESS_EDGE_CAP = 1.5;
export const PRESS_LOG_MAX = 12;
export const PRESS_UPSET_CHANCE = 30;
export const PRESS_RIVALRY_HEAT = 45;

const FINALE_TRIGGERS = new Set<PressTrigger>(['worlds_title', 'worlds_knockout_exit']);

const clampHype = (h: number) => Math.round(Math.max(0.05, Math.min(1, h)) * 100) / 100;

export function ensurePress(state: LeagueState): PressState {
  if (!state.press) {
    state.press = {
      season: state.season,
      regAnswered: 0,
      postAnswered: 0,
      edges: [],
      log: [],
    };
    return state.press;
  }
  if (state.press.season !== state.season) {
    state.press = {
      season: state.season,
      regAnswered: 0,
      postAnswered: 0,
      lastRegDay: undefined,
      pending: undefined,
      latest: state.press.latest,
      edges: [],
      log: (state.press.log ?? []).slice(-PRESS_LOG_MAX),
    };
  }
  return state.press;
}

export function openPress(state: LeagueState): PressPrompt | undefined {
  if (state.settings.spectatorMode || state.owner?.jobOffers) return undefined;
  const pending = state.press?.pending;
  if (!pending || pending.season !== state.season) return undefined;
  if (
    state.phase === 'REGULAR_SEASON' ||
    state.phase === 'PLAYOFFS' ||
    state.phase === 'WORLDS_QUALIFIER' ||
    state.phase === 'WORLDS'
  ) {
    return pending;
  }
  if (state.phase === 'RESIGNING' && FINALE_TRIGGERS.has(pending.trigger)) {
    return pending;
  }
  return undefined;
}

export function activePressReaction(state: LeagueState): PressReaction | undefined {
  const latest = state.press?.latest;
  if (!latest || latest.season !== state.season) return undefined;
  return state.day <= latest.expiresDay ? latest : undefined;
}

export function lapsePress(state: LeagueState): void {
  if (state.press?.pending) {
    delete state.press.pending;
  }
}

function edgeAppliesToSide(
  edge: PressEdge,
  sideTid: number,
  foeTid: number,
  sideStarters: Player[],
  foeClubId?: string,
  sideClubId?: string
): boolean {
  if (edge.tid === -1) {
    // Visitor bulletin-board edge: matches only when this side is the named international club
    return Boolean(edge.vsFoeId && sideClubId && edge.vsFoeId === sideClubId);
  }
  if (edge.tid !== sideTid) return false;
  if (edge.vsFoeId !== undefined) {
    if (foeClubId !== edge.vsFoeId) return false;
  } else if (edge.vsTid !== undefined && foeTid !== edge.vsTid) {
    return false;
  }
  if (edge.pid !== undefined && !sideStarters.some((p) => p.pid === edge.pid)) return false;
  return true;
}

export function pressEdge(
  state: LeagueState,
  blueTid: number,
  redTid: number,
  blueStarters: Player[] = [],
  redStarters: Player[] = [],
  blueClubId?: string,
  redClubId?: string
): [number, number] {
  const press = state.press;
  if (!press || press.season !== state.season || press.edges.length === 0) return [0, 0];
  let blue = 0;
  let red = 0;
  for (const edge of press.edges) {
    if (edge.season !== state.season) continue;
    if (edgeAppliesToSide(edge, blueTid, redTid, blueStarters, redClubId, blueClubId)) {
      blue += edge.value;
    }
    if (edgeAppliesToSide(edge, redTid, blueTid, redStarters, blueClubId, redClubId)) {
      red += edge.value;
    }
  }
  const clamp = (v: number) => Math.max(-PRESS_EDGE_CAP, Math.min(PRESS_EDGE_CAP, v));
  return [clamp(blue), clamp(red)];
}

export function pressWhyLines(
  state: LeagueState,
  foeTid: number,
  foeId: string | undefined,
  ours: Player[]
): WhyLine[] {
  const press = state.press;
  if (!press || press.season !== state.season || press.edges.length === 0) return [];
  const lines: WhyLine[] = [];
  for (const edge of press.edges) {
    if (edge.season !== state.season) continue;
    if (edge.tid === state.userTid) {
      if (edge.vsFoeId !== undefined && edge.vsFoeId !== foeId) continue;
      if (edge.vsTid !== undefined && edge.vsTid !== foeTid) continue;
      if (edge.pid !== undefined && !ours.some((p) => p.pid === edge.pid)) continue;
      lines.push({ text: edge.text, points: edge.value });
    } else if (edge.tid === -1 && foeId && edge.vsFoeId === foeId) {
      lines.push({ text: edge.text, points: -edge.value });
    } else if (edge.tid === foeTid && edge.vsTid === state.userTid) {
      lines.push({ text: edge.text, points: -edge.value });
    }
  }
  return lines;
}

export function spendPressEdges(state: LeagueState, game: GameRecord, foeId?: string): void {
  const press = state.press;
  if (!press || press.season !== state.season || press.edges.length === 0) return;
  const userTid = state.userTid;
  const isUserBlue = game.blue.tid === userTid;
  const isUserRed = game.red.tid === userTid;
  if (!isUserBlue && !isUserRed) return;
  const foeTid = isUserBlue ? game.red.tid : game.blue.tid;
  const ourBox = isUserBlue ? game.blue : game.red;
  const ourPids = new Set(ourBox.players.map((p) => p.pid));

  press.edges = press.edges.filter((edge) => {
    if (edge.season !== state.season) return false;
    if (edge.tid === userTid) {
      if (edge.vsFoeId !== undefined && edge.vsFoeId !== foeId) return true;
      if (edge.vsTid !== undefined && edge.vsTid !== foeTid) return true;
      if (edge.pid !== undefined && !ourPids.has(edge.pid)) return true;
      return false; // consumed
    }
    if (edge.tid === -1 && foeId && edge.vsFoeId === foeId) return false;
    if (edge.tid === foeTid && edge.vsTid === userTid) return false;
    return true;
  });
}

function isReverseSweepSeries(
  state: LeagueState,
  gids: number[],
  winnerTid: number,
  worldsGames?: GameRecord[]
): boolean {
  if (gids.length !== 5) return false;
  const pool = worldsGames ?? state.games;
  const ordered = gids
    .map((id) => pool.find((g) => g.gid === id))
    .filter((g): g is GameRecord => Boolean(g));
  if (ordered.length !== 5) return false;
  return ordered[0].winnerTid !== winnerTid && ordered[1].winnerTid !== winnerTid;
}

function isReverseSweepWorlds(worlds: WorldsTournament, ser: WorldsSeries): boolean {
  if (ser.gids.length !== 5 || !ser.winnerId) return false;
  const winnerClub = worlds.participants.find((p) => p.id === ser.winnerId);
  if (!winnerClub) return false;
  const ordered = ser.gids
    .map((id) => worlds.games.find((g) => g.gid === id))
    .filter((g): g is GameRecord => Boolean(g));
  if (ordered.length !== 5) return false;
  const winPids = new Set(winnerClub.starters.map((p) => p.pid));
  const wonBy = (g: GameRecord) =>
    g.blue.won
      ? g.blue.players.some((pb) => winPids.has(pb.pid))
      : g.red.players.some((pb) => winPids.has(pb.pid));
  return !wonBy(ordered[0]) && !wonBy(ordered[1]);
}

function pickTargetAndMvp(
  state: LeagueState,
  game: GameRecord,
  userTid: number,
  won: boolean
): { target?: Player; mvp?: Player } {
  const box = game.blue.tid === userTid ? game.blue : game.red;
  const byPid = new Map(state.players.map((p) => [p.pid, p]));
  const starters = box.players
    .map((pb) => ({ pb, p: byPid.get(pb.pid) }))
    .filter((x): x is { pb: typeof box.players[number]; p: Player } => Boolean(x.p));

  // MVP: game MVP if on our side, otherwise our top mvpScore starter
  const mvpMatch =
    starters.find((x) => x.p.pid === game.mvpPid) ??
    [...starters].sort((a, b) => b.pb.mvpScore - a.pb.mvpScore)[0];

  // Target for back_player: young (<=21 or rookie) or rough game (impact < 88 or 4+ deaths & <=1 kill)
  const roughOrYoung = starters
    .filter(({ pb, p }) => {
      const rough = (pb.impact !== undefined && pb.impact < 88) || (pb.deaths >= 4 && pb.kills <= 1);
      const young = p.age <= 21 || p.ratingsHistory.length <= 1;
      return rough || young;
    })
    .sort((a, b) => {
      const scoreA =
        ((a.pb.impact !== undefined && a.pb.impact < 88) || (a.pb.deaths >= 4 && a.pb.kills <= 1) ? 20 : 0) +
        Math.max(0, 22 - a.p.age) -
        (a.pb.impact ?? 100) / 10;
      const scoreB =
        ((b.pb.impact !== undefined && b.pb.impact < 88) || (b.pb.deaths >= 4 && b.pb.kills <= 1) ? 20 : 0) +
        Math.max(0, 22 - b.p.age) -
        (b.pb.impact ?? 100) / 10;
      return scoreB - scoreA;
    });

  const target = roughOrYoung[0]?.p ?? (!won ? [...starters].sort((a, b) => a.pb.mvpScore - b.pb.mvpScore)[0]?.p : undefined);
  return { target, mvp: mvpMatch?.p };
}

function buildChoices(
  trigger: PressTrigger,
  won: boolean,
  foeAbbrev: string,
  target: Player | undefined,
  mvp: Player | undefined,
  hasLeagueFoe: boolean,
  seed: number
): PressChoice[] {
  const pick = <T,>(arr: T[]) => arr[seed % arr.length];
  const choices: PressChoice[] = [];

  if (target) {
    choices.push({
      id: 'back_player',
      label: `Back ${target.ign}`,
      quote: pick([
        `“${target.ign} has our full trust — we live and die with them on stage.”`,
        `“Nobody in that booth doubts ${target.ign}. Watch how they respond next match.”`,
      ]),
      gives: `+8 mood & memory for ${target.ign}, +1.0 next-match edge if they start`,
    });
  }

  if (trigger !== 'worlds_knockout_exit') {
    const isWorldsTitle = trigger === 'worlds_title';
    choices.push({
      id: 'call_out_rival',
      label: isWorldsTitle ? 'Claim the throne' : `Call out ${foeAbbrev}`,
      quote: isWorldsTitle
        ? '“We didn’t just win Worlds — we set the bar everyone else has to chase.”'
        : won
          ? pick([
              `“${foeAbbrev} talked a lot all week. The scoreboard answered them.”`,
              `“We’re not done with ${foeAbbrev}. Bring them back on stage whenever.”`,
            ])
          : pick([
              `“Remember this score, ${foeAbbrev}. Next time won’t look anything like today.”`,
              `“They got one today. We’ll be waiting for the rematch.”`,
            ]),
      gives: isWorldsTitle
        ? '+4% hype & fierce momentum'
        : hasLeagueFoe
          ? `+10 rivalry heat vs ${foeAbbrev}, +3% hype`
          : '+3% hype',
      costs: isWorldsTitle ? undefined : `+1.5 fuel to ${foeAbbrev} in your next meeting`,
    });
  }

  if (won && mvp) {
    choices.push({
      id: 'credit_star',
      label: `Spotlight ${mvp.ign}`,
      quote: pick([
        `“That stage belonged to ${mvp.ign} today. Franchise player performance.”`,
        `“When the match got tight, we just played through ${mvp.ign}.”`,
      ]),
      gives: `+6 mood & memory for ${mvp.ign}, +2% hype`,
    });
  } else if (!won) {
    choices.push({
      id: 'take_blame',
      label: 'Take the blame',
      quote: pick([
        '“Put this loss on me. The draft and prep weren’t good enough today.”',
        '“The players fought hard — I didn’t put them in a spot to win.”',
      ]),
      gives: '+5 mood to all 5 starters, +0.5 composure edge next match',
      costs: '-2% hype',
    });
  }

  choices.push({
    id: 'stay_humble',
    label: `Respect ${foeAbbrev}`,
    quote: pick([
      `“Credit to ${foeAbbrev}. We take the tape home and keep building.”`,
      `“One match doesn’t make a season. Respect to ${foeAbbrev} and back to work.”`,
    ]),
    gives: hasLeagueFoe
      ? `+2 mood to starters, -4 rivalry heat vs ${foeAbbrev}`
      : '+2 mood to starters',
  });

  return choices.slice(0, 4);
}

function promptHeadline(trigger: PressTrigger, won: boolean, foeName: string): string {
  switch (trigger) {
    case 'worlds_title':
      return `World Champions — the mic is yours after beating ${foeName}.`;
    case 'worlds_knockout_exit':
      return `Worlds is over after falling to ${foeName}. How do you close the chapter?`;
    case 'worlds_knockout_win':
      return `Huge Worlds knockout win over ${foeName}. What’s your message to the world?`;
    case 'reverse_sweep':
      return won
        ? `A stunning reverse sweep over ${foeName}. The press room is packed.`
        : `Reverse swept by ${foeName}. Reporters want your response.`;
    case 'league_finals':
      return won
        ? `League champions after defeating ${foeName}. What do you say first?`
        : `Fell short in the Finals against ${foeName}. What’s the tone leaving the stage?`;
    case 'game5_decider':
      return won
        ? `Game 5 Silver Scrapes triumph over ${foeName}.`
        : `Heartbreaking Game 5 loss to ${foeName}.`;
    case 'big_upset':
      return won
        ? `Nobody gave you a chance against ${foeName} — and you pulled it off.`
        : `Heavy favorites entering the day, stunned by ${foeName}.`;
    case 'rivalry_clash':
      return won
        ? `Claimed the rivalry clash over ${foeName}. Reporters lean forward.`
        : `Dropped a heated clash to ${foeName}. The cameras are rolling.`;
  }
}

export function evaluatePressAfterGame(
  state: LeagueState,
  game: GameRecord,
  ctx: {
    wasRivalryWeek?: boolean;
    series?: PlayoffSeries;
    worldsSeries?: WorldsSeries;
    worlds?: WorldsTournament;
  } = {}
): void {
  if (!userActive(state) || state.owner?.jobOffers) return;
  const userTid = state.userTid;
  const userBlue = game.blue.tid === userTid;
  const userRed = game.red.tid === userTid;
  if (!userBlue && !userRed) return;
  if (state.clash?.games.some((g) => g.gid === game.gid)) return;

  const press = ensurePress(state);
  const won = game.winnerTid === userTid;

  // Playoffs / Qualifier: only on series-deciding games
  if (ctx.series && ctx.series.winnerTid === undefined) return;
  if (ctx.worldsSeries && ctx.worldsSeries.winnerId === undefined) return;
  if (game.playoffs && !ctx.series && !ctx.worldsSeries) return;

  // Regular-season collision guards, cooldown, and cap
  if (!game.playoffs) {
    if (press.regAnswered >= MAX_REG_PRESS) return;
    if (press.lastRegDay !== undefined && state.day - press.lastRegDay < REG_COOLDOWN_DAYS) return;
    if (EVENING_DAYS.includes(state.day)) return;
    if (TRADE_DAYS.includes(state.day)) return;
    if (openQuestion(state)) return;
    if (state.buyoutBid || (state.tradeOffers?.length ?? 0) > 0) return;
    if (state.seasonEvents?.mysteryDay === state.day) return;
  }

  // Resolve opponent identity safely (never leak synthetic 5000/6000 tids at Worlds)
  let foeTid: number | undefined;
  let foeId: string | undefined;
  let foeName = 'opponent';
  let foeAbbrev = 'OPP';

  if (ctx.worldsSeries && ctx.worlds) {
    const me = ctx.worlds.participants.find((p) => p.tid === userTid);
    const otherId = ctx.worldsSeries.blueId === me?.id ? ctx.worldsSeries.redId : ctx.worldsSeries.blueId;
    const foeClub = ctx.worlds.participants.find((p) => p.id === otherId);
    if (!foeClub) return;
    foeTid = foeClub.tid;
    foeId = foeClub.id;
    foeName = foeClub.name;
    foeAbbrev = foeClub.abbrev;
  } else {
    const rawFoeTid = userBlue ? game.red.tid : game.blue.tid;
    const foeTeam = state.teams.find((t) => t.tid === rawFoeTid);
    if (!foeTeam) return;
    foeTid = foeTeam.tid;
    foeName = foeTeam.name;
    foeAbbrev = foeTeam.abbrev;
  }

  // Priority-ordered drama detector
  let trigger: PressTrigger | undefined;
  if (ctx.worldsSeries && ctx.worlds) {
    const ser = ctx.worldsSeries;
    const isFinal = ser === getWorldsFinal(ctx.worlds);
    const isKnockout = isSwiss(ctx.worlds) ? ser.round >= SWISS_ROUNDS : !ser.loserSeriesId || isFinal;
    if (isFinal && won) {
      trigger = 'worlds_title';
    } else if (isFinal && !won) {
      trigger = 'worlds_knockout_exit';
    } else if (isKnockout && !won && !ser.loserSeriesId) {
      trigger = 'worlds_knockout_exit';
    } else if (isKnockout && won && !isFinal) {
      trigger = 'worlds_knockout_win';
    } else if (isReverseSweepWorlds(ctx.worlds, ser)) {
      trigger = 'reverse_sweep';
    } else if (game.gameNumber === 5) {
      trigger = 'game5_decider';
    }
  } else if (ctx.series) {
    const ser = ctx.series;
    if (isReverseSweepSeries(state, ser.gids, ser.winnerTid!)) {
      trigger = 'reverse_sweep';
    } else if (ser.round === 2) {
      trigger = 'league_finals';
    } else if (game.gameNumber === 5) {
      trigger = 'game5_decider';
    }
  }

  if (!trigger) {
    const winnerOdds = getOddsFor(game, game.winnerTid);
    if (winnerOdds !== undefined && winnerOdds <= PRESS_UPSET_CHANCE) {
      trigger = 'big_upset';
    }
  }

  if (!trigger && foeTid !== undefined) {
    const key = teamRivalryKey(userTid, foeTid);
    const heat = state.rivalryTracker?.teamRivalries?.[key]?.heat ?? 0;
    const byPid = new Map(state.players.map((p) => [p.pid, p]));
    const blueStarters = game.blue.players.flatMap((pb) => byPid.get(pb.pid) ?? []);
    const redStarters = game.red.players.flatMap((pb) => byPid.get(pb.pid) ?? []);
    const stakes = evaluateMatchStakes(state, game.blue.tid, game.red.tid, blueStarters, redStarters);
    if (heat >= PRESS_RIVALRY_HEAT || stakes.revengePlayers.length > 0 || ctx.wasRivalryWeek) {
      trigger = 'rivalry_clash';
    }
  }

  if (!trigger) return;

  // Postseason cap with +1 override for Worlds finale
  if (game.playoffs) {
    const cap = FINALE_TRIGGERS.has(trigger) ? MAX_POST_PRESS + 1 : MAX_POST_PRESS;
    if (press.postAnswered >= cap) return;
  }

  const { target, mvp } = pickTargetAndMvp(state, game, userTid, won);
  const seed = hashText(`press-${state.season}-${game.gid}-${trigger}`);
  const choices = buildChoices(trigger, won, foeAbbrev, target, mvp, foeTid !== undefined, seed);

  press.pending = {
    gid: game.gid,
    season: state.season,
    day: state.day,
    phase: state.phase,
    trigger,
    won,
    ...(foeTid !== undefined && { foeTid }),
    ...(foeId !== undefined && { foeId }),
    foeName,
    foeAbbrev,
    ...(target && { targetPid: target.pid }),
    ...(mvp && { mvpPid: mvp.pid }),
    promptLine: promptHeadline(trigger, won, foeName),
    choices,
  };
  if (!game.playoffs) press.lastRegDay = state.day;
}

const BOLD_ARCHETYPES = new Set(['lane_bully', 'mechanical_prodigy']);
const BOLD_TRAITS = new Set(['grudge_holder', 'upset_artist']);

function updateLeagueRivalryHeat(state: LeagueState, userTid: number, foeTid: number, delta: number, reason: string): void {
  const tracker = (state.rivalryTracker ??= { teamWinsVs: {}, teamLossesTo: {}, playerLossesTo: {} });
  const map = (tracker.teamRivalries ??= {});
  const key = teamRivalryKey(userTid, foeTid);
  const tidA = Math.min(userTid, foeTid);
  const tidB = Math.max(userTid, foeTid);
  const teamA = state.teams.find((t) => t.tid === tidA);
  const teamB = state.teams.find((t) => t.tid === tidB);
  const riv = (map[key] ??= {
    key,
    tidA,
    tidB,
    heat: 0,
    tier: 'none',
    title: `${teamA?.abbrev ?? 'T1'}–${teamB?.abbrev ?? 'T2'} Rivalry`,
    winsA: 0,
    winsB: 0,
    playoffSeriesA: 0,
    playoffSeriesB: 0,
  });
  riv.heat = Math.max(0, Math.min(100, riv.heat + delta));
  riv.tier = heatToTier(riv.heat);
  if (riv.tier === 'dynasty_clash') riv.title = `The ${teamA?.abbrev ?? 'T1'}–${teamB?.abbrev ?? 'T2'} Dynasty War`;
  else if (riv.tier === 'bitter_feud') riv.title = `Blood Feud: ${teamA?.abbrev ?? 'T1'} vs ${teamB?.abbrev ?? 'T2'}`;
  else if (riv.tier === 'heated') riv.title = `${teamA?.abbrev ?? 'T1'} vs ${teamB?.abbrev ?? 'T2'} Grudge Match`;
  riv.lastReason = reason;
}

function getUserStartersFromGame(state: LeagueState, gid: number): Player[] {
  const g =
    state.games.find((x) => x.gid === gid) ??
    state.worlds?.games.find((x) => x.gid === gid);
  if (!g) return state.players.filter((p) => p.tid === state.userTid && p.rosterSlot < 5);
  const box = g.blue.tid === state.userTid ? g.blue : g.red;
  const pids = new Set(box.players.map((pb) => pb.pid));
  return state.players.filter((p) => pids.has(p.pid) && p.tid === state.userTid);
}

export function answerPress(state: LeagueState, choiceId: PressChoiceId | 'dismiss'): LeagueState {
  const pending = openPress(state);
  if (!pending) return state;
  const next = cloneState(state);
  const press = ensurePress(next);
  delete press.pending;

  if (choiceId === 'dismiss') return next;

  const choice = pending.choices.find((c) => c.id === choiceId);
  if (!choice) return state;

  const isPost = pending.phase !== 'REGULAR_SEASON';
  if (isPost) press.postAnswered += 1;
  else press.regAnswered += 1;

  const team: Team | undefined = next.teams.find((t) => t.tid === next.userTid);
  const starters = getUserStartersFromGame(next, pending.gid);
  const target = pending.targetPid !== undefined ? next.players.find((p) => p.pid === pending.targetPid) : undefined;
  const mvp = pending.mvpPid !== undefined ? next.players.find((p) => p.pid === pending.mvpPid) : undefined;
  const seed = hashText(`react-${pending.season}-${pending.gid}-${choiceId}`);

  let headline = '';
  let rippleSummary = '';
  let analystId: PressReaction['analystId'] = 'loyalist';
  let analystTake = '';

  if (choiceId === 'back_player' && target) {
    cheerUp(target, 8);
    remember(next, target, {
      id: `press-back-${pending.season}-${pending.gid}`,
      good: true,
      weight: 2,
      text: `You backed me in front of the press after facing ${pending.foeAbbrev} (${pending.season}).`,
    });
    if (team && pending.won) team.hype = clampHype(team.hype + 0.01);
    press.edges.push({
      season: next.season,
      tid: next.userTid,
      pid: target.pid,
      value: 1.0,
      text: `${target.ign} played with confidence after you backed them in the press`,
    });
    headline = `${team?.name ?? 'Coach'} publicly backs ${target.ign} after ${pending.foeAbbrev} clash.`;
    rippleSummary = `${target.ign} +8 mood & memory · +1.0 next-match edge`;
    analystId = seed % 2 === 0 ? 'star' : 'historian';
    analystTake = `Backing ${target.ign} publicly is the kind of trust that wins locker rooms.`;
  } else if (choiceId === 'call_out_rival') {
    const isWorldsTitle = pending.trigger === 'worlds_title';
    if (team) team.hype = clampHype(team.hype + (isWorldsTitle ? 0.04 : 0.03));
    if (pending.won) {
      for (const p of starters) {
        if (BOLD_ARCHETYPES.has(p.archetype) || p.traits?.some((t) => BOLD_TRAITS.has(t.id))) {
          cheerUp(p, 3);
        }
      }
    }
    if (!isWorldsTitle) {
      if (pending.foeTid !== undefined) {
        updateLeagueRivalryHeat(next, next.userTid, pending.foeTid, 10, `S${next.season} post-match callout`);
        press.edges.push({
          season: next.season,
          tid: pending.foeTid,
          vsTid: next.userTid,
          value: 1.5,
          text: `${pending.foeAbbrev} took your post-match callout personally`,
        });
      } else if (pending.foeId) {
        press.edges.push({
          season: next.season,
          tid: -1,
          vsFoeId: pending.foeId,
          value: 1.5,
          text: `${pending.foeAbbrev} took your post-match callout personally`,
        });
      }
    }
    headline = isWorldsTitle
      ? `${team?.name ?? 'Champions'} claim the Worlds throne loudly in post-match presser.`
      : `${team?.name ?? 'Coach'} calls out ${pending.foeName}: “Next time won’t look the same.”`;
    rippleSummary = isWorldsTitle
      ? '+4% hype'
      : `${pending.foeTid !== undefined ? `+10 heat vs ${pending.foeAbbrev} · ` : ''}+3% hype · +1.5 fuel to ${pending.foeAbbrev}`;
    analystId = 'form';
    analystTake = isWorldsTitle
      ? 'Everyone in the world just got handed next year’s bulletin board.'
      : `Love the fire — just know ${pending.foeAbbrev} pinned that quote in their practice room.`;
  } else if (choiceId === 'take_blame') {
    for (const p of starters) cheerUp(p, 5);
    if (team) team.hype = clampHype(team.hype - 0.02);
    if (pending.trigger !== 'worlds_knockout_exit') {
      press.edges.push({
        season: next.season,
        tid: next.userTid,
        value: 0.5,
        text: 'Your players stayed composed after you absorbed the heat',
      });
    }
    headline = `${team?.name ?? 'Coach'} shoulders the blame after loss to ${pending.foeName}.`;
    rippleSummary = 'Starters +5 mood · +0.5 composure edge · -2% hype';
    analystId = 'numbers';
    analystTake = 'Fans hate hearing it, but shielding the players keeps tilt from showing up on the stat sheet.';
  } else if (choiceId === 'credit_star' && mvp) {
    cheerUp(mvp, 6);
    remember(next, mvp, {
      id: `press-mvp-${pending.season}-${pending.gid}`,
      good: true,
      weight: 1,
      text: `You spotlighted my performance against ${pending.foeAbbrev} (${pending.season}).`,
    });
    if (team) team.hype = clampHype(team.hype + 0.02);
    headline = `${team?.name ?? 'Coach'} puts ${mvp.ign} in the spotlight after beating ${pending.foeName}.`;
    rippleSummary = `${mvp.ign} +6 mood & memory · +2% hype`;
    analystId = 'star';
    analystTake = `No surprise — ${mvp.ign} earned every headline tonight.`;
  } else {
    // stay_humble
    for (const p of starters) cheerUp(p, 2);
    if (pending.foeTid !== undefined) {
      updateLeagueRivalryHeat(next, next.userTid, pending.foeTid, -4, `S${next.season} mutual respect`);
    }
    const marqueeWin =
      pending.won &&
      ['worlds_title', 'worlds_knockout_win', 'league_finals', 'game5_decider', 'big_upset'].includes(
        pending.trigger
      );
    if (team && marqueeWin) team.hype = clampHype(team.hype + 0.01);
    headline = `${team?.name ?? 'Coach'} keeps it humble and praises ${pending.foeName}.`;
    rippleSummary = pending.foeTid !== undefined ? `Starters +2 mood · -4 heat vs ${pending.foeAbbrev}` : 'Starters +2 mood';
    analystId = seed % 2 === 0 ? 'loyalist' : 'historian';
    analystTake = 'Measured, disciplined, zero free ammo. Classic championship habits.';
  }

  const reaction: PressReaction = {
    gid: pending.gid,
    season: next.season,
    day: next.day,
    expiresDay: next.day + 6,
    trigger: pending.trigger,
    choiceId,
    quote: choice.quote,
    headline,
    rippleSummary,
    analystId,
    analystTake,
  };
  press.latest = reaction;
  press.log = [...press.log, reaction].slice(-PRESS_LOG_MAX);

  const ev: TimelineEvent = {
    id: `press-${next.season}-${pending.gid}`,
    season: next.season,
    day: next.day,
    type: 'league',
    text: `Press desk: ${headline}`,
    tids: pending.foeTid !== undefined ? [next.userTid, pending.foeTid] : [next.userTid],
    gid: pending.gid,
  };
  next.events.push(ev);
  return next;
}
