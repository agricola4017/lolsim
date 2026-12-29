import {
  InternationalTeam,
  IntlTransferOffer,
  LeagueState,
  Player,
  ROLES,
  Team,
  TimelineEvent,
  TransferRecord,
} from '../types';
import { canAfford, hasBudget, spendable } from './budget';
import { cloneState } from './cloneState';
import { isCornerstone } from './decisions';
import { applyImportRamp, canAiSignImport, residencyBloc } from './imports';
import { ensureInternationalRivals } from './international';
import {
  dropDepartedDevSlots,
  firstContractSeason,
  generatePlayer,
  getTeamPayroll,
  NEW_ARRIVAL_SLOT,
  tidyRoster,
} from './league';
import { calcContractDemand, getTeamStarters } from './ratings';
import { rivalsAnswer } from './rivalClubs';
import { isStar, nextRivalPid } from './rivalStars';
import { leagueOfClub } from './worldLeagues';
import { rosterLock } from './worldsPrep';

export const ABROAD_TID = -4;
const MAX_TRANSFER_LOG = 40;
const AI_BUYOUT_RESERVE = 300;
const MAX_WINTER_FAS = 6;
const MIN_WINTER_FAS = 4;
/** A winter free agent from abroad is targeted at least this far below an average home starter. */
const WINTER_FA_GAP = 2;
const MAX_AI_BUYOUTS = 1;
const MAX_AI_EXPORTS = 2;

export function pushTransferLog(state: LeagueState, rec: TransferRecord): void {
  state.transferLog = [...(state.transferLog ?? []), rec].slice(-MAX_TRANSFER_LOG);
}

export function ensureRivalYear(club: InternationalTeam, nextSeason: number): NonNullable<InternationalTeam['year']> {
  if (club.year?.season !== nextSeason) {
    const avg = Math.round(
      club.starters.reduce((sum, p) => sum + p.ratings.ovr, 0) / Math.max(1, club.starters.length)
    );
    club.year = { season: nextSeason, was: avg, joined: [], left: [] };
  }
  return club.year;
}

function round5(amount: number): number {
  return Math.max(50, Math.round(amount / 5) * 5);
}

function ignsInUse(state: LeagueState): Set<string> {
  return new Set(
    [...state.players, ...(state.internationalRivals ?? []).flatMap((r) => r.starters)].map((p) =>
      p.ign.toLowerCase()
    )
  );
}

function activeWorldsStarKeys(state: LeagueState): { pids: Set<number>; igns: Set<string> } {
  const pids = new Set<number>();
  const igns = new Set<string>();
  const ws = state.seasonEvents?.star;
  if (ws) {
    pids.add(ws.pid);
    if (ws.originRivalPid !== undefined) pids.add(ws.originRivalPid);
    igns.add(ws.ign.toLowerCase());
  }
  return { pids, igns };
}

function isExcludedByWorldsStar(state: LeagueState, p: Player): boolean {
  const { pids, igns } = activeWorldsStarKeys(state);
  return pids.has(p.pid) || (p.originRivalPid !== undefined && pids.has(p.originRivalPid)) || igns.has(p.ign.toLowerCase());
}

export function abroadBuyoutFee(state: LeagueState, club: InternationalTeam, player: Player): number {
  const base = calcContractDemand(player, state.settings.minContract, state.settings.maxContract).amount;
  const star = isStar(club, player);
  const phase = club.era?.phase ?? 'fade';
  const mult = star ? 1.8 : phase === 'rebuild' ? 0.85 : phase === 'fade' ? 1.0 : 1.4;
  return round5(base * mult);
}

