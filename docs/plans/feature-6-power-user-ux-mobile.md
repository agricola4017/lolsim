# Feature #6: Power-User UX & Shareable Dynasty Cards — Implementation Plan & Mobile/Android APK Feasibility

## 1. Honest Mobile / Android APK Feasibility Breakdown ("won't this break on mobile?")

**Bottom line:** All 3 sub-features work natively on **Android APK (Capacitor 8)**, **mobile web/PWA (Chrome Android & iOS Safari)**, and **desktop**. Nothing here is desktop-only except the `Ctrl+K` / `Cmd+K` keybinding itself (which follows the exact same pattern as existing `S` / `Alt+W` shortcuts in `src/utils/shortcuts.ts` and `.hint-mouse` in `src/index.css`). Even better: the codebase **already ships** the exact Capacitor plugins (`@capacitor/filesystem ^8.1.7`, `@capacitor/share ^8.0.4`, `@capacitor/app ^8.0.0`), Android `FileProvider` (`android/app/src/main/res/xml/file_paths.xml` with `<cache-path>`), and IME `WindowInsets` plumbing (`MainActivity.java`) needed to make all three feel first-class on Android with **zero new native dependencies or Android permissions**.

### 1a. Quick-Jump / Command Palette
- **Feasibility:** **100% works on mobile & Android APK** — arguably *more* useful on phones because `App.tsx` now has 24+ views split across 6 sidebar sections and hundreds of players/teams.
- **Trigger parity:**
  - Desktop: `Ctrl+K` / `Cmd+K` (and `/` outside inputs) + topbar search button showing a `.hint-mouse` `Ctrl+K` badge.
  - Mobile & Android APK: 1-tap `Search` icon button in `.topbar` (`min-width/height: 44px` touch target) + a "Jump to player, team, page…" tap row at the top of `.sidebar` drawer.
- **IME / Keyboard behavior:** `MainActivity.java` already listens for `WindowInsetsCompat.Type.systemBars() | displayCutout() | ime()` and pads `android.R.id.content`. When Android's keyboard pops up, the WebView shrinks vertically to the visible space above the keyboard. Pinning the palette to the top (`align-items: flex-start`, `z-index: 500` above `.topbar` `140` and `.mobile-bottom-nav` `120`) with a scrollable result list (`max-height: calc(100dvh - 20px)`) and `font-size: 16px` input (prevents iOS Safari focus zoom) keeps results comfortably visible above the keyboard on both Android APK and mobile browsers.
- **Zero-typing convenience on mobile:** Empty query shows **Recent Jumps** (last 5 visited players/teams/views) + top quick actions so thumb navigation often takes 2 taps with no typing.
- **Indexed entities (grounded in `LeagueState` & `App.tsx`):**
  - **Players** (`state.players`): matches `ign`, `firstName`, `lastName`, `role`, team `abbrev`, `skills` (masks ratings for `isUnseenProspect(state, p)`). Primary tap -> `openPlayer(pid)`; secondary compact buttons (`>=40px`) -> Quick Scout (`setQuickScoutPid`) / Compare (`addComparePlayer`).
  - **Teams** (`state.teams`): matches `name`, `abbrev`, `city`, `mascot` -> `navigate('roster', tid)` + secondary action for `navigate('team_history', tid)`.
  - **International/World Clubs** (when `state.worldLeagues` / `state.worlds` exist) -> `navigate('world/<id>')`.
  - **Pages** (derived from a shared `NAV_ITEMS` definition extracted from `App.tsx`, including conditional `draft` & `puzzles` when unlocked).
  - **Commands**: Sim 1 Day (guarded by `canQuickSim`), Watch Next Match, Toggle Theme, Toggle Match SFX, Share Dynasty Card, Export Backup.

