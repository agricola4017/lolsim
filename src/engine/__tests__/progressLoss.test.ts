import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LeagueState } from '../../types';
import { canQuickSim } from '../../utils/shortcuts';
import { createNewLeague, godModeAutoPlaySeasons } from '../league';
import {
  bootLeague,
  deleteLeagueSlot,
  LeagueStore,
  listLeagueSlots,
  loadLeague,
  saveLeague,
  setLeagueStoreForTests,
} from '../storage';

const SLOT_1_KEY = 'lolsim_league_v1';

class FakeLocalStorage {
  data = new Map<string, string>();
  constructor(private limit = 5_000_000) {}
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    let used = value.length;
    for (const [k, v] of this.data) if (k !== key) used += v.length;
    if (used > this.limit) throw new Error('QuotaExceededError');
    this.data.set(key, value);
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
}

class FakeStore implements LeagueStore {
  data = new Map<string, unknown>();
  broken = false;
  private check() {
    if (this.broken) throw new Error('database unavailable');
  }
  async get(id: string) {
    this.check();
    return structuredClone(this.data.get(id));
  }
  async put(id: string, state: LeagueState) {
    this.check();
    this.data.set(id, structuredClone(state));
  }
  async remove(id: string) {
    this.check();
    this.data.delete(id);
  }
}

describe('saves are never lost silently', () => {
  let local: FakeLocalStorage;
  let store: FakeStore;

  beforeEach(() => {
    local = new FakeLocalStorage();
    store = new FakeStore();
    vi.stubGlobal('localStorage', local);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    setLeagueStoreForTests(store);
  });

  afterEach(() => {
    setLeagueStoreForTests(null);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('saves and reloads a league too big for localStorage, with every game kept', async () => {
    const league = createNewLeague();
    (league as unknown as { filler: string }).filler = 'x'.repeat(6_000_000);
    league.season = 2040;
    expect(await saveLeague(league, 'slot-1')).toEqual({ ok: true });

    const res = await loadLeague('slot-1');
    expect(res.status === 'ok' && res.state.season).toBe(2040);
  });

  it('moves an existing localStorage save over, then prefers the newer copy', async () => {
    const old = createNewLeague({ name: 'Old Save' });
    local.setItem(SLOT_1_KEY, JSON.stringify(old));

    const boot = await bootLeague();
    expect(boot.state.name).toBe('Old Save');
    await saveLeague({ ...boot.state, season: old.season + 1 }, boot.slotId);

    const res = await loadLeague('slot-1');
    expect(res.status === 'ok' && res.state.season).toBe(old.season + 1);
  });

  it('still prefers the newer copy when localStorage was full during the move', async () => {
    const old = createNewLeague();
    local = new FakeLocalStorage(JSON.stringify(old).length + 10);
    vi.stubGlobal('localStorage', local);
    local.setItem(SLOT_1_KEY, JSON.stringify(old));

    expect((await saveLeague({ ...old, season: 2050 }, 'slot-1')).ok).toBe(true);
    const res = await loadLeague('slot-1');
    expect(res.status === 'ok' && res.state.season).toBe(2050);
  });

  it('reports a failed save and leaves the slot details unchanged', async () => {
    const league = createNewLeague();
    await saveLeague(league, 'slot-1');
    const before = listLeagueSlots()[0];

    store.broken = true;
    const big = { ...league, season: 2099, filler: 'x'.repeat(6_000_000) } as LeagueState;
    const res = await saveLeague(big, 'slot-1');
    expect(res.ok).toBe(false);
    expect(listLeagueSlots()[0]).toEqual(before);
  });

  it('falls back to localStorage when the database is unavailable, and reloads from it', async () => {
    store.broken = true;
    const league = { ...createNewLeague(), season: 2033 };
    expect((await saveLeague(league, 'slot-1')).ok).toBe(true);
    const res = await loadLeague('slot-1');
    expect(res.status === 'ok' && res.state.season).toBe(2033);
  });

  it('never overwrites a save that fails to load', async () => {
    local.setItem(SLOT_1_KEY, '{"teams": [ damaged');
    const boot = await bootLeague();
    expect(boot.loadError).toBeTruthy();
    expect(boot.slotId).not.toBe('slot-1');

    await saveLeague(boot.state, boot.slotId);
    expect(local.getItem(SLOT_1_KEY)).toBe('{"teams": [ damaged');
    expect(listLeagueSlots().map((s) => s.id)).toContain('slot-1');
  });

  it('treats an unavailable database as a failed load, not as a new player', async () => {
    await saveLeague(createNewLeague(), 'slot-1');
    store.broken = true;
    const boot = await bootLeague();
    expect(boot.slotId).not.toBe('slot-1');
    expect(boot.loadError).toBeTruthy();
  });

  it('starts a first-time player in slot-1 without a warning', async () => {
    const boot = await bootLeague();
    expect(boot.slotId).toBe('slot-1');
    expect(boot.loadError).toBeUndefined();
  });

  it('keeps only the newest of several queued saves, and a delete is final', async () => {
    const league = createNewLeague();
    const first = saveLeague({ ...league, season: 1 }, 'slot-1');
    const second = saveLeague({ ...league, season: 2 }, 'slot-1');
    expect(await first).toEqual({ ok: true, superseded: true });
    expect(await second).toEqual({ ok: true });
    expect((store.data.get('slot-1') as LeagueState).season).toBe(2);

    void saveLeague({ ...league, season: 3 }, 'slot-1');
    await deleteLeagueSlot('slot-1');
    expect(store.data.has('slot-1')).toBe(false);
    expect(listLeagueSlots()).toHaveLength(0);
  });
});

describe('S shortcut', () => {
  const base = { phase: 'REGULAR_SEASON' as const, repeat: false, popupOpen: false };

  it('sims during the season but never moves the offseason on', () => {
    expect(canQuickSim(base)).toBe(true);
    expect(canQuickSim({ ...base, phase: 'RESIGNING' })).toBe(false);
    expect(canQuickSim({ ...base, phase: 'FREE_AGENCY' })).toBe(false);
  });

  it('ignores a held key and open pop-ups', () => {
    expect(canQuickSim({ ...base, repeat: true })).toBe(false);
    expect(canQuickSim({ ...base, popupOpen: true })).toBe(false);
  });
});

describe('Auto-Play Seasons', () => {
  it("keeps a playable roster on the user's team and restores Spectator Mode", () => {
    const base = createNewLeague({ userTid: 0 });
    const result = godModeAutoPlaySeasons(base, 3);
    expect(result.season).toBe(base.season + 3);
    expect(result.players.filter((p) => p.tid === 0).length).toBeGreaterThanOrEqual(5);
    expect(result.settings.spectatorMode).toBe(false);
    expect(base.settings.spectatorMode).toBe(false);
  }, 60_000);
});
