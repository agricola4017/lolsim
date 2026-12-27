import { describe, expect, it, vi } from 'vitest';
import { createNewLeague } from '../league';
import { buildPaletteIndex, recordRecentJump, searchPalette } from '../../utils/paletteSearch';
import { canQuickSim, isPaletteShortcut } from '../../utils/shortcuts';
import { cueForEvent, isSfxEnabled, playSfx } from '../../utils/sfx';
import {
  buildDynastyCardSvg,
  buildPlayerCardSvg,
  buildWorldsChampionCardSvg,
  escapeXml,
} from '../../utils/shareCards';
import { GameRecord, PlayByPlayEvent } from '../../types';

const mockNative = vi.hoisted(() => ({ isNative: true }));
const mockWriteFile = vi.hoisted(() => vi.fn(async () => ({ uri: 'file:///cache/lolsim-card-player.png' })));
const mockShare = vi.hoisted(() => vi.fn(async () => undefined));

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => mockNative.isNative },
}));
vi.mock('@capacitor/filesystem', () => ({
  Directory: { Cache: 'CACHE' },
  Encoding: { UTF8: 'utf8' },
  Filesystem: { writeFile: mockWriteFile },
}));
vi.mock('@capacitor/share', () => ({
  Share: { share: mockShare },
}));

import { exportPngFile } from '../../utils/exportFile';

function makeGame(blueTid: number, redTid: number, winnerTid: number): GameRecord {
  const box = (tid: number, won: boolean) => ({
    tid,
    won,
    kills: 10,
    deaths: 5,
    assists: 15,
    gold: 50000,
    damage: 70000,
    towers: 6,
    inhibitors: 1,
    dragons: 2,
    heralds: 1,
    barons: 1,
    bans: [],
    picks: [],
    players: [],
  });
  return {
    gid: 1,
    season: 2026,
    day: 1,
    playoffs: false,
    durationMin: 30,
    blue: box(blueTid, winnerTid === blueTid),
    red: box(redTid, winnerTid === redTid),
    winnerTid,
    mvpPid: 1,
    playByPlay: [],
    goldTimeline: [],
  };
}