### 1b. Optional WebAudio Match & UI SFX
- **Feasibility:** **100% works on Android WebView (minSdk 24 / Chromium), Chrome Android, iOS Safari, and Desktop**, with **0 KB of audio asset bloat** (pure `AudioContext` oscillator + filtered noise + gain envelopes). Works 100% offline in APK & PWA.
- **Honest mobile caveats & mitigations:**
  - **Default OFF (opt-in):** Persisted in `localStorage` (`lolsim_sfx_v1`, default `'0'`). Commuters/mobile players won't get ambushed by sound; toggling it ON plays a crisp chime *inside the click handler*, which simultaneously satisfies WebView/Safari's trusted-gesture audio unlock.
  - **Autoplay lock:** Android WebView (`mediaPlaybackRequiresUserGesture`) & iOS Safari start `AudioContext` in `'suspended'`. Lazy-create one shared `AudioContext`, call `unlockAudio()` on first `pointerdown`/`keydown` (and inside toggle/Play/Watch clicks), and **no-op silently** if still suspended (never throw or queue delayed sounds).
  - **App backgrounding:** Suspend `AudioContext` on `document.visibilitychange` (`hidden`) and Capacitor `App.addListener('appStateChange', { isActive: false })` so switching apps on Android never leaves oscillators bleeding.
  - **4x replay speed cacophony:** `src/utils/livePace.ts` steps events as fast as `250ms` at `4x`. Enforce a per-cue cooldown (`>=220ms`), route through a master `GainNode` (~`0.25`) + `DynamicsCompressorNode`, and only fire cues during `liveMode && isPlaying && !liveFinished` in `GameView.tsx` (never on box-score open or "Skip to End").
  - **iOS Safari mute switch note:** WebAudio on iOS Safari follows the hardware mute switch (expected/good on phones); on Android it follows Media volume.
- **Exact event triggers mapped to real `gameSim.ts` / `App.tsx` events:**
  - **First Blood:** `ev.type === 'first_blood'` (`src/types/index.ts:689`, `gameSim.ts:878`).
  - **Baron Nashor:** `ev.type === 'baron'` (`gameSim.ts:956`), extra steal sting if `/steals it/i.test(ev.text)`.
  - **Elder Dragon / Dragon Soul:** `ev.type === 'dragon'` (`gameSim.ts:942-945`) — distinct dramatic cue for `/ELDER DRAGON/i`, celebratory swell for `/DRAGON SOUL/i`, steal sting for `/steals it/i`.
  - **Ace / Nexus Fall:** `ev.type === 'teamfight' && ev.text.startsWith('ACE!')` (`gameSim.ts:909`) and `ev.type === 'nexus'` (`gameSim.ts:1022`, win vs loss chord based on `state.userTid`).
  - **Game 5 "Silver Scrapes" Hype Stinger:** Fired once when starting live broadcast of a Bo5 decider (`game.playoffs && game.gameNumber === 5`). *Legal note:* synthesize an **original** ~2.4s 138 BPM synth-arpeggio "Game 5 Anthem" riff capturing the hype feel rather than transcribing copyrighted Danny McCarthy audio.
  - **Trophy / Achievement Fanfare:** Triggered when `WorldsTrophy` opens (`App.tsx:605`) and subtle UI ticks for signing/quest/feat `Notices` (optional secondary UI toggle or unified SFX toggle).