export function isAbroadTargetAvailable(
  state: LeagueState,
  club: InternationalTeam,
  player: Player
): { available: boolean; reason?: string } {
  if (isExcludedByWorldsStar(state, player)) {
    return { available: false, reason: 'Featured in the Worlds Star auction.' };
  }
  if (player.ratings.season === state.season + 1) {
    return { available: false, reason: 'Already moved or replaced this winter.' };
  }
  const phase = club.era?.phase ?? 'fade';
  const contending = phase === 'peak' || phase === 'rise';
  if (isStar(club, player) && contending) {
    return { available: false, reason: 'Franchise star — not for sale during a contention window.' };
  }
  if (contending && player.age < 24 && player.ratings.ovr >= 68) {
    return { available: false, reason: 'Core young starter on a contending club.' };
  }
  return { available: true };
}

export interface AbroadTarget {
  club: InternationalTeam;
  league: string;
  player: Player;
  fee: number;
  demand: { amount: number; years: number };
  available: boolean;
  reason?: string;
}

export function abroadTargets(state: LeagueState): AbroadTarget[] {
  const rivals = state.internationalRivals ?? [];
  const list: AbroadTarget[] = [];
  for (const club of rivals) {
    const league = leagueOfClub(club.id);
    for (const player of club.starters) {
      const { available, reason } = isAbroadTargetAvailable(state, club, player);
      const demand = calcContractDemand(player, state.settings.minContract, state.settings.maxContract);
      list.push({
        club,
        league,
        player,
        fee: abroadBuyoutFee(state, club, player),
        demand,
        available,
        reason,
      });
    }
  }
  return list.sort(
    (a, b) => Number(b.available) - Number(a.available) || b.player.ratings.ovr - a.player.ratings.ovr
  );
}

export function abroadTransferProblem(
  state: LeagueState,
  tid: number,
  clubId: string,
  rivalPid: number,
  customSalary?: number
): string | undefined {
  if (state.phase !== 'FREE_AGENCY') {
    return 'Cross-region buyouts are only open during the Winter Transfer Window (Free Agency).';
  }
  const locked = rosterLock(state);
  if (locked) return locked;
  const team = state.teams.find((t) => t.tid === tid);
  if (!team) return 'Club not found.';
  if (team.intlBuyoutSeason === state.season) {
    return 'You already completed a cross-region buyout this winter.';
  }
  const club = state.internationalRivals?.find((r) => r.id === clubId);
  if (!club) return 'International club not found.';
  const player = club.starters.find((s) => s.pid === rivalPid);
  if (!player) return 'Player is no longer on that club.';

  const avail = isAbroadTargetAvailable(state, club, player);
  if (!avail.available) return avail.reason ?? 'Player is not available.';

  if (
    state.intlDeclined?.some(
      (d) => d.season === state.season && d.clubId === clubId && d.pid === rivalPid
    )
  ) {
    return `${player.ign} already turned down your offer this winter.`;
  }

  const fee = abroadBuyoutFee(state, club, player);
  const ask =
    customSalary ??
    calcContractDemand(player, state.settings.minContract, state.settings.maxContract).amount;
  const feeOk = hasBudget(state) ? spendable(state, tid) >= fee : team.cash >= fee;
  if (!feeOk) return `Not enough cash for the $${fee}K buyout fee.`;
  if (!canAfford(state, tid, fee + ask)) {
    return `Not enough cash for the $${fee}K fee plus $${ask}K salary.`;
  }
  const { capType, salaryCap } = state.settings;
  if (capType === 'hard' && getTeamPayroll(state, tid) + ask > salaryCap) {
    return 'Over the hard salary cap.';
  }
  return undefined;
}

