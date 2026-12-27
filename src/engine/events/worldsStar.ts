import { LeagueState, Player, Region, ROLES, Team, TimelineEvent } from '../../types';
import { TEXT } from '../../data/seasonEventText';
import { withSeed } from '../../utils/seededRandom';
import { MAX_AI_ROSTER } from '../aiStrategy';
import { recordPromise } from '../frontOffice';
import { applyImportRamp, canAiSignImport } from '../imports';
import { calcContractDemand } from '../ratings';
import { nextRivalPid, restlessStar } from '../rivalStars';
import { leagueOfClub } from '../worldLeagues';
import { Ctx, EventModule, starters } from './common';

const EVERY = 3;
const CONTRACT_YEARS = 2;
/** What the user's bid offers over the asking price. AI clubs offer up to a fifth more. */
export const USER_PREMIUM = 0.15;
const AI_PREMIUM = 0.2;
const AI_BIDDERS = 2;
const AI_RESERVE = 250;

const bidFor = (ask: number) => Math.round(ask * (1 + USER_PREMIUM));

function canTake(ctx: Ctx, team: Team, amount: number): boolean {
  return (
    ctx.state.players.filter((p) => p.tid === team.tid).length < MAX_AI_ROSTER &&
    ctx.tools.fitsCap(ctx.state, team.tid, amount)
  );
}

/** The clubs the player would most improve, among those who can pay. */
function aiBids(ctx: Ctx, star: Player, ask: number): { tid: number; amount: number }[] {
  const slot = ROLES.indexOf(star.role);
  return ctx.state.teams
    .filter((t) => ctx.isAi(t.tid))
    .map((t) => ({ t, gain: star.ratings.ovr - (starters(ctx.state, t.tid)[slot]?.ratings.ovr ?? 0) }))
    .filter(({ t, gain }) => gain > 0 && canTake(ctx, t, ask + AI_RESERVE) && canAiSignImport(ctx.state, t, star, starters(ctx.state, t.tid)[slot]))
    .sort((a, b) => b.gain - a.gain || a.t.tid - b.t.tid)
    .slice(0, AI_BIDDERS)
    .map(({ t }) => ({ tid: t.tid, amount: Math.round(ask * (1 + ctx.roll('bid', t.tid) * AI_PREMIUM)) }));
}

/** The highest offer wins. With none the star waits in free agency. */
function sign(ctx: Ctx, userBid: boolean): void {
  const star = ctx.se.star;
  if (!star) return;
  delete ctx.se.star;
  const state = ctx.state;
  const ask = star.contract.amount;
  const bids = aiBids(ctx, star, ask);
  const userTid = state.userTid;
  // Checked now, so the user can make room after hearing about the star
  const covered = userBid && canTake(ctx, ctx.team(userTid), bidFor(ask));
  if (covered) bids.push({ tid: userTid, amount: bidFor(ask) });
  else if (userBid) ctx.story('worldsStar', TEXT.worldsStar.uncovered(star.ign), userTid);
  const best = bids.sort((a, b) => b.amount - a.amount || Number(b.tid === userTid) - Number(a.tid === userTid))[0];
  state.players.push(star);
  if (!best) {
    ctx.story('worldsStar', TEXT.worldsStar.unsigned(star.ign));
    return;
  }
  const team = ctx.team(best.tid);
  star.tid = best.tid;
  star.rosterSlot = 99;
  star.contract = { amount: best.amount, exp: state.season + CONTRACT_YEARS };
  applyImportRamp(state, star, team);
  const event: TimelineEvent = {
    id: `star-${state.season}-${star.pid}`,
    season: state.season,
    day: state.day,
    type: 'signing',
    text: `${team.name} signed ${star.ign} (${CONTRACT_YEARS}yr / $${best.amount}K).`,
    pids: [star.pid],
    tids: [team.tid],
  };
  star.storyline.push(event);
  state.events.push(event);
  ctx.tools.tidyRoster(state, team.tid);
  if (!ctx.isAi(team.tid)) recordPromise(state, star, team.tid);
  ctx.story('worldsStar', TEXT.worldsStar.signed(star.ign, team.name, best.amount, covered && best.tid !== userTid), team.tid);
}

