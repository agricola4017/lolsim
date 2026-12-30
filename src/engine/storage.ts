import { awardEpithets } from './story/nicknames';
import { TEAM_PRESETS } from '../data/names';
import { LeagueState, OtherYear, PHASE_LABELS } from '../types';
import { refreshAllTeamStrategies } from './aiStrategy';
import { evaluateHallOfFame } from './awards';
import { INTERNATIONAL_PRESETS } from './international';
import { createNewLeague, rebalanceExistingLeagueRatings } from './league';
import { addSeasonPreview, syncSeriesCalls } from './analysts';
import { openOwnerMeeting } from './owner';
import { openMeta } from './meta';
import { ensureTraits } from './traits';
import { ensureImportMigration } from './imports';
import { openAcademies, refreshProspects } from './academy';
import { chooseStaffFromOldSave } from './decisions';
import { payQuestReward, refreshFranchiseQuests } from './quests';
import { assignNumbers } from './numbers';

const LEGACY_DEFAULT_TEAM_NAMES = new Set([
  'Apex Guardians',
  'Cloudbreak',
  'Cascade Stormbreakers',
  'Crimson Titans',
  'House of Ash',
  'Ashen Crown',
  'Aether Esports',
  'Koi Monarch',
  'Koi Dynasty',
  'Royal Blades',
  'Redline',
  'Crimson Syndicate',
  'Seoul Solstice',
  'Northwatch',
  'Northwatch Wardens',
  'Busan Tempest',
  'Blackwater',
  'Blackwater Reavers',
  'Jade Phoenix',
  'Gilded Fang',
  'Gilded Fang Dragons',
  'Golden Dragons',
  'Verdant Five',
  'Verdant Wraiths',
  'Ironclad Gaming',
  'Cinderblock',
  'Cinderblock Forge',
  'Nova Horizon',
  'Mirage',
  'Mirage Nomads',
]);

const LEGACY_STORAGE_KEY = 'lolsim_league_v1';
const SLOTS_META_KEY = 'lolsim_slots_meta_v1';
const ACTIVE_SLOT_KEY = 'lolsim_active_slot_v1';
const SLOT_PREFIX = 'lolsim_slot_';
const THEME_KEY = 'lolsim_theme_v1';

export interface LeagueSlotMeta {
  id: string;
  name: string;
  season: number;
  teamAbbrev: string;
  updatedAt: number;
  /** True once the newest copy of this slot lives in IndexedDB rather than localStorage. */
  inDb?: boolean;
}

const REQUIRED_LISTS = [
  'teams', 'players', 'champions', 'schedule', 'games', 'playoffs', 'awards', 'events',
] as const;
const REQUIRED_NUMBERS = ['season', 'day', 'userTid', 'nextPid', 'nextGid'] as const;

/** Say why a parsed file can't be used as a league, or return null if it can. */
export function findLeagueFileProblem(parsed: unknown): string | null {
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return 'This is not a LoLSim league file.';
  }
  const file = parsed as Partial<Record<keyof LeagueState, unknown>>;
  if (!Array.isArray(file.teams) && !Array.isArray(file.players)) {
    return 'This is not a LoLSim league file.';
  }
  const missing: string[] = [
    ...REQUIRED_LISTS.filter((k) => !Array.isArray(file[k])),
    ...REQUIRED_NUMBERS.filter((k) => !Number.isFinite(file[k])),
  ];
  if (typeof file.phase !== 'string' || !(file.phase in PHASE_LABELS)) missing.push('phase');
  if (typeof file.settings !== 'object' || file.settings === null) missing.push('settings');
  if (missing.length > 0) {
    return `This league file is incomplete (missing ${missing.join(', ')}). Nothing was changed.`;
  }
  const { teams, players, userTid } = parsed as LeagueState;
  if (players.length === 0 || !teams.some((t) => t.tid === userTid)) {
    return 'This league file has no players or is missing your team. Nothing was changed.';
  }
  return null;
}

/** What clubs held before the season choices: focus players, perks and paid specialists. */
interface OldClub {
  focusPids?: number[];
  perks?: { season: number; ids: string[] };
}
/** What a quarter of a growth token pays when it doesn't make a whole one. */
const PIECE_CASH = 25;
/** Perks that would only have paid off this offseason are refunded. */
const PERK_REFUND: Record<string, number> = { bootcamp: 400, psychologist: 300 };

/**
 * The season choices replaced tokens, focus players, perks and specialists. Players already being
 * developed become the ones the staff work on. Whole tokens are kept, and the rest is paid out. Mutates the state.
 */