function executeAbroadBuyoutInPlace(
  state: LeagueState,
  team: Team,
  club: InternationalTeam,
  rivalPid: number,
  opts?: { customAmount?: number; customYears?: number }
): Player {
  const slot = club.starters.findIndex((s) => s.pid === rivalPid);
  const starter = club.starters[slot];
  const league = leagueOfClub(club.id);
  const fee = abroadBuyoutFee(state, club, starter);
  const demand = calcContractDemand(starter, state.settings.minContract, state.settings.maxContract);
  const amount = opts?.customAmount ?? demand.amount;
  const years = opts?.customYears ?? demand.years;

  team.cash -= fee;
  team.intlBuyoutSeason = state.season;

  // Case A: returning PRL player already tracked in state.players with ABROAD_TID
  let arriving = state.players.find((p) => p.tid === ABROAD_TID && p.pid === rivalPid);
  if (arriving) {
    arriving.tid = team.tid;
    delete arriving.abroadClubId;
    arriving.rosterSlot = NEW_ARRIVAL_SLOT;
    arriving.yearsWithTeam = 0;
    arriving.yearsStarted = 0;
    arriving.age = starter.age;
    arriving.ratings = structuredClone(starter.ratings);
    arriving.peakOvr = Math.max(arriving.peakOvr, starter.ratings.ovr);
  } else {
    // Case B: native abroad starter — always mint fresh nextPid++ (never insert 800_000+ PIDs!)
    const freshPid = state.nextPid++;
    arriving = {
      ...structuredClone(starter),
      pid: freshPid,
      originRivalPid: starter.pid,
      tid: team.tid,
      rosterSlot: NEW_ARRIVAL_SLOT,
      yearsWithTeam: 0,
      fromAbroad: {
        clubId: club.id,
        clubName: club.name,
        league,
        season: state.season,
      },
    };
    state.players.push(arriving);
    if (state.scouted?.includes(starter.pid)) state.scouted = [...state.scouted, freshPid];
  }

  arriving.contract = { amount, exp: firstContractSeason(state) + years - 1 };
  applyImportRamp(state, arriving, team);

  const replacement = generatePlayer({
    pid: nextRivalPid(state.internationalRivals!),
    season: state.season + 1,
    role: ROLES[slot] ?? starter.role,
    region: club.region,
    age: 18 + Math.floor(Math.random() * 4),
    targetOvr: Math.max(46, starter.ratings.ovr - 5),
    tid: -1,
    rosterSlot: slot,
    champions: state.champions,
    settings: state.settings,
    usedIgns: ignsInUse(state),
  });
  club.starters[slot] = replacement;
  if (isStar(club, starter)) delete club.star;

  const year = ensureRivalYear(club, state.season + 1);
  year.left.push({ ign: starter.ign, club: team.name });
  year.joined.push({ ign: replacement.ign });

  pushTransferLog(state, {
    id: `tx-in-${state.season}-${arriving.pid}`,
    season: state.season,
    pid: arriving.pid,
    ign: arriving.ign,
    role: arriving.role,
    ovr: arriving.ratings.ovr,
    from: `${club.name} (${league})`,
    to: team.name,
    direction: 'in',
    fee,
  });

  const ev: TimelineEvent = {
    id: `tx-ev-${state.season}-${arriving.pid}`,
    season: state.season,
    day: state.day,
    type: 'signing',
    text: `${team.name} bought out ${arriving.ign} (${arriving.role}, ${arriving.ratings.ovr} OVR) from ${club.name} (${league}) for $${fee}K (${years}yr / $${amount}K).`,
    pids: [arriving.pid],
    tids: [team.tid],
  };
  arriving.storyline.push(ev);
  state.events.push(ev);
  tidyRoster(state, team.tid);
  return arriving;
}

export function buyOutAbroadPlayer(
  state: LeagueState,
  tid: number,
  clubId: string,
  rivalPid: number,
  opts?: { customAmount?: number; customYears?: number; skipRivalAnswer?: boolean }
): { ok: boolean; error?: string; pid?: number; state: LeagueState } {
  const problem = abroadTransferProblem(state, tid, clubId, rivalPid, opts?.customAmount);
  if (problem) return { ok: false, error: problem, state };
  const next = cloneState(state);
  const team = next.teams.find((t) => t.tid === tid)!;
  const club = next.internationalRivals!.find((r) => r.id === clubId)!;
  const arriving = executeAbroadBuyoutInPlace(next, team, club, rivalPid, opts);
  if (tid === next.userTid && !next.settings.spectatorMode && !opts?.skipRivalAnswer) {
    rivalsAnswer(next);
  }
  return { ok: true, pid: arriving.pid, state: next };
}

