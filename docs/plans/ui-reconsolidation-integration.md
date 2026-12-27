# Implementation Plan — UI Reconsolidation, Cross-Feature Integration & Quick-Jump Palette (#6a)

Grounded strictly in the current `lolsim` codebase (`src/App.tsx`, `src/views/`, `src/components/`, `src/engine/`, `src/utils/`, `src/main.tsx`, `src/index.css`).

> **Scope note:** This pass reconsolidates the shell, views, Home feed, and cross-feature links **before** implementing Features #4, #5, and #6b/c so those features drop straight into the final UI without rework. It also bundles **Feature #6a (Quick-Jump / Command Palette)** and Android hardware Back overlay handling alongside the new `src/utils/navigation.ts` registry.

---

## 1. Goals, Constraints & Locked-In Decisions

### What This Fixes
After Phase 9 (`487c37e` / `071d141`), ~8 major feature branches landed (`rookie-draft-and-origin-run`, `analysts-disagree`, `worlds-rivals`, `home-interactions`, `season-worlds-reviews`, `other-world`, `follow-rivals`, `live-leagues`, `veterancy-and-calls`), leaving the surrounding shell fragmented:
- **Navigation & view sprawl (`src/App.tsx`):** 2,077 lines routing **29 `ViewId`s** across **6 sidebar sections / 25–26 items** (23 baseline + conditional `Draft` and `History Puzzles & Trivia`), with thin single-purpose views (`DraftLookBackView.tsx` at 64 lines, `OtherWorldView.tsx`, `SeasonReportView.tsx`, `WorldsReportView.tsx`).
- **Competing & duplicated views:** `StandingsView.tsx` (`Standings`, `League Player Stats`, `League Player Ratings`) duplicates `SeasonStatsView.tsx` (`Overview`, `Teams`, `Players`, `Leaders`, `Your roster`). `StaffCard` is duplicated across Home, `ClubView`, and `DevelopmentView`; `RaisedRookies` is duplicated across `ClubView`, `Roster`, and `Draft`; `Offseason Progression` is duplicated between `DevelopmentView` and `AwardsHistoryView`. `Watch List` is bolted onto `TeamHistoryView.tsx` via a special tab strip in `App.tsx:1761-1792`.
- **Overloaded Home & Club surfaces:** Home's right rail (`DashboardView.tsx`) stacks up to 8–10 cards (`QuickCallCard`, `AroundTheWorld`, `HomeStatus` + `LockerRoom`, `AroundLeague` + `Your old players`, 4 `lately` cards, `Recap`'s 3 cards), while `AroundLeague.tsx` and `AroundTheWorld.tsx` share `following.ts` yet render two separate feeds. `ClubView.tsx` dumps ~13 cards vertically with no tabs.
- **Unfinished cross-feature wiring:** `explore.ts` (`SIGHTS`) does not surface `Season Review`, `Worlds Review`, `The Other World`, or `Draft Look-Back`. `Other World` has no Home/Review prompt when a parallel season finishes. Opponent `ClubFile` headers lack a direct `Team History` link. `Standings` does not surface live World Rank or `★ Following` state.

### Hard Constraints
- **Zero save-format changes:** `LeagueState` schema is untouched; all existing IndexedDB / `localStorage` / JSON exports load unchanged.
- **100% backward-compatible hash routes:** Every legacy hash URL redirects cleanly to its new hub + tab.
- **360px mobile & Capacitor Android APK first-class:** Max **4 tabs per hub**, existing horizontal `.tabs` swipe strip, `>=44px` touch targets, IME-safe top-aligned palette sheet, and zero crowding added to the 360px `.topbar` (only the compact Search icon button).
- **Zero rework for Features #4, #5, and #6b/c:** Exact extension slots are reserved and mapped in Section 6.

### Locked-In User Decisions
- **A1:** Fold `Development` into `Roster` (`Lineup · Academy · Development`).
- **A2:** Two League/Stats hubs: `Standings & Rankings` (`Standings · Power Rankings · Season Preview · Analysts`) + `Stats & Reviews` (`Player Stats · Player Ratings · Season Archive · Season Review`).
- **A3:** Bundle **Feature #6a (Quick-Jump / Command Palette)** + Android hardware Back overlay handling (`src/utils/overlayBack.ts`) into this pass alongside the `src/utils/navigation.ts` shell refactor.

