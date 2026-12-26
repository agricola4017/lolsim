import { ordinal } from '../utils/format';
import {
  GameRecord,
  LeagueState,
  Player,
  PlayoffSeries,
  QuestReward,
  QuestType,
  RivalryQuest,
  RivalryTracker,
} from '../types';
import { MENTOR_AGE_GAP } from './archetypes';
import { cloneState } from './cloneState';
import { chanceOfWins, estimateWinChance } from './odds';
import { calcTeamOvr } from './ratings';

/** Quarter pieces that make up one development token. */
export const PIECES_PER_TOKEN = 4;
/** Nemesis quests that can be open at once. */
const MAX_NEMESIS_QUESTS = 2;
/** Open quests after which losses stop adding new rivalry quests. */
const MAX_OPEN_QUESTS = 7;
/** Roster quests offered each season, on top of the rivalry quests. */
const ROSTER_QUESTS_PER_SEASON = 3;

export function createEmptyRivalryTracker(): RivalryTracker {
  return {
    teamWinsVs: {},
    teamLossesTo: {},
    playerLossesTo: {},
  };
}

/** Whole tokens the user can spend right now. */
export function getTokens(state: LeagueState): number {
  return Math.floor((state.devTokenPieces ?? 0) / PIECES_PER_TOKEN);
}

/** Token pieces in words, such as "¼ token", "1 token" or "1½ tokens". */
export function formatTokenPieces(pieces: number): string {
  const whole = Math.floor(pieces / PIECES_PER_TOKEN);
  const part = ['', '¼', '½', '¾'][pieces % PIECES_PER_TOKEN];
  return `${whole > 0 || !part ? whole : ''}${part} token${pieces > PIECES_PER_TOKEN || pieces === 0 ? 's' : ''}`;
}

/** Harder quests pay more: a near-certain quest pays no token pieces, a long shot pays 1½ tokens. */
export function piecesForChance(chance: number): number {
  if (chance >= 0.6) return 0;
  if (chance >= 0.35) return 1;
  if (chance >= 0.15) return 2;
  if (chance >= 0.05) return 4;
  return 6;
}

function buildReward(pieces: number, badge: string): QuestReward {
  return {
    cashK: 150 + pieces * 60,
    hype: Math.round((0.05 + pieces * 0.015) * 100) / 100,
    pieces,
    badge,
  };
}

/** Mark a quest done and pay its reward straight away. */
function completeQuest(state: LeagueState, quest: RivalryQuest, pids?: number[]): void {
  quest.progress = Math.max(quest.progress, quest.goal);
  quest.completed = true;
  quest.completedSeason = state.season;
  payQuestReward(state, quest, pids);
}

/** Cash a quest pays. The Competitive rules halve it, because only the user's club gets quests. */
export const questCash = (state: LeagueState, quest: RivalryQuest): number =>
  state.settings.toughRivals ? Math.round(quest.reward.cashK / 2) : quest.reward.cashK;

export function payQuestReward(state: LeagueState, quest: RivalryQuest, pids?: number[]): void {
  if (quest.claimed) return;
  quest.claimed = true;
  const { hype, pieces } = quest.reward;
  const cashK = questCash(state, quest);
  const team = state.teams.find((t) => t.tid === state.userTid);
  if (team) {
    team.cash += cashK;
    team.hype = Math.min(1, Math.round((team.hype + hype) * 100) / 100);
  }
  state.devTokenPieces = (state.devTokenPieces ?? 0) + pieces;
  state.events.push({
    id: `qdone-${quest.id}-${state.season}-${state.day}`,
    season: state.season,
    day: state.day,
    type: 'league',
    text: `QUEST COMPLETE: "${quest.title}". Earned $${cashK}K, +${Math.round(hype * 100)}% hype${pieces > 0 ? ` and ${formatTokenPieces(pieces)}` : ''}.`,
    pids,
    tids: [state.userTid],
  });
}

