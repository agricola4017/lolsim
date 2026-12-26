import { GamePlan, LeagueState, Player } from '../../types';
import { cloneState } from '../cloneState';
import { duoIn } from '../duos';
import { EliminationSeries, offStyleChance, starPick, userSeries, usualStyle } from '../elimination';
import { playerStyle, STYLE_NAMES, STYLES } from '../meta';
import { isSwiss, SWISS_ROUNDS } from '../worldsFormat';
import { hashText, r2 } from './state';
import { PlayCard } from './types';

/**
 * Plays are cards. A series gets a hand of three, at most one is spent a game, and each is used once.
 * Earned plays are strong against one style. Basic plays are smaller and work against anything.
 * The Worlds knockout is one long series here: five plays for all of it.
 */

export const HAND_SIZE = 3;
export const KNOCKOUT_HAND = 5;
/** Plays the coach is willing to have spent by the end of each knockout round. */
const COACH_PACE = [2, 3, KNOCKOUT_HAND];
export const NAMED_RIGHT = 10;
export const NAMED_OTHER = 2;
export const BASIC_POINTS = 3;
/** How often they keep their style after winning a game, and after losing one. */
const KEEP_AFTER_WIN = 0.85;
const KEEP_AFTER_LOSS = 0.4;
/** The value of the armed play when the user is saving them all. */
const SAVE = 'save';

/** The knockout round of a Worlds series, from 0 for the quarterfinals. Undefined for any other series. */
export function knockoutRound(state: LeagueState, seriesId: string): number | undefined {
  if (state.phase !== 'WORLDS' || !state.worlds || !isSwiss(state.worlds)) return undefined;
  const round = state.worlds.series.find((s) => s.id === seriesId)?.round ?? 0;
  return round >= SWISS_ROUNDS ? round - SWISS_ROUNDS : undefined;
}

/** The series a book is kept under. */
const bookKey = (state: LeagueState, seriesId: string) =>
  knockoutRound(state, seriesId) === undefined ? seriesId : `w-${state.season}-knockout`;

export const handSize = (state: LeagueState, seriesId: string) =>
  knockoutRound(state, seriesId) === undefined ? HAND_SIZE : KNOCKOUT_HAND;

function earned(id: string, kind: PlayCard['kind'], name: string, who: string, beats: GamePlan): PlayCard {
  return { id, kind, name, beats, detail: `${who}. Strong into ${STYLE_NAMES[beats]}.` };
}

const champStyle = (state: LeagueState, champ: string, p: Player): GamePlan => {
  const kind = state.champions.find((c) => c.name === champ)?.champClass;
  if (kind === 'Assassin' || kind === 'Fighter') return 'lane';
  if (kind === 'Tank' || kind === 'Support') return 'objectives';
  return playerStyle(p);
};

/** Every play the club could bring to this series, earned ones first. */
export function ownedPlays(state: LeagueState, series = userSeries(state)): PlayCard[] {
  if (!series) return [];
  const cards: PlayCard[] = [];
  const starters = series.us.starters;
  const duo = duoIn(starters);
  if (duo) {
    const lead = [...duo].sort((a, b) => b.ratings.ovr - a.ratings.ovr)[0];
    cards.push(earned('duo', 'duo', `The ${duo[0].duo!.play}`, `${duo[0].ign} and ${duo[1].ign}`, playerStyle(lead)));
  }
  for (const p of starters) {
    if (!p.signature) continue;
    const { champ } = p.signature;
    cards.push(earned(`sig-${p.pid}`, 'signature', `${p.ign} on ${champ}`, 'Signature champion', champStyle(state, champ, p)));
  }
  // One famous win a decade: the newest
  const famous = (state.r2?.famousPlays ?? []).filter((f) => f.tid === series.us.tid && f.season > state.season - 10).pop();
  if (famous) {
    cards.push(earned('famous', 'famous', famous.name, 'A famous win', STYLES[hashText(famous.name) % STYLES.length]));
  }
  const deny = starPick(state, series.them);
  if (deny) {
    cards.push({ id: 'deny', kind: 'deny', name: `Deny ${deny.champ}`, champ: deny.champ, detail: `Ban ${deny.player.ign}’s best. Works against any style.` });
  }
  const comfort = starPick(state, series.us);
  if (comfort) {
    cards.push({ id: 'comfort', kind: 'comfort', name: `Protect ${comfort.champ}`, champ: comfort.champ, detail: `Keep ${comfort.player.ign} comfortable. Works against any style.` });
  }
  // Enough prepared answers to fill a hand
  do {
    const n = cards.filter((c) => c.kind === 'counter').length;
    cards.push({ id: n ? `counter${n + 1}` : 'counter', kind: 'counter', name: n ? `Counter ${n + 1}` : 'Counter', detail: 'A prepared answer. Works against any style.' });
  } while (cards.length < handSize(state, series.id));
  return cards;
}

