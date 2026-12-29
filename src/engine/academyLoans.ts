import { InternationalTeam, LeagueState, Player, TimelineEvent, TransferRecord } from '../types';
import { canAfford, hasBudget } from './budget';
import { cloneState } from './cloneState';
import { leagueOfClub } from './worldLeagues';
import { rosterLock } from './worldsPrep';

const ACADEMY_TID = -3;
const CALL_UP_AGE = 17;
export const LOAN_MAX_DAY = 14;
const MAX_TRANSFER_LOG = 40;

const LEAGUE_MIN_OVR: Record<string, number> = {
  PCS: 28,
  LEC: 36,
  LCK: 42,
  LPL: 42,
};

const LEAGUE_ORDER: Record<string, number> = {
  LCK: 0,
  LPL: 1,
  LEC: 2,
  PCS: 3,
};

export interface LoanLeagueStats {
  form: number;
  ceilingBonus: number;
  maxCap: number;
  devFee: number;
}

export function loanLeagueStats(league: string): LoanLeagueStats {
  if (league === 'LCK' || league === 'LPL') {
    return { form: 0.48, ceilingBonus: 10, maxCap: 70, devFee: 100 };
  }
  if (league === 'LEC') {
    return { form: 0.4, ceilingBonus: 7, maxCap: 67, devFee: 70 };
  }
  return { form: 0.34, ceilingBonus: 5, maxCap: 65, devFee: 40 };
}

function pushLoanLog(state: LeagueState, rec: TransferRecord): void {
  state.transferLog = [...(state.transferLog ?? []), rec].slice(-MAX_TRANSFER_LOG);
}

/** Positive fee = user pays host development fee ($K); negative fee = host pays user rental fee ($K). */
export function loanFee(_state: LeagueState, player: Player, club: InternationalTeam): number {
  const league = leagueOfClub(club.id);
  const phase = club.era?.phase;
  if (
    player.ratings.ovr >= 48 &&
    (league === 'PCS' || phase === 'rebuild' || phase === 'fade' || player.ratings.ovr >= 54)
  ) {
    return -Math.round((40 + Math.min(50, (player.ratings.ovr - 48) * 5)) / 5) * 5;
  }
  return loanLeagueStats(league).devFee;
}

export function loanWindowOpen(state: LeagueState): boolean {
  return (
    state.phase === 'PRESEASON' || (state.phase === 'REGULAR_SEASON' && state.day <= LOAN_MAX_DAY)
  );
}

export function loanProblem(
  state: LeagueState,
  tid: number,
  pid: number,
  clubId: string
): string | undefined {
  const player = state.players.find((p) => p.pid === pid);
  if (!player || player.tid !== ACADEMY_TID || player.academyTid !== tid) {
    return 'Player is not in your academy.';
  }
  if (player.age < CALL_UP_AGE) {
    return `Too young to loan abroad until age ${CALL_UP_AGE}.`;
  }
  if (player.loan) {
    return `Already on loan at ${player.loan.clubName}.`;
  }
  if (!loanWindowOpen(state)) {
    return `Overseas loans close after match day ${LOAN_MAX_DAY}.`;
  }
  const locked = rosterLock(state);
  if (locked) return locked;

  const club = state.internationalRivals?.find((r) => r.id === clubId);
  if (!club) return 'International club not found.';
  if (state.players.some((x) => x.loan?.clubId === clubId && x.loan.season === state.season)) {
    return `${club.name} already hosts a loaned academy player this season.`;
  }

  const league = leagueOfClub(club.id);
  const baseFloor = LEAGUE_MIN_OVR[league] ?? 36;
  const floor =
    club.era?.phase === 'rebuild' || club.era?.phase === 'fade' ? baseFloor - 6 : baseFloor;
  if (player.ratings.ovr < floor) {
    return `Needs at least ${floor} OVR for ${club.name} (${league}).`;
  }

  const team = state.teams.find((t) => t.tid === tid);
  if (!team) return 'Club not found.';
  const fee = loanFee(state, player, club);
  if (fee > 0) {
    const ok = hasBudget(state) ? canAfford(state, tid, fee) : team.cash >= fee;
    if (!ok) return `Not enough cash for the $${fee}K loan fee.`;
  }
  return undefined;
}

export function eligibleLoanClubs(
  state: LeagueState,
  tid: number,
  pid: number
): { club: InternationalTeam; league: string; fee: number }[] {
  const player = state.players.find((p) => p.pid === pid);
  if (!player || !state.internationalRivals) return [];
  return state.internationalRivals
    .filter((club) => loanProblem(state, tid, pid, club.id) === undefined)
    .map((club) => ({
      club,
      league: leagueOfClub(club.id),
      fee: loanFee(state, player, club),
    }))
    .sort((a, b) => (LEAGUE_ORDER[a.league] ?? 9) - (LEAGUE_ORDER[b.league] ?? 9) || a.fee - b.fee);
}

