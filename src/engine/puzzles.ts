import { LeagueState, Player, Role, ROLES } from '../types';
import { computeAdvancedMetrics } from './analytics';
import { cloneState } from './cloneState';
import { aggregateStats } from '../utils/format';

export interface GridCriterion {
  id: string;
  label: string;
  match: (p: Player, state: LeagueState) => boolean;
}

export interface ImmaculateGridPuzzle {
  id: string;
  rows: GridCriterion[]; // 3 rows
  cols: GridCriterion[]; // 3 cols
  validPidsByCell: number[][][]; // [row][col] -> valid pids
}

export interface TriviaQuestion {
  id: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface MysteryClueResult {
  guess: Player;
  correct: boolean;
  roleMatch: boolean;
  regionMatch: boolean;
  ageCmp: 'exact' | 'higher' | 'lower';
  ovrCmp: 'exact' | 'higher' | 'lower';
  debutCmp: 'exact' | 'higher' | 'lower';
  sharedTeam: boolean;
}

export function getHistorianRank(points: number): { title: string; nextAt: number } {
  if (points >= 400) return { title: 'Grand Historian', nextAt: 1000 };
  if (points >= 200) return { title: 'Master Archivist', nextAt: 400 };
  if (points >= 90) return { title: 'League Analyst', nextAt: 200 };
  if (points >= 30) return { title: 'Stat Scout', nextAt: 90 };
  return { title: 'Rookie Fan', nextAt: 30 };
}

function playedForTeam(p: Player, tid: number): boolean {
  return p.tid === tid || p.stats.some((s) => s.tid === tid);
}

/**
 * Dynamically generate a guaranteed-solvable 3×3 Immaculate League Grid from the current save!
 */
export function generateImmaculateGrid(state: LeagueState, seedOffset = 0): ImmaculateGridPuzzle {
  const teams = state.teams;
  const rowCandidates: GridCriterion[] = teams.map((t) => ({
    id: `team-${t.tid}`,
    label: `Played for ${t.abbrev}`,
    match: (p) => playedForTeam(p, t.tid),
  }));

  const colCandidates: GridCriterion[] = [
    ...ROLES.map((r: Role) => ({
      id: `role-${r}`,
      label: `Role: ${r}`,
      match: (p: Player) => p.role === r || p.secondaryRole === r,
    })),
    {
      id: 'peak-58',
      label: 'Peak 58+ OVR',
      match: (p) => p.peakOvr >= 58,
    },
    {
      id: 'age-22',
      label: 'Age ≤ 22',
      match: (p) => p.age <= 22,
    },
    {
      id: 'region-na-eu',
      label: 'NA / EU Region',
      match: (p) => p.region === 'NA' || p.region === 'EU',
    },
    {
      id: 'region-kr-cn',
      label: 'KR / CN Region',
      match: (p) => p.region === 'KR' || p.region === 'CN',
    },
    {
      id: 'award-winner',
      label: 'Won Any Award',
      match: (p) => p.awards.length > 0,
    },
  ];

  // Deterministic shuffle based on season + seedOffset
  const hash = (s: string, k: number) =>
    s.split('').reduce((a, c) => a + c.charCodeAt(0) * 17, k * 31 + state.season * 13);

  const sortedRows = [...rowCandidates].sort(
    (a, b) => (hash(a.id, seedOffset) % 97) - (hash(b.id, seedOffset) % 97)
  );
  const sortedCols = [...colCandidates].sort(
    (a, b) => (hash(a.id, seedOffset + 7) % 89) - (hash(b.id, seedOffset + 7) % 89)
  );

  // Pick 3 rows and 3 cols where EVERY single intersection has >= 1 valid player!
  const chosenRows = sortedRows.slice(0, 3);
  const chosenCols: GridCriterion[] = [];

  for (const col of sortedCols) {
    if (chosenCols.length >= 3) break;
    const allCellsValid = chosenRows.every((row) =>
      state.players.some((p) => row.match(p, state) && col.match(p, state))
    );
    if (allCellsValid) {
      chosenCols.push(col);
    }
  }

  // Fallback to roles if save is very sparse
  while (chosenCols.length < 3) {
    const fallback = colCandidates[chosenCols.length];
    if (!chosenCols.some((c) => c.id === fallback.id)) chosenCols.push(fallback);
    else break;
  }

  const validPidsByCell = chosenRows.map((row) =>
    chosenCols.map((col) =>
      state.players
        .filter((p) => row.match(p, state) && col.match(p, state))
        .map((p) => p.pid)
    )
  );

  return {
    id: `grid-s${state.season}-${seedOffset}`,
    rows: chosenRows,
    cols: chosenCols,
    validPidsByCell,
  };
}

/**
 * Pick a memorable target player for "Guess the Legend" (Mystery Player Poeltl-style puzzle).
 */
export function pickMysteryPlayer(state: LeagueState, seedOffset = 0): Player {
  const notable = state.players
    .filter((p) => p.tid >= 0 || p.awards.length > 0 || p.peakOvr >= 58)
    .sort((a, b) => b.peakOvr - a.peakOvr);
  const pool = notable.length > 0 ? notable.slice(0, 45) : state.players;
  const idx = (state.season * 19 + state.day * 7 + seedOffset * 13) % Math.max(1, pool.length);
  return pool[idx] ?? state.players[0];
}

export function evaluateMysteryGuess(target: Player, guess: Player): MysteryClueResult {
  const targetDebut = target.ratingsHistory[0]?.season ?? target.bornYear + target.age;
  const guessDebut = guess.ratingsHistory[0]?.season ?? guess.bornYear + guess.age;

  const targetTeams = new Set<number>([
    ...(target.tid >= 0 ? [target.tid] : []),
    ...target.stats.map((s) => s.tid),
  ]);
  const guessTeams = new Set<number>([
    ...(guess.tid >= 0 ? [guess.tid] : []),
    ...guess.stats.map((s) => s.tid),
  ]);
  let sharedTeam = false;
  for (const tid of targetTeams) {
    if (guessTeams.has(tid)) sharedTeam = true;
  }

  return {
    guess,
    correct: target.pid === guess.pid,
    roleMatch: target.role === guess.role,
    regionMatch: target.region === guess.region,
    ageCmp: guess.age === target.age ? 'exact' : target.age > guess.age ? 'higher' : 'lower',
    ovrCmp:
      guess.peakOvr === target.peakOvr
        ? 'exact'
        : target.peakOvr > guess.peakOvr
          ? 'higher'
          : 'lower',
    debutCmp:
      guessDebut === targetDebut ? 'exact' : targetDebut > guessDebut ? 'higher' : 'lower',
    sharedTeam,
  };
}

/**
 * Dynamically generate Save-History Trivia & Stat Showdowns straight from your league!
 */
export function generateSaveTrivia(state: LeagueState, seedOffset = 0): TriviaQuestion[] {
  const questions: TriviaQuestion[] = [];
  const teamMap = new Map(state.teams.map((t) => [t.tid, t]));
  const activeWithStats = state.players
    .map((p) => ({
      p,
      agg: aggregateStats(p.stats),
      adv: computeAdvancedMetrics(p, p.stats, p.stats),
    }))
    .filter((x) => x.agg.gp >= 3);

  // 1. Champion / Finals MVP question from completed seasons
  if (state.awards.length > 0) {
    const awd = state.awards[seedOffset % state.awards.length];
    const champ = teamMap.get(awd.championTid);
    if (champ) {
      const decoys = state.teams
        .filter((t) => t.tid !== champ.tid)
        .slice(0, 3)
        .map((t) => t.name);
      const opts = [champ.name, ...decoys].sort();
      questions.push({
        id: `triv-champ-${awd.season}`,
        prompt: `Which franchise won the Season ${awd.season} Championship?`,
        options: opts,
        correctIndex: opts.indexOf(champ.name),
        explanation: `${champ.name} captured the Season ${awd.season} trophy!`,
      });
    }
    if (awd.mvp) {
      const decoys = state.players
        .filter((p) => p.pid !== awd.mvp!.pid && p.tid >= 0)
        .sort((a, b) => b.peakOvr - a.peakOvr)
        .slice(0, 3)
        .map((p) => p.ign);
      const opts = [awd.mvp.ign, ...decoys].sort();
      questions.push({
        id: `triv-mvp-${awd.season}`,
        prompt: `Who was named Season ${awd.season} Regular Season MVP?`,
        options: opts,
        correctIndex: opts.indexOf(awd.mvp.ign),
        explanation: `${awd.mvp.ign} won Season ${awd.season} MVP (${awd.mvp.summary}).`,
      });
    }
  }

  // 2. Career VORP leader question
  if (activeWithStats.length >= 4) {
    const byVorp = [...activeWithStats].sort((a, b) => b.adv.vorp - a.adv.vorp);
    const leader = byVorp[0];
    const decoys = byVorp.slice(3, 6).map((x) => x.p.ign);
    const opts = [leader.p.ign, ...decoys].sort();
    questions.push({
      id: `triv-vorp-${state.season}-${seedOffset}`,
      prompt: 'Which player currently leads your league in all-time Career VORP?',
      options: opts,
      correctIndex: opts.indexOf(leader.p.ign),
      explanation: `${leader.p.ign} leads the league with ${leader.adv.vorp.toFixed(2)} Career VORP.`,
    });

    // 3. DPM Leader question
    const byDpm = [...activeWithStats].sort((a, b) => b.agg.dpm - a.agg.dpm);
    const dpmLeader = byDpm[0];
    const dpmDecoys = byDpm.slice(3, 6).map((x) => x.p.ign);
    const dpmOpts = [dpmLeader.p.ign, ...dpmDecoys].sort();
    questions.push({
      id: `triv-dpm-${state.season}-${seedOffset}`,
      prompt: 'Who holds the highest career Damage Per Minute (DPM) in your league?',
      options: dpmOpts,
      correctIndex: dpmOpts.indexOf(dpmLeader.p.ign),
      explanation: `${dpmLeader.p.ign} averages ${Math.round(dpmLeader.agg.dpm)} DPM across ${dpmLeader.agg.gp} games.`,
    });
  }

  // 4. Highest Peak OVR in the league (always available even Day 0!)
  const byOvr = [...state.players].sort((a, b) => b.peakOvr - a.peakOvr);
  if (byOvr.length >= 4) {
    const best = byOvr[0];
    const decoys = byOvr.slice(4, 7).map((p) => p.ign);
    const opts = [best.ign, ...decoys].sort();
    questions.push({
      id: `triv-ovr-${state.season}-${seedOffset}`,
      prompt: 'Who holds the highest Peak OVR rating in your league right now?',
      options: opts,
      correctIndex: opts.indexOf(best.ign),
      explanation: `${best.ign} (${best.role}) reached a peak rating of ${best.peakOvr} OVR.`,
    });
  }

  // 5. Franchise Star Roster Check
  const userStar = state.players
    .filter((p) => p.tid === state.userTid)
    .sort((a, b) => b.ratings.ovr - a.ratings.ovr)[0];
  const userTeam = teamMap.get(state.userTid);
  if (userStar && userTeam) {
    const decoys = state.players
      .filter((p) => p.tid !== state.userTid && p.tid >= 0)
      .slice(0, 3)
      .map((p) => p.ign);
    const opts = [userStar.ign, ...decoys].sort();
    questions.push({
      id: `triv-userstar-${state.season}-${seedOffset}`,
      prompt: `Who is currently the highest-OVR player on ${userTeam.name}?`,
      options: opts,
      correctIndex: opts.indexOf(userStar.ign),
      explanation: `${userStar.ign} leads ${userTeam.name} at ${userStar.ratings.ovr} OVR.`,
    });
  }

  return questions;
}

/**
 * What a puzzle's reward is limited by. Regenerating a puzzle changes the number at the end of its
 * id, so dropping that number leaves one reward per puzzle type per season.
 */
export function puzzleRewardKey(puzzleId: string): string {
  return /^(?:(?:grid|mystery)-s\d+|triv-(?:vorp|dpm|ovr|userstar)-\d+)-\d+$/.test(puzzleId)
    ? puzzleId.replace(/-\d+$/, '')
    : puzzleId;
}

/** Seasons a league must finish before its history puzzles open. */
export const PUZZLE_UNLOCK_SEASONS = 5;

/** Seasons still to finish before puzzles open; 0 once they are open. */
export function seasonsUntilPuzzles(state: LeagueState): number {
  return Math.max(0, PUZZLE_UNLOCK_SEASONS - state.awards.length);
}

/**
 * Award Historian Points and franchise rewards (cash, hype, token pieces) for solving a puzzle.
 */
export function recordPuzzleReward(
  state: LeagueState,
  puzzleId: string,
  pointsEarned: number,
  rewardCashK = 100,
  rewardPieces = 0
): LeagueState {
  if (seasonsUntilPuzzles(state) > 0) return state;
  const next = cloneState(state);
  if (!next.loreProgress) {
    next.loreProgress = {
      points: 0,
      solvedPuzzleIds: [],
      triviaCorrect: 0,
      triviaAttempted: 0,
      streak: 0,
    };
  }
  const rewardKey = puzzleRewardKey(puzzleId);
  if (next.loreProgress.solvedPuzzleIds.some((id) => puzzleRewardKey(id) === rewardKey)) {
    return state;
  }

  next.loreProgress.solvedPuzzleIds.push(puzzleId);
  next.loreProgress.points += pointsEarned;
  next.loreProgress.streak += 1;

  const userTeam = next.teams.find((t) => t.tid === next.userTid);
  if (userTeam && rewardCashK > 0) {
    userTeam.cash += rewardCashK;
    userTeam.hype = Math.min(1, Math.round((userTeam.hype + 0.03) * 100) / 100);
  }
  next.devTokenPieces = (next.devTokenPieces ?? 0) + rewardPieces;

  return next;
}