describe('Power-user UX: Palette, SFX, Poster Cards & Native Export', () => {
  it('ranks exact IGN matches high, masks unseen Origin prospects, and checks shortcuts', () => {
    const state = createNewLeague({ userTid: 0 });
    const target = state.players.find((p) => p.tid === 0)!;
    target.ign = 'StarlightX';
    const unseen = state.players.find((p) => p.tid === -1)!;
    unseen.ign = 'SecretKid';
    unseen.origin = { season: state.season, days: [] } as never;
    state.originRun = { season: state.season, pid: unseen.pid } as never;
    state.draft = { season: state.season, next: 0, picks: [{ pick: 1, round: 1, tid: 0 }] } as never;

    const index = buildPaletteIndex(state, [
      { id: 'sim', title: 'Advance 1 day', subtitle: 'Sim', run: () => {} },
    ]);
    const hits = searchPalette(index, 'StarlightX');
    expect(hits[0]?.title).toBe('StarlightX');

    const maskedHits = searchPalette(index, 'SecretKid');
    expect(maskedHits[0]?.subtitle).toContain('unseen');

    expect(isPaletteShortcut({ key: 'k', ctrlKey: true, metaKey: false, altKey: false })).toBe(true);
    expect(isPaletteShortcut({ key: 'K', ctrlKey: false, metaKey: true, altKey: false })).toBe(true);
    expect(isPaletteShortcut({ key: 'k', ctrlKey: false, metaKey: false, altKey: false })).toBe(false);
    expect(canQuickSim({ phase: 'REGULAR_SEASON', repeat: false, popupOpen: true })).toBe(false);
    expect(canQuickSim({ phase: 'REGULAR_SEASON', repeat: false, popupOpen: false })).toBe(true);

    const rec = recordRecentJump('a');
    expect(Array.isArray(rec)).toBe(true);
  });

  it('maps play-by-play events to WebAudio cues and no-ops safely in Node', () => {
    const game = makeGame(0, 1, 0);
    const ev = (type: PlayByPlayEvent['type'], text: string): PlayByPlayEvent => ({
      minute: 20,
      type,
      tid: 0,
      text,
      goldDiff: 1000,
    });
    expect(cueForEvent(ev('first_blood', 'First Blood!'), game, 0)).toBe('first_blood');
    expect(cueForEvent(ev('baron', 'Team takes Baron'), game, 0)).toBe('baron');
    expect(cueForEvent(ev('baron', 'Jungler steals it!'), game, 0)).toBe('steal');
    expect(cueForEvent(ev('dragon', 'ELDER DRAGON slain'), game, 0)).toBe('elder');
    expect(cueForEvent(ev('dragon', 'DRAGON SOUL claimed'), game, 0)).toBe('dragon_soul');
    expect(cueForEvent(ev('dragon', 'Infernal dragon slain'), game, 0)).toBeNull();
    expect(cueForEvent(ev('teamfight', 'ACE! Blue wipes Red'), game, 0)).toBe('ace');
    expect(cueForEvent(ev('nexus', 'Nexus destroyed'), game, 0)).toBe('nexus_win');
    expect(cueForEvent(ev('nexus', 'Nexus destroyed'), game, 1)).toBe('nexus_loss');
    expect(cueForEvent(ev('draft', 'Draft complete'), game, 0)).toBeNull();

    expect(isSfxEnabled()).toBe(false);
    expect(() => playSfx('baron')).not.toThrow();
  });

  it('builds standalone escaped poster SVGs without CSS variables, foreignObject, or duplicate IDs', () => {
    const state = createNewLeague({ userTid: 0 });
    state.teams[0].name = 'AT&T <"Legends">';
    const p = state.players.find((x) => x.tid === 0)!;
    p.ign = 'A<B>&"C"';

    expect(escapeXml(`&<>"'`)).toBe('&amp;&lt;&gt;&quot;&apos;');

    const dynasty = buildDynastyCardSvg(state, 0);
    const player = buildPlayerCardSvg(state, p.pid);
    expect(buildWorldsChampionCardSvg(state)).toBeNull();

    for (const art of [dynasty, player]) {
      expect(art.svg.startsWith('<svg ')).toBe(true);
      expect(art.svg.endsWith('</svg>')).toBe(true);
      expect(art.svg).not.toContain('var(--');
      expect(art.svg).not.toContain('<foreignObject');
      expect(art.svg).toContain('&amp;');
      const ids = [...art.svg.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids.some((id) => id.includes('#'))).toBe(false);
    }

    // Worlds champion card returns valid SVG when user won Worlds
    state.worldsHistory = [
      {
        season: state.season,
        completed: true,
        championId: 'reg-0',
        championName: state.teams[0].name,
        finalsMvpIgn: p.ign,
        participants: [
          {
            id: 'reg-0',
            tid: 0,
            name: state.teams[0].name,
            abbrev: state.teams[0].abbrev,
            region: state.teams[0].region,
            color: state.teams[0].color,
            secondaryColor: state.teams[0].secondaryColor,
            seedLabel: 'PRL #1',
            starters: state.players.filter((x) => x.tid === 0 && x.rosterSlot < 5),
            worldsTitles: 1,
          },
        ],
        series: [
          {
            id: 'w-fin',
            round: 4,
            roundName: 'Worlds Grand Final',
            bestOf: 5,
            blueId: 'reg-0',
            redId: 'intl-lck-1',
            blueWins: 3,
            redWins: 1,
            winnerId: 'reg-0',
            gids: [],
          },
        ],
        games: [],
      },
    ];
    state.worlds = state.worldsHistory[0];
    const wc = buildWorldsChampionCardSvg(state);
    expect(wc).not.toBeNull();
    expect(wc!.svg).not.toContain('var(--');
    expect(wc!.svg).not.toContain('<foreignObject');
  });

  it('writes raw base64 (no encoding) to Directory.Cache on Capacitor Android and swallows cancel', async () => {
    mockNative.isNative = true;
    mockWriteFile.mockClear();
    mockShare.mockClear();

    const res = await exportPngFile(
      'lolsim-card-player.png',
      { blob: new Blob(['png']), base64: 'iVBORw0KGgo=' },
      { title: 'Card', text: 'Summary' }
    );
    expect(res).toBe('shared');
    expect(mockWriteFile).toHaveBeenCalledWith({
      path: 'lolsim-card-player.png',
      data: 'iVBORw0KGgo=',
      directory: 'CACHE',
    });
    expect(mockShare).toHaveBeenCalledWith({
      title: 'Card',
      text: 'Summary',
      files: ['file:///cache/lolsim-card-player.png'],
    });

    mockShare.mockRejectedValueOnce(new Error('Share canceled'));
    const cancelled = await exportPngFile('lolsim-card-player.png', {
      blob: new Blob(['png']),
      base64: 'iVBORw0KGgo=',
    });
    expect(cancelled).toBe('cancelled');
  });
});