/** Open the winter transfer market at RESIGNING -> FREE_AGENCY: 4-6 expiring abroad starters enter FA. */
export function openWinterMarket(state: LeagueState): void {
  if (state.winterMarketSeason === state.season) return;
  state.winterMarketSeason = state.season;
  const rivals = ensureInternationalRivals(state);
  const targetCount = MIN_WINTER_FAS + Math.floor(Math.random() * (MAX_WINTER_FAS - MIN_WINTER_FAS + 1));

  // Clubs abroad are stronger than this league's. If their best came over free every winter, ratings
  // here would climb year after year, so prefer players at or below the level of this league.
  const home = state.players.filter((p) => p.tid >= 0 && p.rosterSlot < 5);
  const ceiling =
    home.reduce((sum, p) => sum + p.ratings.ovr, 0) / Math.max(1, home.length) - WINTER_FA_GAP;
  const targetOvr = Math.min(56, ceiling);
  const winterScore = (p: Player) =>
    Math.abs(p.ratings.ovr - targetOvr) -
    (p.age >= 25 ? 2 : 0) +
    (p.ratings.ovr > Math.max(58, ceiling) ? (p.ratings.ovr - Math.max(58, ceiling)) * 3 : 0);

  const candidates = rivals
    .filter((club) => club.era?.phase === 'fade' || club.era?.phase === 'rebuild')
    .flatMap((club) =>
      club.starters
        .filter(
          (s) =>
            !isStar(club, s) &&
            !isExcludedByWorldsStar(state, s) &&
            s.ratings.season !== state.season + 1
        )
        .map((starter, _, __) => ({ club, starter, slot: club.starters.indexOf(starter) }))
    )
    .sort(
      (a, b) =>
        winterScore(a.starter) - winterScore(b.starter) ||
        a.starter.ratings.ovr - b.starter.ratings.ovr
    );

  const usedClubs = new Set<string>();
  const used = ignsInUse(state);
  let added = 0;

  for (const { club, starter, slot } of candidates) {
    if (added >= targetCount) break;
    if (usedClubs.has(club.id)) continue;
    usedClubs.add(club.id);

    const league = leagueOfClub(club.id);
    const returning = state.players.find((p) => p.tid === ABROAD_TID && p.pid === starter.pid);
    if (returning) {
      returning.tid = -1;
      delete returning.abroadClubId;
      returning.rosterSlot = 5;
      returning.yearsWithTeam = 0;
      returning.yearsStarted = 0;
      returning.age = starter.age;
      returning.ratings = { ...structuredClone(starter.ratings), season: state.season + 1 };
      returning.contract = {
        amount: calcContractDemand(returning, state.settings.minContract, state.settings.maxContract).amount,
        exp: state.season,
      };
      returning.fromAbroad = { clubId: club.id, clubName: club.name, league, season: state.season };
    } else {
      const freshPid = state.nextPid++;
      const nextRatings = { ...structuredClone(starter.ratings), season: state.season + 1 };
      const fa: Player = {
        ...structuredClone(starter),
        pid: freshPid,
        originRivalPid: starter.pid,
        tid: -1,
        rosterSlot: 5,
        yearsWithTeam: 0,
        ratings: nextRatings,
        ratingsHistory: [{ ...nextRatings }],
        fromAbroad: { clubId: club.id, clubName: club.name, league, season: state.season },
      };
      fa.contract = {
        amount: calcContractDemand(fa, state.settings.minContract, state.settings.maxContract).amount,
        exp: state.season,
      };
      fa.storyline.push({
        id: `wfa-${state.season}-${freshPid}`,
        season: state.season,
        day: state.day,
        type: 'league',
        text: `Became a free agent after leaving ${club.name} (${league}).`,
        pids: [freshPid],
      });
      state.players.push(fa);
      if (state.scouted?.includes(starter.pid)) state.scouted = [...state.scouted, freshPid];
    }

    const rep = generatePlayer({
      pid: nextRivalPid(rivals),
      season: state.season + 1,
      role: ROLES[slot] ?? starter.role,
      region: club.region,
      age: 18 + Math.floor(Math.random() * 4),
      targetOvr: Math.max(46, starter.ratings.ovr - 4),
      tid: -1,
      rosterSlot: slot,
      champions: state.champions,
      settings: state.settings,
      usedIgns: used,
    });
    club.starters[slot] = rep;
    const year = ensureRivalYear(club, state.season + 1);
    year.left.push({ ign: starter.ign, club: 'Free Agency' });
    year.joined.push({ ign: rep.ign });
    added += 1;
  }

  if (added > 0) {
    state.events.push({
      id: `winter-open-${state.season}`,
      season: state.season,
      day: state.day,
      type: 'league',
      text: `Winter Transfer Window is open: ${added} international free agents from abroad entered free agency, and direct cross-region buyouts are live.`,
    });
  }
}