### 1c. Shareable Career / Dynasty Poster Card (PNG & SVG)
- **Feasibility:** **Works cleanly on Android APK, iOS/Android mobile web, and Desktop** — *specifically because* `exportFile.ts` already solved the Android WebView download problem!
- **Exact share/download pipeline (`exportImageFile` in `src/utils/exportFile.ts`):**
  1. **Capacitor Native Android APK (`Capacitor.isNativePlatform()`):**
     - Android WebView silently ignores `<a download>` on `blob:` URLs (already noted in `exportFile.ts:17`), and `navigator.share({ files })` is often unavailable/blocked in Capacitor WebView (`https://localhost`).
     - **Solution:** Strip `data:image/png;base64,` from `canvas.toDataURL('image/png')` and call `Filesystem.writeFile({ path: filename, data: base64, directory: Directory.Cache })` (**omit `encoding`** so `@capacitor/filesystem` writes raw binary PNG bytes). Then pass `{ title, text, files: [uri] }` to `@capacitor/share`'s `Share.share(...)`.
     - `AndroidManifest.xml` already registers `androidx.core.content.FileProvider` (`${applicationId}.fileprovider`) with `res/xml/file_paths.xml` exposing `<cache-path name="my_cache_images" path="." />`. This opens the **native Android Share Sheet** (Discord, WhatsApp, X, Reddit, Photos/Files "Save") with **zero new plugins and zero storage permissions** (compliant with `targetSdkVersion = 36`).
     - Swallow `/cancell?ed/i` rejection just like `exportTextFile`.
  2. **Mobile Web / PWA (Chrome Android, iOS Safari 15+ over HTTPS):**
     - Build `new File([pngBlob], filename, { type: 'image/png' })`.
     - Check `navigator.canShare?.({ files: [file] })` -> `await navigator.share({ title, text, files: [file] })` (swallowing `AbortError` on cancel).
  3. **Desktop / Fallback (Firefox, HTTP localhost, unsupported share):**
     - Standard `<a download={filename}>` with `URL.createObjectURL(pngBlob)` + revoke on timeout.
     - Bonus desktop buttons in the preview modal: **Copy PNG** (`navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })])` gated on feature detection) and **Download SVG** (uses `exportTextFile` with `image/svg+xml`).
- **3 High-Impact Card Templates (all pure standalone SVG `960x1200` 4:5 portrait — crisp on phones, embeds cleanly on Discord/Reddit/X, ~4.6MB RGBA canvas buffer, <100ms render):**
  1. **Franchise Dynasty Poster** (triggers in `TeamHistoryView.tsx` header, `MuseumView.tsx`, `ClubView.tsx`):
     - Team crest (reusing vector paths from `TeamLogo.tsx`), franchise name, latest dynasty banner (`state.dynasties`), season span, all-time W–L & Win%, domestic + Worlds trophies (`state.awards`, `state.worldsHistory`), Museum cases (`filled/total` from `museumRooms(state)`), retired numbers (`team.retiredNumbers`), Top 3 Franchise Legends (`contribScore`), and championship/active starting 5.
  2. **Player Career / HOF Card** (triggers in `PlayerView.tsx` header action bar next to Watch/Compare + `LoreAndDreamView.tsx` GOAT rows):
     - Player portrait (reusing vector shapes from `PlayerAvatar.tsx`), IGN, real name, `#number`, role pill, archetype, HOF/GOAT rank (`computeGoatRankings`), Peak & Current OVR, Career GP / W-L / KDA / DPM / Career Impact (`summarizeImpact`) / VORP, Top 3 Champions (`champMastery` + `champsPlayed`), Awards strip (Titles, Worlds, MVPs, FMVPs, All-League), and an inline SVG OVR Career Trajectory sparkline (`ratingsHistory`).
  3. **Worlds Champion Poster** (1-tap "Share Champion Card" button directly inside `WorldsTrophy.tsx` above "Continue"):
     - Uses `userWorldsRun(state)` (5 champion starters with portraits, Finals score & Finals MVP, knockout path, Worlds awards).

---

## 2. Exact UX / Mobile Trade-Offs & Android WebView Caveats