---

## 2. Target Information Architecture & Route Alias Registry (`src/utils/navigation.ts`)

Consolidates **6 sections / 25–26 items → 5 sections / 19 sidebar items** (17 core gameplay hubs + `Saves` and `God Mode` tools). Every hub caps at **4 tabs**.

| Section | Sidebar Item (`ViewId`) | Tabs / Sub-Paths | Absorbed Views & Integration Notes |
|---|---|---|---|
| **Play (3)** | **Home** (`dashboard`) | — | Unified 4-block right rail + urgent/optional `Questions` (Section 4). |
| | **Schedule** (`schedule`) | — | Calendar, results, live match launcher (unchanged). |
| | **Playoffs & Worlds** (`playoffs`) | `bracket` · `history` · `review` | Absorbs `WorldsReportView` into `review` tab; replaces fake `Clubs abroad` tab with a header `"World Leagues ›"` link to `world`. |
| **League & World (3)** | **Standings & Rankings** (`standings`) | `table` · `rankings` · `preview` · `analysts` | Unifies `StandingsView` table + `PowerRankingsView` panels; adds World Rank pill & `★` followed status on table rows. |
| | **Stats & Reviews** (`stats`) | `players` · `ratings` · `archive` · `review` | Extracts `stats` & `ratings` from `StandingsView` (`LeaguePlayerStatsPanel`) alongside `SeasonStatsView` (`archive`) and `SeasonReportView` (`review`). |
| | **World** (`world`) | `leagues` · `ranking` · `clash` · *(club `<intl-id>`)* | Existing tabs + `<intl-id>` club page; **4th tab slot reserved for Feature #4 `Transfers`**. |
| **Team (3)** | **Roster & Dev** (`roster`) | Own club: `lineup` · `academy` · `dev` | Absorbs `AcademyPanel` + `RaisedRookies` (`academy`, with count badge) and `DevelopmentView` (`dev`). Opponent view renders enhanced `ClubFile` + `lineup` + `"Franchise History ›"` link. |
| | **Club** (`club`) | `office` · `stories` · `trophies` | Splits `ClubView`'s 13-card vertical dump into 3 clear tabs synced to route. |
| | **Quests & Rivalries** (`quests`) | `quests` · team/player rivalries | Existing tabbed view (unchanged). |
| **Market (4)** | **Free Agents** (`free_agents`) | — | Domestic + future International FAs (unchanged). |
| | **Trade & Buyouts** (`trade`) | — | Trade Machine + Buyouts (unchanged). |
| | **Draft** (`draft`) | `room` · `lookback` | Always visible; `LIVE` badge on `room` when `isDraftOpen(state)`. Absorbs `DraftLookBackView` into `lookback`. |
| | **Scouting** (`compare`) | `compare` · `watch` | Extracts `WatchListPanel` from `TeamHistoryView` and removes the `App.tsx` dual-view tab hack. |
| **History & Tools (6)** | **Awards & HOF** (`awards`) | `races` · `history` · `hof` | Removes duplicate `Offseason Progression` tab; links directly to `roster/:userTid/dev`. |
| | **Team History & Museum** (`team_history`) | `players` · `seasons` · `museum` | Clean franchise archive with `Watch List` removed. |
| | **GOAT & Dream Matchups** (`lore`) | `goat` · `teams` · `seasons` · `dream` | Existing 4-tab view (unchanged). |
| | **What-Ifs & Trivia** (`other_world`) | `world` · `puzzles` | Pairs `OtherWorldView` with `PuzzlesView` (`puzzles` tab shown when `seasonsUntilPuzzles(state) <= 0`). |
| | **Saves** (`saves`) | — | Save slots, export/import, new leagues. |
| | **God Mode** (`god_mode`) | — | Sandbox settings & storyline tools. |

### Canonical Tab Sub-Paths & Legacy Hash Alias Table

