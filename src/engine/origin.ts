import { REGION_COUNTRIES } from '../data/names';
import { ORIGIN_CARDS, OriginCard, WISH_CARDS, WISH_TEXT } from '../data/originDeck';
import { ChampionClass, LeagueState, OriginWish, Player, Region, Role, ROLES, TraitId } from '../types';
import { withSeed } from '../utils/seededRandom';
import { cloneState } from './cloneState';
import { remember, userActive } from './memories';
import { TRAITS } from './traits';

/**
 * Before each draft the user may live one prospect's life from 12 to 17. The choices change who the
 * player is, never how good: rating and potential are the ones the class slot rolled.
 */

/** Cards drawn from each age, then one wish card. */
const DRAW: [age: number, cards: number][] = [[12, 1], [13, 1], [14, 2], [15, 1], [16, 1], [17, 1]];

/** Cards made from this league's own history. */
function historyCards(state: LeagueState): OriginCard[] {
  const cards: OriginCard[] = [];
  const last = state.awards[state.awards.length - 1];
  const champion = last && state.teams.find((t) => t.tid === last.championTid);
  if (champion) {
    cards.push({
      id: 'hist-final',
      age: 15,
      time: `The ${last.season} final`,
      scene: `${champion.name} are about to win it, and the whole room is on its feet.`,
      choices: [
        { label: 'Cheer for them', lean: 't:playoff_riser' },
        { label: 'Swear you’ll beat them', lean: 't:grudge_holder t:upset_artist' },
      ],
    });
  }
  const idol = [...state.players]
    .filter((p) => p.tid === -2 ? p.hof : p.peakOvr >= 70)
    .sort((a, b) => b.peakOvr - a.peakOvr)[0];
  if (idol) {
    cards.push({
      id: 'hist-idol',
      age: 14,
      time: 'Poster day',
      scene: `There is one space on your wall, and ${idol.ign} is in every highlight reel.`,
      choices: [
        { label: `Put ${idol.ign} up`, lean: `r:${idol.role} t:clutch` },
        { label: 'Leave it blank', lean: 't:trendsetter' },
      ],
    });
  }
  return cards;
}

function findCard(state: LeagueState, id: string): OriginCard | undefined {
  return [...ORIGIN_CARDS, ...WISH_CARDS, ...historyCards(state)].find((c) => c.id === id);
}

/** Whether this offseason's run can still be played. */
export const originOpen = (state: LeagueState) =>
  userActive(state) && state.phase === 'RESIGNING' && !(state.originRun?.season === state.season && (state.originRun.skipped || state.originRun.picks.length >= state.originRun.cards.length));