function retireOldBoosts(state: LeagueState): void {
  const { boostedPids } = state as LeagueState & { boostedPids?: number[] };
  const mine: LeagueState['teams'][number] & OldClub = state.teams.find((t) => t.tid === state.userTid)!;
  if ((mine.focusPids || boostedPids) && !mine.choices) {
    const wanted = [...(mine.focusPids ?? []), ...mine.mentorPairs.map((m) => m.menteePid), ...(boostedPids ?? [])];
    chooseStaffFromOldSave(state, mine, wanted);
  }
  const perks = mine.perks?.season === state.season ? mine.perks.ids : [];
  const pieces = state.devTokenPieces ?? 0;
  if (pieces >= 4) state.growthTokens = (state.growthTokens ?? 0) + Math.floor(pieces / 4);
  const paid = (pieces % 4) * PIECE_CASH + perks.reduce((n, id) => n + (PERK_REFUND[id] ?? 0), 0);
  if (paid > 0) {
    mine.cash += paid;
    state.events.push({
      id: `boosts-${state.season}`,
      season: state.season,
      day: state.day,
      type: 'league',
      text: `Perks and part tokens are gone, so the club was paid $${paid}K for the ones you had. Whole growth tokens are kept. Each preseason you now choose what your staff work on instead.`,
      tids: [mine.tid],
    });
  }
  // Undefined fields are dropped when the league is saved
  Object.assign(state, { devTokenPieces: undefined, boostedPids: undefined });
  for (const t of state.teams) {
    Object.assign(t, { focusPids: undefined, perks: undefined, scrimFocus: undefined, specialist: undefined, sponsor: undefined });
  }
}

