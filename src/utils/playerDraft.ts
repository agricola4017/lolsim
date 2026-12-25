/** Unsaved edits in the player editor. */
import { RATING_KEYS } from '../engine/ratings';
import { Player, PlayerArchetype, RatingKey, Role } from '../types';

export interface PlayerFields {
  pid: number;
  ign: string;
  age: number;
  role: Role;
  archetype: PlayerArchetype;
  tid: number;
  contractAmount: number;
  contractExp: number;
  pot: number;
  locked: boolean;
  ratings: Record<RatingKey, number>;
}

/** Unsaved edits, plus the player's values when the editing started. */
export interface PlayerDraft extends PlayerFields {
  base: PlayerFields;
}

function readPlayerFields(p: Player): PlayerFields {
  const ratings = {} as Record<RatingKey, number>;
  for (const k of RATING_KEYS) {
    ratings[k] = p.ratings[k];
  }
  return {
    pid: p.pid,
    ign: p.ign,
    age: p.age,
    role: p.role,
    archetype: p.archetype,
    tid: p.tid,
    contractAmount: p.contract.amount,
    contractExp: p.contract.exp,
    pot: p.ratings.pot,
    locked: Boolean(p.locked),
    ratings,
  };
}

export function buildDraftFromPlayer(p: Player): PlayerDraft {
  const fields = readPlayerFields(p);
  return { ...fields, base: fields };
}

/**
 * Bring a draft up to date with the player. Anything that changed in the league since the editing
 * started (age, ratings, team, contract) wins, and the other unsaved edits stay.
 */
export function refreshDraft(draft: PlayerDraft, p: Player): PlayerDraft {
  const now = readPlayerFields(p);
  const { base } = draft;
  const pick = <T,>(edited: T, before: T, current: T): T => (current === before ? edited : current);
  const ratings = {} as Record<RatingKey, number>;
  for (const k of RATING_KEYS) {
    ratings[k] = pick(draft.ratings[k], base.ratings[k], now.ratings[k]);
  }
  return {
    pid: now.pid,
    ign: pick(draft.ign, base.ign, now.ign),
    age: pick(draft.age, base.age, now.age),
    role: pick(draft.role, base.role, now.role),
    archetype: pick(draft.archetype, base.archetype, now.archetype),
    tid: pick(draft.tid, base.tid, now.tid),
    contractAmount: pick(draft.contractAmount, base.contractAmount, now.contractAmount),
    contractExp: pick(draft.contractExp, base.contractExp, now.contractExp),
    pot: pick(draft.pot, base.pot, now.pot),
    locked: pick(draft.locked, base.locked, now.locked),
    ratings,
    base: now,
  };
}