/** Regular-season games the user still has to play, against one team or against everyone. */
function gamesLeft(state: LeagueState, vsTid?: number): number {
  return state.schedule.filter((g) => {
    if (g.played || (g.blueTid !== state.userTid && g.redTid !== state.userTid)) return false;
    return vsTid === undefined || g.blueTid === vsTid || g.redTid === vsTid;
  }).length;
}

function winChanceVs(state: LeagueState, tid: number): number {
  return estimateWinChance(
    calcTeamOvr(state.players, state.userTid) - calcTeamOvr(state.players, tid)
  );
}

function openQuests(state: LeagueState, type?: QuestType): RivalryQuest[] {
  return (state.quests ?? []).filter((q) => !q.completed && (!type || q.type === type));
}

type NewQuest = Pick<RivalryQuest, 'type' | 'title' | 'description' | 'goal' | 'reward'> &
  Partial<RivalryQuest> & { key: string };

function addQuest(state: LeagueState, { key, ...quest }: NewQuest): void {
  const id = `q-${key}-${state.season}`;
  if (state.quests!.some((q) => q.id === id)) return;
  state.quests!.push({
    id,
    seasonCreated: state.season,
    progress: 0,
    completed: false,
    claimed: false,
    ...quest,
  });
}

/** Offer a "beat this team" quest priced by its chance today. False if too few games are left. */
function offerBeatTeamQuest(
  state: LeagueState,
  tid: number,
  goal: number,
  build: (pieces: number) => Omit<NewQuest, 'goal'>
): boolean {
  const games = gamesLeft(state, tid);
  if (games < goal) return false;
  const chance = chanceOfWins(winChanceVs(state, tid), games, goal);
  addQuest(state, { ...build(piecesForChance(chance)), goal, chance });
  return true;
}

function offerNemesis(state: LeagueState, player: Player, losses: number): boolean {
  if (player.tid < 0 || player.tid === state.userTid) return false;
  const open = openQuests(state, 'nemesis_player');
  if (open.length >= MAX_NEMESIS_QUESTS || open.some((q) => q.targetPid === player.pid)) return false;
  return offerBeatTeamQuest(state, player.tid, 1, (pieces) => ({
    key: `nemesis-${player.pid}`,
    type: 'nemesis_player',
    title: `Dethrone Nemesis: ${player.ign}`,
    description: `${player.ign} (${player.role}) has beaten your squad ${losses} times. Win a match against ${player.ign}'s team this season.`,
    targetPid: player.pid,
    reward: buildReward(pieces, `Beat Nemesis ${player.ign}`),
  }));
}

function offerBogey(state: LeagueState, tid: number, losses: number): boolean {
  const team = state.teams.find((t) => t.tid === tid);
  if (!team || openQuests(state, 'bogey_team').some((q) => q.targetTid === tid)) return false;
  const goal = Math.min(2, gamesLeft(state, tid));
  if (goal === 0) return false;
  return offerBeatTeamQuest(state, tid, goal, (pieces) => ({
    key: `bogey-${tid}`,
    type: 'bogey_team',
    title: `Break the ${team.abbrev} Curse`,
    description: `${team.name} has beaten your franchise ${losses} times all-time. Beat them ${goal === 1 ? 'once' : 'twice'} this season.`,
    targetTid: tid,
    reward: buildReward(pieces, `Slayed ${team.abbrev} Curse`),
  }));
}

/**
 * Update H2H rivalry stats and move quests along after a game involving the user's team.
 */
