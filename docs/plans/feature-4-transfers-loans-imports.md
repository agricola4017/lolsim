# Implementation Plan — Feature #4: Cross-Region Transfer Market, Academy Loans & Import Rules

Grounded strictly in the current `lolsim` codebase (`src/engine/`, `src/types/index.ts`, `src/views/`, `src/components/`, `src/index.css`).

---

## 1. Integration With Existing Systems (Zero Duplication / Zero Clash)

| Existing System | Current Behavior | How Feature #4 Plugs In Cleanly |
|---|---|---|
| **Live World Leagues** (`worldLeagues.ts`, `international.ts`, `rivalStars.ts`, `data/rivals.ts`) | 22 permanent `InternationalTeam` clubs in `state.internationalRivals` (`LCK` 6, `LPL` 6, `LEC` 6, `PCS` 4; 5 starters each with `pid >= 800_000`), playing live via `playAbroad()` every match day and evolving in `evolveInternationalRivals()` at `FREE_AGENCY → PRESEASON`. | Read/write **directly against `state.internationalRivals`**. Poaching moves a real starter out of `club.starters[slot]` into `state.players` (minting a fresh `state.nextPid++`), replaces them on the abroad club via `nextRivalPid()`, and writes to `club.year.left`/`joined`. Abroad clubs poaching from PRL place the real PRL player onto `club.starters[slot]` while marking their `state.players` entry `tid = ABROAD_TID (-4)` + `abroadClubId`. |
| **Worlds Star Event** (`events/worldsStar.ts`) | Every 3 seasons, auctions 1 `restlessStar` (`club.star`) during `FREE_AGENCY`. | Protect `club.star` during `peak`/`rise` eras (only buyable at 1.8× fee in `fade`/`rebuild`) and strictly exclude any player matching `state.seasonEvents?.star` so the two systems never double-sell a star. |
| **Academy** (`academy.ts`, `AcademyPanel.tsx`, `progression.ts`) | Prospects (`tid = -3`, `academyTid = tid`, max `ACADEMY_SIZE = 3`, `CALL_UP_AGE = 17`) train in academy; `academyMidseason()` sets `academySeason` (`gp = 10`, `form = 0.25`, capped at `ACADEMY_LEVELS[lvl].upTo`). | Overseas loans **keep the prospect at `tid = ACADEMY_TID (-3)` and `academyTid = ownerTid`** with an optional `player.loan` object. Slot limits, payroll (`getTeamPayroll`, `budget.ts`), and Youth Round draft checks keep working unchanged. `playAbroad()` increments `loan.matchesPlayed`/`wins`/`losses`; `progression.ts` converts real overseas `gp` + league tier into higher XP and raises the `upTo` OVR ceiling. `callUpProblem()` requires recalling first; `academySeasonEnd()` skips `kidOffer` poaching while loaned. |
| **Buyouts** (`buyouts.ts`, `BuyoutCard.tsx`) | Domestic midseason buyout window (`BUYOUT_DAYS = [11..14]`, `REGULAR_SEASON`, 1/season via `team.buyoutSeason`, incoming `state.buyoutBid`). | Cross-region transfers live in the **Winter Transfer Window** (`FREE_AGENCY`, plus incoming abroad bids `state.intlBid` in `RESIGNING`/`FREE_AGENCY`), tracked separately via `team.intlBuyoutSeason`. Zero phase or Home-card collision. |
| **Kitchen Table** (`round2/features.ts`, `KitchenTable.tsx`) | Triggers up to `TABLES_PER_SEASON = 2` per offseason for `ovr >= TABLE_OVR (63)` signings/re-signings. | Extend `WORRIES`/`AnswerId` with `'abroad'` (`"Moving halfway across the world is a huge leap."` → best answers `'compatriot'`, `'money'`, `'title'`) and optional `abroad?: { clubId: string; fee: number }` mode on `KitchenTable` + `answerAbroadTable()`. International Free Agents (`tid = -1`, `fromAbroad`) automatically use existing `KitchenTable` with zero duplication. |

---

## 2. Data Model & Backward-Compatible Save Migration

### `src/types/index.ts` (all new fields strictly optional)

