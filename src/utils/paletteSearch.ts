import { isUnseenProspect } from '../engine/origin';
import { potText } from '../engine/scouting';
import { LEAGUE_PLACES } from '../data/rivals';
import { LeagueState } from '../types';
import { NAV_SECTIONS, PALETTE_TAB_TARGETS } from './navigation';

export type PaletteItemKind = 'action' | 'page' | 'team' | 'player' | 'world';

export interface PaletteSecondaryAction {
  id: string;
  label: string;
  run: () => void;
}

export interface PaletteItem {
  id: string;
  kind: PaletteItemKind;
  title: string;
  subtitle: string;
  keywords: string;
  /** Higher values win ties on identical match scores. */
  priority?: number;
  badge?: string;
  run?: () => void;
  secondary?: PaletteSecondaryAction[];
}

export interface PaletteQuickAction {
  id: string;
  title: string;
  subtitle: string;
  keywords?: string;
  badge?: string;
  run: () => void;
}

export interface PaletteCallbacks {
  navigate: (target: string, teamId?: number) => void;
  openPlayer: (pid: number) => void;
  quickScout: (pid: number) => void;
  comparePlayer: (pid: number) => void;
}

const RECENT_KEY = 'lolsim_recent_jumps_v1';
const MAX_RECENTS = 5;

export function loadRecentJumps(): string[] {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(RECENT_KEY) : null;
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string').slice(0, MAX_RECENTS) : [];
  } catch {
    return [];
  }
}