const seriesGids = (state: LeagueState, id: string) =>
  state.phase === 'WORLDS'
    ? state.worlds?.series.find((s) => s.id === id)?.gids ?? []
    : [...state.playoffs, ...(state.qualifier?.series ?? [])].find((s) => s.id === id)?.gids ?? [];

/**
 * The style they bring to one game. They open with their usual style as often as scouting says, then
 * mostly keep a winning style and often drop a losing one. Fixed by the results, so no card can change it.
 */
export function gameStyle(state: LeagueState, series: EliminationSeries, gameNumber: number): GamePlan {
  const usual = usualStyle(series.them);
  const games = state.phase === 'WORLDS' ? state.worlds?.games ?? [] : state.games;
  const gids = seriesGids(state, series.id);
  const roll = (n: number) => hashText(`${state.season}-${series.id}-${series.them.abbrev}-${n}`);
  const other = (from: GamePlan, n: number) => STYLES.filter((s) => s !== from)[(roll(n) >>> 9) % 2];
  let style = (roll(1) % 100) / 100 < offStyleChance(state, series.them) ? other(usual, 1) : usual;
  for (let n = 2; n <= gameNumber; n++) {
    const game = games.find((g) => g.gid === gids[n - 2]);
    const won = game !== undefined && game.winnerTid !== undefined && !weWon(game, series);
    const keep = won ? KEEP_AFTER_WIN : KEEP_AFTER_LOSS;
    if ((roll(n) % 100) / 100 >= keep) style = other(style, n);
  }
  return style;
}

function weWon(game: { blue: { won: boolean; players: { pid: number }[] }; red: { players: { pid: number }[] } }, series: EliminationSeries) {
  const ours = new Set(series.us.starters.map((p) => p.pid));
  const blueIsUs = game.blue.players.some((p) => ours.has(p.pid));
  return blueIsUs === game.blue.won;
}

export function currentBook(state: LeagueState, seriesId: string) {
  const book = state.r2?.playbook;
  return book && book.season === state.season && book.seriesId === bookKey(state, seriesId) ? book : undefined;
}

/** The plays in hand. Until the user chooses, the first ones owned. */
export function handOf(state: LeagueState, series: EliminationSeries): string[] {
  const book = currentBook(state, series.id);
  // Once the knockout is under way the hand stays as it was dealt
  if (book && (book.chosen || knockoutRound(state, series.id) !== undefined)) return book.hand;
  return ownedPlays(state, series).slice(0, handSize(state, series.id)).map((c) => c.id);
}

/**
 * The play that goes into the next game: the user's pick, otherwise the next from the left. In the
 * knockout the coach keeps some back for later rounds.
 */
export function nextPlay(state: LeagueState, series: EliminationSeries): PlayCard | undefined {
  const book = currentBook(state, series.id);
  if (book?.armed === SAVE) return undefined;
  const spent = book?.spent ?? [];
  const owned = ownedPlays(state, series).filter((c) => !spent.includes(c.id));
  if (book?.armed) return owned.find((c) => c.id === book.armed);
  const round = knockoutRound(state, series.id);
  if (round !== undefined && spent.length >= COACH_PACE[round]) return undefined;
  const id = handOf(state, series).find((x) => owned.some((c) => c.id === x));
  return owned.find((c) => c.id === id);
}

function openBook(state: LeagueState, series: EliminationSeries) {
  return (
    currentBook(state, series.id) ??
    (r2(state).playbook = { season: state.season, seriesId: bookKey(state, series.id), hand: handOf(state, series), spent: [] })
  );
}