| Hash Route | Resolved Route (`ParsedRoute`) | Notes |
|---|---|---|
| `#/playoffs/:tab` | `{ view: 'playoffs', tab: 'bracket' \| 'history' \| 'review' }` | Default `bracket`. |
| `#/standings/:tab` | `{ view: 'standings', tab: 'table' \| 'rankings' \| 'preview' \| 'analysts' }` | Default `table`. |
| `#/stats/:tab` | `{ view: 'stats', tab: 'players' \| 'ratings' \| 'archive' \| 'review' }` | Default `players`. |
| `#/roster/:tid/:tab` | `{ view: 'roster', tid, tab: 'lineup' \| 'academy' \| 'dev' }` | Default `lineup`; non-user `tid` clamps to `lineup`. |
| `#/club/:tab` | `{ view: 'club', tab: 'office' \| 'stories' \| 'trophies' }` | Default `office`. |
| `#/draft/:tab` | `{ view: 'draft', tab: 'room' \| 'lookback' }` | Default `room` if draft open, else `lookback` when look-backs exist. |
| `#/compare/watch` | `{ view: 'compare', tab: 'watch' }` | Must match **before** numeric PID parsing. |
| `#/compare/1,2,3` | `{ view: 'compare', tab: 'compare', comparePids: [1, 2, 3] }` | Preserves existing comma-separated PID links. |
| `#/other-world/:tab` | `{ view: 'other_world', tab: 'world' \| 'puzzles' }` | Default `world`. |
| **Legacy aliases** | | |
| `#/worlds` | `{ view: 'playoffs', tab: 'bracket' }` | Existing alias preserved. |
| `#/worlds-report` | `{ view: 'playoffs', tab: 'review' }` | Redirected cleanly. |
| `#/power-rankings` | `{ view: 'standings', tab: 'rankings' }` | Redirected cleanly. |
| `#/season-preview` | `{ view: 'standings', tab: 'preview' }` | Redirected cleanly. |
| `#/season-stats` | `{ view: 'stats', tab: 'archive' }` | Redirected cleanly. |
| `#/season-report` | `{ view: 'stats', tab: 'review' }` | Redirected cleanly. |
| `#/development` | `{ view: 'roster', tid: fallbackTid, tab: 'dev' }` | Uses `state.userTid`. |
| `#/draft-look-back` | `{ view: 'draft', tab: 'lookback' }` | Redirected cleanly. |
| `#/watch-list` | `{ view: 'compare', tab: 'watch' }` | Redirected cleanly. |
| `#/puzzles` | `{ view: 'other_world', tab: 'puzzles' }` | Redirected cleanly. |

> `resolveNavTarget(path, fallbackTid)` should also accept non-hash shorthand paths (like `world/LCK`, `stats/review`, `roster/3/academy`, `club/office`) so `onNavigate(...)` callers across Home and hub views share a single parser with `window.location.hash`.

---

## 3. Shell Refactor, Android Back Stack & Quick-Jump Command Palette (Feature #6a)

### A. Shell Extractions (Slashing `src/App.tsx` from 2,077 → ~1,000 lines)
1. **`src/utils/navigation.ts` *(new)*:**
   - Exports `ViewId`, `ParsedRoute` (adds optional `tab?: string`), `NavItem`, `NavSection`, `NAV_SECTIONS`, `parseHashRoute(hash, fallbackTid)`, `resolveNavTarget(target, fallbackTid)`, `buildHashUrl(route)`.
   - Single source of truth consumed by the **Sidebar**, **`StageStrip` / `explore.ts`**, and **`CommandPalette`**.
   - Dynamic badges/labels (`Home` pending count, `Draft` `LIVE` pill, `What-Ifs` new-season dot, `Scouting` watch count, `god` flag) are resolved cleanly from `LeagueState` via a pure helper `buildNavSections(state, badges)`.
2. **`src/utils/playActions.ts` *(new)*:**
   - Extracts `getPlayActions(state, handlers)` and `getPlayLinks(state, navigate)` from `App.tsx:850-986`.
3. **`src/utils/playerActions.ts` *(new)*:**
   - Extracts `buildPlayerActions(state, pid, handlers)` from `App.tsx:990-1055`, updating `'development'` target to `roster/${userTid}/dev`.

### B. Android Hardware Back Overlay Stack
1. **`src/utils/overlayBack.ts` *(new)*:**
   - Maintains a simple LIFO stack of active overlay closers: `useOverlayBack(open: boolean, onClose: () => void)` and `dispatchOverlayBack(): boolean`.
   - Fires the topmost active overlay handler on Android Back (order in practice: `CommandPalette` → `QuickPlayerModal` → `KitchenTable` → `WorldsTrophy` → `mobileSidebarOpen`).