/** Fill in fields older saves lack and run version migrations. Mutates its argument. */
export function hydrateLeague(parsed: LeagueState): LeagueState {
  if (!parsed.progressionHistory) {
    parsed.progressionHistory =
      parsed.lastProgressionReport && parsed.lastProgressionReport.length > 0
        ? { [parsed.season]: parsed.lastProgressionReport }
        : {};
  }
  if (!parsed.quests) parsed.quests = [];
  if (!parsed.rivalryTracker) {
    parsed.rivalryTracker = { teamWinsVs: {}, teamLossesTo: {}, playerLossesTo: {} };
  }

  if (!parsed.historicalSnapshots) parsed.historicalSnapshots = [];
  if (!parsed.playoffHistory) parsed.playoffHistory = {};
  if (!parsed.worldsHistory) parsed.worldsHistory = [];
  if (!parsed.loreProgress) {
    parsed.loreProgress = {
      points: 0,
      solvedPuzzleIds: [],
      triviaCorrect: 0,
      triviaAttempted: 0,
      streak: 0,
    };
  }

  let migrated = parsed;
  if ((migrated.version ?? 1) < 2) {
    migrated = rebalanceExistingLeagueRatings(migrated);
    const seen = new Set<string>();
    for (const p of migrated.players) {
      const key = p.ign.toLowerCase();
      if (seen.has(key)) {
        p.ign = `${p.ign}${p.pid % 97}`;
      }
      seen.add(p.ign.toLowerCase());
    }
    migrated.version = 2;
  }

  if ((migrated.version ?? 1) < 3) {
    migrated.teams = migrated.teams.map((t, idx) => {
      const preset = TEAM_PRESETS[t.tid] ?? TEAM_PRESETS[idx];
      if (!preset) return t;
      if (!t.customBranded && LEGACY_DEFAULT_TEAM_NAMES.has(t.name)) {
        return {
          ...t,
          city: preset.city,
          mascot: preset.mascot,
          name: preset.name,
          abbrev: preset.abbrev,
          color: preset.color,
          secondaryColor: preset.secondaryColor,
          icon: preset.icon,
        };
      }
      return {
        ...t,
        city: t.city ?? preset.city,
        mascot: t.mascot ?? preset.mascot,
        icon: t.icon ?? preset.icon,
      };
    });

    if (Array.isArray(migrated.internationalRivals)) {
      migrated.internationalRivals = migrated.internationalRivals.map((r, idx) => {
        const preset =
          INTERNATIONAL_PRESETS.find((p) => p.id === r.id) ?? INTERNATIONAL_PRESETS[idx];
        if (!preset) return r;
        return {
          ...r,
          city: preset.city,
          mascot: preset.mascot,
          name: preset.name,
          abbrev: preset.abbrev,
          color: preset.color,
          secondaryColor: preset.secondaryColor,
          icon: preset.icon,
        };
      });
    }

    migrated.version = 3;
  }

  if ((migrated.version ?? 1) < 4) {
    // Tokens became quarter pieces; tokens already held or earned keep their full value
    migrated.devTokenPieces = (migrated.devMomentumTokens ?? 0) * 4;
    for (const q of migrated.quests ?? []) {
      const oldTokens = (q.reward as { devTokens?: number }).devTokens ?? 0;
      q.reward = {
        cashK: q.reward.cashK,
        hype: q.reward.hype,
        badge: q.reward.badge,
      };
      if (q.completed && !q.claimed) migrated.devTokenPieces += oldTokens * 4;
    }
    // Older versions let ratings climb. Offer a rebalance once, and never force it.
    const starters = migrated.players.filter((p) => p.tid >= 0 && p.rosterSlot < 5);
    const avgStarter = starters.reduce((sum, p) => sum + p.ratings.ovr, 0) / starters.length;
    migrated.rebalanceOffer = avgStarter >= 60;
    migrated.version = 4;
  }
  delete migrated.devMomentumTokens;
  retireOldBoosts(migrated);
  // Rewards used to wait for a click
  for (const q of migrated.quests ?? []) if (q.completed && !q.claimed) payQuestReward(migrated, q);

  // Retired players were once judged without most of their awards. This only ever adds inductees.
  for (const p of migrated.players) {
    if (p.tid === -2 && !p.hof && evaluateHallOfFame(p).eligible) p.hof = true;
  }

  // Leagues from before academies had prospects get their first group now
  if (migrated.prospectSeason === undefined) refreshProspects(migrated, migrated.season);
  openAcademies(migrated);
  for (const p of migrated.players) ensureTraits(p);
  for (const t of migrated.teams) assignNumbers(migrated, t.tid);
  ensureImportMigration(migrated);

  if (migrated.settings.realBudget === undefined && migrated.budgetOffer === undefined) {
    migrated.budgetOffer = true;
  }
  if (migrated.settings.toughRivals === undefined && migrated.rivalsOffer === undefined) {
    migrated.rivalsOffer = true;
  }
  if (!migrated.owner) {
    migrated.settings.disableFiring = true;
    openOwnerMeeting(migrated);
  }
  openMeta(migrated);
  if (!migrated.epithetsSeeded) {
    // A league with history gets its nicknames from the last full season, without a wall of news
    for (const [pid, nick] of Object.entries(migrated.r2?.nicknames ?? {})) {
      const p = migrated.players.find((x) => x.pid === Number(pid));
      if (p) p.epithet = { name: nick, why: 'the fans’ name for them', season: migrated.season, tier: 9 };
    }
    for (const season of [migrated.season - 1, migrated.season]) awardEpithets(migrated, season, true);
    migrated.epithetsSeeded = true;
  }
  refreshAllTeamStrategies(migrated);
  // Picks made after results are in would not be predictions, so a season under way gets none
  if (!migrated.games.some((g) => g.season === migrated.season)) addSeasonPreview(migrated);
  syncSeriesCalls(migrated);
  if ((migrated.quests ?? []).length === 0) {
    refreshFranchiseQuests(migrated);
  }
  return migrated;
}

export function listLeagueSlots(): LeagueSlotMeta[] {
  try {
    const raw = localStorage.getItem(SLOTS_META_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as LeagueSlotMeta[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeSlotsMeta(slots: LeagueSlotMeta[]): boolean {
  try {
    localStorage.setItem(SLOTS_META_KEY, JSON.stringify(slots));
    return true;
  } catch {
    return false;
  }
}

function upsertSlotMeta(meta: LeagueSlotMeta): boolean {
  const slots = listLeagueSlots();
  const idx = slots.findIndex((s) => s.id === meta.id);
  if (idx >= 0) slots[idx] = meta;
  else slots.push(meta);
  return writeSlotsMeta(slots);
}

export function getActiveLeagueSlotId(): string {
  return localStorage.getItem(ACTIVE_SLOT_KEY) || 'slot-1';
}

export function setActiveLeagueSlotId(slotId: string): void {
  try {
    localStorage.setItem(ACTIVE_SLOT_KEY, slotId);
  } catch (err) {
    console.error('Failed to remember the active save slot:', err);
  }
}

function getSlotStorageKey(slotId: string): string {
  return slotId === 'slot-1' ? LEGACY_STORAGE_KEY : `${SLOT_PREFIX}${slotId}`;
}

/** Where league saves live. Swappable so tests can run without a browser. */
export interface LeagueStore {
  get(slotId: string): Promise<unknown>;
  put(slotId: string, value: unknown): Promise<void>;
  remove(slotId: string): Promise<void>;
}

const DB_NAME = 'lolsim';
const DB_STORE = 'leagues';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(DB_STORE);
      req.onsuccess = () => {
        // Reopen on the next call if the browser closes the connection
        req.result.onclose = () => {
          dbPromise = null;
        };
        resolve(req.result);
      };
      req.onerror = () => reject(req.error);
    });
    dbPromise.catch(() => {
      dbPromise = null;
    });
  }
  return dbPromise;
}