function shuffle<T>(list: T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function startOrigin(state: LeagueState, seed = Math.floor(Math.random() * 1e9)): LeagueState {
  if (!originOpen(state) || state.originRun?.season === state.season) return state;
  const next = cloneState(state);
  const cards = withSeed(seed, () => {
    const history = historyCards(next);
    // One card from the league's own past, when there is one
    const own = history.length ? shuffle(history)[0] : undefined;
    const drawn = DRAW.flatMap(([age, count]) => {
      const mine = own?.age === age ? [own] : [];
      return [...mine, ...shuffle(ORIGIN_CARDS.filter((c) => c.age === age)).slice(0, count - mine.length)];
    });
    return [...drawn, shuffle(WISH_CARDS)[0]].map((c) => c.id);
  });
  next.originRun = { season: next.season, seed, cards, picks: [] };
  return next;
}

export function originCard(state: LeagueState): OriginCard | undefined {
  const run = state.originRun;
  if (!run || run.season !== state.season || run.skipped) return undefined;
  const id = run.cards[run.picks.length];
  return id ? findCard(state, id) : undefined;
}

export function chooseOrigin(state: LeagueState, choice: 0 | 1): LeagueState {
  if (!originOpen(state) || !originCard(state)) return state;
  const next = cloneState(state);
  next.originRun!.picks.push(choice);
  return next;
}

export function skipOrigin(state: LeagueState): LeagueState {
  const next = cloneState(state);
  next.originRun = { season: next.season, seed: 0, cards: [], picks: [], skipped: true };
  return next;
}

export interface OriginResult {
  role: Role;
  champClass?: ChampionClass;
  traits: TraitId[];
  region?: Region;
  wish: OriginWish;
  story: string[];
}

/** What a finished run adds up to. */
export function originResult(state: LeagueState): OriginResult | undefined {
  const run = state.originRun;
  if (!run || run.season !== state.season || run.skipped || run.picks.length < run.cards.length) return undefined;
  const score = new Map<string, number>();
  let region: Region | undefined;
  let wish: OriginWish = 'title';
  const story: string[] = [];
  run.cards.forEach((id, i) => {
    const card = findCard(state, id);
    if (!card) return;
    const choice = card.choices[run.picks[i]];
    story.push(`Age ${card.age}, ${card.time}: ${choice.label}`);
    for (const tag of choice.lean.split(' ')) {
      const [kind, value] = tag.split(':');
      if (kind === 'h') region ??= value as Region;
      else if (kind === 'w') wish = value as OriginWish;
      else score.set(tag, (score.get(tag) ?? 0) + 1);
    }
  });

  // Ties fall by the run's seed, so the same answers don't always make the same player
  const ranked = (kind: string) =>
    withSeed(run.seed + kind.charCodeAt(0), () =>
      shuffle([...score].filter(([tag]) => tag.startsWith(`${kind}:`))).sort((a, b) => b[1] - a[1])
    ).map(([tag]) => tag.slice(2));

  const role = (ranked('r')[0] as Role | undefined) ?? ROLES[run.seed % ROLES.length];
  const traits: TraitId[] = [];
  for (const id of ranked('t') as TraitId[]) {
    if (traits.length < 2 && !traits.some((t) => TRAITS[t].situation === TRAITS[id].situation)) traits.push(id);
  }
  return { role, champClass: ranked('c')[0] as ChampionClass | undefined, traits, region, wish, story };
}

/** Builds a player for a role with the given rating and potential. */
export type MakeRookie = (state: LeagueState, role: Role, age: number, ovr: number, pot: number) => Player;

/**
 * Turn one of the new class into the child the user raised. It keeps that rookie's age, rating and
 * potential. Mutates the state.
 */
export function applyOrigin(state: LeagueState, rookiePids: number[], make: MakeRookie): void {
  const result = originResult(state);
  if (!result || state.originRun!.pid !== undefined) return;
  const rookies = state.players.filter((p) => rookiePids.includes(p.pid));
  const slot = rookies.find((p) => p.role === result.role) ?? rookies[0];
  if (!slot) return;
  const kid = make(state, result.role, slot.age, slot.ratings.ovr, slot.ratings.pot);
  kid.pid = slot.pid;
  if (result.region) {
    kid.region = result.region;
    const countries = REGION_COUNTRIES[result.region];
    kid.country = countries[state.originRun!.seed % countries.length];
  }
  kid.traits = result.traits.map((id) => ({ id, seen: 0 }));
  delete kid.rumor;

  const inRole = state.champions.filter((c) => c.primaryRole === result.role);
  const favoured = inRole.filter((c) => c.champClass === result.champClass);
  const pool = favoured.length ? favoured : inRole;
  const champion = pool[state.originRun!.seed % pool.length];
  if (champion) kid.champMastery[champion.id] = Math.max(kid.champMastery[champion.id] ?? 0, Math.min(95, kid.ratings.ovr + 20));

  const others = rookies.filter((p) => p.pid !== slot.pid);
  kid.origin = {
    season: state.season,
    hometown: kid.country,
    champion: champion?.name ?? '',
    wish: result.wish,
    friendPid: others.length ? others[state.originRun!.seed % others.length].pid : undefined,
    story: result.story,
  };
  kid.storyline = [
    {
      id: `origin-${kid.pid}`,
      season: state.season + 1,
      day: 0,
      type: 'debut',
      text: `${kid.ign} grew up in ${kid.country}. You watched every step.`,
      pids: [kid.pid],
    },
  ];
  state.players[state.players.indexOf(slot)] = kid;
  state.originRun!.pid = kid.pid;
}

/** Whether the user raised this player and no club has taken them yet, so ratings stay unseen. */
export const isUnseenProspect = (state: LeagueState, p: Player) =>
  p.pid === state.originRun?.pid &&
  p.origin?.season === state.season &&
  p.tid === -1 &&
  Boolean(state.draft && state.draft.next < state.draft.picks.length && !state.draft.picks.some((d) => d.pid === p.pid));

function wishGranted(state: LeagueState, p: Player): boolean {
  const origin = p.origin!;
  const won = (type: string) => p.awards.some((a) => a.season === state.season && a.type.includes(type));
  switch (origin.wish) {
    case 'title':
      return won('Champion');
    case 'all_league':
      return won('All-League');
    case 'mvp':
      return won('Regular Season MVP');
    case 'worlds':
      return Boolean(state.worlds?.participants.some((t) => t.rosterPids?.includes(p.pid)));
    case 'big_contract':
      return p.tid >= 0 && p.contract.amount >= state.settings.minContract * 8;
    case 'beat_friend':
      return state.games.some((g) => {
        if (g.season !== state.season) return false;
        const winner = g.blue.won ? g.blue : g.red;
        const loser = g.blue.won ? g.red : g.blue;
        return winner.players.some((b) => b.pid === p.pid) && loser.players.some((b) => b.pid === origin.friendPid);
      });
  }
}

/** At season's end, see whose childhood wish came true. Mutates the state. */
export function grantWishes(state: LeagueState): void {
  for (const p of state.players) {
    if (!p.origin || p.origin.granted !== undefined || !wishGranted(state, p)) continue;
    p.origin.granted = state.season;
    const text = `${p.ign} did it: “${WISH_TEXT[p.origin.wish]}”.`;
    const ev = { id: `wish-${p.pid}`, season: state.season, day: state.day, type: 'feat' as const, text, pids: [p.pid] };
    p.storyline.push(ev);
    state.events.push(ev);
    if (p.tid === state.userTid) {
      remember(state, p, {
        id: `wish-${p.pid}`,
        good: true,
        weight: 3,
        text: `The thing I wanted at seventeen came true here (${state.season}).`,
      });
    }
  }
}