function movePrlPlayerAbroadInPlace(
  state: LeagueState,
  seller: Team | undefined,
  player: Player,
  club: InternationalTeam,
  fee: number
): void {
  const league = leagueOfClub(club.id);
  const slot = Math.max(0, ROLES.indexOf(player.role));
  const displaced = club.starters[slot];
  if (seller) {
    seller.cash += fee;
    dropDepartedDevSlots(state, seller.tid);
  }
  const prevTid = player.tid;
  player.tid = ABROAD_TID;
  player.abroadClubId = club.id;
  player.rosterSlot = slot;
  player.yearsWithTeam = 0;
  player.yearsStarted = 0;
  player.tradeRequested = false;

  const clone: Player = {
    ...structuredClone(player),
    tid: -1,
    rosterSlot: slot,
    ratings: { ...player.ratings, season: state.season + 1 },
  };
  club.starters[slot] = clone;
  const year = ensureRivalYear(club, state.season + 1);
  year.joined.push({ ign: player.ign, club: seller?.name ?? 'Free Agency' });
  if (displaced) year.left.push({ ign: displaced.ign });

  pushTransferLog(state, {
    id: `tx-out-${state.season}-${player.pid}`,
    season: state.season,
    pid: player.pid,
    ign: player.ign,
    role: player.role,
    ovr: player.ratings.ovr,
    from: seller?.name ?? 'Free Agency',
    to: `${club.name} (${league})`,
    direction: 'out',
    fee,
  });

  const ev: TimelineEvent = {
    id: `abroad-move-${state.season}-${player.pid}`,
    season: state.season,
    day: state.day,
    type: 'trade',
    text: `${player.ign} transferred${seller ? ` from ${seller.name}` : ''} to ${club.name} (${league})${fee > 0 ? ` for $${fee}K` : ''}.`,
    pids: [player.pid],
    tids: prevTid >= 0 ? [prevTid] : undefined,
  };
  player.storyline.push(ev);
  state.events.push(ev);
  if (prevTid >= 0) tidyRoster(state, prevTid);
}

