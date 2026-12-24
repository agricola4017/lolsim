import { LeagueState } from '../types';
import { rebalanceExistingLeagueRatings } from './league';
import { refreshFranchiseQuests } from './quests';

const STORAGE_KEY = 'lolsim_league_v1';
const THEME_KEY = 'lolsim_theme_v1';

export function saveLeague(state: LeagueState): void {
  try {
    // Cap stored full play-by-play games to keep localStorage fast & within browser quota
    const serialized = JSON.stringify(state);
    localStorage.setItem(STORAGE_KEY, serialized);
  } catch (err) {
    console.warn('Could not persist full league to localStorage, trimming old play-by-play:', err);
    try {
      const trimmed: LeagueState = {
        ...state,
        games: state.games.slice(-180).map((g, idx, arr) =>
          idx < arr.length - 60 ? { ...g, playByPlay: g.playByPlay.slice(0, 3) } : g
        ),
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
    } catch (e2) {
      console.error('Failed to save league:', e2);
    }
  }
}

export function loadLeague(): LeagueState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LeagueState;
    if (!parsed || !Array.isArray(parsed.teams) || !Array.isArray(parsed.players)) {
      return null;
    }
    // Backward-compatible Phase 2 hydration for older saved leagues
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
    if (!parsed.loreProgress) {
      parsed.loreProgress = {
        points: 0,
        solvedPuzzleIds: [],
        triviaCorrect: 0,
        triviaAttempted: 0,
        streak: 0,
      };
    }

    // Automatic non-destructive migration for existing v1 playtest leagues -> v2 BBGM scale
    let migrated = parsed;
    if ((migrated.version ?? 1) < 2) {
      migrated = rebalanceExistingLeagueRatings(migrated);
      // Deduplicate any colliding IGNs from v1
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

    if ((migrated.quests ?? []).length === 0) {
      refreshFranchiseQuests(migrated);
    }
    return migrated;
  } catch {
    return null;
  }
}

export function clearLeague(): void {
  localStorage.removeItem(STORAGE_KEY);
}

export function loadTheme(): 'light' | 'dark' {
  const saved = localStorage.getItem(THEME_KEY);
  if (saved === 'dark' || saved === 'light') return saved;
  return 'light';
}

export function saveTheme(theme: 'light' | 'dark'): void {
  localStorage.setItem(THEME_KEY, theme);
}