2. **`src/main.tsx`:**
   - At the top of `CapApp.addListener('backButton', ...)`, run `if (dispatchOverlayBack()) return;` before checking `canGoBack` / `history.back()` / `CapApp.exitApp()`.

### C. Keyboard Shortcuts (`src/utils/shortcuts.ts` & `src/App.tsx`)
- Add `isPaletteShortcut(e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey'>): boolean` matching `(e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k'`.
- In `App.tsx`'s `keydown` handler:
  - Allow `Ctrl+K` / `Cmd+K` **even inside inputs** (so power users can jump anywhere instantly) and `/` outside inputs to toggle `paletteOpen`.
  - Expand `popupOpen` (`App.tsx:662`) to `table !== null || quickScoutPid !== null || paletteOpen || trophyOpen` so `S` / `Alt+W` never accidentally sim behind an open modal/palette/trophy screen.

### D. Quick-Jump / Command Palette (Feature #6a)
1. **`src/utils/paletteSearch.ts` *(new — pure, Node-testable)*:**
   - `PaletteItem`, `buildPaletteIndex(state, navSections, actions)`, `searchPalette(items, query, recentIds)`, `loadRecentJumps()`, `recordRecentJump(id)`.
   - Indexed entities:
     - **Pages:** All hubs & key tabs from `NAV_SECTIONS` (e.g., `Standings`, `Power Rankings`, `Analysts`, `Season Review`, `Worlds Review`, `Academy`, `Development`, `Club · Trophy Room`, `Draft Look-Back`, `Watch List`, `Museum`, `The Other World`).
     - **Players (`state.players`):** Matches `ign`, `firstName`, `lastName`, `role`, team `abbrev`, `skills`. **Masks OVR/POT** whenever `isUnseenProspect(state, p)` returns `true`. Primary action → `openPlayer(pid)`; secondary compact actions (`>=40px`) → Quick Scout / Compare.
     - **Teams (`state.teams`):** Matches `name`, `abbrev`, `city`, `mascot` → `roster/:tid` + secondary `team_history/:tid`.
     - **International Clubs (`state.internationalRivals`):** When present → `world/<id>`.
     - **Quick Actions:** `Sim 1 Day` (gated by `canQuickSim`), `Watch Next Match`, `Toggle Theme`, `Export Backup`.
   - **Ranking:** Exact IGN/abbrev prefix > word prefix > substring; empty query shows **Recent Jumps** (capped at 5, deduplicated in `localStorage`) + top quick actions for 2-tap thumb navigation on mobile.
2. **`src/components/CommandPalette.tsx` *(new)*:**
   - Top-aligned, IME-safe modal sheet (`align-items: flex-start; padding-top: max(12px, var(--safe-top)); z-index: 500`, above `.topbar` `140` and `.mobile-bottom-nav` `120`).
   - Input uses `font-size: 16px` (prevents iOS Safari auto-zoom); scrollable result list constrained to `max-height: calc(100dvh - 20px)` so Android's `WindowInsetsCompat.Type.ime()` shrink keeps results visible above the keyboard.
   - Keyboard nav (`ArrowUp`/`ArrowDown`/`Enter`/`Escape`) on desktop; `>=46px` full-row touch targets on mobile.
3. **Trigger Parity (360px Mobile-Safe):**
   - **`.topbar` (all viewports):** Add **only** one compact `Search` icon button (`min-width/height: 44px` touch zone; `.hint-mouse` `Ctrl+K` label hidden on mobile `<=768px`) so 360px phones with `GOD` pill never overflow.
   - **`.sidebar` drawer (mobile):** Add a `"Jump to player, team, page…"` tap bar right below `.sidebar-mobile-header`.

---

## 4. Home (`DashboardView.tsx`) De-Cluttering & Unified Pulse

### A. Merged `src/components/home/RiftPulse.tsx` *(new)*
Replaces the two separate Home feeds (`AroundLeague.tsx` + `AroundTheWorld.tsx`) with one compact card:
- **`League` tab:** Followed domestic clubs (`★`), top rival storylines, last result links, and folded `Your old players` (`alumni(state)`).
- **`World` tab:** User's live World Rank + rank delta (`worldRanking(state)`), top 3 world headlines (`worldNews(state, 3)`, `★` on followed abroad clubs), and compact `"If Worlds started today"` cutline (`worldTable` + `placesFor`).
- When `abroadDay(state) === 0` (preseason / pre-migration save), renders the `League` content directly with **no empty `World` tab**.
- Keep `ClubFile` exported from `src/components/AroundLeague.tsx` (used on opponent `Roster` pages) and enhance it with a `"Franchise History ›"` button linking to `team_history/:tid`.

