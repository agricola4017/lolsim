import {
  GameRecord,
  LeagueState,
  PlayoffSeries,
  RivalryQuest,
  RivalryTracker,
  TimelineEvent,
} from '../types';

export function createEmptyRivalryTracker(): RivalryTracker {
  return {
    teamWinsVs: {},
    teamLossesTo: {},
    playerLossesTo: {},
  };
}

/**
 * Update H2H rivalry stats and check/spawn organic quests after a game involving the user's team.
 */
export function updateRivalriesAndQuestsAfterGame(
  state: LeagueState,
  game: GameRecord
): void {
  const userTid = state.userTid;
  const userInBlue = game.blue.tid === userTid;
  const userInRed = game.red.tid === userTid;
  if (!userInBlue && !userInRed) return;

  if (!state.rivalryTracker) state.rivalryTracker = createEmptyRivalryTracker();
  if (!state.quests) state.quests = [];
  if (state.devMomentumTokens === undefined) state.devMomentumTokens = 0;

  const tracker = state.rivalryTracker;
  const oppBox = userInBlue ? game.red : game.blue;
  const oppTid = oppBox.tid;
  const userWon = game.winnerTid === userTid;
  const oppTeam = state.teams.find((t) => t.tid === oppTid);

  if (userWon) {
    tracker.teamWinsVs[oppTid] = (tracker.teamWinsVs[oppTid] ?? 0) + 1;
  } else {
    tracker.teamLossesTo[oppTid] = (tracker.teamLossesTo[oppTid] ?? 0) + 1;
    // Track losses against each opposing starter (builds Nemesis Player quests!)
    for (const pb of oppBox.players) {
      tracker.playerLossesTo[pb.pid] = (tracker.playerLossesTo[pb.pid] ?? 0) + 1;
    }
  }

  // 1. Advance active quests if user WON
  if (userWon) {
    const oppPids = new Set(oppBox.players.map((p) => p.pid));
    const sortedStandings = [...state.teams].sort((a, b) => b.wins - a.wins);
    const isOppFirstPlace = sortedStandings[0]?.tid === oppTid && sortedStandings[0].wins >= 4;

    for (const q of state.quests) {
      if (q.completed) continue;

      let matched = false;
      if (q.type === 'bogey_team' && q.targetTid === oppTid) {
        matched = true;
      } else if (q.type === 'nemesis_player' && q.targetPid !== undefined && oppPids.has(q.targetPid)) {
        matched = true;
      } else if (q.type === 'playoff_revenge' && q.targetTid === oppTid) {
        matched = true;
      } else if (q.type === 'giant_slayer' && (q.targetTid === oppTid || isOppFirstPlace)) {
        matched = true;
      }

      if (matched) {
        q.progress = Math.min(q.goal, q.progress + 1);
        if (q.progress >= q.goal) {
          q.completed = true;
          q.completedSeason = state.season;
          const ev: TimelineEvent = {
            id: `qdone-${q.id}-${state.season}-${state.day}`,
            season: state.season,
            day: state.day,
            type: 'league',
            text: `QUEST COMPLETE: "${q.title}"! Claim your reward in the Rivalry Quests hub.`,
            tids: [userTid],
          };
          state.events.push(ev);
        }
      }
    }
  }

  // 2. Dynamically spawn new organic quests when thresholds are crossed!
  const hasActiveQuest = (type: RivalryQuest['type'], targetId?: number) =>
    state.quests!.some(
      (q) =>
        !q.completed &&
        q.type === type &&
        (targetId === undefined || q.targetTid === targetId || q.targetPid === targetId)
    );

  // Bogey Team quest: opponent has beaten user 4+ times all-time
  const lossesToOpp = tracker.teamLossesTo[oppTid] ?? 0;
  if (!userWon && lossesToOpp >= 4 && oppTeam && !hasActiveQuest('bogey_team', oppTid)) {
    state.quests.push({
      id: `q-bogey-${oppTid}-${state.season}-${lossesToOpp}`,
      type: 'bogey_team',
      title: `Break the ${oppTeam.abbrev} Curse`,
      description: `${oppTeam.name} has beaten your franchise ${lossesToOpp} times all-time. Take them down twice to flip the rivalry!`,
      seasonCreated: state.season,
      targetTid: oppTid,
      progress: 0,
      goal: 2,
      completed: false,
      claimed: false,
      reward: {
        cashK: 350,
        hype: 0.1,
        devTokens: 1,
        badge: `Slayed ${oppTeam.abbrev} Curse`,
      },
    });
  }

  // Nemesis Player quest: an opposing player has beaten user 3+ times
  if (!userWon) {
    const mvpOpp = [...oppBox.players].sort((a, b) => b.mvpScore - a.mvpScore)[0];
    if (mvpOpp) {
      const pLosses = tracker.playerLossesTo[mvpOpp.pid] ?? 0;
      if (pLosses >= 3 && !hasActiveQuest('nemesis_player', mvpOpp.pid)) {
        state.quests.push({
          id: `q-nemesis-${mvpOpp.pid}-${state.season}-${pLosses}`,
          type: 'nemesis_player',
          title: `Dethrone Nemesis: ${mvpOpp.ign}`,
          description: `${mvpOpp.ign} (${mvpOpp.role}) has beaten your squad ${pLosses} times. Defeat ${mvpOpp.ign}'s team in a head-to-head match!`,
          seasonCreated: state.season,
          targetPid: mvpOpp.pid,
          progress: 0,
          goal: 1,
          completed: false,
          claimed: false,
          reward: {
            cashK: 250,
            hype: 0.08,
            devTokens: 1,
            badge: `Beat Nemesis ${mvpOpp.ign}`,
          },
        });
      }
    }
  }
}