/** At end of FREE_AGENCY: 1-2 AI contenders buy from abroad; 1-2 AI rebuilders sell a starter abroad. */
export function runAiCrossRegionBuyouts(state: LeagueState): void {
  if (!state.internationalRivals?.length) return;
  const isUser = (tid: number) => tid === state.userTid && !state.settings.spectatorMode;

  let buys = 0;
  for (const team of state.teams) {
    if (buys >= MAX_AI_BUYOUTS) break;
    if (isUser(team.tid) || team.strategy !== 'win_now' || team.intlBuyoutSeason === state.season) continue;
    const starters = getTeamStarters(state.players, team.tid);
    const bestOpt = abroadTargets(state)
      .filter((t) => t.available)
      .map((t) => {
        const current = starters[ROLES.indexOf(t.player.role)];
        const gain = t.player.ratings.ovr - (current?.ratings.ovr ?? 0);
        return { ...t, current, gain };
      })
      .filter(
        (t) =>
          t.gain >= 6 &&
          canAiSignImport(state, team, t.player, t.current) &&
          abroadTransferProblem(state, team.tid, t.club.id, t.player.pid) === undefined &&
          (hasBudget(state)
            ? spendable(state, team.tid) >= t.fee + t.demand.amount + AI_BUYOUT_RESERVE
            : team.cash >= t.fee + t.demand.amount + AI_BUYOUT_RESERVE)
      )
      .sort((a, b) => b.gain - a.gain)[0];
    if (!bestOpt) continue;
    executeAbroadBuyoutInPlace(state, team, bestOpt.club, bestOpt.player.pid);
    buys += 1;
  }

  let exports = 0;
  const buyers = state.internationalRivals.filter(
    (r) => r.era?.phase === 'peak' || r.era?.phase === 'rise'
  );
  for (const seller of state.teams) {
    if (exports >= MAX_AI_EXPORTS) break;
    if (isUser(seller.tid) || seller.strategy !== 'rebuild_5y') continue;
    const roster = state.players.filter((p) => p.tid === seller.tid);
    if (roster.length <= 5) continue;
    const candidate = roster
      .filter(
        (p) =>
          p.rosterSlot < 5 &&
          p.ratings.ovr >= 60 &&
          p.age >= 23 &&
          !p.locked &&
          !isCornerstone(state, p)
      )
      .sort((a, b) => b.ratings.ovr - a.ratings.ovr)[0];
    if (!candidate) continue;
    const slot = ROLES.indexOf(candidate.role);
    const club = buyers
      .filter((r) => r.starters[slot] && r.starters[slot].ratings.season !== state.season + 1)
      .filter((r) => candidate.ratings.ovr > r.starters[slot].ratings.ovr)
      .sort((a, b) => Number(residencyBloc(a.region) === residencyBloc(candidate.region)) - Number(residencyBloc(b.region) === residencyBloc(candidate.region)) || a.starters[slot].ratings.ovr - b.starters[slot].ratings.ovr)[0];
    if (!club) continue;
    const fee = round5(
      calcContractDemand(candidate, state.settings.minContract, state.settings.maxContract).amount * 1.25
    );
    movePrlPlayerAbroadInPlace(state, seller, candidate, club, fee);
    exports += 1;
  }
}

export function generateIntlBids(state: LeagueState): void {
  if (state.settings.spectatorMode || !state.internationalRivals?.length) return;
  if (state.intlBid?.season === state.season) return;

  const userPlayers = state.players.filter(
    (p) =>
      p.tid === state.userTid &&
      p.rosterSlot < 5 &&
      p.ratings.ovr >= 58 &&
      !p.locked &&
      !isCornerstone(state, p)
  );
  if (userPlayers.length === 0) return;

  const buyers = state.internationalRivals.filter(
    (r) => r.era?.phase === 'peak' || r.era?.phase === 'rise'
  );
  if (buyers.length === 0) return;

  let best: { player: Player; club: InternationalTeam; score: number; reason: string } | undefined;
  for (const player of userPlayers) {
    const slot = ROLES.indexOf(player.role);
    for (const club of buyers) {
      const cur = club.starters[slot];
      if (!cur || cur.ratings.season === state.season + 1) continue;
      if (player.ratings.ovr <= cur.ratings.ovr) continue;
      const sameBloc = residencyBloc(player.region) === residencyBloc(club.region);
      const unhappy = (player.happiness ?? 65) < 55 || Boolean(player.tradeRequested);
      const underContract = player.contract.exp > state.season;
      const score =
        (player.ratings.ovr - cur.ratings.ovr) +
        (sameBloc ? 6 : 0) +
        (unhappy ? 5 : 0) +
        (underContract ? 2 : 0);
      if (!best || score > best.score) {
        const reason = sameBloc
          ? `Wants to bring ${player.ign} back to their home region.`
          : unhappy
            ? `${player.ign} is open to a fresh start abroad.`
            : `Looking for a proven ${player.role} upgrade for Worlds contention.`;
        best = { player, club, score, reason };
      }
    }
  }
  if (!best) return;
  const highPriority =
    residencyBloc(best.player.region) === residencyBloc(best.club.region) ||
    (best.player.happiness ?? 65) < 55;
  if (!highPriority && Math.random() > 0.65) return;

  const demand = calcContractDemand(
    best.player,
    state.settings.minContract,
    state.settings.maxContract
  ).amount;
  const offer: IntlTransferOffer = {
    season: state.season,
    pid: best.player.pid,
    clubId: best.club.id,
    league: leagueOfClub(best.club.id),
    fee: round5(demand * 1.35),
    reason: best.reason,
  };
  state.intlBid = offer;
}