### B. 4-Block Right Rail (`src/views/DashboardView.tsx`)
1. **Club Pulse (`HomeStatus` + `LockerRoom`):** Team record/rank, 5 interactive starter avatars, compact rows (`Goals`, `Race`, `Club`, `Buyouts`), plus 1-line contextual links when:
   - A `Season Review` or `Worlds Review` is freshly available (links to `stats/review` or `playoffs/review`).
   - `listOtherWorlds(state)` has a finished season in `seenYears(state, w)` (links to `other_world/world`, `"Other world S{year} finished ›"`).
2. **Around the Rift (`RiftPulse`):** Single tabbed `League | World` card.
3. **Quick Call (`QuickCallCard`):** Already collapses to 1 line when answered.
4. **Results & News (`Recap` + phase-gated `lately`):** Last 3 results, risers, news. Keep `lately` cards (`SeasonReviewCard`, `OffseasonNews`, `Retirements`, `SeasonEventsCard`) phase-gated so offseason recaps don't stack on regular-season match days.

### C. Urgent vs. Optional Separation (`pendingQuestions.ts` & `Questions.tsx`)
- **Do NOT alter** the return types or item sets of `pendingQuestions(state)` or `homeQuestions(state)` (preserves `phase9-flow.test.ts` contracts and nav badge counts).
- In **`src/components/home/Questions.tsx`:** Split `asked` into:
  - **Urgent** (all items returned by `pendingQuestions(state)` — expiring decisions: `aim`, `staff`, `bid`, `trade`, `question`, `kid`, `midseason`, `plan`, `playbook`, `evening`, `mystery`, plus future `intlBid` & `press`). First urgent card renders open; remaining urgent cards render folded as `<details className="home-question">`.
  - **Optional** (non-expiring `ExtraId` invitations: `chapter`, `comeback`, `nickname`, `night`, `prophecy`, `scrim`, `trip`, `origin`, `upgrade`). When at least one urgent item is waiting, group optional items inside a collapsed `<details className="home-question">` labeled `"Optional (N)"`; when zero urgent items exist, show the first optional item cleanly under an `"Optional"` caption.

---

## 5. View Consolidations & Cross-Feature Integration Seams