export function updateRivalriesAndQuestsAfterGame(state: LeagueState, game: GameRecord): void {
  const userTid = state.userTid;
  if (game.blue.tid !== userTid && game.red.tid !== userTid) return;

  if (!state.rivalryTracker) state.rivalryTracker = createEmptyRivalryTracker();
  if (!state.quests) state.quests = [];

  const tracker = state.rivalryTracker;
  const userBox = game.blue.tid === userTid ? game.blue : game.red;
  const oppBox = game.blue.tid === userTid ? game.red : game.blue;
  const oppTid = oppBox.tid;
  const userWon = game.winnerTid === userTid;

  if (userWon) {
    tracker.teamWinsVs[oppTid] = (tracker.teamWinsVs[oppTid] ?? 0) + 1;
  } else {
    tracker.teamLossesTo[oppTid] = (tracker.teamLossesTo[oppTid] ?? 0) + 1;
    for (const pb of oppBox.players) {
      tracker.playerLossesTo[pb.pid] = (tracker.playerLossesTo[pb.pid] ?? 0) + 1;
    }
  }

  const oppPids = new Set(oppBox.players.map((p) => p.pid));
  const lineup = userBox.players.map((p) => p.pid);
  for (const q of openQuests(state)) {
    let step = 0;
    switch (q.type) {
      case 'bogey_team':
      case 'playoff_revenge':
      case 'giant_slayer':
        step = userWon && q.targetTid === oppTid ? 1 : 0;
        break;
      case 'nemesis_player':
        step = userWon && q.targetPid !== undefined && oppPids.has(q.targetPid) ? 1 : 0;
        break;
      case 'shutdown_star': {
        const star = oppBox.players.find((p) => p.pid === q.targetPid);
        const heldDown = star && (star.kills + star.assists) / Math.max(1, star.deaths) < 2;
        step = userWon && heldDown ? 1 : 0;
        break;
      }
      case 'bench_depth':
        // The first lineup after the quest starts is the "usual" five
        if (!q.basePids) q.basePids = lineup;
        else if (userWon && lineup.some((pid) => !q.basePids!.includes(pid))) step = 1;
        break;
    }
    if (step === 0) continue;
    q.progress = Math.min(q.goal, q.progress + step);
    if (q.progress >= q.goal) completeQuest(state, q);
  }

  if (game.playoffs) return;
  updateSigningQuests(state);

  // A loss can start a new rivalry quest, as long as there are games left to finish it
  if (userWon || openQuests(state).length >= MAX_OPEN_QUESTS) return;
  const lossesToOpp = tracker.teamLossesTo[oppTid] ?? 0;
  if (lossesToOpp >= 4 && lossesToOpp > (tracker.teamWinsVs[oppTid] ?? 0)) {
    offerBogey(state, oppTid, lossesToOpp);
  }
  const best = [...oppBox.players].sort((a, b) => b.mvpScore - a.mvpScore)[0];
  const bestPlayer = best && state.players.find((p) => p.pid === best.pid);
  const losses = best ? (tracker.playerLossesTo[best.pid] ?? 0) : 0;
  if (bestPlayer && losses >= 3) offerNemesis(state, bestPlayer, losses);
}

/** Regular-season games a player has started for the user's team this season. */
function gamesForUser(state: LeagueState, p: Player, season = state.season): number {
  return p.stats
    .filter((s) => s.season === season && s.tid === state.userTid && !s.playoffs)
    .reduce((sum, s) => sum + s.gp, 0);
}

/** Track the rookie and old head quests. They pay out once the regular season is over. */
function updateSigningQuests(state: LeagueState): void {
  const seasonOver = gamesLeft(state) === 0;
  const roster = state.players.filter((p) => p.tid === state.userTid);
  for (const q of openQuests(state)) {
    let candidates: { p: Player; progress: number }[];
    if (q.type === 'sign_rookie') {
      candidates = roster
        .filter((p) => p.ratingsHistory[0]?.season === state.season && p.age <= 21)
        .map((p) => ({ p, progress: gamesForUser(state, p) }));
    } else if (q.type === 'sign_veteran') {
      const mentors = new Set(
        state.teams.find((t) => t.tid === state.userTid)?.mentorPairs.map((m) => m.mentorPid)
      );
      candidates = roster
        .filter(
          (p) =>
            p.age >= 28 && p.yearsWithTeam <= 1 && gamesForUser(state, p, state.season - 1) === 0
        )
        .map((p) => ({ p, progress: mentors.has(p.pid) ? q.goal : gamesForUser(state, p) }));
    } else continue;

    const best = candidates.sort((a, b) => b.progress - a.progress)[0];
    q.progress = Math.min(q.goal, best?.progress ?? 0);
    if (seasonOver && best && q.progress >= q.goal) completeQuest(state, q, [best.p.pid]);
  }
}