function applyLoanInPlace(state: LeagueState, tid: number, player: Player, club: InternationalTeam): void {
  const team = state.teams.find((t) => t.tid === tid)!;
  const league = leagueOfClub(club.id);
  const fee = loanFee(state, player, club);
  team.cash -= fee;
  player.loan = {
    clubId: club.id,
    clubName: club.name,
    league,
    region: club.region,
    season: state.season,
    fee,
    matchesPlayed: 0,
    wins: 0,
    losses: 0,
  };
  pushLoanLog(state, {
    id: `loan-${state.season}-${player.pid}-${club.id}`,
    season: state.season,
    pid: player.pid,
    ign: player.ign,
    role: player.role,
    ovr: player.ratings.ovr,
    from: `${team.name} Academy`,
    to: `${club.name} (${league})`,
    direction: 'loan',
    fee,
  });
  const ev: TimelineEvent = {
    id: `loan-ev-${state.season}-${player.pid}`,
    season: state.season,
    day: state.day,
    type: 'league',
    text: `${player.ign} joined ${club.name} (${league}) on a season-long academy loan${fee > 0 ? ` ($${fee}K fee)` : fee < 0 ? ` (+$${-fee}K rental income)` : ''}.`,
    pids: [player.pid],
    tids: [tid],
  };
  player.storyline.push(ev);
  if (tid === state.userTid || player.ratings.pot >= 70) state.events.push(ev);
}

export function sendOnLoan(
  state: LeagueState,
  tid: number,
  pid: number,
  clubId: string
): { ok: boolean; error?: string; state: LeagueState } {
  const problem = loanProblem(state, tid, pid, clubId);
  if (problem) return { ok: false, error: problem, state };
  const next = cloneState(state);
  const player = next.players.find((p) => p.pid === pid)!;
  const club = next.internationalRivals!.find((r) => r.id === clubId)!;
  applyLoanInPlace(next, tid, player, club);
  return { ok: true, state: next };
}

export function recallLoan(state: LeagueState, pid: number): LeagueState {
  if (state.phase !== 'PRESEASON' && state.phase !== 'REGULAR_SEASON') return state;
  const next = cloneState(state);
  const player = next.players.find((p) => p.pid === pid);
  if (!player?.loan) return state;
  const loan = player.loan;
  player.lastLoan = {
    season: loan.season,
    league: loan.league,
    clubName: loan.clubName,
    region: loan.region,
    matchesPlayed: loan.matchesPlayed,
    wins: loan.wins,
    losses: loan.losses,
  };
  delete player.loan;
  const ev: TimelineEvent = {
    id: `loan-rec-${next.season}-${player.pid}-${next.day}`,
    season: next.season,
    day: next.day,
    type: 'league',
    text: `Recalled ${player.ign} from loan at ${loan.clubName} (${loan.matchesPlayed} GP).`,
    pids: [player.pid],
    tids: player.academyTid !== undefined ? [player.academyTid] : undefined,
  };
  player.storyline.push(ev);
  if (player.academyTid === next.userTid) next.events.push(ev);
  return next;
}

export function tickLoanMatchDay(state: LeagueState, results: [string, string][]): void {
  if (results.length === 0) return;
  const loaned = state.players.filter((p) => p.loan && p.loan.season === state.season);
  if (loaned.length === 0) return;
  for (const [winnerId, loserId] of results) {
    for (const p of loaned) {
      const loan = p.loan!;
      if (loan.clubId === winnerId) {
        loan.matchesPlayed += 1;
        loan.wins += 1;
      } else if (loan.clubId === loserId) {
        loan.matchesPlayed += 1;
        loan.losses += 1;
      }
    }
  }
}

export function concludeSeasonLoans(state: LeagueState): void {
  for (const p of state.players) {
    if (!p.loan || p.loan.season > state.season) continue;
    const loan = p.loan;
    p.lastLoan = {
      season: loan.season,
      league: loan.league,
      clubName: loan.clubName,
      region: loan.region,
      matchesPlayed: loan.matchesPlayed,
      wins: loan.wins,
      losses: loan.losses,
    };
    delete p.loan;
    p.academySeason = state.season;
    const ev: TimelineEvent = {
      id: `loan-end-${state.season}-${p.pid}`,
      season: state.season,
      day: state.day,
      type: 'league',
      text: `${p.ign} returned from loan at ${loan.clubName} (${loan.league}): ${loan.matchesPlayed} GP (${loan.wins}–${loan.losses}).`,
      pids: [p.pid],
      tids: p.academyTid !== undefined ? [p.academyTid] : undefined,
    };
    p.storyline.push(ev);
    if (p.academyTid === state.userTid) state.events.push(ev);
  }
}

const AI_LOAN_RESERVE = 300;
const MAX_AI_LOANS_PER_SEASON = 2;

export function aiAcademyLoans(state: LeagueState): void {
  if (!loanWindowOpen(state) || !state.internationalRivals?.length) return;
  let sent = 0;
  for (const team of state.teams) {
    if (sent >= MAX_AI_LOANS_PER_SEASON) break;
    if (team.tid === state.userTid && !state.settings.spectatorMode) continue;
    const kids = state.players
      .filter(
        (p) =>
          p.tid === ACADEMY_TID &&
          p.academyTid === team.tid &&
          p.age >= CALL_UP_AGE &&
          !p.loan &&
          p.ratings.pot >= 68 &&
          p.ratings.ovr >= 35
      )
      .sort((a, b) => b.ratings.pot - a.ratings.pot);
    for (const kid of kids) {
      if (sent >= MAX_AI_LOANS_PER_SEASON) break;
      const options = eligibleLoanClubs(state, team.tid, kid.pid).filter((opt) => {
        if (opt.fee <= 0) return true;
        return hasBudget(state)
          ? canAfford(state, team.tid, opt.fee + AI_LOAN_RESERVE)
          : team.cash >= opt.fee + AI_LOAN_RESERVE;
      });
      if (!options[0]) continue;
      applyLoanInPlace(state, team.tid, kid, options[0].club);
      sent += 1;
    }
  }
}