async function runDbRequest<T>(
  mode: IDBTransactionMode,
  makeRequest: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(DB_STORE, mode);
    const req = makeRequest(tx.objectStore(DB_STORE));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => reject(tx.error ?? req.error);
    tx.onabort = () => reject(tx.error ?? req.error);
  });
}

const indexedDbStore: LeagueStore = {
  get: (slotId) => runDbRequest<unknown>('readonly', (s) => s.get(slotId)),
  put: async (slotId, state) => {
    await runDbRequest('readwrite', (s) => s.put(state, slotId));
  },
  remove: async (slotId) => {
    await runDbRequest('readwrite', (s) => s.delete(slotId));
  },
};

let store: LeagueStore = indexedDbStore;

export function setLeagueStoreForTests(next: LeagueStore | null): void {
  store = next ?? indexedDbStore;
}

export type SaveResult = { ok: true; superseded?: boolean } | { ok: false; error: string };

export type LoadResult =
  | { status: 'ok'; state: LeagueState }
  | { status: 'missing' }
  | { status: 'failed'; error: string };

function errorText(err: unknown): string {
  return err instanceof Error || err instanceof DOMException ? err.message : String(err);
}

// Storage calls run one at a time, so a load always sees earlier saves and a delete is never undone.
let queue: Promise<unknown> = Promise.resolve();
const newestUnsaved = new Map<string, LeagueState>();

function enqueue<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job);
  queue = run.catch(() => undefined);
  return run;
}

/** Save a league. If a newer save for the slot is already waiting, this one is skipped. */
export function saveLeague(
  state: LeagueState,
  slotId = getActiveLeagueSlotId()
): Promise<SaveResult> {
  newestUnsaved.set(slotId, state);
  return enqueue(async () => {
    if (newestUnsaved.get(slotId) !== state) return { ok: true, superseded: true };
    newestUnsaved.delete(slotId);
    return writeLeague(state, slotId);
  });
}

async function writeLeague(state: LeagueState, slotId: string): Promise<SaveResult> {
  const userTeam = state.teams.find((t) => t.tid === state.userTid);
  const meta: LeagueSlotMeta = {
    id: slotId,
    name: state.name,
    season: state.season,
    teamAbbrev: userTeam?.abbrev ?? 'PRL',
    updatedAt: Date.now(),
  };

  try {
    await store.put(slotId, state);
    if (!upsertSlotMeta({ ...meta, inDb: true })) {
      // localStorage is full. The old copy there is now stale, so remove it to make room.
      localStorage.removeItem(getSlotStorageKey(slotId));
      if (!upsertSlotMeta({ ...meta, inDb: true })) {
        return { ok: false, error: 'The save slot list could not be updated.' };
      }
    }
    return { ok: true };
  } catch (dbErr) {
    // IndexedDB is unavailable or full. localStorage still works for smaller leagues.
    try {
      localStorage.setItem(getSlotStorageKey(slotId), JSON.stringify(state));
      if (upsertSlotMeta({ ...meta, inDb: false })) return { ok: true };
    } catch {
      // Fall through and report the original problem
    }
    console.error('Failed to save league:', dbErr);
    return { ok: false, error: errorText(dbErr) };
  }
}

/** The copy of the league that plays the other world, kept beside its save slot. */
export interface OtherSave {
  id: string;
  state: LeagueState;
  years: OtherYear[];
}
const otherKey = (slotId: string) => `${slotId}~other`;

export const loadOtherWorld = (slotId: string): Promise<OtherSave | undefined> =>
  enqueue(async () => (await store.get(otherKey(slotId))) as OtherSave | undefined);

export const saveOtherWorld = (slotId: string, save: OtherSave): Promise<void> =>
  enqueue(() => store.put(otherKey(slotId), save));