/** Remember who knocked the user out. The revenge quest starts with next season's schedule. */
export function recordPlayoffEliminationQuest(state: LeagueState, series: PlayoffSeries): void {
  const userTid = state.userTid;
  if (series.winnerTid === undefined || series.winnerTid === userTid) return;
  if (series.highSeedTid !== userTid && series.lowSeedTid !== userTid) return;
  if (!state.rivalryTracker) state.rivalryTracker = createEmptyRivalryTracker();
  state.rivalryTracker.lastPlayoffEliminatorTid = series.winnerTid;
  state.rivalryTracker.lastPlayoffEliminatedSeason = state.season;
}

/**
 * Settle last season's quests and offer about six new ones. Call it at the start of a season, after
 * progression has run and the new schedule exists.
 */
export function refreshFranchiseQuests(state: LeagueState): void {
  if (!state.quests) state.quests = [];
  if (!state.rivalryTracker) state.rivalryTracker = createEmptyRivalryTracker();
  const userTid = state.userTid;
  const roster = state.players.filter((p) => p.tid === userTid);

  for (const q of openQuests(state)) {
    if (q.type === 'youth_breakthrough') {
      const p = roster.find((pl) => pl.pid === q.targetPid);
      if (!p) continue;
      q.progress = Math.min(q.goal, p.ratings.ovr);
      if (p.ratings.ovr >= q.goal) completeQuest(state, q, [p.pid]);
    } else if (q.type === 'pass_torch' && q.seasonCreated < state.season) {
      const done = state.lastProgressionReport.find(
        (r) => r.tid === userTid && r.mentorBoost && r.newOvr - r.oldOvr >= q.goal
      );
      if (done) completeQuest(state, q, [done.pid]);
    }
  }

  // Quests last one season, except raising a star, which ends if the player leaves
  state.quests = state.quests.filter(
    (q) =>
      q.completed ||
      (q.type === 'youth_breakthrough'
        ? roster.some((p) => p.pid === q.targetPid)
        : q.seasonCreated === state.season)
  );

  offerProveWrong(state);
  offerRaiseAStar(state, roster);
  offerRivalryQuests(state);
  offerRosterQuests(state, roster);
}

/** Finish above where the analysts put you before the season. */
export function offerProveWrong(state: LeagueState): void {
  const preview = state.seasonPreviews?.find((p) => p.season === state.season);
  if (!preview || preview.user.tid !== state.userTid || gamesLeft(state) === 0) return;
  const { rank } = preview.user;
  const place = Math.max(1, rank - 2);
  addQuest(state, {
    key: 'analysts',
    type: 'prove_wrong',
    title: 'Prove the Analysts Wrong',
    description: `The analysts have you ${ordinal(rank)}. Finish the regular season ${place === 1 ? 'first' : `${ordinal(place)} or better`}.`,
    goal: 1,
    targetPlace: place,
    reward: buildReward(4, `Proved the analysts wrong in S${state.season}`),
  });
}

/** Settle the analyst quest once the regular season is over. */
export function settleAnalystQuest(state: LeagueState, finalPlace: number): void {
  for (const q of openQuests(state, 'prove_wrong')) {
    if (q.seasonCreated === state.season && finalPlace <= (q.targetPlace ?? 0)) completeQuest(state, q);
  }
}