| Area | Codebase Reality / Caveat | Design Decision / Fix |
|---|---|---|
| **360px Mobile `.topbar` Crowding** | `src/index.css` `<=768px` already fits Menu (`38px`) + Play split (`~92px`) + `.topbar-meta` (`flex:1`) + `SaveStatus` + `GOD` pill + Theme (`38px`). Adding *both* Search and Audio buttons overflows 360px phones. | Put **Search** icon in `.topbar` on all viewports (1-tap anywhere). Put **SFX toggle** in `.topbar` on desktop (`>768px`), inside `.sidebar-mobile-header` on mobile, inside `GameView`'s live control bar on all viewports, and as a Command Palette action. |
| **Android Hardware Back Button (`src/main.tsx:17-27`)** | `CapApp.addListener('backButton')` only checks `window.location.hash` and calls `history.back()` or `CapApp.exitApp()`. Pressing Back while a modal/palette is open would navigate behind it or exit the app on `#/dashboard`. | Dispatch a cancelable `CustomEvent('lolsim:back', { cancelable: true })` on `window` inside `backButton` listener first; if `preventDefault()` is called by an open modal/palette/drawer, consume the back press instead of mutating history or exiting. |
| **Android IME Resize (`MainActivity.java:35-44`)** | `Type.ime()` padding shrinks the entire WebView height to ~350–450px when keyboard opens. Centered modals clip at top/bottom. | Command Palette backdrop uses `align-items: flex-start; padding-top: max(12px, var(--safe-top)); z-index: 500`, sticky search bar, `overflow-y: auto` results list constrained to `100dvh`. |
| **Shortcut Collision (`src/App.tsx:662`)** | `popupOpen = table !== null || quickScoutPid !== null` currently misses `trophyOpen`, and must also block `S` / `Alt+W` when Command Palette or Share Card Modal is open. | Expand `popupOpen` to `table !== null || quickScoutPid !== null || paletteOpen || shareCard !== null || trophyOpen`. |
| **SVG -> Canvas Tainting & Styling** | Loading SVG into `HTMLImageElement` runs in an isolated document: `var(--bg-surface)` resolves to transparent/invalid, and `<foreignObject>` taints `<canvas>` or drops text on iOS WebKit / Android WebView. | Pure standalone SVG string builder with explicit hex colors, `<linearGradient>` / `<path>` / `<text>` only (**zero `<foreignObject>`**, **zero CSS vars**, **zero external URLs**), system font stack, strict XML escaping, and character-length truncation. |
| **Reuse of `TeamLogo` & `PlayerAvatar` SVGs** | Both currently live in React TSX (`src/components/TeamLogo.tsx`, `src/components/PlayerAvatar.tsx`; note `PlayerAvatar.tsx` builds `bgElements` with `#` in `id` and never wraps it in `<defs>`). | Extract pure string-generating SVG body helpers (`src/utils/crestSvg.ts` + `src/utils/avatarSvg.ts` or export string renderers alongside components) with unique sanitized gradient/pattern IDs so cards render the exact crests & avatars with zero DOM scraping and full Node/Vitest testability. |
| **Cache File Bloat on Android** | Writing timestamped PNGs to `Directory.Cache` repeatedly accumulates files. | Use a small overwrite-in-place naming scheme (`lolsim-card-player.png`, `lolsim-card-dynasty.png`, `lolsim-card-worlds.png`) or overwrite by slug so cache stays bounded to a few hundred KB. |
| **Blob Download Timing on Mobile Safari** | `URL.revokeObjectURL(url)` called synchronously after `a.click()` can cancel downloads on iOS Safari. | Revoke inside `setTimeout(..., 1000)` for image downloads. |

---

## 3. Exact Files & Symbols to Add / Modify

### New Files
1. **`src/utils/overlayBack.ts`**
   - `registerOverlayBack(active: boolean, onClose: () => void)` (or React hook `useOverlayBack(open, onClose)`) + `dispatchOverlayBack(): boolean` invoked by `src/main.tsx`'s Capacitor `backButton` listener.
2. **`src/utils/paletteSearch.ts`**
   - Pure search/ranking engine (no React/DOM): `PaletteItem`, `buildPaletteIndex(state, navItems, actions)`, `searchPalette(items, query, recentIds)`, `loadRecentJumps()`, `recordRecentJump(id)`.
3. **`src/components/CommandPalette.tsx`**
   - `CommandPalette`: modal sheet, `16px` auto-focused input (with mobile tap focus), arrow/Enter/Escape keyboard nav on desktop, `>=46px` touch rows, section badges (Players / Teams / World / Pages / Actions), secondary quick buttons (Scout / Compare / History).
