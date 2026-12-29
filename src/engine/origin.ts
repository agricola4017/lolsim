import { addHeirloom } from './heirlooms';
import { REGION_COUNTRIES } from '../data/names';
import { ORIGIN_CARDS, OriginCard, WISH_CARDS, WISH_TEXT } from '../data/originDeck';
import { ChampionClass, LeagueState, OriginArea, OriginBuild, OriginRun, OriginWish, Player, RatingKey, Region, Role, ROLES, TraitId } from '../types';
import { withSeed } from '../utils/seededRandom';
import { cloneState } from './cloneState';
import { remember, userActive } from './memories';
import { calcOvr, calcSkills, limitRating, RATING_KEYS } from './ratings';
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
  // Someone you raised earlier is now part of the next child's world
  const raised = raisedBefore(state);
  if (raised) {
    cards.push(
      {
        id: 'hist-raised-poster',
        age: 14,
        time: 'Poster day',
        scene: `There is one space on your wall, and ${raised.ign} from ${raised.origin!.hometown} is all over the highlights.`,
        choices: [
          { label: `Put ${raised.ign} up`, lean: `r:${raised.role} t:clutch` },
          { label: 'Find your own hero', lean: 't:trendsetter' },
        ],
      },
      {
        id: 'hist-raised-coach',
        age: 15,
        time: 'Weekend camp',
        scene: `${raised.ign} is coaching a camp near you for two days.`,
        choices: [
          { label: 'Copy everything they do', lean: `r:${raised.role} t:quick_study` },
          { label: 'Challenge them', lean: `r:${raised.role} t:upset_artist` },
        ],
      }
    );
  }
  return cards;
}

/** The best of the children raised in earlier years. */
const raisedBefore = (state: LeagueState) =>
  state.players
    .filter((p) => p.origin && p.origin.season < state.season)
    .sort((a, b) => b.peakOvr - a.peakOvr || a.pid - b.pid)[0];

function findCard(state: LeagueState, id: string): OriginCard | undefined {
  return [...ORIGIN_CARDS, ...WISH_CARDS, ...historyCards(state)].find((c) => c.id === id);
}

/** The parts of a player's game that can be shaped. Shaping moves points around and leaves OVR alone. */
export const ORIGIN_AREAS: Record<OriginArea, { label: string; keys: RatingKey[] }> = {
  laning: { label: 'Laning', keys: ['laning', 'lastHitting'] },
  fights: { label: 'Teamfights', keys: ['teamFighting', 'positioning'] },
  mechanics: { label: 'Mechanics', keys: ['skillShots', 'summonerSpells'] },
  sense: { label: 'Game sense', keys: ['awareness', 'adaptability', 'leadership'] },
  nerve: { label: 'Nerve', keys: ['consistency', 'fortitude', 'teamPlayer'] },
};
const SHAPE_SIZE = 8;
export const ORIGIN_NAME_LIMIT = 14;

const currentRun = (state: LeagueState): OriginRun | undefined =>
  state.originRun?.season === state.season ? state.originRun : undefined;

/** Whether this offseason's run can still be played or finished. */
export const originOpen = (state: LeagueState) => {
  const run = currentRun(state);
  return (
    userActive(state) &&
    state.phase === 'RESIGNING' &&
    !(run && (run.skipped || (run.picks.length >= run.cards.length && run.build?.done)))
  );
};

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
    const raised = history.filter((c) => c.id.startsWith('hist-raised'));
    const from = raised.length && Math.random() < 0.6 ? raised : history;
    const own = from.length ? shuffle(from)[0] : undefined;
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

export interface OriginSheet {
  roles: Partial<Record<Role, number>>;
  champClass?: ChampionClass;
  traits: TraitId[];
  region?: Region;
  wish?: OriginWish;
  story: string[];
  /** How often each tag has come up. */
  leans: Record<string, number>;
}

/** Traits in different situations only, strongest lean first. */
function pickTraits(ids: TraitId[]): TraitId[] {
  const traits: TraitId[] = [];
  for (const id of ids) {
    if (traits.length < 2 && !traits.some((t) => TRAITS[t].situation === TRAITS[id].situation)) traits.push(id);
  }
  return traits;
}