function offerRaiseAStar(state: LeagueState, roster: Player[]): void {
  if (openQuests(state, 'youth_breakthrough').length > 0) return;
  const prospect = roster
    .filter((p) => p.age <= 21 && p.ratings.ovr < 58)
    .sort((a, b) => b.ratings.pot - a.ratings.pot)[0];
  if (!prospect) return;
  const goal = Math.min(68, Math.max(58, prospect.ratings.ovr + 10));
  addQuest(state, {
    key: `youth-${prospect.pid}`,
    type: 'youth_breakthrough',
    title: `Raise a Star: ${prospect.ign}`,
    description: `Develop ${prospect.role} prospect ${prospect.ign} (age ${prospect.age}, ${prospect.ratings.ovr} OVR) up to ${goal} OVR. This quest can take several seasons.`,
    targetPid: prospect.pid,
    progress: prospect.ratings.ovr,
    goal,
    reward: buildReward(4, `Developed ${prospect.ign}`),
  });
}

function offerRivalryQuests(state: LeagueState): void {
  const { userTid, season } = state;
  const tracker = state.rivalryTracker!;
  const rivals = state.teams.filter((t) => t.tid !== userTid);
  const used = new Set<number>();

  // Playoff revenge first, then one bogey team or nemesis player
  let extra = 0;
  const eliminator = rivals.find((t) => t.tid === tracker.lastPlayoffEliminatorTid);
  if (eliminator && tracker.lastPlayoffEliminatedSeason === season - 1) {
    const offered = offerBeatTeamQuest(state, eliminator.tid, 2, (pieces) => ({
      key: `porevenge-${eliminator.tid}`,
      type: 'playoff_revenge',
      title: `Playoff Revenge vs ${eliminator.name}`,
      description: `${eliminator.name} knocked you out of the Season ${season - 1} playoffs. Beat them twice this season.`,
      targetTid: eliminator.tid,
      reward: buildReward(pieces, `Avenged S${season - 1} vs ${eliminator.abbrev}`),
    }));
    if (offered) {
      used.add(eliminator.tid);
      extra++;
    }
  }
  const bogey = rivals
    .map((t) => ({
      tid: t.tid,
      losses: tracker.teamLossesTo[t.tid] ?? 0,
      wins: tracker.teamWinsVs[t.tid] ?? 0,
    }))
    .filter((r) => r.losses >= 4 && r.losses > r.wins && !used.has(r.tid))
    .sort((a, b) => b.losses - b.wins - (a.losses - a.wins))[0];
  if (bogey && offerBogey(state, bogey.tid, bogey.losses)) {
    used.add(bogey.tid);
    extra++;
  }
  if (extra < 2) {
    const nemesis = state.players
      .filter((p) => p.tid >= 0 && p.tid !== userTid && !used.has(p.tid))
      .map((p) => ({ p, losses: tracker.playerLossesTo[p.pid] ?? 0 }))
      .filter((n) => n.losses >= 3)
      .sort((a, b) => b.losses - a.losses)[0];
    if (nemesis && offerNemesis(state, nemesis.p, nemesis.losses)) used.add(nemesis.p.tid);
  }

  // Giant Slayer: last season's champion, or the strongest rival
  const lastChampion = state.awards[state.awards.length - 1]?.championTid;
  const strongest = [...rivals].sort(
    (a, b) => calcTeamOvr(state.players, b.tid) - calcTeamOvr(state.players, a.tid)
  );
  const giant = [rivals.find((t) => t.tid === lastChampion), ...strongest].find(
    (t) => t && !used.has(t.tid)
  );
  if (giant) {
    offerBeatTeamQuest(state, giant.tid, 1, (pieces) => ({
      key: `giant-${giant.tid}`,
      type: 'giant_slayer',
      title: `S${season} Giant Slayer: Topple ${giant.abbrev}`,
      description: `Beat ${giant.name}, ${giant.tid === lastChampion ? 'the reigning champions' : 'one of the strongest teams in the league'}, this season.`,
      targetTid: giant.tid,
      reward: buildReward(pieces, `S${season} Giant Slayer (${giant.abbrev})`),
    }));
  }
}