/**
 * Trigger a Playoff Revenge quest whenever another team knocks the user out of the Playoffs!
 */
export function recordPlayoffEliminationQuest(
  state: LeagueState,
  series: PlayoffSeries
): void {
  const userTid = state.userTid;
  if (series.winnerTid === undefined) return;
  const userWasInSeries = series.highSeedTid === userTid || series.lowSeedTid === userTid;
  if (!userWasInSeries || series.winnerTid === userTid) return;

  if (!state.rivalryTracker) state.rivalryTracker = createEmptyRivalryTracker();
  if (!state.quests) state.quests = [];

  const eliminatorTid = series.winnerTid;
  const elimTeam = state.teams.find((t) => t.tid === eliminatorTid);
  if (!elimTeam) return;

  state.rivalryTracker.lastPlayoffEliminatorTid = eliminatorTid;
  state.rivalryTracker.lastPlayoffEliminatedSeason = state.season;

  const alreadyExists = state.quests.some(
    (q) => !q.completed && q.type === 'playoff_revenge' && q.targetTid === eliminatorTid
  );
  if (!alreadyExists) {
    state.quests.push({
      id: `q-porevenge-${eliminatorTid}-${state.season}`,
      type: 'playoff_revenge',
      title: `Playoff Revenge vs ${elimTeam.name}`,
      description: `${elimTeam.name} knocked you out of the Season ${state.season} ${series.roundName}. Beat them 2 times to avenge the elimination!`,
      seasonCreated: state.season,
      targetTid: eliminatorTid,
      progress: 0,
      goal: 2,
      completed: false,
      claimed: false,
      reward: {
        cashK: 450,
        hype: 0.14,
        devTokens: 1,
        badge: `Avenged S${state.season} vs ${elimTeam.abbrev}`,
      },
    });
  }
}

/**
 * Ensure starter / seasonal franchise quests exist (e.g., Giant Slayer & Youth Breakthrough)
 * and evaluate youth progression milestones after offseason progression.
 */