4. **`src/utils/sfx.ts`**
   - `SfxCue` (`'first_blood' | 'baron' | 'elder' | 'dragon_soul' | 'steal' | 'ace' | 'nexus_win' | 'nexus_loss' | 'game5' | 'trophy' | 'notice' | 'toggle_on'`)
   - `isSfxEnabled()`, `setSfxEnabled(on: boolean)`, `unlockAudio()`, `suspendAudio()`, `playSfx(cue: SfxCue)`, `cueForEvent(ev: PlayByPlayEvent, game: GameRecord, userTid: number): SfxCue | null` (pure function for easy unit testing!).
5. **`src/utils/crestSvg.ts` & `src/utils/avatarSvg.ts`** (or shared vector builders imported by `TeamLogo.tsx` & `PlayerAvatar.tsx`)
   - `renderTeamCrestMarkup(abbrev, color, secondaryColor, icon): string`
   - `renderPlayerAvatarMarkup(avatar, primaryColor, secondaryColor, idPrefix): string` (also fixes sanitized `<defs>` IDs).
6. **`src/utils/shareCards.ts`**
   - Pure SVG builders (returns `{ svg: string; filename: string; title: string; summary: string }`):
     - `escapeXml(str: string): string`, `truncateSvgText(str: string, max: number): string`
     - `buildDynastyCardSvg(state: LeagueState, tid: number): ShareCardArtifact`
     - `buildPlayerCardSvg(state: LeagueState, pid: number): ShareCardArtifact`
     - `buildWorldsChampionCardSvg(state: LeagueState): ShareCardArtifact | null`
   - Rasterizer (browser/WebView): `svgToPngBlob(svg: string, width: number, height: number): Promise<{ blob: Blob; base64: string }>`
7. **`src/components/ShareCardModal.tsx`**
   - Live SVG preview (scaled smoothly inside modal on mobile/desktop), primary **Share Image (PNG)** button (native Android Share Sheet / mobile Web Share / desktop PNG download), secondary **Download SVG** + **Copy Image** (when `ClipboardItem` supported), loading/error feedback toast.

### Modified Files
1. **`src/utils/exportFile.ts`**
   - Add `exportPngFile(filename: string, png: { blob: Blob; base64: string }, shareMeta?: { title?: string; text?: string }): Promise<'shared' | 'downloaded' | 'cancelled'>`
   - Add optional `mimeType` param to `exportTextFile(filename, text, mimeType = 'application/json')` so SVG export can reuse it cleanly.
2. **`src/main.tsx`**
   - In `CapApp.addListener('backButton', ...)`, check `if (dispatchOverlayBack()) return;` before `history.back()` / `exitApp()`.
   - Hook `CapApp.addListener('appStateChange', ({ isActive }) => { if (!isActive) suspendAudio(); })`.
3. **`src/utils/shortcuts.ts`**
   - Add `isPaletteShortcut(e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey'>): boolean` (`(e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k'`).
4. **`src/App.tsx`**
   - Add state: `paletteOpen`, `sfxEnabled` (initialized from `isSfxEnabled()`), `shareCard` (`{ kind: 'dynasty'; tid: number } | { kind: 'player'; pid: number } | { kind: 'worlds' } | null`).
   - Register `Ctrl+K` / `Cmd+K` listener (works even when focus is inside inputs so power users can jump anywhere), update `popupOpen` guard, wire `useOverlayBack` for `mobileSidebarOpen`, `quickScoutPid`, `trophyOpen`, `paletteOpen`, `shareCard`.
   - Add global passive first-gesture `unlockAudio()` listener + `visibilitychange` `suspendAudio()`.
   - Add Search `.btn-icon` in `.topbar` (all viewports) + desktop-only SFX toggle `.btn-icon` in `.topbar` + mobile SFX toggle button in `.sidebar-mobile-header` + "Quick Jump…" button at top of mobile drawer.
   - Trigger `playSfx('trophy')` when `trophyOpen` triggers (`App.tsx:605`) and subtle notice SFX on win/quest/feat.
   - Pass `onShareCard` prop to `PlayerView`, `TeamHistoryView`, `MuseumView`, `ClubView`, `LoreAndDreamView`, and `WorldsTrophy`.
   - Mount `<CommandPalette />` and `<ShareCardModal />`.