function offerRosterQuests(state: LeagueState, roster: Player[]): void {
  const { season } = state;
  const games = gamesLeft(state);
  if (games === 0) return;
  const offers: (() => boolean)[] = [
    () => {
      addQuest(state, {
        key: 'rookie',
        type: 'sign_rookie',
        title: 'Sign a Rookie',
        description: `Have a player in their first pro season play ${Math.min(5, games)} regular-season games for you, and keep them until the regular season ends.`,
        goal: Math.min(5, games),
        reward: buildReward(1, `S${season} Rookie Season`),
      });
      return true;
    },
    () => {
      const oldest = Math.max(...roster.map((p) => p.age));
      const youngest = Math.min(...roster.map((p) => p.age));
      if (oldest - youngest < MENTOR_AGE_GAP) return false;
      addQuest(state, {
        key: 'torch',
        type: 'pass_torch',
        title: 'Pass the Torch',
        description: `Pair a mentor with a teammate at least ${MENTOR_AGE_GAP} years younger, and have the mentee gain 2 or more OVR in the offseason.`,
        goal: 2,
        reward: buildReward(2, `S${season} Torchbearer`),
      });
      return true;
    },
    () => {
      const goal = Math.min(3, games);
      addQuest(state, {
        key: 'bench',
        type: 'bench_depth',
        title: 'Next One Up',
        description: `Win ${goal} games with someone from outside your usual starting five in the lineup.`,
        goal,
        reward: buildReward(1, `S${season} Deep Bench`),
      });
      return true;
    },
    () => {
      const goal = Math.ceil(games / 2);
      addQuest(state, {
        key: 'veteran',
        type: 'sign_veteran',
        title: 'Sign an Old Head',
        description: `Sign a player aged 28 or older, keep them all season, and either start them in ${goal} games or have them mentor a teammate.`,
        goal,
        reward: buildReward(1, `S${season} Old Head`),
      });
      return true;
    },
    () => {
      const star = state.players
        .filter((p) => p.tid >= 0 && p.tid !== state.userTid && p.rosterSlot < 5)
        .sort((a, b) => b.ratings.ovr - a.ratings.ovr)[0];
      const meetings = star ? gamesLeft(state, star.tid) : 0;
      if (!star || meetings === 0) return false;
      // A star is held under 2.0 KDA in a bit under half of the games they lose
      const chance = chanceOfWins(winChanceVs(state, star.tid) * 0.45, meetings, 1);
      addQuest(state, {
        key: `shutdown-${star.pid}`,
        type: 'shutdown_star',
        title: `Shut Down ${star.ign}`,
        description: `Win a game against ${star.ign} (${star.role}, ${star.ratings.ovr} OVR) while holding them under a 2.0 KDA.`,
        targetPid: star.pid,
        goal: 1,
        chance,
        reward: buildReward(chance >= 0.35 ? 1 : 2, `Shut Down ${star.ign}`),
      });
      return true;
    },
  ];

  // Rotate which ones are offered, so seasons differ
  let offered = 0;
  for (let i = 0; i < offers.length && offered < ROSTER_QUESTS_PER_SEASON; i++) {
    if (offers[(i + season * 2) % offers.length]()) offered++;
  }
}

/** Spend one token on a player. It raises their odds of a good offseason, once per season. */
export function spendDevMomentumToken(state: LeagueState, pid: number): LeagueState {
  if (getTokens(state) < 1 || (state.boostedPids ?? []).includes(pid)) return state;
  const next = cloneState(state);
  const player = next.players.find((p) => p.pid === pid && p.tid === next.userTid);
  if (!player) return state;

  next.devTokenPieces = (next.devTokenPieces ?? 0) - PIECES_PER_TOKEN;
  next.boostedPids = [...(next.boostedPids ?? []), pid];
  player.storyline.push({
    id: `tok-${next.season}-${next.day}-${pid}`,
    season: next.season,
    day: next.day,
    type: 'breakout',
    text: `Given a development token, raising the odds of a good Season ${next.season + 1} offseason.`,
    pids: [pid],
    tids: [next.userTid],
  });
  return next;
}