export function refreshFranchiseQuests(state: LeagueState): void {
  if (!state.quests) state.quests = [];
  const userTid = state.userTid;
  const userRoster = state.players.filter((p) => p.tid === userTid);

  // Close Youth Breakthrough quests whose prospect left the team, so a new one can start
  const userPids = new Set(userRoster.map((p) => p.pid));
  state.quests = state.quests.filter(
    (q) =>
      q.completed ||
      q.type !== 'youth_breakthrough' ||
      (q.targetPid !== undefined && userPids.has(q.targetPid))
  );

  // Check active Youth Breakthrough quests
  for (const q of state.quests) {
    if (q.completed || q.type !== 'youth_breakthrough' || q.targetPid === undefined) continue;
    const p = state.players.find((pl) => pl.pid === q.targetPid && pl.tid === userTid);
    if (p) {
      q.progress = Math.min(q.goal, p.ratings.ovr);
      if (p.ratings.ovr >= q.goal) {
        q.completed = true;
        q.completedSeason = state.season;
        state.events.push({
          id: `q-youth-done-${q.id}`,
          season: state.season,
          day: state.day,
          type: 'breakout',
          text: `QUEST COMPLETE: ${p.ign} reached ${q.goal}+ OVR — "${q.title}" achieved!`,
          pids: [p.pid],
          tids: [userTid],
        });
      }
    }
  }

  // Spawn a Youth Breakthrough quest if user has a young prospect (<56 OVR, age <= 21) and none active
  const hasYouthQuest = state.quests.some((q) => !q.completed && q.type === 'youth_breakthrough');
  if (!hasYouthQuest) {
    const prospect = [...userRoster]
      .filter((p) => p.age <= 21 && p.ratings.ovr < 58)
      .sort((a, b) => b.ratings.pot - a.ratings.pot)[0];
    if (prospect) {
      const targetOvr = Math.min(68, Math.max(58, prospect.ratings.ovr + 10));
      state.quests.push({
        id: `q-youth-${prospect.pid}-${state.season}`,
        type: 'youth_breakthrough',
        title: `Raise a Star: ${prospect.ign}`,
        description: `Develop young ${prospect.role} prospect ${prospect.ign} (age ${prospect.age}, ${prospect.ratings.ovr} OVR) up to ${targetOvr} OVR through playing time, scrims, and mentorship!`,
        seasonCreated: state.season,
        targetPid: prospect.pid,
        progress: prospect.ratings.ovr,
        goal: targetOvr,
        completed: false,
        claimed: false,
        reward: {
          cashK: 300,
          hype: 0.12,
          devTokens: 2,
          badge: `Developed ${prospect.ign}`,
        },
      });
    }
  }

  // Spawn a Giant Slayer quest against the highest-OVR rival team (deduplicated per season!)
  const hasGiantQuest = state.quests.some(
    (q) => q.type === 'giant_slayer' && (!q.completed || q.seasonCreated === state.season)
  );
  if (!hasGiantQuest) {
    const latestAwards = state.awards[state.awards.length - 1];
    let targetTid = latestAwards && latestAwards.championTid !== userTid ? latestAwards.championTid : -1;
    if (targetTid < 0) {
      const rivals = state.teams
        .filter((t) => t.tid !== userTid)
        .sort((a, b) => b.wins - a.wins);
      targetTid = rivals[0]?.tid ?? -1;
    }
    const targetTeam = state.teams.find((t) => t.tid === targetTid);
    if (targetTeam) {
      state.quests.push({
        id: `q-giant-${targetTeam.tid}-${state.season}`,
        type: 'giant_slayer',
        title: `S${state.season} Giant Slayer: Topple ${targetTeam.abbrev}`,
        description: `Prove your Season ${state.season} roster belongs with the elite by defeating ${targetTeam.name}.`,
        seasonCreated: state.season,
        targetTid: targetTeam.tid,
        progress: 0,
        goal: 1,
        completed: false,
        claimed: false,
        reward: {
          cashK: 200,
          hype: 0.08,
          devTokens: 1,
          badge: `S${state.season} Giant Slayer (${targetTeam.abbrev})`,
        },
      });
    }
  }
}

/**
 * Claim a completed quest's rewards (Cash + Hype + Development Momentum Tokens).
 */
export function claimQuestReward(state: LeagueState, questId: string): LeagueState {
  const next = structuredClone(state);
  const quest = (next.quests ?? []).find((q) => q.id === questId);
  if (!quest || !quest.completed || quest.claimed) return state;

  quest.claimed = true;
  const userTeam = next.teams.find((t) => t.tid === next.userTid);
  if (userTeam) {
    userTeam.cash += quest.reward.cashK;
    userTeam.hype = Math.min(1, Math.round((userTeam.hype + quest.reward.hype) * 100) / 100);
  }
  next.devMomentumTokens = (next.devMomentumTokens ?? 0) + quest.reward.devTokens;

  next.events.push({
    id: `qclaim-${quest.id}`,
    season: next.season,
    day: next.day,
    type: 'league',
    text: `Claimed "${quest.title}" reward: +$${quest.reward.cashK}K Cash, +${Math.round(quest.reward.hype * 100)}% Hype, +${quest.reward.devTokens} Dev Momentum Token(s)!`,
    tids: [next.userTid],
  });

  return next;
}

/**
 * Spend 1 Development Momentum Token on a player on the user's team for a guaranteed offseason training boost.
 */
export function spendDevMomentumToken(state: LeagueState, pid: number): LeagueState {
  const tokens = state.devMomentumTokens ?? 0;
  if (tokens <= 0) return state;

  const next = structuredClone(state);
  const player = next.players.find((p) => p.pid === pid && p.tid === next.userTid);
  if (!player) return state;
  const boosted = next.boostedPids ?? [];
  if (boosted.includes(pid)) return state;

  next.devMomentumTokens = tokens - 1;
  next.boostedPids = [...boosted, pid];

  player.storyline.push({
    id: `tok-${next.season}-${next.day}-${pid}`,
    season: next.season,
    day: next.day,
    type: 'breakout',
    text: `Received a Franchise Momentum Training Boost heading into the Season ${next.season + 1} offseason!`,
    pids: [pid],
    tids: [next.userTid],
  });

  return next;
}