/** The league as a season started, which the user's picked rosters are played from. */
export interface RosterStartSave {
  key: string;
  state: LeagueState;
}
const rosterKey = (slotId: string) => `${slotId}~rosters`;

export const loadRosterStart = (slotId: string): Promise<RosterStartSave | undefined> =>
  enqueue(async () => (await store.get(rosterKey(slotId))) as RosterStartSave | undefined);

export const saveRosterStart = (slotId: string, save: RosterStartSave): Promise<void> =>
  enqueue(() => store.put(rosterKey(slotId), save));

/** Give a copied league its own copy of the other world. */
export const copyOtherWorld = (from: string, to: string): Promise<void> =>
  enqueue(async () => {
    const save = await store.get(otherKey(from));
    if (save) await store.put(otherKey(to), save);
    const start = await store.get(rosterKey(from));
    if (start) await store.put(rosterKey(to), start);
  });

export function loadLeague(slotId = getActiveLeagueSlotId()): Promise<LoadResult> {
  return enqueue(() => readLeague(slotId));
}

async function readLeague(slotId: string): Promise<LoadResult> {
  const meta = listLeagueSlots().find((s) => s.id === slotId);
  try {
    let raw: unknown;
    const local = meta?.inDb ? null : localStorage.getItem(getSlotStorageKey(slotId));
    if (local) {
      raw = JSON.parse(local);
    } else {
      try {
        raw = await store.get(slotId);
      } catch (err) {
        if (meta) throw err;
      }
      if (raw === undefined) {
        return meta
          ? { status: 'failed', error: 'No saved data was found for this slot.' }
          : { status: 'missing' };
      }
    }
    const parsed = raw as LeagueState | null;
    if (!parsed || !Array.isArray(parsed.teams) || !Array.isArray(parsed.players)) {
      return { status: 'failed', error: 'The saved data is not a valid league.' };
    }
    return { status: 'ok', state: hydrateLeague(parsed) };
  } catch (err) {
    console.error(`Failed to load save slot ${slotId}:`, err);
    return { status: 'failed', error: errorText(err) };
  }
}

export interface BootResult {
  slotId: string;
  state: LeagueState;
  /** Set when the last-used save could not be opened. That save is left untouched. */
  loadError?: string;
}

/**
 * Load the last-used league at startup. If it can't be read, start a new league in a NEW slot,
 * so autosave never overwrites the save that failed to open.
 */
export async function bootLeague(): Promise<BootResult> {
  const slotId = getActiveLeagueSlotId();
  const res = await loadLeague(slotId);
  if (res.status === 'ok') return { slotId, state: res.state };
  if (res.status === 'missing') return { slotId, state: createNewLeague() };

  const existing = listLeagueSlots().find((s) => s.id === slotId);
  if (!existing) {
    upsertSlotMeta({
      id: slotId,
      name: 'Unreadable save',
      season: 0,
      teamAbbrev: '?',
      updatedAt: Date.now(),
    });
  }
  const newId = createNewSlotId();
  setActiveLeagueSlotId(newId);
  return {
    slotId: newId,
    state: createNewLeague(),
    loadError: `"${existing?.name ?? 'Your last save'}" could not be opened (${res.error}). It has not been changed or deleted. You are in a new league in a separate save slot.`,
  };
}
export function createNewSlotId(): string {
  return `slot-${Date.now().toString(36)}`;
}

export function deleteLeagueSlot(slotId: string): Promise<void> {
  newestUnsaved.delete(slotId);
  return enqueue(async () => {
    localStorage.removeItem(getSlotStorageKey(slotId));
    const remaining = listLeagueSlots().filter((s) => s.id !== slotId);
    writeSlotsMeta(remaining);
    if (getActiveLeagueSlotId() === slotId) {
      setActiveLeagueSlotId(remaining[0]?.id ?? 'slot-1');
    }
    try {
      await store.remove(slotId);
      await store.remove(otherKey(slotId));
      await store.remove(rosterKey(slotId));
    } catch (err) {
      console.error(`Failed to delete save slot ${slotId}:`, err);
    }
  });
}
export function loadTheme(): 'light' | 'dark' {
  const saved = localStorage.getItem(THEME_KEY);
  if (saved === 'dark' || saved === 'light') return saved;
  return 'light';
}

export function saveTheme(theme: 'light' | 'dark'): void {
  localStorage.setItem(THEME_KEY, theme);
}