5. **`src/views/GameView.tsx`**
   - Accept `sfxEnabled` + `onToggleSfx` props (or read via a tiny hook backed by `sfx.ts`).
   - Add compact mute/unmute toggle button right in the live broadcast control bar (`GameView.tsx:760-805`).
   - When live playback advances `eventIdx` (and `liveMode && isPlaying`), call `cueForEvent(ev, game, state.userTid)` -> `playSfx(cue)`.
   - When live broadcast starts on a Bo5 Game 5 (`game.playoffs && game.gameNumber === 5`), play `'game5'` stinger once per `gid` and show a `"GAME 5 · SILVER SCRAPES"` hype pill in the live header.
6. **`src/views/PlayerView.tsx`, `src/views/TeamHistoryView.tsx`, `src/views/MuseumView.tsx`, `src/views/ClubView.tsx`, `src/views/LoreAndDreamView.tsx`, `src/components/WorldsTrophy.tsx`**
   - Add clean `Share` / `Poster` action buttons (`btn btn-sm` or full-width secondary button on `WorldsTrophy`) invoking `onShareCard(...)`.
7. **`src/index.css`**
   - Add `.cmd-backdrop`, `.cmd-sheet`, `.cmd-input`, `.cmd-list`, `.cmd-row` (`min-height: 46px`), `.share-preview`, `.desktop-only-icon` (hides desktop-only topbar SFX button at `<=768px`), ensuring top-aligned IME-safe mobile sheet and `>=44px` touch targets.

---

## 4. Ordered Implementation Steps

1. **Foundation & Android Back / Export Plumbing:**
   - Implement `src/utils/overlayBack.ts` and hook into `src/main.tsx`.
   - Extend `src/utils/exportFile.ts` with `exportPngFile` (Capacitor `Filesystem` + `Share` -> `navigator.canShare` -> `<a download>`).
2. **Sub-Feature A — Quick-Jump / Command Palette:**
   - Build `src/utils/paletteSearch.ts` + `src/utils/shortcuts.ts` helper.
   - Build `src/components/CommandPalette.tsx` + CSS in `src/index.css`.
   - Wire into `src/App.tsx` (topbar Search button, drawer tap bar, `Ctrl+K`, `popupOpen` fix, `useOverlayBack`).
3. **Sub-Feature B — WebAudio Match & UI SFX:**
   - Build `src/utils/sfx.ts` (synthesized cues, cooldowns, gesture unlock, visibility suspend, pure `cueForEvent`).
   - Wire into `src/App.tsx` (desktop topbar + mobile drawer toggles, Trophy fanfare, visibility/Capacitor lifecycle) and `src/views/GameView.tsx` (live bar toggle, event-driven cues, Game 5 stinger).
4. **Sub-Feature C — Shareable Career / Dynasty Poster Cards:**
   - Extract/share vector crest & avatar markup helpers (`crestSvg.ts` / `avatarSvg.ts`).
   - Build `src/utils/shareCards.ts` (3 standalone SVG builders + `svgToPngBlob`).
   - Build `src/components/ShareCardModal.tsx` and wire trigger buttons into `PlayerView`, `TeamHistoryView`, `MuseumView`, `ClubView`, `LoreAndDreamView`, and `WorldsTrophy`.
5. **Verification & Device Smoke Check:**
   - Run `npm run typecheck`, `npm test`, `npm run build`, and `npm run cap:sync` (plus Android emulator / APK test if building APK).

---

## 5. Pitfalls to Watch Out For