```ts
export interface AcademyLoan {
  clubId: string;         // InternationalTeam.id (e.g., 'intl-pcs-2')
  clubName: string;
  league: string;         // 'LCK' | 'LPL' | 'LEC' | 'PCS'
  region: Region;
  season: number;
  fee: number;            // >0 user paid host ($K), <0 host paid user ($K)
  matchesPlayed: number;
  wins: number;
  losses: number;
  recalled?: boolean;
}

export interface IntlTransferOffer {
  season: number;
  pid: number;
  clubId: string;
  league: string;
  fee: number;            // $K cash bid to user
  reason: string;
}

export interface TransferRecord {
  id: string;
  season: number;
  pid: number;
  ign: string;
  role: Role;
  ovr: number;
  from: string;
  to: string;
  direction: 'in' | 'out' | 'loan';
  fee: number;
}
```

- **`src/engine/transfers.ts`:** `export const ABROAD_TID = -4;`
- **`GodModeSettings`:**
  - `importLimit?: number;` — Max imports in starting 5 (`0..4`, or `5` = Unlimited; default `2`).
  - `languageRamp?: boolean;` — Toggle comms/synergy ramp-up (default `true`).
- **`Player`:**
  - `abroadClubId?: string;` (set when `tid === ABROAD_TID`)
  - `originRivalPid?: number;` (preserves Worlds history/awards link when poached from `800_000+` rival PID)
  - `residentRegions?: Region[];` (naturalized/grandfathered residency)
  - `synergyRamp?: { region: Region; games: number; need: number };`
  - `loan?: AcademyLoan;`
  - `lastLoan?: { season: number; league: string; clubName: string; region: Region; matchesPlayed: number; wins: number; losses: number };`
  - `fromAbroad?: { clubId: string; clubName: string; league: string; season: number };`
- **`Team`:**
  - `intlBuyoutSeason?: number;`
- **`LeagueState`:**
  - `intlBid?: IntlTransferOffer;`
  - `transferLog?: TransferRecord[];` (capped at last 40 entries, matching `STORIES_KEPT`)
  - `intlDeclined?: { season: number; clubId: string; pid: number }[];`
  - `winterMarketSeason?: number;`

### Backward-Compatible Save Migration (`src/engine/storage.ts` → `hydrateLeague`)
No version bump required (follows the idempotent pattern used by `openAcademies`, `openMeta`, `realBudget`, `toughRivals`):
1. `ensureImportMigration(migrated)` inside `hydrateLeague`:
   - If `migrated.settings.importLimit === undefined`, set `importLimit = 2` and `languageRamp = true`.
   - **Grandfathering pass (crucial!):** Because `TEAM_PRESETS` spans 8 regions and old `createNewLeague` assigned player regions randomly via `REGIONS_WEIGHTED`, scan every team's current starters (`rosterSlot < 5`). If `starterImports > 2`, sort excess non-resident starters by `yearsWithTeam` desc (then `ovr` desc) and add `team.region` to `p.residentRegions` until every team starts legally (`<= 2` imports). Also add `team.region` to `p.residentRegions` for any rostered player with `yearsWithTeam >= 3`.
   - Do **not** retroactively attach `synergyRamp` to already-rostered players (ramp applies only to new cross-language moves going forward).
2. `cloneState.ts`: `...rest` is already deep-cloned via `structuredClone(rest)`, so all new `LeagueState` fields clone cleanly with zero edits to `cloneState.ts`.

---

## 3. Core Mechanics

### A. Import Rules & Residency (`src/engine/imports.ts`)
- **Why Residency Blocs Matter:** PRL's 12 presets (`src/data/names.ts`) include `BR`, `LATAM`, `JP`, and `OCE` clubs, each representing only ~5% of `REGIONS_WEIGHTED`. Strict single-country matching would starve Tokyo/Sydney/São Paulo/Mexico City of residents.
- **4 Balanced Residency Blocs** (each covers 16%–37% of `REGIONS_WEIGHTED`, while preserving distinct KR / CN / EU / Americas import identity):
  - **Americas:** `NA`, `BR`, `LATAM`, `OCE` (SEA, LAX, SAO, MEX, SYD)
  - **EMEA:** `EU`, `TR` (PAR, LDN)
  - **Korea:** `KR` (SEL, INC)
  - **APAC-East:** `CN`, `TW`, `VN`, `JP` (BEI, SHZ, TYO)
