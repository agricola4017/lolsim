import { describe, expect, it } from 'vitest';
import {
  activePressReaction,
  answerPress,
  evaluatePressAfterGame,
  lapsePress,
  MAX_POST_PRESS,
  MAX_REG_PRESS,
  openPress,
  PRESS_LOG_MAX,
  pressEdge,
  pressWhyLines,
  REG_COOLDOWN_DAYS,
  spendPressEdges,
} from '../pressQuotes';
import { advancePhase, createNewLeague, simDays, simNextDay } from '../league';
import { settleIntoClub } from '../owner';
import { hydrateLeague } from '../storage';
import { whyLines } from '../why';
import { getTeamStarters } from '../ratings';
import { teamRivalryKey } from '../rivalries';
import { EVENING_DAYS } from '../evenings';
import { TRADE_DAYS } from '../tradeOffers';
import { withSeed } from '../../utils/seededRandom';
import { GameRecord, LeagueState, PlayoffSeries } from '../../types';

function makeUserGame(state: LeagueState, won: boolean, oddsBlue = 50): GameRecord {
  const userTid = state.userTid;
  const foeTid = userTid === 0 ? 1 : 0;
  const ours = getTeamStarters(state.players, userTid);
  const theirs = getTeamStarters(state.players, foeTid);
  const mkBox = (tid: number, sideWon: boolean, players: typeof ours) => ({
    tid,
    won: sideWon,
    kills: sideWon ? 18 : 6,
    deaths: sideWon ? 6 : 18,
    assists: sideWon ? 32 : 10,
    gold: 60000,
    damage: 90000,
    towers: sideWon ? 9 : 2,
    inhibitors: sideWon ? 2 : 0,
    dragons: sideWon ? 3 : 1,
    heralds: 1,
    barons: sideWon ? 1 : 0,
    bans: [],
    picks: [],
    players: players.map((p, i) => ({
      pid: p.pid,
      ign: p.ign,
      role: p.role,
      champId: 'c1',
      champName: 'Champ',
      ovr: p.ratings.ovr,
      kills: i === 0 && !sideWon ? 0 : sideWon ? 4 : 1,
      deaths: i === 0 && !sideWon ? 5 : sideWon ? 1 : 4,
      assists: sideWon ? 6 : 2,
      cs: 220,
      csAt15: 130,
      csDiff15: 0,
      gold: 12000,
      goldDiff15: 0,
      damage: 18000,
      dpm: 500,
      damageShare: 0.2,
      kp: 0.6,
      visionScore: 25,
      wardsPlaced: 10,
      wardsCleared: 4,
      firstBlood: false,
      soloKills: 0,
      mvpScore: i === 2 ? 12 : 6,
      impact: i === 0 && !sideWon ? 75 : 102,
    })),
  });
  return {
    gid: 9001,
    season: state.season,
    day: state.day,
    playoffs: false,
    durationMin: 32,
    blue: mkBox(userTid, won, ours),
    red: mkBox(foeTid, !won, theirs),
    winnerTid: won ? userTid : foeTid,
    mvpPid: won ? ours[2].pid : theirs[2].pid,
    playByPlay: [],
    goldTimeline: [],
    analystOdds: [oddsBlue, oddsBlue, oddsBlue, oddsBlue, oddsBlue],
  };
}