| File(s) | Change | Cross-Feature Payoff |
|---|---|---|
| **`src/components/LeaguePlayerStatsPanel.tsx`** *(new)* | Extract the existing `stats` and `ratings` tabs (filters, sorters, pagination, compare/watch hooks) out of `StandingsView.tsx`. | Reused cleanly inside `StatsHubView` with zero duplicated table code. |
| **`src/views/StandingsHubView.tsx`** *(new)* | 4 tabs synced to route: `Standings` (`StandingsView` table-only mode) · `Power Rankings` · `Season Preview` · `Analysts` (reusing `PowerRankingsView` panels/tabs). Enrich Standings rows with **World Rank** pill (when `abroadDay(state) > 0` via `worldRanking(state)`) and **Followed `★`** marker (`isFollowing(state, clubKey(tid))`). | Unifies league strength, odds, analyst picks, and global standing in one place. |
| **`src/views/StatsHubView.tsx`** *(new)* | 4 tabs synced to route: `Player Stats` (`LeaguePlayerStatsPanel` `stats`) · `Player Ratings` (`LeaguePlayerStatsPanel` `ratings`) · `Season Archive` (`SeasonStatsView`) · `Season Review` (`SeasonReportView`). Include cross-link to `playoffs/review` (`Worlds Review`) when Worlds data exists, and to `other_world/world` in `SeasonReportView` when `listOtherWorlds(state)` has seen years. | Eliminates competing `Standings` stats vs `SeasonStatsView` vs standalone `SeasonReportView`. |
| **`src/views/PostseasonView.tsx`** | Add `review` tab rendering `WorldsReportView` inline (when `listWorldsSeasons(state).length > 0`). Replace the fake `Clubs abroad` tab button (`PostseasonView.tsx:208`) with a header action button (`"World Leagues ›"` → `world`). Sync `tab` to route (`playoffs/:tab`). | Keeps all postseason brackets, history, and review together. |
| **`src/views/RosterHubView.tsx`** *(new)* | Own club (`selectedTid === state.userTid`): 3 tabs — `Lineup` (`RosterView`) · `Academy` (`AcademyPanel` + `RaisedRookies`, tab badge = academy count) · `Development` (`DevelopmentView`, replacing duplicate editable `StaffCard` with a compact 1-line status row linking to `club/office`). Opponent club: enhanced `ClubFile` (`"Franchise History ›"` → `team_history/:tid`) + `RosterView` (`Lineup` only). | Unburies `AcademyPanel` from below the roster; single home for `StaffCard` and `RaisedRookies`. |
| **`src/views/ClubView.tsx`** | 3 route-synced tabs (`club/office` · `club/stories` · `club/trophies`): **Front Office** (`Banners`, `Goals`, `Owner`, `Staff`, `Meta`); **Stories & Decisions** (`SeasonReviewCard`, `SeasonEventsCard`, `EveningCard`/`MysteryCard`/`OriginRunCard` outcomes, `Round2Cards`); **Trophy Room** (`ShelfCard`, `NumbersCard`, link to `team_history/:userTid/museum`). | Turns 13-card vertical dump into scannable tabs with a clean Share-Card home later (#6c). |
| **`src/views/DraftHubView.tsx`** *(new)* | 2 tabs: `Draft Room` (`DraftView`, `LIVE` badge when `isDraftOpen(state)`) · `Draft Look-Back` (`DraftLookBackView`). Defaults to `room` during an open draft, else `lookback` when look-backs exist. | Always reachable; rescues orphaned 64-line `DraftLookBackView`. |
| **`src/components/WatchListPanel.tsx`** *(new)* + **`src/views/ScoutingView.tsx`** *(new)* | Extract the `watch` tab out of `TeamHistoryView.tsx` into `WatchListPanel.tsx`. Wrap `CompareView` (`compare`) + `WatchListPanel` (`watch`, badge = watched count) inside `ScoutingView.tsx`. Delete `watch` tab from `TeamHistoryView.tsx` and the `view === 'compare' \|\| view === 'watch_list'` tab hack from `App.tsx:1761-1792`. | Gives Scouting a proper hub and cleans up `TeamHistoryView`. |
| **`src/views/AwardsHistoryView.tsx`** | Drop duplicated `Offseason Progression` tab (leaving `Live Award Races` · `Season Awards & History` · `Hall of Fame`). Add a compact header/tab-footer link `"Progression Log ›"` → `roster/${userTid}/dev`. | Single owner for progression data. |
| **`src/views/WhatIfsView.tsx`** *(new)* | 2 tabs: `The Other World` (`OtherWorldView`) · `Puzzles & Trivia` (`PuzzlesView`, shown when `seasonsUntilPuzzles(state) <= 0`). | Pairs parallel timeline & trivia in one discovery hub. |
| **`src/components/home/shared.tsx`** | Update `openClub(onNavigate, id)` to route to `club/trophies` for `'club-numbers'` and `club/office` for `'club-goals'` / `'club-owner'` / `'club-staff'` before scrolling/flashing. Update `openAcademy(onNavigate, tid)` to route directly to `roster/${tid}/academy` (no DOM scroll race). | Eliminates brittle cross-tab DOM scroll jumps. |
| **`src/engine/explore.ts`** | Update `SIGHTS` to point at consolidated hubs/tabs and surface `Season Review` (`stats/review`), `Worlds Review` (`playoffs/review`), `The Other World` (`other_world`), and `Draft Look-Back` (`draft/lookback`) in matching stages (while preserving `home-interactions.test.ts` invariants — see Pitfalls). | Brings the `StageStrip` guide up to date with every shipped feature. |
| **`src/components/MineMarker.tsx`** | Update `OWN_ONLY` so own-club tabs (`roster`, `trade`, `club`) suppress redundant yellow row highlights while league/stats/reviews/history tabs keep them. | Clean visual signal on consolidated tabs. |
| **`src/engine/lockerRoom.ts` & `src/engine/quickCall.ts`** | Audit all `Lead.view` / `view` strings (`development`, `season_stats`, `power_rankings`, `awards`, `free_agents`, `trade`, `playoffs`, `schedule`) so each lands on the right hub + tab (either direct canonical route or via `resolveNavTarget` alias). | Every interactive Home lead still jumps to the exact right screen. |

---

## 6. Zero-Rework Alignment with Saved Plans (#4, #5, #6b/c)

| Upcoming Feature | Plug-In Slot in Reconsolidated Shell | Rework Needed Later |
|---|---|---|
| **Feature #4 — Transfers, Academy Loans & Import Rules** | 4th tab `Transfers` (`world/transfers`) in `WorldView`; overseas loan controls inside `Roster → Academy`; import pill/comms ramp inside `Roster → Lineup`; `'intlBid'` in urgent `pendingQuestions` / `Questions.tsx`. | **None** — exact slots already clean. |
| **Feature #5 — Post-Match Press Quotes** | `PressQuoteCard` in-flow inside `GameView` + urgent `'press'` item in `pendingQuestions` / `Questions.tsx` + reactive analyst line inside `Standings → Analysts`. | **None** — urgent vs optional inbox keeps press prompts prominent. |
| **Feature #6b — Optional WebAudio SFX** | Toggle inside `.sidebar-mobile-header` + desktop `.topbar` + `GameView` live bar + `CommandPalette` quick action (`src/utils/sfx.ts`). | **None** — `CommandPalette` & `overlayBack` already live. |
| **Feature #6c — Shareable Dynasty Cards** | Action buttons on `PlayerView`, `Team History → Museum`, `Club → Trophy Room`, and `WorldsTrophy`. Shares `useOverlayBack` and expanded `popupOpen` guard. | **None** — modal back-button & shortcut plumbing already wired. |

---

## 7. Ordered Execution Steps, Pitfalls & Vitest Verification Plan

### Ordered Steps
1. **Foundation (`navigation.ts`, `overlayBack.ts`, `main.tsx`, `shortcuts.ts`, `playActions.ts`, `playerActions.ts`):**
   - Implement canonical `NAV_SECTIONS`, `parseHashRoute` (with all legacy aliases and `#/compare/watch` vs `#/compare/1,2,3` disambiguation), `resolveNavTarget`, `buildHashUrl`.
   - Add `overlayBack.ts` and hook `dispatchOverlayBack()` into `src/main.tsx`'s Capacitor `backButton` listener.
   - Add `isPaletteShortcut` to `src/utils/shortcuts.ts`.
   - Extract `playActions.ts` and `playerActions.ts` from `App.tsx`.
2. **Quick-Jump / Command Palette (#6a):**
   - Implement `src/utils/paletteSearch.ts` + `src/components/CommandPalette.tsx` + IME-safe `.cmd-*` styles in `src/index.css`.
   - Wire into `App.tsx` (`Ctrl+K`/`Cmd+K`/`/`, `.topbar` Search button, `.sidebar` drawer tap row, `useOverlayBack`, expanded `popupOpen`).
3. **Home Reconsolidation:**
   - Build `src/components/home/RiftPulse.tsx` (merging `AroundLeague` + `AroundTheWorld` feeds; keep `ClubFile` enhanced with `"Franchise History ›"`).
   - Update `DashboardView.tsx`, `HomeStatus.tsx` (Review & Other World links), `Questions.tsx` (Urgent vs Optional visual grouping), and `shared.tsx` (`openClub` / `openAcademy`).
4. **Hub Views & Extractions:**
   - Extract `LeaguePlayerStatsPanel.tsx`, build `StandingsHubView.tsx` (with World Rank + `★` markers) and `StatsHubView.tsx`.
   - Update `PostseasonView.tsx` (`review` tab, remove fake `Clubs abroad` tab).
   - Build `RosterHubView.tsx` (folding `AcademyPanel`, `RaisedRookies`, and `DevelopmentView`).
   - Tab `ClubView.tsx` (`office` | `stories` | `trophies`).
   - Build `DraftHubView.tsx` (`room` | `lookback`).
   - Extract `WatchListPanel.tsx` from `TeamHistoryView.tsx` and build `ScoutingView.tsx` (`compare` | `watch`).
   - Trim duplicate `Offseason Progression` tab from `AwardsHistoryView.tsx`.
   - Build `WhatIfsView.tsx` (`world` | `puzzles`).
5. **App Wiring & Discovery:**
   - Slim `src/App.tsx` to render consolidated hubs from `NAV_SECTIONS`, wire `useOverlayBack` for all overlays, remove dual-view `compare`/`watch_list` tab hack.
   - Update `src/engine/explore.ts`, `src/components/MineMarker.tsx`, `src/views/SeasonReportView.tsx` (Other World link), and verify `lockerRoom.ts` / `quickCall.ts` view targets.
6. **Tests & Verification:**
   - Add `src/engine/__tests__/navigation-and-palette.test.ts` (see below).
   - Run `npm run typecheck`, `npm test`, and `npm run build` (plus 360px mobile viewport smoke check on `.topbar`, `.tabs`, and `CommandPalette`).

### Key Pitfalls to Guard Against
1. **`#/compare/1,2,3` vs `#/compare/watch` disambiguation:** Parse explicit tab string `'compare'` / `'watch'` *before* attempting comma-separated numeric PID parsing in `parseHashRoute()`.
2. **`home-interactions.test.ts:102` invariant:** Test explicitly asserts `sightsOf(s, 'offseason').sights.some((x) => x.view === 'draft')` equals `Boolean(s.draft)`. Keep that exact `view: 'draft'` entry gated on `Boolean(s.draft)` — list Draft Look-Back separately as `view: 'draft/lookback'` so both tests and discovery stay clean!
3. **`phase9-flow.test.ts` contracts:** Keep `pendingQuestions()` and `homeQuestions()` return types, ordering, and badge counts untouched; apply the Urgent vs. Optional visual split strictly inside `Questions.tsx`.
4. **`isUnseenProspect(state, p)` leak in Command Palette:** Always mask OVR/POT (and omit rating-based match hints) for un-drafted Origin prospects in `paletteSearch.ts`.
5. **`ClubView` deep-link tab race (`openClub`):** Pass explicit tab route (`club/office` or `club/trophies`) in `onNavigate(...)` *before* calling `showCard(id)` so the target card is mounted when scrolled/flashed.
6. **360px `.topbar` width budget:** Add **only** the Search icon button in `.topbar` (no text label on `<=768px`, no extra audio button yet) so Menu + Play + Meta + SaveStatus + `GOD` + Search + Theme fit cleanly without horizontal overflow.
7. **`MineMarker.tsx` CSS scoping:** Keep `OWN_ONLY` aligned with own-club screens (`roster`, `trade`, `club`) so league-wide tables inside `StatsHubView` and `StandingsHubView` still highlight your players.

### Vitest Verification Suite (`src/engine/__tests__/navigation-and-palette.test.ts`)
1. **Routing & Legacy Aliases (`navigation.ts`):**
   - Round-trip `buildHashUrl` → `parseHashRoute` for every canonical hub and tab sub-path.
   - Verify all 10 legacy aliases (`#/worlds`, `#/worlds-report`, `#/power-rankings`, `#/season-preview`, `#/season-stats`, `#/season-report`, `#/development`, `#/draft-look-back`, `#/watch-list`, `#/puzzles`) resolve to the exact hub + tab.
   - Verify `#/compare/12,34` parses PIDs `[12, 34]` while `#/compare/watch` selects tab `'watch'`, and unknown routes safely fall back to `dashboard`.
   - Verify `NAV_SECTIONS` contains unique item IDs and all `explore.ts` `SIGHTS` entries resolve to valid views/tabs.
2. **Command Palette (`paletteSearch.ts` & `shortcuts.ts`):**
   - Matches players by IGN/name/role/team abbrev, teams by city/mascot/abbrev, pages/tabs from `NAV_SECTIONS`, international clubs, and quick actions; exact IGN prefix ranks above substring matches.
   - Masks OVR/POT for unseen Origin prospects (`isUnseenProspect`).
   - Recent Jumps list deduplicates and caps at 5.
   - `isPaletteShortcut` matches `Ctrl+K` / `Cmd+K` (and rejects `Alt+K`); `canQuickSim` returns `false` when `popupOpen: true`.
3. **Android Back Stack (`overlayBack.ts`):**
   - Calling `dispatchOverlayBack()` invokes only the most recently registered active overlay closer (LIFO), returns `true` when consumed, and returns `false` when no overlay is active.
4. **Regression Checks:**
   - Existing `home-interactions.test.ts` and `phase9-flow.test.ts` pass completely untouched, alongside full `npm run typecheck`, `npm test`, and `npm run build`.
