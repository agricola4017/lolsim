import { LeagueState } from '../types';
import { refreshAllTeamStrategies } from './aiStrategy';
import { rebalanceExistingLeagueRatings } from './league';
import { refreshFranchiseQuests } from './quests';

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
}

function hydrateLeague(parsed: LeagueState): LeagueState {
  parsed.teams = parsed.teams.map((t) => ({
    ...t,
    focusPids: Array.isArray(t.focusPids) ? t.focusPids : [],
  }));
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
  if (parsed.devMomentumTokens === undefined) parsed.devMomentumTokens = 0;
  if (!parsed.boostedPids) parsed.boostedPids = [];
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

  refreshAllTeamStrategies(migrated);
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

function writeSlotsMeta(slots: LeagueSlotMeta[]): void {
  try {
    localStorage.setItem(SLOTS_META_KEY, JSON.stringify(slots));
  } catch {
    // ignore
  }
}

export function getActiveLeagueSlotId(): string {
  return localStorage.getItem(ACTIVE_SLOT_KEY) || 'slot-1';
}

export function setActiveLeagueSlotId(slotId: string): void {
  localStorage.setItem(ACTIVE_SLOT_KEY, slotId);
}

function getSlotStorageKey(slotId: string): string {
  return slotId === 'slot-1' ? LEGACY_STORAGE_KEY : `${SLOT_PREFIX}${slotId}`;
}

export function saveLeague(state: LeagueState, slotId = getActiveLeagueSlotId()): void {
  const key = getSlotStorageKey(slotId);
  try {
    localStorage.setItem(key, JSON.stringify(state));
  } catch {
    try {
      const trimmed: LeagueState = {
        ...state,
        games: state.games.slice(-160).map((g, idx, arr) =>
          idx < arr.length - 50 ? { ...g, playByPlay: g.playByPlay.slice(0, 3) } : g
        ),
      };
      localStorage.setItem(key, JSON.stringify(trimmed));
    } catch (e2) {
      console.error('Failed to save league:', e2);
    }
  }

  // Keep slot metadata fresh
  const userTeam = state.teams.find((t) => t.tid === state.userTid);
  const slots = listLeagueSlots();
  const meta: LeagueSlotMeta = {
    id: slotId,
    name: state.name,
    season: state.season,
    teamAbbrev: userTeam?.abbrev ?? 'PRL',
    updatedAt: Date.now(),
  };
  const idx = slots.findIndex((s) => s.id === slotId);
  if (idx >= 0) slots[idx] = meta;
  else slots.push(meta);
  writeSlotsMeta(slots);
}

export function loadLeague(slotId = getActiveLeagueSlotId()): LeagueState | null {
  try {
    const key = getSlotStorageKey(slotId);
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LeagueState;
    if (!parsed || !Array.isArray(parsed.teams) || !Array.isArray(parsed.players)) {
      return null;
    }
    return hydrateLeague(parsed);
  } catch {
    return null;
  }
}

export function createNewSlotId(): string {
  return `slot-${Date.now().toString(36)}`;
}

export function deleteLeagueSlot(slotId: string): void {
  if (slotId === 'slot-1') {
    localStorage.removeItem(LEGACY_STORAGE_KEY);
  } else {
    localStorage.removeItem(getSlotStorageKey(slotId));
  }
  const remaining = listLeagueSlots().filter((s) => s.id !== slotId);
  writeSlotsMeta(remaining);
  if (getActiveLeagueSlotId() === slotId) {
    setActiveLeagueSlotId(remaining[0]?.id ?? 'slot-1');
  }
}

export function clearLeague(): void {
  deleteLeagueSlot(getActiveLeagueSlotId());
}

export function loadTheme(): 'light' | 'dark' {
  const saved = localStorage.getItem(THEME_KEY);
  if (saved === 'dark' || saved === 'light') return saved;
  return 'light';
}

export function saveTheme(theme: 'light' | 'dark'): void {
  localStorage.setItem(THEME_KEY, theme);
}