export function openIntlBid(
  state: LeagueState
): { offer: IntlTransferOffer; player: Player; club: InternationalTeam } | undefined {
  const offer = state.intlBid;
  if (!offer || offer.season !== state.season || state.settings.spectatorMode) return undefined;
  if (state.phase !== 'RESIGNING' && state.phase !== 'FREE_AGENCY') return undefined;
  const player = state.players.find((p) => p.pid === offer.pid && p.tid === state.userTid);
  const club = state.internationalRivals?.find((r) => r.id === offer.clubId);
  if (!player || !club) return undefined;
  return { offer, player, club };
}

export function answerIntlBid(state: LeagueState, accept: boolean): LeagueState {
  const next = cloneState(state);
  const open = openIntlBid(next);
  delete next.intlBid;
  if (!open) return next;

  const { offer, player, club } = open;
  if (!accept) {
    const sameBloc = residencyBloc(player.region) === residencyBloc(club.region);
    if (sameBloc || (player.happiness ?? 65) < 60) {
      player.happiness = Math.max(0, (player.happiness ?? 65) - 6);
      player.storyline.push({
        id: `intl-rej-${next.season}-${player.pid}`,
        season: next.season,
        day: next.day,
        type: 'league',
        text: `Was disappointed after a transfer bid from ${club.name} (${offer.league}) was rejected.`,
        pids: [player.pid],
        tids: [next.userTid],
      });
    }
    return next;
  }

  const userTeam = next.teams.find((t) => t.tid === next.userTid);
  movePrlPlayerAbroadInPlace(next, userTeam, player, club, offer.fee);
  return next;
}

export function settleIntlBid(state: LeagueState): void {
  delete state.intlBid;
}

/** Attempt to sign an unsigned PRL free agent into an abroad club's opening. Used by evolveInternationalRivals. */
export function tryRecruitPrlFreeAgentAbroad(
  state: LeagueState,
  club: InternationalTeam,
  slot: number,
  targetOvr: number,
  draftPool: Set<number>
): Player | undefined {
  const role = ROLES[slot];
  const fa = state.players
    .filter(
      (p) =>
        p.tid === -1 &&
        !draftPool.has(p.pid) &&
        !p.legend &&
        !p.locked &&
        p.ratings.season <= state.season &&
        p.role === role &&
        p.ratings.ovr >= 55 &&
        p.ratings.ovr >= targetOvr - 4 &&
        p.age <= 27
    )
    .sort((a, b) => b.ratings.ovr - a.ratings.ovr)[0];
  if (!fa) return undefined;
  const league = leagueOfClub(club.id);
  fa.tid = ABROAD_TID;
  fa.abroadClubId = club.id;
  fa.rosterSlot = slot;
  fa.yearsWithTeam = 0;
  fa.yearsStarted = 0;
  const clone: Player = {
    ...structuredClone(fa),
    tid: -1,
    rosterSlot: slot,
    ratings: { ...fa.ratings, season: state.season + 1 },
  };
  pushTransferLog(state, {
    id: `tx-fa-out-${state.season}-${fa.pid}`,
    season: state.season,
    pid: fa.pid,
    ign: fa.ign,
    role: fa.role,
    ovr: fa.ratings.ovr,
    from: 'Free Agency',
    to: `${club.name} (${league})`,
    direction: 'out',
    fee: 0,
  });
  return clone;
}