- **Resident check `isResident(player, team)`:** `true` if any of:
  1. `residencyBloc(player.region) === residencyBloc(team.region)`
  2. `player.homegrownTid === team.tid` (raised in this club's academy)
  3. `player.yearsWithTeam >= 3` (`RESIDENCY_YEARS = 3`) or `player.residentRegions?.some(r => residencyBloc(r) === residencyBloc(team.region))`
- **Starting-5 Cap Enforcement (`limit = state.settings.importLimit ?? 2`; `>= 5` = unlimited):**
  - Max `limit` imports in **slots `0..4`** (bench & academy imports allowed — matches real LoL rules and avoids roster/trade deadlocks).
  - **`createNewLeague()`:** Bias 3 of 5 initial starters + 1 bench slot per team to `team.region` (or its bloc) so every fresh league starts 100% compliant.
  - **`swapRosterSlots()` / `swapImportProblem()`:** Reject swaps that push starting imports above `limit` (unless God Mode `enabled`).
  - **`autoSortTeamRosterInPlace()` & `repairRosterSlots()`:** Add `importsUsed <= limit` constraint to the 5-slot DFS solver, with graceful fallback to unconstrained best-5 only if a roster physically has `< 5 - limit` residents.
  - **`ensureTeamStarters()`:** When filling emergency holes, prefer/generate a resident of `team.region` if starting imports are at cap.
  - **AI signing/trade discipline (`rivalClubs.ts`, `runAiOffseasonSignings`, `aiStrategy.ts`):** AI clubs never spend cap/cash on an import if `starterImports >= limit` unless the import replaces an existing starting import.
  - **Naturalization (`progression.ts`):** When `yearsWithTeam` hits `3`, append `team.region` to `p.residentRegions` and log a `TimelineEvent`.

### B. Language / Synergy Ramp-Up (`src/engine/imports.ts`, `gameSim.ts`, `why.ts`, `duos.ts`)
- **5 Language Groups:** `EN` (`NA`, `EU`, `OCE`), `KR` (`KR`), `ZH` (`CN`, `TW`), `ES_PT` (`BR`, `LATAM`), and native-only (`JP`, `VN`, `TR`).
- **Trigger (`applyImportRamp(state, player, team)`):** Called on signings, trades, buyouts, winter transfers, and `worldsStar` when `settings.languageRamp !== false`, `!isResident(player, team)`, `langGroup(player.region) !== langGroup(team.region)`, and player hasn't completed an overseas loan in `team.region`'s language group.
  - Duration: `need = clamp(Math.round(12 - (adaptability - 40) / 10), 4, 12)` matches (~6–12 games).
  - **Compatriot translator bonus:** If another player on `team` shares `langGroup(player.region)`, cut `need` by 35% (min `4` games).
- **Match & Bond Effects:**
  - `importRampPenalty(player)` = `-3.5 * (1 - games / need)` rating points (linear decay to `0`; comparable in scale to `veteranBonus` `+0..+4` and `STREAK_SIZE ±2.5`).
  - Applied per-player inside `applyForm()` in `src/engine/gameSim.ts` alongside `veteranBonus(sp.player)`.
  - `recordGameStatsIntoState()` increments `synergyRamp.games += 1` after every match played; deletes `synergyRamp` and logs a storyline milestone once `games >= need`.
  - `recordBonds()` (`duos.ts`): multiplies bond gain by `0.5` while either player has an active `synergyRamp`.
  - `whyLines()` (`why.ts`): surfaces comms ramp delta alongside veterancy (`"Kuro is still adjusting to team comms (4/9 games)"`).

### C. Academy Overseas Loans (`src/engine/academyLoans.ts`)
- **Eligibility (`loanProblem(state, tid, pid, clubId)`):**
  - Player in club's academy (`tid === ACADEMY_TID && academyTid === tid`), `age >= CALL_UP_AGE (17)`, `!p.loan`, phase is `PRESEASON` or `REGULAR_SEASON` (`day <= 10`), not locked by `rosterLock(state)`.
  - Host `InternationalTeam` has no other active loanee this season and meets minimum OVR threshold (`PCS >= 28`, `LEC >= 36`, `LCK/LPL >= 42`, or host is in `rebuild`/`fade`).
- **Loan Fees (`loanFee(state, player, club)`):**
  - Raw prospect (`ovr < 48`): user pays upfront development fee (`PCS $40K`, `LEC $70K`, `LCK/LPL $100K`; checked via `canAfford`).
  - Ready prospect (`ovr >= 48` on rebuilding/PCS/lower-tier club): host pays user a `$40K–$90K` rental fee.
- **Live Playing Time XP & Recall:**
  - Inside `playDay()` (`worldLeagues.ts`), each match day played by `loan.clubId` increments `loan.matchesPlayed += 1` and `wins`/`losses`.
  - `recallLoan(state, pid)`: available in `PRESEASON`/`REGULAR_SEASON` (no fee refund; archives partial `matchesPlayed` into `lastLoan`, immediately unlocks `callUp`).
  - At season end (`academySeasonEnd` / pre-progression): active loans conclude into `p.lastLoan`, clear `p.loan`, and post a loan summary event.
  - **`progression.ts`:**
    - `buildOddsInput`: if `p.lastLoan?.season === state.season`, uses actual `gp = lastLoan.matchesPlayed` (up to 22) and league `form` (`LCK/LPL 0.48`, `LEC 0.40`, `PCS 0.34`, vs standard academy `0.25`).
    - Growth step: if `matchesPlayed >= 8`, raises academy OVR training cap `upTo` by `+10` (LCK/LPL, max 70), `+7` (LEC), or `+5` (PCS), plus `+1..2` `adaptability`, and adds `lastLoan.region` language familiarity.
  - **AI Academies:** `stockAiAcademies()` loans 1–2 eligible AI academy kids (`pot >= 68`, `ovr >= 35`) per season.

### D. Cross-Region Winter Transfer Window (`src/engine/transfers.ts`)
- **Timing:** Opens at `RESIGNING → FREE_AGENCY` (`openWinterMarket(state)`, guarded by `winterMarketSeason`) and stays open throughout `FREE_AGENCY`.
- **1. International Free Agents:** 4–6 expiring non-star starters from `fade`/`rebuild` abroad clubs enter PRL Free Agency (`tid = -1`, `fromAbroad = { clubId, clubName, league, season }`), replaced on their abroad clubs via `nextRivalPid`. No transfer fee — normal salary + import/comms rules.
- **2. Direct Cross-Region Buyouts (PRL poaching from LCK/LPL/LEC/PCS):**
  - Limit: **1 direct abroad buyout per club per winter** (`team.intlBuyoutSeason = state.season`).
  - Fee: `round5(calcContractDemand(p).amount * mult)` where `mult` = `0.85` (`rebuild`), `1.0` (`fade`), `1.4` (`rise`/`peak` non-star `age >= 24` or `ovr < 68`), `1.8` (`fade`/`rebuild` `club.star`). `peak`/`rise` `club.star` players are untouchable.
  - Checks `spendable(state, tid) >= fee`, hard cap on salary, and not in `state.intlDeclined`.
  - If `p.ratings.ovr >= TABLE_OVR (63)` and `tablesUsed < TABLES_PER_SEASON`, routes through `KitchenTable` (overseas pitch mode); two poor answers leave them abroad and add to `intlDeclined`.
  - On completion (`buyOutAbroadPlayer`): deducts `fee`, clones into `state.players` with `pid: state.nextPid++` and `originRivalPid: p.pid`, sets `synergyRamp`, replaces `club.starters[slot]` via `nextRivalPid` at `ovr - 5`, updates `club.year` + `transferLog`, triggers `rivalsAnswer()` in Competitive mode.
  - AI PRL clubs: during `rivalsFinish()`, 1–2 cash-rich `win_now` clubs with an open import slot can execute a direct abroad buyout.
- **3. Abroad Clubs Poaching From PRL:**
  - **User target (`state.intlBid`):** Created at `RESIGNING` open (or `RESIGNING → FREE_AGENCY`). A `peak`/`rise` abroad club bids `round5(demand.amount * 1.35)` cash for a non-cornerstone, non-locked user starter (`ovr >= 58`, prioritizing native-region match or unhappy player). Surfaced in `pendingQuestions` (`'intlBid'`). **Accept:** gain cash, player moves to `tid = ABROAD_TID`, `abroadClubId = club.id`, and starts on `club.starters[slot]`. **Reject** (also safe default on lapse): keep player (`-6` happiness if homesick/unhappy).
  - **AI PRL targets:** 1–2 rebuilding AI PRL clubs sell a high-value starter abroad for cash; additionally, inside `evolveInternationalRivals()`, abroad clubs with retirement openings can recruit 1–2 unsigned PRL free agents (`ovr >= 55`, `age <= 27`) into `club.starters` (moving them to `ABROAD_TID`).
  - **Sync in `evolveInternationalRivals()`:** Skip double-aging/replacing starters with `ratings.season === nextSeason` (already moved this winter); mirror rating/age/retirement changes back to any matching `ABROAD_TID` player in `state.players` (and return cut abroad players to `tid = -1` free agency!).

---

## 4. UI Touchpoints (Desktop + 360px Mobile / Capacitor Android APK)

All new UI uses existing responsive CSS primitives (`.tabs` horizontal swipe strip, `.desktop-only-table` + `.mobile-only-cards` `PlayerLine` accordions, `min-height: 44px` touch buttons, `RegionPill`, `Crest`, `var(--mobile-nav-total-h)` safe clearance — zero new bottom-nav tabs, zero 360px overflow).

1. **`src/views/WorldView.tsx` + `src/components/world/TransferMarketTab.tsx` (new):**
   - Add 4th tab **`Transfers`** (`world/transfers`) alongside `Leagues`, `World ranking`, `Midseason Clash`.
   - During `FREE_AGENCY`: league pills (`ALL/LCK/LPL/LEC/PCS`) + role filter; Desktop `.z-table`, Mobile `.player-line` cards with `44px` `"Negotiate Buyout"` button showing fee, est. salary, import slot impact (`1/2`), and comms ramp (`~8g`).
   - Outside `FREE_AGENCY`: shows **Winter Transfer Log** (cross-region moves & active Academy loans).
   - On **`ClubPage` (`world/intl-*`):** annotate `Starting five` rows with availability/fee + inline `"Buy out"` button during `FREE_AGENCY`, and `"On loan from {abbrev}"` badge for hosted academy kids.
2. **`src/views/RosterView.tsx` & `src/components/PlayerLine.tsx`:**
   - Show `"Imports: X/Y starters"` pill in header/KPI strip (hidden when Unlimited) + warning card if over cap.
   - Desktop table: `IMP` / `HG` / `RES` pill + `Comms 4/9` badge on active ramp. Mobile `PlayerLine`: `playerMarks()` adds `'import'` & `'comms 4/9'`, `PlayerNotes` explains residency progress (`"1 of 3 seasons to residency"`) and comms ramp.
   - Block illegal import swaps with clear feedback toast and disable `"Start {role}"` on mobile when swap violates cap.
3. **`src/components/AcademyPanel.tsx`:**
   - Per 17–19yo prospect: `"Loan abroad"` button (in `PRESEASON` / `REGULAR_SEASON` day ≤ 10) opens compact inline club picker (44px select + fee/XP preview + confirm — works cleanly on 360px without nested modals).
   - Loaned prospects display `"On loan: Jeju Tides (LCK) · 14 GP (8–6)"` + `"Recall"` button (`Call up` disabled with reason until recalled).
4. **`src/views/FreeAgentsView.tsx` & `src/views/DraftView.tsx`:**
   - `FreeAgentsView`: `"Imports: X/Y"` badge in header; `"International only"` checkbox inside `<details className="filters">`; `INTL · LCK` + `RegionPill` + `IMP` badges on desktop rows & mobile `PlayerLine` cards; banner card during `FREE_AGENCY` linking to `world/transfers`.
   - `DraftView`: add `Reg` column (`RegionPill` + `IMP` mark on Round 1 rookies) and note in Round 2 youth blurb that academy graduates gain homegrown residency.
5. **`src/components/IntlBidCard.tsx` (new), `DashboardView.tsx`, `pendingQuestions.ts`, `MarketHero.tsx`:**
   - Add `'intlBid'` to `QuestionId` in `pendingQuestions.ts` (updates Home & mobile bottom-nav badge) and render `IntlBidCard` (`Accept $feeK` / `Reject`) in `DashboardView` questions map.
   - Add `"Cross-region transfers"` row to `MarketHero.tsx` during `FREE_AGENCY`.
6. **`src/components/round2/KitchenTable.tsx`:**
   - Support optional `abroad` prop displaying transfer fee + host club + `'abroad'` worry / `'compatriot'` answer inside the existing `.lolsim-modal-card`.
7. **`src/views/GodModeView.tsx` & `src/utils/godModeDefaults.ts`:**
   - In `RulesSection`: add `Import limit (starters)` `<select className="select stepper-select">` (`0..4`, `5 = Unlimited`) and `Language / comms ramp-up` checkbox, registered in `RULE_KEYS`, `RULE_NAMES`, `settingText()`, and `"Set to default"`.
8. **`src/views/PlayerView.tsx` & `src/App.tsx`:**
   - Handle `tid === ABROAD_TID` cleanly (label `"Playing abroad · {clubName} ({league})"`, link to `world/{abroadClubId}`, `"Buy out"` action during `FREE_AGENCY`), and update `GodModeView.playerTeamLabel()` to show `'Abroad'`.

---

## 5. Ordered Implementation Steps, Pitfalls & Vitest Plan

### Ordered Steps
1. **Types & Defaults:** Update `src/types/index.ts`, `DEFAULT_GOD_MODE_SETTINGS` (`src/engine/league.ts`), and `src/utils/godModeDefaults.ts` (`RULE_KEYS`, `RULE_NAMES`, `settingText`).
2. **Import Rules & Comms Ramp (`src/engine/imports.ts` — new):**
   - Implement `residencyBloc`, `isResident`, `starterImportCount`, `swapImportProblem`, `langGroup`, `applyImportRamp`, `importRampPenalty`, `averageRampPenalty`, `tickImportRamp`, `grantResidencyIfReady`, and `ensureImportMigration`.
   - Wire into `storage.ts` (`hydrateLeague`), `league.ts` (`createNewLeague`, `swapRosterSlots`, `autoSortTeamRosterInPlace`, `repairRosterSlots`, `ensureTeamStarters`, `signFreeAgent`, `executeTrade`, `recordGameStatsIntoState`, `runAiOffseasonSignings`), `gameSim.ts` (`applyForm`), `why.ts` (`whyLines`), `duos.ts` (`recordBonds`), `progression.ts` (`runOffseasonProgression`), `rivalClubs.ts` (`planFor`), and `buyouts.ts` (`complete`).
3. **Academy Overseas Loans (`src/engine/academyLoans.ts` — new):**
   - Implement `eligibleLoanClubs`, `loanFee`, `loanProblem`, `sendOnLoan`, `recallLoan`, `tickLoanMatchDay`, `concludeSeasonLoans`, `aiAcademyLoans`.
   - Wire into `academy.ts` (`callUpProblem`, `academySeasonEnd`, `releaseFromAcademy`, `stockAiAcademies`), `worldLeagues.ts` (`playDay`), `progression.ts` (`buildOddsInput`, `runOffseasonProgression`).
4. **Cross-Region Winter Market (`src/engine/transfers.ts` — new):**
   - Implement `ABROAD_TID`, `abroadTargets`, `abroadBuyoutFee`, `abroadTransferProblem`, `buyOutAbroadPlayer`, `openWinterMarket`, `runAiCrossRegionBuyouts`, `generateIntlBids`, `openIntlBid`, `answerIntlBid`, `settleIntlBid`.
   - Wire into `league.ts` (`advancePhase` at `RESIGNING → FREE_AGENCY` and `FREE_AGENCY → PRESEASON`, plus guard retirement loop for `ABROAD_TID`), `international.ts` (`evolveInternationalRivals` skip-double-age + `ABROAD_TID` sync/return + `worldsHonours` `originRivalPid` lookup), `progression.ts` (skip `ABROAD_TID`), `round2/features.ts` (`tableFor`, `answerAbroadTable`), `pendingQuestions.ts` (`'intlBid'`).
5. **UI Components & Views:**
   - Create `src/components/world/TransferMarketTab.tsx` and `src/components/IntlBidCard.tsx`.
   - Update `WorldView.tsx`, `AcademyPanel.tsx`, `RosterView.tsx`, `PlayerLine.tsx`, `FreeAgentsView.tsx`, `DraftView.tsx`, `KitchenTable.tsx`, `MarketHero.tsx`, `GodModeView.tsx`, `PlayerView.tsx`, `App.tsx`, and minimal mobile-safe rules in `src/index.css`.
6. **Tests & Verification:** Add Vitest suites + run `npm run typecheck`, `npm test`, `npm run build`.

### Key Pitfalls to Guard Against
1. **`addRookieClass` PID Sweep (`league.ts:2178`):** `addRookieClass` detects rookies via `p.pid >= firstRookie`. Never put `800_000+` rival PIDs into `state.players`; always mint `state.nextPid++` and store `originRivalPid` (matching `worldsStar.ts:80`).
2. **Existing Saves Breaking on Import Cap:** Always run `ensureImportMigration` grandfathering in `hydrateLeague` and bias starter regions in `createNewLeague`.
3. **`ABROAD_TID (-4)` Audit:** Explicitly guard every `p.tid !== -2` / `p.tid < 0` loop (`progression.ts`, `league.ts` retirement, `RosterView.tsx` ranks, `GodModeView.tsx` `playerTeamLabel`, `PlayerView.tsx`, `App.tsx` `playerActions`).
4. **Double-Aging in `evolveInternationalRivals`:** Mark winter arrivals/replacements on `InternationalTeam.starters` (`ratings.season = nextSeason`) so `evolveInternationalRivals` at `FREE_AGENCY → PRESEASON` never ages or turns them over a second time.
5. **Import Deadlock in `autoSortTeamRosterInPlace`:** Always fall back to unconstrained best-5 if a team has `< 5 - importLimit` total residents.
6. **Save Bloat on Android Capacitor:** Cap `transferLog` at 40 items and delete completed `loan` / `synergyRamp` fields.

### Vitest Verification Suite (`npm test`)
1. **`src/engine/__tests__/imports.test.ts`:**
   - Residency blocs, `homegrownTid` residency, 3-season naturalization, `createNewLeague` starts all 12 teams compliant.
   - `swapImportProblem` / `swapRosterSlots` blocks 3rd starting import; allows benching/swapping import-for-import; God Mode `importLimit = 5` disables cap.
   - `autoSortTeamRosterInPlace` respects `importLimit` and gracefully falls back if impossible.
   - `hydrateLeague` grandfathers over-cap old saves cleanly without applying retroactive `synergyRamp`.
   - `synergyRamp` duration scales with `adaptability` + compatriot discount, applies decaying penalty in `simulateGame`, appears in `whyLines`, slows `recordBonds`, and clears on `games >= need`.
2. **`src/engine/__tests__/academy-loans.test.ts`:**
   - `loanProblem` enforces age ≥ 17, window days ≤ 10, max 1 loanee/host club, and cash check.
   - `sendOnLoan` charges dev fee for raw kids and pays rental fee for 48+ OVR kids; `callUpProblem` blocks until `recallLoan`.
   - `playAbroad` increments `loan.matchesPlayed`/`wins`/`losses`; `runOffseasonProgression` yields higher average growth and breaks the base `upTo` OVR ceiling for full-season loanees vs non-loaned kids.
3. **`src/engine/__tests__/cross-region-transfers.test.ts`:**
   - `buyOutAbroadPlayer` mints `nextPid++` (never corrupts next season's `addRookieClass` rookie pool!), deducts fee, replaces abroad club starter, logs `club.year` + `transferLog`, enforces 1-per-winter limit, and excludes active `worldsStar`.
   - `KitchenTable` overseas flow (`answerAbroadTable`): good answers discount salary and complete transfer; 2 poor answers leave player abroad and populate `intlDeclined`.
   - `openWinterMarket` spawns international FAs (`fromAbroad`); `generateIntlBids` / `answerIntlBid` moves accepted user player to `ABROAD_TID` + host `club.starters` and rejects safely on lapse; `evolveInternationalRivals` syncs `ABROAD_TID` players without double-aging.
   - Multi-season `godModeAutoPlaySeasons(state, 4)` soak test: verifies zero invalid `<5` rosters, zero duplicate PIDs, clean JSON round-trip through `hydrateLeague`.