function tally(state: LeagueState, run: OriginRun) {
  const score = new Map<string, number>();
  let region: Region | undefined;
  let wish: OriginWish | undefined;
  const story: string[] = [];
  run.picks.forEach((pick, i) => {
    const card = findCard(state, run.cards[i]);
    if (!card) return;
    const choice = card.choices[pick];
    // A gamble is settled by the run's seed, so going back a card can't reroll it
    const lost = choice.or !== undefined && withSeed(run.seed + 7919 * (i + 1), () => Math.random() >= 0.5);
    const outcome = choice.or === undefined ? '' : lost ? ' (it didn’t pay off)' : ' (it paid off)';
    story.push(`Age ${card.age}, ${card.time}: ${choice.label.replace(' (a gamble)', '')}${outcome}`);
    for (const tag of (lost ? choice.or! : choice.lean).split(' ')) {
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
  return { score, ranked, region, wish, story };
}

/** What the answers so far lean towards. */
export function originSheet(state: LeagueState): OriginSheet | undefined {
  const run = currentRun(state);
  if (!run || run.skipped) return undefined;
  const { score, ranked, region, wish, story } = tally(state, run);
  const roles: Partial<Record<Role, number>> = {};
  for (const role of ROLES) if (score.has(`r:${role}`)) roles[role] = score.get(`r:${role}`);
  return {
    roles,
    champClass: ranked('c')[0] as ChampionClass | undefined,
    traits: pickTraits(ranked('t') as TraitId[]),
    region,
    wish,
    story,
    leans: Object.fromEntries(score),
  };
}

/** The roles the user can settle on: the two the answers lean to most. */
export function originRoles(state: LeagueState): Role[] {
  const run = currentRun(state);
  if (!run || run.skipped) return [];
  const leaned = tally(state, run).ranked('r') as Role[];
  return leaned.length ? leaned.slice(0, 2) : [ROLES[run.seed % ROLES.length]];
}

/** What a finished run adds up to. */
export function originResult(state: LeagueState): OriginResult | undefined {
  const run = currentRun(state);
  if (!run || run.skipped || run.picks.length < run.cards.length) return undefined;
  const sheet = originSheet(state)!;
  const options = originRoles(state);
  const chosen = run.build?.role;
  return {
    role: chosen && options.includes(chosen) ? chosen : options[0],
    champClass: sheet.champClass,
    traits: sheet.traits,
    region: sheet.region,
    wish: sheet.wish ?? 'title',
    story: sheet.story,
  };
}

/** Three champions to start on. The first is the one the player would take if left alone. */
export function originChampions(state: LeagueState) {
  const run = currentRun(state);
  const result = originResult(state);
  if (!run || !result) return [];
  const inRole = state.champions.filter((c) => c.primaryRole === result.role);
  const favoured = inRole.filter((c) => c.champClass === result.champClass);
  const pool = favoured.length ? favoured : inRole;
  if (!pool.length) return [];
  const first = pool[run.seed % pool.length];
  const rest = withSeed(run.seed, () => [
    ...shuffle(pool.filter((c) => c !== first)),
    ...shuffle(inRole.filter((c) => !pool.includes(c))),
  ]);
  return [first, ...rest].slice(0, 3);
}

/** Why a name can't be used, if it can't. */
export function originNameProblem(state: LeagueState, name: string): string | undefined {
  const ign = name.trim().toLowerCase();
  if (!ign) return undefined;
  if (ign.length > ORIGIN_NAME_LIMIT) return `Keep it to ${ORIGIN_NAME_LIMIT} letters.`;
  return state.players.some((p) => p.ign.toLowerCase() === ign) ? 'Someone already plays under that name.' : undefined;
}

/** Take back the last answer. */
export function undoOrigin(state: LeagueState): LeagueState {
  const run = currentRun(state);
  if (!originOpen(state) || !run || run.picks.length === 0) return state;
  const next = cloneState(state);
  next.originRun!.picks.pop();
  delete next.originRun!.build;
  return next;
}

/** Once a run, trade the day on show for another from the same age. */
export function swapOriginCard(state: LeagueState): LeagueState {
  const run = currentRun(state);
  const card = originCard(state);
  if (!originOpen(state) || !run || !card || run.swapped) return state;
  const spare = ORIGIN_CARDS.filter((c) => c.age === card.age && !run.cards.includes(c.id));
  // Wish cards have no spares
  if (!spare.length || WISH_CARDS.some((c) => c.id === card.id)) return state;
  const next = cloneState(state);
  next.originRun!.cards[run.picks.length] = withSeed(run.seed + run.picks.length, () => shuffle(spare)[0].id);
  next.originRun!.swapped = true;
  return next;
}

export function setOriginBuild(state: LeagueState, patch: OriginBuild): LeagueState {
  if (!originOpen(state) || !originResult(state)) return state;
  const next = cloneState(state);
  const build: OriginBuild = { ...next.originRun!.build, ...patch };
  // A champion belongs to a role, and one area can't be both
  if (patch.role) delete build.champion;
  if (patch.strength && build.weakness === patch.strength) delete build.weakness;
  if (patch.weakness && build.strength === patch.weakness) delete build.strength;
  next.originRun!.build = build;
  return next;
}

/** Move rating points between areas, then settle the rest so OVR stays where it was. Mutates the player. */
function shapeRatings(player: Player, strength?: OriginArea, weakness?: OriginArea): void {
  if (!strength && !weakness) return;
  const r = player.ratings;
  const target = r.ovr;
  const up = strength ? ORIGIN_AREAS[strength].keys : [];
  const down = weakness ? ORIGIN_AREAS[weakness].keys : [];
  for (const key of up) r[key] = limitRating(r[key] + SHAPE_SIZE);
  for (const key of down) r[key] = limitRating(r[key] - SHAPE_SIZE);
  const rest = RATING_KEYS.filter((k) => !up.includes(k) && !down.includes(k));
  for (let i = 0; i < 400 && calcOvr(r, player.role) !== target; i++) {
    const key = rest[i % rest.length];
    r[key] = limitRating(r[key] + Math.sign(target - calcOvr(r, player.role)));
  }
  r.ovr = calcOvr(r, player.role);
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

  const build = state.originRun!.build ?? {};
  const name = build.ign?.trim();
  if (name && !originNameProblem(state, name)) kid.ign = name;
  shapeRatings(kid, build.strength, build.weakness);
  kid.skills = calcSkills(kid.ratings, kid.role);
  kid.ratingsHistory = kid.ratingsHistory.map((h) => (h.season === kid.ratings.season ? { ...kid.ratings } : h));

  const options = originChampions(state);
  const champion = options.find((c) => c.id === build.champion) ?? options[0];
  if (champion) kid.champMastery[champion.id] = Math.max(kid.champMastery[champion.id] ?? 0, Math.min(95, kid.ratings.ovr + 20));

  const others = rookies.filter((p) => p.pid !== slot.pid);
  kid.origin = {
    season: state.season,
    hometown: kid.country,
    champion: champion?.name ?? '',
    wish: result.wish,
    friendPid: others.length ? others[state.originRun!.seed % others.length].pid : undefined,
    story: result.story,
    debutOvr: kid.ratings.ovr,
    strength: build.strength,
    weakness: build.weakness,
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

  // Something of theirs stays behind, and can be handed down like any other keepsake
  const things = ['cracked first mouse', 'signed poster', 'school notebook of jungle paths', 'taped-up headset'];
  const thing = things[state.originRun!.seed % things.length];
  kid.origin.keepsake = `${kid.ign}’s ${thing}`;
  addHeirloom(
    state,
    { id: `origin-${kid.pid}`, name: kid.origin.keepsake, trait: result.traits.find((id) => TRAITS[id].good) ?? 'gamer' },
    `${kid.ign} left you their ${thing} before the draft. It is on your shelf.`
  );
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