export function recordRecentJump(id: string): string[] {
  const next = [id, ...loadRecentJumps().filter((x) => x !== id)].slice(0, MAX_RECENTS);
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function buildPaletteIndex(
  state: LeagueState,
  quickActions: PaletteQuickAction[],
  callbacks?: Partial<PaletteCallbacks>
): PaletteItem[] {
  const items: PaletteItem[] = [];
  const teamById = new Map(state.teams.map((t) => [t.tid, t]));

  for (const act of quickActions) {
    items.push({
      id: `act:${act.id}`,
      kind: 'action',
      title: act.title,
      subtitle: act.subtitle,
      keywords: `${act.title} ${act.subtitle} ${act.keywords ?? ''}`.toLowerCase(),
      badge: act.badge,
      priority: 100,
      run: act.run,
    });
  }

  for (const group of NAV_SECTIONS) {
    for (const nav of group.items) {
      items.push({
        id: `page:${nav.id}`,
        kind: 'page',
        title: nav.label,
        subtitle: group.section,
        keywords: `${nav.label} ${group.section} ${nav.id.replace(/_/g, ' ')}`.toLowerCase(),
        priority: 80,
        run: callbacks?.navigate ? () => callbacks.navigate!(nav.id) : undefined,
      });
    }
  }

  for (const tab of PALETTE_TAB_TARGETS) {
    if (tab.when && !tab.when(state)) continue;
    items.push({
      id: `page:${tab.id}`,
      kind: 'page',
      title: tab.label,
      subtitle: tab.subtitle,
      keywords: `${tab.label} ${tab.subtitle} ${tab.keywords ?? ''}`.toLowerCase(),
      priority: 72,
      run: callbacks?.navigate ? () => callbacks.navigate!(tab.target) : undefined,
    });
  }

  for (const team of state.teams) {
    const isUser = team.tid === state.userTid;
    items.push({
      id: `team:${team.tid}`,
      kind: 'team',
      title: `${team.name} (${team.abbrev})`,
      subtitle: `${team.city} · ${team.wins}-${team.losses}${isUser ? ' · Your club' : ''}`,
      keywords: `${team.name} ${team.abbrev} ${team.city} ${team.mascot} ${team.region}`.toLowerCase(),
      priority: isUser ? 68 : 60,
      badge: isUser ? 'YOU' : team.region,
      run: callbacks?.navigate ? () => callbacks.navigate!('roster', team.tid) : undefined,
      secondary: callbacks?.navigate
        ? [
            {
              id: 'history',
              label: 'History',
              run: () => callbacks.navigate!('club/history', team.tid),
            },
          ]
        : undefined,
    });
  }

  for (const club of state.internationalRivals ?? []) {
    const leagueName = Object.keys(LEAGUE_PLACES).find((lg) => club.id.toUpperCase().includes(lg.toUpperCase())) ?? club.region;
    items.push({
      id: `world:${club.id}`,
      kind: 'world',
      title: `${club.name} (${club.abbrev})`,
      subtitle: `${leagueName} · International club`,
      keywords: `${club.name} ${club.abbrev} ${club.region} ${leagueName} world abroad`.toLowerCase(),
      priority: 52,
      badge: club.region,
      run: callbacks?.navigate ? () => callbacks.navigate!(`world/${club.id}`) : undefined,
    });
  }

  for (const p of state.players) {
    if (p.tid === -2) continue; // Keep retired players out of quick search clutter
    const team = p.tid >= 0 ? teamById.get(p.tid) : undefined;
    const unseen = isUnseenProspect(state, p);
    const abroadClub = p.tid === -4 ? state.internationalRivals?.find((r) => r.id === p.abroadClubId) : undefined;
    const loc = team
      ? team.abbrev
      : p.tid === -1
        ? 'Free Agent'
        : p.tid === -4
          ? abroadClub
            ? `${abroadClub.abbrev} (Abroad)`
            : 'Abroad'
          : p.academyTid !== undefined
            ? `${teamById.get(p.academyTid)?.abbrev ?? ''} Academy`
            : 'Prospect';
    const ratingPart = unseen ? 'Ratings unseen' : `${p.ratings.ovr} OVR · ${potText(state, p)} POT`;
    const skills = (p.skills ?? []).join(' ');
    items.push({
      id: `player:${p.pid}`,
      kind: 'player',
      title: p.ign,
      subtitle: `${p.role} · ${loc} · ${ratingPart}`,
      keywords: `${p.ign} ${p.firstName} ${p.lastName} ${p.role} ${loc} ${team?.name ?? ''} ${skills}`.toLowerCase(),
      priority: unseen ? 30 : Math.min(55, Math.max(10, Math.round(p.ratings.ovr / 2))),
      badge: p.role,
      run: callbacks?.openPlayer ? () => callbacks.openPlayer!(p.pid) : undefined,
      secondary: [
        ...(callbacks?.quickScout
          ? [{ id: 'scout', label: 'Scout', run: () => callbacks.quickScout!(p.pid) }]
          : []),
        ...(callbacks?.comparePlayer
          ? [{ id: 'compare', label: 'Compare', run: () => callbacks.comparePlayer!(p.pid) }]
          : []),
      ],
    });
  }

  return items;
}

function scoreItem(item: PaletteItem, query: string): number {
  const title = item.title.toLowerCase();
  const titleHead = title.split(' (')[0];
  if (titleHead === query || title === query) return 1000;
  if (titleHead.startsWith(query)) return 850;
  if (title.startsWith(query)) return 800;
  const words = title.split(/[\s·\-()/]+/);
  if (words.some((w) => w.startsWith(query))) return 650;
  if (title.includes(query)) return 500;
  const kwWords = item.keywords.split(/[\s·\-()/]+/);
  if (kwWords.some((w) => w.startsWith(query))) return 320;
  if (item.keywords.includes(query)) return 200;
  return 0;
}

export function searchPalette(
  items: PaletteItem[],
  query: string,
  recentIds: string[] = [],
  limit = 18
): PaletteItem[] {
  const q = query.trim().toLowerCase();
  if (!q) {
    const byId = new Map(items.map((item) => [item.id, item]));
    const recents: PaletteItem[] = [];
    const seen = new Set<string>();
    for (const id of recentIds) {
      const found = byId.get(id);
      if (found && !seen.has(id)) {
        recents.push({ ...found, badge: 'Recent' });
        seen.add(id);
      }
    }
    const actions = items.filter((i) => i.kind === 'action' && !seen.has(i.id));
    for (const a of actions) seen.add(a.id);
    const pages = items.filter((i) => i.kind === 'page' && !seen.has(i.id)).slice(0, 8);
    return [...recents, ...actions, ...pages].slice(0, limit);
  }

  const terms = q.split(/\s+/).filter(Boolean);
  const scored: { item: PaletteItem; score: number }[] = [];
  for (const item of items) {
    const allMatch = terms.every((t) => item.title.toLowerCase().includes(t) || item.keywords.includes(t));
    if (!allMatch) continue;
    const score = scoreItem(item, q) + (item.priority ?? 0) * 0.25;
    scored.push({ item, score });
  }
  scored.sort((a, b) => b.score - a.score || a.item.title.localeCompare(b.item.title));
  return scored.slice(0, limit).map((s) => s.item);
}
