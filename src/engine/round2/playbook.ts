import { GamePlan, LeagueState, Player } from '../../types';
import { cloneState } from '../cloneState';
import { noteSeriesPlan, planRight, SAFE_EDGE, seriesPlanEdge, seriesPlanOf } from '../decisions';
import { duoIn } from '../duos';
import { EliminationSeries, offStyleChance, starPick, userSeries, usualStyle } from '../elimination';
import { playerStyle, STYLE_NAMES, STYLES } from '../meta';
import { isSwiss, SWISS_ROUNDS } from '../worldsFormat';
import { hashText, r2, rollText } from './state';
import { PlayCard } from './types';

/**
 * A series is played safe or bold, decided before its first game. The Worlds knockout is different: it
 * gets a hand of five plays for all of it. At most one is spent a game, and each is used once. Earned
 * plays are strong against one style. Basic plays are smaller and work against anything.
 */

export const KNOCKOUT_HAND = 5;
/** Plays the coach is willing to have spent by the end of each knockout round. */
const COACH_PACE = [2, 3, KNOCKOUT_HAND];
export const NAMED_RIGHT = 10;
/** An earned play against the wrong style is worse than none. */
export const NAMED_OTHER = -4;
export const BASIC_POINTS = 3;
/** How often they keep their style after winning a game, and after losing one. */
export const KEEP_AFTER_WIN = 0.7;
export const KEEP_AFTER_LOSS = 0.4;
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
  } while (cards.length < KNOCKOUT_HAND);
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
  const roll = (n: number | string) => rollText(`${state.season}-${series.id}-${series.them.abbrev}-${n}`);
  const other = (from: GamePlan, n: number) => STYLES.filter((s) => s !== from)[roll(`other-${n}`) < 0.5 ? 0 : 1];
  let style = roll(1) < offStyleChance(state, series.them) ? other(usual, 1) : usual;
  for (let n = 2; n <= gameNumber; n++) {
    const game = games.find((g) => g.gid === gids[n - 2]);
    const won = game !== undefined && game.winnerTid !== undefined && !weWon(game, series);
    const keep = won ? KEEP_AFTER_WIN : KEEP_AFTER_LOSS;
    if (roll(n) >= keep) style = other(style, n);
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

/** The plays in hand. Until the user chooses, two earned ones and the basics. */
export function handOf(state: LeagueState, series: EliminationSeries): string[] {
  const book = currentBook(state, series.id);
  // Once the knockout is under way the hand stays as it was dealt
  if (book) return book.hand;
  const owned = ownedPlays(state, series);
  const earnedOnes = owned.filter((c) => c.beats);
  const mix = [...earnedOnes.slice(0, 2), ...owned.filter((c) => !c.beats), ...earnedOnes.slice(2)];
  return mix.slice(0, KNOCKOUT_HAND).map((c) => c.id);
}

/**
 * The play that goes into the next game: the user's pick, otherwise the next from the left. The coach
 * keeps some back for later rounds.
 */
export function nextPlay(state: LeagueState, series: EliminationSeries): PlayCard | undefined {
  const round = knockoutRound(state, series.id);
  if (round === undefined) return undefined;
  const book = currentBook(state, series.id);
  if (book?.armed === SAVE) return undefined;
  const spent = book?.spent ?? [];
  const owned = ownedPlays(state, series).filter((c) => !spent.includes(c.id));
  if (book?.armed) return owned.find((c) => c.id === book.armed);
  if (spent.length >= COACH_PACE[round]) return undefined;
  const hand = handOf(state, series).flatMap((id) => owned.find((c) => c.id === id) ?? []);
  // The coach spends an earned play only on a style they are likely to bring, and otherwise a basic one
  const expected = likelyStyle(state, series);
  return hand.find((c) => c.beats === expected) ?? hand.find((c) => !c.beats);
}

/** The style they most likely bring to the next game, or undefined after a loss, when it could be any. */
function likelyStyle(state: LeagueState, series: EliminationSeries): GamePlan | undefined {
  const gids = seriesGids(state, series.id);
  if (gids.length === 0) return usualStyle(series.them);
  const last = state.worlds?.games.find((g) => g.gid === gids[gids.length - 1]);
  return last && !weWon(last, series) ? gameStyle(state, series, gids.length) : undefined;
}

/** What their coach says, put in words with the record behind it. */
export function coachLine(state: LeagueState, series: EliminationSeries): string {
  const { usual, trueBefore, of } = coachHint(state, series);
  const style = STYLE_NAMES[usualStyle(series.them)];
  return `Their coach says: “${usual ? `We’ll open with ${style}, like always.` : `Don’t expect ${style} from us.`}” They told the truth before ${trueBefore} of their last ${of} series.`;
}

/** Series of a coach's word that the user can look back on. */
const TRACK_RECORD = 4;
/** How often the three kinds of coach tell the truth about how they will open. */
const HONESTY = [0.8, 0.55, 0.25];

/**
 * What their coach says before the series, and how often that coach has told the truth before. Some
 * are straight and some bluff, so the word is only worth as much as the record.
 */
export function coachHint(state: LeagueState, series: EliminationSeries): { usual: boolean; trueBefore: number; of: number } {
  const who = `${state.season}-${series.them.abbrev}`;
  const honesty = HONESTY[Math.floor(rollText(`${who}-honest`) * HONESTY.length)];
  const honest = (key: string) => rollText(`${who}-${key}`) < honesty;
  const opensUsual = gameStyle(state, series, 1) === usualStyle(series.them);
  const trueBefore = Array.from({ length: TRACK_RECORD }, (_, i) => honest(`past-${i}`)).filter(Boolean).length;
  return { usual: honest(`word-${series.id}`) ? opensUsual : !opensUsual, trueBefore, of: TRACK_RECORD };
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
    if (book.hand.length >= KNOCKOUT_HAND) return state;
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
  /** In the Worlds knockout the user's duo only fires when its play is spent. */
  noDuo: [boolean, boolean];
  playLine?: { side: 0 | 1; text: string };
  /** A bold plan outside the Worlds knockout, and what it won or lost over playing safe. */
  bold?: { right: boolean; points: number };
}

/** What the series and the next play do to one game. Undefined for games without the user. */
export function playEffects(state: LeagueState, seriesId: string, blueTid: number, gameNumber: number): PlayEffects | undefined {
  const series = userSeries(state);
  if (!series || series.id !== seriesId) return undefined;
  const card = nextPlay(state, series);
  const theirs = gameStyle(state, series, gameNumber);
  const weBlue = blueTid === series.us.tid;
  if (knockoutRound(state, seriesId) === undefined) {
    // Rivals always prepare the safe way
    const plan = seriesPlanOf(state, seriesId);
    const right = planRight(plan, gameStyle(state, series, 1) === usualStyle(series.them));
    const ours = seriesPlanEdge(state, series, plan, right);
    return {
      edge: weBlue ? [ours, SAFE_EDGE] : [SAFE_EDGE, ours],
      plans: weBlue ? [undefined, theirs] : [theirs, undefined],
      banned: [],
      kept: [],
      noDuo: [false, false],
      ...(plan !== 'safe' && { bold: { right, points: ours - SAFE_EDGE } }),
    };
  }
  const lands = card?.beats === theirs;
  const points = !card ? 0 : card.beats ? (lands ? NAMED_RIGHT : NAMED_OTHER) : BASIC_POINTS;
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

/** After a game of the series, the play that went into it is gone, or the plan is judged. Call before the game is counted. */
export function spendPlay(state: LeagueState, seriesId: string): void {
  const series = userSeries(state);
  if (!series || series.id !== seriesId) return;
  if (knockoutRound(state, seriesId) === undefined) return noteSeriesPlan(state, series, gameStyle(state, series, 1));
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