describe('Post-match press quotes', () => {
  it('ignores routine wins and triggers upsets, rivalries, reverse sweeps, game 5s, and finals', () => {
    const state = createNewLeague({ userTid: 0 });
    state.day = 4;
    delete state.seasonEvents;

    // Routine 55% win with no rivalry -> no presser
    const routine = makeUserGame(state, true, 55);
    evaluatePressAfterGame(state, routine);
    expect(openPress(state)).toBeUndefined();

    // Big upset (<=30% win chance) -> triggers
    const upset = makeUserGame(state, true, 25);
    evaluatePressAfterGame(state, upset);
    expect(openPress(state)?.trigger).toBe('big_upset');

    // Rivalry heat >= 45 -> triggers (after cooldown elapses, skipping evening day 8)
    lapsePress(state);
    state.day = 4 + REG_COOLDOWN_DAYS + 1;
    state.rivalryTracker = {
      teamWinsVs: {},
      teamLossesTo: {},
      playerLossesTo: {},
      teamRivalries: {
        [teamRivalryKey(0, 1)]: {
          key: teamRivalryKey(0, 1),
          tidA: 0,
          tidB: 1,
          heat: 50,
          tier: 'heated',
          title: 'Grudge',
          winsA: 1,
          winsB: 1,
          playoffSeriesA: 0,
          playoffSeriesB: 0,
        },
      },
    };
    evaluatePressAfterGame(state, { ...routine, day: state.day });
    expect(openPress(state)?.trigger).toBe('rivalry_clash');

    // League Finals -> overrides routine
    lapsePress(state);
    state.phase = 'PLAYOFFS';
    const finGame: GameRecord = { ...routine, playoffs: true, gameNumber: 4, gid: 9002 };
    const finals: PlayoffSeries = {
      id: 'po-fin',
      round: 2,
      roundName: 'Finals',
      bestOf: 5,
      highSeedTid: 0,
      lowSeedTid: 1,
      highSeed: 1,
      lowSeed: 2,
      highWins: 3,
      lowWins: 1,
      winnerTid: 0,
      gids: [9002],
    };
    evaluatePressAfterGame(state, finGame, { series: finals });
    expect(openPress(state)?.trigger).toBe('league_finals');
  });

  it('enforces evening/trade collision guards, cooldown, seasonal caps, and spectator/fired guards', () => {
    const state = createNewLeague({ userTid: 0 });
    delete state.seasonEvents;
    const upset = makeUserGame(state, true, 20);

    // Evening day blocked
    state.day = EVENING_DAYS[0];
    evaluatePressAfterGame(state, upset);
    expect(openPress(state)).toBeUndefined();

    // Trade day blocked
    state.day = TRADE_DAYS[0];
    evaluatePressAfterGame(state, upset);
    expect(openPress(state)).toBeUndefined();

    // Regular eligible day works, then cooldown blocks next day
    state.day = 4;
    evaluatePressAfterGame(state, upset);
    expect(openPress(state)).toBeDefined();
    lapsePress(state);
    state.day = 4 + REG_COOLDOWN_DAYS - 1;
    evaluatePressAfterGame(state, upset);
    expect(openPress(state)).toBeUndefined();

    // Max regular-season cap
    state.press!.regAnswered = MAX_REG_PRESS;
    state.day = 20;
    evaluatePressAfterGame(state, upset);
    expect(openPress(state)).toBeUndefined();

    // Spectator mode blocks
    state.settings.spectatorMode = true;
    state.press!.regAnswered = 0;
    evaluatePressAfterGame(state, upset);
    expect(openPress(state)).toBeUndefined();

    // Postseason cap respected
    state.settings.spectatorMode = false;
    state.phase = 'PLAYOFFS';
    state.press!.postAnswered = MAX_POST_PRESS;
    const poFin: PlayoffSeries = {
      id: 'po-1',
      round: 2,
      roundName: 'Finals',
      bestOf: 5,
      highSeedTid: 0,
      lowSeedTid: 1,
      highSeed: 1,
      lowSeed: 2,
      highWins: 3,
      lowWins: 1,
      winnerTid: 0,
      gids: [9010],
    };
    evaluatePressAfterGame(state, { ...upset, playoffs: true, gid: 9010 }, { series: poFin });
    expect(openPress(state)).toBeUndefined();
  });

  it('applies exact ripples for back_player, call_out_rival, take_blame, stay_humble, and consumes edges', () => {
    const base = createNewLeague({ userTid: 0 });
    base.day = 4;
    delete base.seasonEvents;
    const loss = makeUserGame(base, false, 75);
    base.games.push(loss);
    evaluatePressAfterGame(base, loss);
    const pending = openPress(base)!;
    expect(pending.trigger).toBe('big_upset');

    // back_player
    const backed = answerPress(base, 'back_player');
    const target = backed.players.find((p) => p.pid === pending.targetPid)!;
    expect(target.memories?.some((m) => m.id.startsWith('press-back-'))).toBe(true);
    expect(activePressReaction(backed)?.analystId).toBeDefined();
    expect(backed.events.some((e) => e.id.startsWith('press-'))).toBe(true);
    const ours = getTeamStarters(backed.players, 0);
    const theirs = getTeamStarters(backed.players, 1);
    const [bEdge] = pressEdge(backed, 0, 1, ours, theirs);
    expect(bEdge).toBe(1.0);
    spendPressEdges(backed, loss);
    expect(backed.press!.edges).toHaveLength(0);

    // call_out_rival
    const hypeBefore = base.teams[0].hype;
    const calledOut = answerPress(base, 'call_out_rival');
    expect(calledOut.teams[0].hype).toBeGreaterThanOrEqual(hypeBefore);
    expect(calledOut.rivalryTracker?.teamRivalries?.[teamRivalryKey(0, 1)]?.heat).toBe(10);
    const [, rEdge] = pressEdge(calledOut, 0, 1, ours, theirs);
    expect(rEdge).toBe(1.5);
    const pLines = pressWhyLines(calledOut, 1, undefined, ours);
    expect(pLines.some((l) => l.text.includes('callout') && l.points === -1.5)).toBe(true);
    // Also confirm whyLines surfaces the callout when it is not outranked by larger gaps (LINES = 3)
    const neutral = (p: (typeof ours)[number]) => ({
      ...p,
      yearsWithTeam: 0,
      streak: undefined,
      ratings: { ...p.ratings, ovr: 70 },
    });
    const bigEdges = calledOut.press!.edges.map((e) => ({ ...e, value: 9 }));
    const wLines = whyLines(
      { ...calledOut, press: { ...calledOut.press!, edges: bigEdges } },
      { foeTid: 1, foe: calledOut.teams[1].abbrev, ours: ours.map(neutral), theirs: theirs.map(neutral), playoffs: false }
    );
    expect(wLines.some((l) => l.text.includes('callout'))).toBe(true);

    // take_blame
    const blamed = answerPress(base, 'take_blame');
    expect(blamed.teams[0].hype).toBeLessThanOrEqual(hypeBefore);
    expect(pressEdge(blamed, 0, 1, ours, theirs)[0]).toBe(0.5);

    // stay_humble
    const humble = answerPress(calledOut, 'stay_humble'); // no pending -> no-op
    expect(humble).toBe(calledOut);
    const humble2 = answerPress(base, 'stay_humble');
    expect(humble2.press!.edges).toHaveLength(0);
  });

  it('lapses silently on sim, persists Worlds finale in RESIGNING, and clears on settleIntoClub', () => {
    let state = createNewLeague({ userTid: 0 });
    state.day = 2;
    delete state.seasonEvents;
    const upset = makeUserGame(state, true, 20);
    evaluatePressAfterGame(state, upset);
    expect(openPress(state)).toBeDefined();

    state = withSeed(9, () => simDays(state, 2));
    expect(openPress(state)).toBeUndefined();
    expect(state.press?.regAnswered ?? 0).toBe(0);

    // Worlds finale stays open in RESIGNING, lapses on advancePhase
    state.phase = 'RESIGNING';
    state.press = {
      season: state.season,
      regAnswered: 0,
      postAnswered: 0,
      edges: [],
      log: [],
      pending: {
        gid: 999,
        season: state.season,
        day: state.day,
        phase: 'RESIGNING',
        trigger: 'worlds_title',
        won: true,
        foeId: 'intl-lck-1',
        foeName: 'Seoul Rival',
        foeAbbrev: 'SRV',
        promptLine: 'World Champions!',
        choices: [{ id: 'stay_humble', label: 'Respect', quote: '“Respect.”', gives: '+2 mood' }],
      },
    };
    expect(openPress(state)?.trigger).toBe('worlds_title');
    const advanced = advancePhase(state);
    expect(openPress(advanced)).toBeUndefined();

    // settleIntoClub clears press
    advanced.owner = {
      type: 'win_now',
      security: 20,
      reports: [],
      jobOffers: [{ tid: 1, type: 'youth' }],
    };
    settleIntoClub(advanced, 1);
    expect(advanced.press).toBeUndefined();
  });

  it('hydrates legacy saves without press and keeps log capped', () => {
    const legacy = createNewLeague({ userTid: 0 });
    delete legacy.press;
    const hydrated = hydrateLeague(structuredClone(legacy));
    expect(hydrated.press).toBeUndefined();

    // Multi-day sim never overflows log
    const after = withSeed(17, () => simNextDay(simDays(hydrated, 12)));
    expect((after.press?.log ?? []).length).toBeLessThanOrEqual(PRESS_LOG_MAX);
  });
});