export interface IntlSaleBid {
  club: InternationalTeam;
  league: string;
  fee: number;
  upgrade: number;
  sameBloc: boolean;
  reason: string;
}

/**
 * List one of the user's players on the international transfer market during Free Agency.
 * Returns up to 3 interested overseas clubs with buyout fee bids.
 */
export function shopPlayerAbroad(state: LeagueState, pid: number): IntlSaleBid[] {
  if (state.phase !== 'FREE_AGENCY' || state.settings.spectatorMode) return [];
  if (!state.internationalRivals?.length) return [];
  const roster = state.players.filter((p) => p.tid === state.userTid);
  if (roster.length <= 5) return [];
  const player = roster.find((p) => p.pid === pid);
  if (!player || player.locked) return [];

  const slot = Math.max(0, ROLES.indexOf(player.role));
  const demand = calcContractDemand(
    player,
    state.settings.minContract,
    state.settings.maxContract
  ).amount;

  const bids: IntlSaleBid[] = [];
  for (const club of state.internationalRivals) {
    const cur = club.starters[slot];
    if (!cur || cur.ratings.season === state.season + 1) continue;
    const upgrade = player.ratings.ovr - cur.ratings.ovr;
    const sameBloc = residencyBloc(player.region) === residencyBloc(club.region);
    const phase = club.era?.phase ?? 'fade';
    const youthProspect =
      player.age <= 21 &&
      player.ratings.pot >= cur.ratings.ovr + 4 &&
      (phase === 'rebuild' || phase === 'rise');
    const interested =
      upgrade >= 1 ||
      (upgrade >= -2 && sameBloc && player.ratings.ovr >= 54) ||
      youthProspect;
    if (!interested) continue;

    let mult = 0.95;
    if (upgrade >= 1) mult += Math.min(0.45, upgrade * 0.08);
    else if (youthProspect) mult += 0.1;
    else mult -= 0.1;
    if (sameBloc) mult += 0.12;
    if (phase === 'peak' || phase === 'rise') mult += 0.12;
    if (player.contract.exp > state.season) mult += 0.08;
    const fee = Math.max(40, Math.round((demand * Math.max(0.65, Math.min(1.55, mult))) / 5) * 5);

    const reason =
      upgrade >= 1
        ? `Clear ${player.role} upgrade (+${upgrade} OVR) for ${club.name}.`
        : youthProspect
          ? `Long-term ${player.role} prospect (${player.ratings.pot} POT) for a ${phase === 'rebuild' ? 'rebuilding' : 'rising'} club.`
          : `Home-region ${player.role} depth target.`;

    bids.push({
      club,
      league: leagueOfClub(club.id),
      fee,
      upgrade,
      sameBloc,
      reason,
    });
  }

  return bids
    .sort((a, b) => b.fee - a.fee || b.upgrade - a.upgrade || a.club.name.localeCompare(b.club.name))
    .slice(0, 3);
}

/** Accept an overseas club's bid for a user player listed abroad during Free Agency. */
export function acceptAbroadSale(
  state: LeagueState,
  pid: number,
  clubId: string
): { ok: boolean; state: LeagueState; fee?: number; clubName?: string; error?: string } {
  const bids = shopPlayerAbroad(state, pid);
  const bid = bids.find((b) => b.club.id === clubId);
  if (!bid) {
    return { ok: false, state, error: 'That overseas offer is no longer available.' };
  }
  const next = cloneState(state);
  const seller = next.teams.find((t) => t.tid === next.userTid);
  const player = next.players.find((p) => p.pid === pid && p.tid === next.userTid);
  const club = next.internationalRivals?.find((r) => r.id === clubId);
  if (!seller || !player || !club) {
    return { ok: false, state, error: 'Player or club could not be found.' };
  }
  movePrlPlayerAbroadInPlace(next, seller, player, club, bid.fee);
  if (next.intlBid?.season === next.season && (next.intlBid.pid === pid || next.intlBid.clubId === clubId)) {
    delete next.intlBid;
  }
  return { ok: true, state: next, fee: bid.fee, clubName: club.name };
}