- **Never use `<foreignObject>` or `var(--...)` in poster SVGs:** Works on Chrome desktop, silently produces blank/black boxes or `SecurityError` taint on iOS Safari & Android WebView.
- **Unseen Origin Prospects in Search & Cards:** Check `isUnseenProspect(state, p)` in `paletteSearch.ts` and `buildPlayerCardSvg` so un-drafted Origin kids never leak hidden OVR/POT.
- **Duplicate SVG `id` collisions:** When rendering 5 player avatars inside a Worlds/Dynasty poster SVG, prefix every gradient/pattern/clipPath `id` with `p0-`..`p4-` (and strip `#` from hex colors used in IDs!).
- **Long custom God Mode names breaking SVG layout:** Escape XML entities and clamp/ellipsis `team.name`, `state.name`, `player.ign`, and custom dynasty names so text never clips out of `960x1200`.
- **Replaying SFX on React StrictMode double-invoke / re-render:** Track `lastPlayedEventRef = { gid, idx }` in `GameView.tsx` so `StrictMode` mount-unmount-mount in dev or unrelated state updates never double-fire a cue.
- **WebView `canvas.toBlob` returning `null`:** Always guard `if (!blob) throw new Error(...)` and fall back to decoding `canvas.toDataURL('image/png')` if needed.

---

## 6. Verification Tests (Vitest — fits existing Node test setup)

Add `src/engine/__tests__/power-user-ux.test.ts` covering pure logic (no flaky browser mocks needed):
1. **Command Palette (`paletteSearch.ts` & `shortcuts.ts`):**
   - Matches players by IGN/name/role/team abbrev, teams by city/mascot/abbrev, views, and commands; exact IGN prefix ranks above substring matches.
   - Masks ratings for unseen Origin prospects (`isUnseenProspect`).
   - `canQuickSim` returns `false` when `popupOpen: true` (palette/share modal open); `isPaletteShortcut` detects `Ctrl+K` & `Cmd+K` cleanly.
   - Recent jumps list caps at 5 and deduplicates.
2. **SFX Cue Mapping (`sfx.ts`):**
   - `cueForEvent` maps `first_blood`, `baron`, `dragon` (Elder vs Soul vs normal), `steals it` override, `ACE!` teamfight, and `nexus` (win vs loss for `userTid`), and returns `null` for draft/routine tower/kill chatter.
   - Safe no-op in Node (no `window.AudioContext`) without throwing; mute state defaults to `false`.
3. **Shareable Poster SVG Builders (`shareCards.ts`):**
   - `buildDynastyCardSvg`, `buildPlayerCardSvg`, and `buildWorldsChampionCardSvg` produce valid well-formed `<svg ...>` markup with explicit width/height, **zero `var(--` references**, **zero `<foreignObject>`**, and properly XML-escaped `< > & " '` when given adversarial God Mode team/player names (e.g., `AT&T <"Legends">`).
   - Player card includes OVR/Peak/career stats and omits hidden POT for unseen prospects; Dynasty card reflects titles, retired numbers, and museum counts; Worlds card returns `null` if user didn't win Worlds and valid SVG if they did.
4. **Export Branching (`exportFile.ts`):**
   - Unit test with mocked `Capacitor.isNativePlatform()` confirming `exportPngFile` writes base64 *without* UTF-8 encoding to `Directory.Cache` and passes `files: [uri]` to `Share.share`, while swallowing user-cancelled share errors.
5. **Manual Mobile/APK Verification Checklist:**
   - 360px mobile viewport: `.topbar` shows no clipping/overflow with God Mode ON + Search button.
   - Android APK / Emulator: Tap Search -> soft keyboard opens -> results remain scrollable above keyboard -> Android Back closes palette without leaving current page.
   - Android APK: Toggle SFX ON in `GameView` live replay -> hear First Blood / Baron / Elder / Game 5 stinger -> background app -> audio silences cleanly.
   - Android APK: Tap Share Card on Player / Team History / Worlds Trophy -> Android native Share Sheet opens with crisp PNG preview ready for Discord/Photos.