/** Add or remove a play from the hand. The hand is fixed once a play has been spent. */
export function togglePlay(state: LeagueState, id: string): LeagueState {
  const series = userSeries(state);
  if (!series || !ownedPlays(state, series).some((c) => c.id === id)) return state;
  const next = cloneState(state);
  const book = openBook(next, series);
  if (book.spent.length > 0) return state;
  if (book.hand.includes(id)) {
    book.hand = book.hand.filter((x) => x !== id);
    if (book.armed === id) delete book.armed;
  } else {
    if (book.hand.length >= handSize(state, series.id)) return state;
    book.hand.push(id);
  }
  book.chosen = true;
  return next;
}

/** Set the play for the next game, or with no id, save them all for it. */
export function armPlay(state: LeagueState, id?: string): LeagueState {
  const series = userSeries(state);
  if (!series) return state;
  const next = cloneState(state);
  const book = openBook(next, series);
  if (id && (!book.hand.includes(id) || book.spent.includes(id))) return state;
  book.armed = id ?? SAVE;
  return next;
}

export interface PlayEffects {
  edge: [number, number];
  plans: [GamePlan | undefined, GamePlan | undefined];
  banned: string[];
  kept: string[];
  /** The user's duo only fires when its play is spent. */
  noDuo: [boolean, boolean];
  playLine?: { side: 0 | 1; text: string };
}

/** What the series and the next play do to one game. Undefined for games without the user. */
export function playEffects(state: LeagueState, seriesId: string, blueTid: number, gameNumber: number): PlayEffects | undefined {
  const series = userSeries(state);
  if (!series || series.id !== seriesId) return undefined;
  const card = nextPlay(state, series);
  const theirs = gameStyle(state, series, gameNumber);
  const lands = card?.beats === theirs;
  const points = !card ? 0 : card.beats ? (lands ? NAMED_RIGHT : NAMED_OTHER) : BASIC_POINTS;
  const weBlue = blueTid === series.us.tid;
  return {
    edge: weBlue ? [points, 0] : [0, points],
    plans: weBlue ? [undefined, theirs] : [theirs, undefined],
    banned: card?.kind === 'deny' && card.champ ? [card.champ] : [],
    kept: card?.kind === 'comfort' && card.champ ? [card.champ] : [],
    noDuo: [weBlue, !weBlue],
    ...(card && lands && { playLine: { side: weBlue ? 0 : 1, text: `${card.name}! ${series.us.abbrev} saw it coming.` } }),
  };
}

/** The effects of the next game with the name of the play behind them. */
export function calledPlay(state: LeagueState, seriesId: string, blueTid: number, gameNumber: number): (PlayEffects & { name?: string }) | undefined {
  const effects = playEffects(state, seriesId, blueTid, gameNumber);
  return effects && { ...effects, name: nextPlay(state, userSeries(state)!)?.name };
}

/** After a game of the series, the play that went into it is gone. Call before the game is counted. */
export function spendPlay(state: LeagueState, seriesId: string): void {
  const series = userSeries(state);
  if (!series || series.id !== seriesId) return;
  const card = nextPlay(state, series);
  const book = openBook(state, series);
  if (card) book.spent.push(card.id);
  delete book.armed;
}

/** A retiring duo member leaves the play to the club. Call while the duo still stands. */
export function keepLegacyPlay(state: LeagueState, p: Player, tid: number): void {
  if (!p.duo || tid < 0) return;
  const list = (r2(state).legacyPlays ??= []);
  if (list.some((l) => l.tid === tid && l.play === p.duo!.play)) return;
  list.push({ tid, play: p.duo.play, from: `${p.ign} and ${p.duo.ign}`, season: state.season });
}

/** A young pair forming a duo learns a play their club already knows. */
export function inheritedPlay(state: LeagueState, a: Player, b: Player): { play: string; from: string } | undefined {
  if (a.age > 23 || b.age > 23) return undefined;
  return state.r2?.legacyPlays?.find(
    (l) => l.tid === a.tid && !state.players.some((p) => p.duo?.play === l.play)
  );
}

/** A reverse sweep or a title becomes a play of the club. Keeps the newest three. */
export function addFamousPlay(state: LeagueState, tid: number, name: string): void {
  const list = (r2(state).famousPlays ??= []);
  if (list.some((f) => f.tid === tid && f.name === name)) return;
  list.push({ tid, name, season: state.season });
  const mine = list.filter((f) => f.tid === tid);
  if (mine.length > 3) list.splice(list.indexOf(mine[0]), 1);
}