/** A star you may have met at Worlds, leaving their club for this league. Mutates: the club replaces them. */
function starFromAbroad(state: LeagueState, ctx: Ctx): Player | undefined {
  const found = restlessStar(state);
  if (!found) return undefined;
  const { club, star } = found;
  const { minContract, maxContract } = state.settings;
  const player: Player = {
    ...structuredClone(star),
    pid: state.nextPid++,
    originRivalPid: star.pid,
    fromAbroad: {
      clubId: club.id,
      clubName: club.name,
      league: leagueOfClub(club.id),
      season: state.season,
    },
    tid: -1,
    rosterSlot: 5,
  };
  player.contract = { amount: calcContractDemand(player, minContract, maxContract).amount, exp: state.season };
  player.storyline = [
    ...player.storyline,
    { id: `abroad-${state.season}-${player.pid}`, season: state.season, day: state.day, type: 'signing', text: `Left ${club.name} after ${state.season - club.star!.since + 1} seasons as their star.`, pids: [player.pid] },
  ];
  const pid = nextRivalPid(state.internationalRivals!);
  const slot = club.starters.indexOf(star);
  club.starters[slot] = withSeed(Math.floor(ctx.roll('replacement') * 2 ** 31), () =>
    ctx.tools.generatePlayer({
      pid,
      season: state.season,
      role: ROLES[slot],
      region: club.region,
      age: 19,
      targetOvr: star.ratings.ovr - 8,
      tid: -1,
      rosterSlot: slot,
      champions: state.champions,
      settings: state.settings,
      usedIgns: new Set([...state.players, ...state.internationalRivals!.flatMap((r) => r.starters)].map((p) => p.ign.toLowerCase())),
    })
  );
  delete club.star;
  return player;
}

function makeStar(state: LeagueState, ctx: Ctx): Player {
  const regions: Region[] = ['KR', 'CN'];
  const player = withSeed(Math.floor(ctx.roll('star') * 2 ** 31), () =>
    ctx.tools.generatePlayer({
      pid: state.nextPid++,
      season: state.season,
      role: ROLES[Math.floor(ctx.roll('starRole') * ROLES.length)],
      region: regions[Math.floor(ctx.roll('starRegion') * regions.length)],
      age: 21 + Math.floor(ctx.roll('starAge') * 5),
      targetOvr: 68 + Math.floor(ctx.roll('starOvr') * 6),
      exactOvr: true,
      tid: -1,
      rosterSlot: 5,
      champions: state.champions,
      settings: state.settings,
      usedIgns: new Set(state.players.map((p) => p.ign.toLowerCase())),
    })
  );
  const { minContract, maxContract } = state.settings;
  player.contract = { amount: calcContractDemand(player, minContract, maxContract).amount, exp: state.season };
  return player;
}

/** Called as free agency opens. */
export function offerStar(ctx: Ctx): void {
  if ((ctx.state.season + ctx.se.seed) % EVERY !== 0 || ctx.se.done.includes('worldsStar')) return;
  ctx.se.done.push('worldsStar');
  const from = restlessStar(ctx.state)?.club.name;
  ctx.se.star = starFromAbroad(ctx.state, ctx) ?? makeStar(ctx.state, ctx);
  const star = ctx.se.star;
  const userTid = ctx.state.userTid;
  // Nobody to ask: the star still signs as free agency closes, like a bid would
  if (ctx.isAi(userTid) || !ctx.mayAsk('worldsStar')) return;
  ctx.ask({
    event: 'worldsStar',
    ...TEXT.worldsStar.ask(star, bidFor(star.contract.amount), from),
    fallback: 'pass',
  });
}

/** Sign the star if no answer already has. */
export function settleStar(ctx: Ctx): void {
  sign(ctx, false);
}

export const worldsStar: EventModule = {
  id: 'worldsStar',
  resolve(ctx, _q, choice) {
    sign(ctx, choice === 'bid');
  },
};
