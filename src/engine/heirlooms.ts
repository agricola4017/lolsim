import { Heirloom, LeagueState, Player, TraitId } from '../types';
import { cloneState } from './cloneState';
import { userActive } from './memories';
import { TRAITS } from './traits';
import { r2 } from './round2/state';

/**
 * Objects left behind by big moments. The user keeps a small shelf of them and can give one to a
 * player, who plays a little like the trait that made it famous and may one day own that trait.
 */

export const SHELF_SIZE = 6;
/** Chance a season of carrying an object leaves its trait behind for good. */
const LEARN_CHANCE = 0.25;

/** What falls off the shelf goes behind glass in the museum. */
export function storeHeirloom(state: LeagueState, h: Heirloom): void {
  const list = (r2(state).stored ??= []);
  list.push({ id: h.id, name: h.name, season: h.season, carriers: h.carriers.map((c) => c.ign) });
  if (list.length > 30) list.shift();
}

export function addHeirloom(state: LeagueState, heirloom: Omit<Heirloom, 'carriers' | 'season'>, text: string): void {
  state.heirlooms ??= [];
  if (state.heirlooms.some((h) => h.id === heirloom.id)) return;
  state.heirlooms.push({ ...heirloom, season: state.season, carriers: [] });
  // The shelf is small: the oldest thing nobody is carrying goes
  if (state.heirlooms.length > SHELF_SIZE) {
    const oldest = state.heirlooms.findIndex((h) => h.holder === undefined);
    storeHeirloom(state, state.heirlooms.splice(oldest, 1)[0]);
  }
  state.events.push({ id: `heirloom-${heirloom.id}`, season: state.season, day: state.day, type: 'feat', text });
}

/** True when the user's club won a best of five after losing the first two games. */
export function reverseSwept(state: LeagueState): boolean {
  return state.playoffs.some((s) => {
    if (s.winnerTid !== state.userTid || s.bestOf < 5 || s.gids.length < 5) return false;
    return s.gids.slice(0, 2).every((gid) => state.games.find((g) => g.gid === gid)?.winnerTid !== state.userTid);
  });
}

/** When the playoffs end, see whether the user's season left anything behind. */
export function findHeirlooms(state: LeagueState, championTid: number): void {
  if (!userActive(state)) return;
  if (reverseSwept(state)) {
    addHeirloom(
      state,
      { id: `sweep-${state.season}`, name: `The mouse from the ${state.season} reverse sweep`, trait: 'clutch' },
      'Someone kept the mouse from that reverse sweep. It is on your shelf.'
    );
  }
  if (championTid !== state.userTid) return;
  const opening = state.games
    .filter((g) => g.season === state.season && !g.playoffs && (g.blue.tid === championTid || g.red.tid === championTid))
    .slice(0, 5);
  const slow = opening.filter((g) => g.winnerTid !== championTid).length >= 3;
  if (slow) {
    addHeirloom(
      state,
      { id: `hoodie-${state.season}`, name: `The hoodie from the ${state.season} slow start`, trait: 'comeback_king' },
      'The hoodie everyone wore through that awful start is on your shelf.'
    );
  } else {
    addHeirloom(
      state,
      { id: `key-${state.season}`, name: `The keycap from the ${state.season} final`, trait: 'playoff_riser' },
      'A keycap from the winning keyboard is on your shelf.'
    );
  }
  for (const h of state.heirlooms ?? []) {
    const carrier = h.carriers[h.carriers.length - 1];
    if (h.holder !== undefined && carrier) carrier.titles += 1;
  }
}

/** An object a retiring player leaves to the club. */
export function bequeath(state: LeagueState, p: Player): void {
  const good = (p.traits ?? []).find((t) => TRAITS[t.id].good)?.id;
  const trait: TraitId = good ?? 'iron_man';
  const things = ['mouse', 'headset', 'jersey', 'mousepad', 'lucky charm'];
  addHeirloom(
    state,
    { id: `left-${p.pid}`, name: `${p.ign}’s ${things[p.pid % things.length]}`, trait },
    `${p.ign} left something on your shelf before going.`
  );
}

function putBack(state: LeagueState, heirloom: Heirloom): void {
  const holder = state.players.find((p) => p.pid === heirloom.holder);
  if (holder?.heirloom?.id === heirloom.id) delete holder.heirloom;
  const carrier = heirloom.carriers[heirloom.carriers.length - 1];
  if (carrier && carrier.to === undefined) carrier.to = state.season;
  delete heirloom.holder;
}

/** Objects stay with the club: a player who leaves or retires hands theirs back. */
export function settleHeirlooms(state: LeagueState): void {
  for (const h of state.heirlooms ?? []) {
    if (h.holder === undefined) continue;
    const holder = state.players.find((p) => p.pid === h.holder);
    if (!holder || holder.tid !== state.userTid) putBack(state, h);
  }
}

/** Give an object to one of the user's players, or with no player, put it back on the shelf. */
export function giveHeirloom(state: LeagueState, id: string, pid?: number): LeagueState {
  const next = cloneState(state);
  const heirloom = next.heirlooms?.find((h) => h.id === id);
  if (!heirloom) return state;
  if (pid === undefined) {
    putBack(next, heirloom);
    return next;
  }
  const player = next.players.find((p) => p.pid === pid && p.tid === next.userTid);
  if (!player || heirloom.holder === pid) return state;
  putBack(next, heirloom);
  const held = next.heirlooms!.find((h) => h.id === player.heirloom?.id);
  if (held) putBack(next, held);
  heirloom.holder = pid;
  player.heirloom = { id, trait: heirloom.trait };
  heirloom.carriers.push({ pid, ign: player.ign, from: next.season, titles: 0 });
  return next;
}

/** At season's end, whoever carried an object may have picked up its trait. Mutates the state. */
export function learnFromHeirlooms(state: LeagueState): void {
  for (const h of state.heirlooms ?? []) {
    const p = state.players.find((x) => x.pid === h.holder);
    if (!p) continue;
    const situation = TRAITS[h.trait].situation;
    if ((p.traits ?? []).some((t) => TRAITS[t.id].situation === situation)) continue;
    // A scar made good teaches twice as often
    if (Math.random() >= (h.healed ? LEARN_CHANCE * 2 : LEARN_CHANCE)) continue;
    p.traits = [...(p.traits ?? []), { id: h.trait, seen: 0, revealed: true }];
    // The object has nothing left to teach, so its bonus stops
    delete p.heirloom;
    state.events.push({
      id: `learned-${state.season}-${p.pid}`,
      season: state.season,
      day: state.day,
      type: 'mentor',
      text: `${p.ign} carried ${h.name} all season and is now a ${TRAITS[h.trait].name}.`,
      pids: [p.pid],
    });
  }
}
