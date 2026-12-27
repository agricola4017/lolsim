# Feature #5 Design Plan: Post-Match Press Quotes & Narrative Ripples

Grounded in `C:\Users\igotl\.gemini\antigravity\scratch\lolsim`.

---

## 1. How It Complements Existing Systems (Zero Overlap / Zero Spam)

| Existing Module | Current Role | Boundary with Press Quotes |
|---|---|---|
| `src/engine/lockerRoom.ts` (`LockerRoom.tsx`) | Passive, read-only starter monologues on Home (mood, next foe, KDA, memories). Never mutates state. | Press Quotes is the **manager's public voice** after marquee games. Quotes that call `remember()` organically feed `lockerRoom.ts`'s `memory` topic (`id: 'memory'`) without adding a competing locker-room UI. |
| `src/engine/decisions.ts` (`ChoiceCards.tsx`) | Macro strategic levers (Preseason staff/mentor/tokens, Day 11–17 buy/sell/hold, Pre-series Safe vs Bold). | Long-horizon strategy vs. immediate post-match narrative reaction. Never overlaps in timing. |
| `src/engine/evenings.ts` (`EveningCard`) | Private team-house 1-on-1s fixed to `EVENING_DAYS = [6, 13, 19]` (reveals hidden trait + `+4` `moodLift`). | Regular-season pressers explicitly **skip `EVENING_DAYS`** (and `TRADE_DAY_LIST = [11, 17]`, `mysteryDay`, `buyoutBid`, `tradeOffers`, and any open `seasonEvents` question) so Home never stacks multiple prompts on the same day. |
| `src/engine/seasonEvents.ts` (`events/mediaDay.ts`) | Calendar/scheduled league events (`mediaDay` once on Day 0; `OPTIONAL_QUESTIONS = 2` on `QUESTION_DAYS`). | **Kept strictly separate** — NOT added to `EVENTS` (preserves `season-events.test.ts`'s strict 22-event assertion and `OPTIONAL_QUESTIONS = 2` budget). `mediaDay` owns preseason hype; Press Quotes owns earned post-match drama. |
| `src/engine/pendingQuestions.ts` (`Questions.tsx`) | Unified expiring Home inbox (top card open, rest folded in `<details className="home-question">`, drives nav badge). | Adds `'press'` to `QuestionId` and `TELLS` in `Questions.tsx`. Primary interaction happens right in `GameView`; Home acts only as a graceful catch-all if the user leaves `GameView` without answering. Never blocks Play — lapses silently on the next match. |
| `src/engine/analysts.ts` (`AnalystsPanel.tsx`) | 5 fixed analysts (`Marlow Reyes`, `Jules Tanaka`, `Edda Quill`, `Rook Adeyemi`, `Priya Sand`) — currently static preseason picks + odds/series calls. | Press Quotes gives the matching analyst a live **"On the desk"** reactive line in `AnalystsPanel.tsx` for the next week, plus a 1-line next-match echo in `SeasonHero`/`SeriesHero`, news headline in `state.events` (`Recap` + `SeasonReport`), and transparent match-edge lines in `ResultBanner` (`why.ts`). |

---

## 2. Exact Trigger Rules & Anti-Spam Caps

Only evaluates **user-involved matches** (`game.blue.tid === state.userTid || game.red.tid === state.userTid`) when `!state.settings.spectatorMode && !state.owner?.jobOffers`.

### Priority-Ordered Drama Detector (`evaluatePressAfterGame`)
At most **one** trigger (highest priority) can fire per eligible match. In **Playoffs, Worlds Qualifier, and Worlds**, pressers **only fire on series-deciding games** (never on mid-series Games 1–4; Midseason Clash is excluded to keep cadence tight).

1. **`worlds_title`**: `ser === getWorldsFinal(worlds)` finished and user won Worlds (`winP.tid === state.userTid`).
2. **`worlds_knockout_exit`**: User eliminated in Worlds knockout (`ser.round >= SWISS_ROUNDS` in Swiss format, or `!isSwiss(worlds) && !ser.loserSeriesId`, or `ser === getWorldsFinal(worlds)`).
3. **`worlds_knockout_win`**: User wins a Worlds Quarterfinal or Semifinal (`ser.round >= SWISS_ROUNDS && ser !== getWorldsFinal(worlds)`).
4. **`reverse_sweep`**: User's Bo5 series (Playoffs, Qualifier, or Worlds) ended 3–2 after the winner lost Games 1 & 2 (`gids.length === 5` and first 2 `winnerTid !== seriesWinner`) — fires whether user pulled it off or suffered it.
5. **`league_finals`**: Playoff Finals (`series.round === 2`) finished involving user (win or loss).
6. **`game5_decider`**: Any Bo5 Game 5 Silver Scrapes (`game.playoffs && game.gameNumber === 5` and series decided) involving user.
7. **`big_upset`**: Regular season (or decided playoff series clincher) where `getOddsFor(game, game.winnerTid) <= 30` (tighter than `UPSET_CHANCE = 35` in `analysts.ts`) — fires for either a ≤30% upset win OR a shock loss as ≥70% favorite.
8. **`rivalry_clash`**: Regular season game (or decided playoff series) where:
   - `teamRivalries[teamRivalryKey(blue, red)].heat >= 45` (`heated` / `bitter_feud` / `dynasty_clash`), OR
   - `evaluateMatchStakes(...).revengePlayers.length > 0` (former player revenge game), OR
   - Rivalry Week billed match (`wasRivalryWeek`, captured **before** `afterMatchDay` deletes `se.billed`).

### Hard Caps, Cooldowns & Bulk-Sim Safety
- **Regular season cap**: `MAX_REG_PRESS = 3` answered per season, plus **`REG_COOLDOWN_DAYS = 4`** match days after any regular-season presser was *offered* (`lastRegDay`).
- **Postseason / Worlds cap**: `MAX_POST_PRESS = 2` answered across Playoffs + Qualifier + Worlds, with a **+1 finale override** solely for `'worlds_title'` and `'worlds_knockout_exit'` so a deep Worlds run always gets its final mic moment.
- **Regular-season collision guard**: Skip regular-season pressers if `EVENING_DAYS.includes(day)` (`[6, 13, 19]`), `TRADE_DAY_LIST.includes(day)` (`[11, 17]`), `openQuestion(state)` is active, `state.buyoutBid` or `state.tradeOffers?.length` is active, or `state.seasonEvents?.mysteryDay === day`.
- **Silent lapse & bulk-sim rule**: `lapsePress(state)` clears any unanswered `pending` prompt at the start of the next match day/series game with **zero penalty** and **without incrementing `regAnswered`/`postAnswered`**. Multi-day sims (`simDays(3/6)`, `simToPhaseEnd`, `simRemainingWorlds`) therefore never pile up stale prompts and never waste the user's seasonal quota.

---

## 3. Concrete 1-Tap Quote Choices & Mechanical Ripples

Each presser shows **3–4 contextual 1-tap `.choice` cards** (plus a subtle `"No comment"` dismiss action). Contextual players are resolved directly from the `GameRecord` box score:
- `targetPid` (for `back_player`): user starter who is young (`age <= 21` or first season) OR had a rough game (`impact < 88` or `deaths >= 4 && kills <= 1`), prioritizing youngest/roughest.
- `mvpPid` (for `credit_star`): `game.mvpPid` if on user's side, else user's highest `mvpScore` starter.

| Choice ID | Label & Dynamic Availability | Mood & Memory | Rivalry Heat | Org Hype | 1-Match Edge (`±1.5` cap, shown in `whyLines`) | Analyst Desk & Headline |
|---|---|---|---|---|---|---|
| **`back_player`** | **Back `[Target]`** *(shown if young/rough starter exists or after any loss)* | `cheerUp(target, +8)` + `remember(state, target, { good: true, weight: 2 })` (feeds `moodFromMemories`, `memoryPrice`, and `lockerRoom.ts`) | `0` | `+0.01` on win, `0` on loss | **`+1.0`** to user in next match **if `[Target]` starts** (`pid: target.pid`) | **`Jules Tanaka`** (star watcher) or **`Edda Quill`** (historian) + `state.events` headline |
| **`call_out_rival`** | **Call out `[Rival]`** *(or **"Claim the throne"** on Worlds win; omitted on Worlds exit)* | `cheerUp(p, +3)` for bold starters (`lane_bully`, `mechanical_prodigy`, `grudge_holder`, `upset_artist`) on a win | **`+10` heat** on `teamRivalries[key]` (only if league `foeTid !== undefined`; recalculates `tier` & `title`, updates `lastReason`) | **`+0.03`** (`+0.04` on Worlds win; boosts `fanIncome(hype)` & Showman owner goal) | **Tradeoff: `+1.5` edge to `[Rival]`** in their next meeting this season (regular season, playoffs, or Worlds if not Grand Final) | **`Rook Adeyemi`** (form reader) + `state.events` headline |
| **`take_blame`** | **Take the blame** *(losses only)* | `cheerUp(p, +5)` to **all 5 starters** (cushions morale / prevents `tradeRequested` spiral) | `0` | **Tradeoff: `-0.02`** (fans question coaching/draft) | **`+0.5`** composure edge in user's next match (unless eliminated) | **`Priya Sand`** (numbers analyst) + `state.events` headline |
| **`credit_star`** | **Spotlight `[MVP]`** *(wins only, replaces `take_blame`)* | `cheerUp(mvp, +6)` + `remember(state, mvp, { good: true, weight: 1 })` | `0` | **`+0.02`** | `0` (focused on star loyalty & hype, no bulletin-board fuel) | **`Jules Tanaka`** (star watcher) + `state.events` headline |
| **`stay_humble`** | **Stay humble / Respect `[Rival]`** *(always available)* | `cheerUp(p, +2)` to all 5 starters | **`-4` heat** (clamped `>= 0`, league `foeTid` only) | `+0.01` on marquee win (Finals/Worlds/Game 5/Upset), else `0` | `0` (clean slate, zero rival fuel) | **`Marlow Reyes`** (club loyalist) or **`Edda Quill`** (historian) + `state.events` headline |

All `hype` updates clamp to `[0.05, 1.0]` rounded to 2 decimals (matching `seasonEvents.ts` & `budget.ts`). All `PressEdge` entries are single-use (consumed by `spendPressEdges` right after that match is recorded) and capped at `PRESS_EDGE_CAP = 1.5`.

---

## 4. Data Model, Save Migration & Responsive UI Placement

### Data Model (`src/types/index.ts`)
Add one small optional field on `LeagueState`: `press?: PressState;`

```ts
export type PressTrigger =
  | 'worlds_title' | 'worlds_knockout_exit' | 'worlds_knockout_win'
  | 'reverse_sweep' | 'league_finals' | 'game5_decider'
  | 'big_upset' | 'rivalry_clash';

export type PressChoiceId =
  | 'back_player' | 'call_out_rival' | 'take_blame' | 'credit_star' | 'stay_humble';

export interface PressChoice {
  id: PressChoiceId;
  label: string;
  quote: string;
  gives: string;
  costs?: string;
}

export interface PressPrompt {
  gid: number;
  season: number;
  day: number;
  phase: LeaguePhase;
  trigger: PressTrigger;
  won: boolean;
  foeTid?: number;   // Real league tid; undefined for Worlds international visitors
  foeId?: string;    // Worlds club id when foeTid is undefined
  foeName: string;
  foeAbbrev: string;
  targetPid?: number;
  mvpPid?: number;
  promptLine: string;
  choices: PressChoice[];
}

export interface PressReaction {
  gid: number;
  season: number;
  day: number;
  expiresDay: number;
  trigger: PressTrigger;
  choiceId: PressChoiceId;
  quote: string;
  headline: string;
  rippleSummary: string;
  analystId: 'loyalist' | 'star' | 'historian' | 'form' | 'numbers';
  analystTake: string;
}

export interface PressEdge {
  season: number;
  tid: number;
  vsTid?: number;
  vsFoeId?: string;
  pid?: number;
  value: number;
  text: string;
}

export interface PressState {
  season: number;
  regAnswered: number;
  postAnswered: number;
  lastRegDay?: number;
  pending?: PressPrompt;
  latest?: PressReaction;
  edges: PressEdge[];
  log: PressReaction[]; // Capped at last 12 entries
}
```

### Backward-Compatible Save Migration
- **No `LeagueState.version` bump required**: `press?: PressState` is optional, so all existing IndexedDB / `localStorage` / JSON exports hydrate cleanly as `undefined`.
- `ensurePress(state)` lazily creates `state.press` and rolls over seasonal fields (`regAnswered`, `postAnswered`, `lastRegDay`, `pending`, `edges`) when `state.press.season !== state.season` while keeping `log.slice(-12)`.
- `cloneState.ts` automatically deep-clones `press` via `structuredClone(rest)` with negligible size overhead (<2 KB).
- `settleIntoClub(state, tid)` in `src/engine/owner.ts` runs `delete state.press` so a fired manager's pending presser/edges don't follow them to a new club.

### UI Placement (Desktop & 360px Mobile / Capacitor Android APK)
1. **Primary Surface — `GameView.tsx` (in-flow right below `<ResultBanner />`)**:
   - Rendered **strictly inside `{liveFinished ? (...) : (...)}`** (above `<div className="tabs">`) whenever `state.press?.pending?.gid === game.gid` OR `state.press?.latest?.gid === game.gid`.
   - Never spoils Live Sim (`autoPlayLive`): appears the instant the match finishes (or user clicks Skip to End).
   - Once tapped, transitions smoothly in-place into a compact **Press Desk Receipt** (headline + ripple tags + analyst reaction) so feedback is immediate and legible.
2. **Secondary Catch-All — `DashboardView.tsx` (`pendingQuestions.ts` + `Questions.tsx`)**:
   - Registered as `'press'` in `QuestionId` and `TELLS`. If the user played via multi-day sim, Playoffs bracket, or backed out of `GameView` (including right after the Worlds Final, which lands on Home in `RESIGNING`), the card appears cleanly in `Questions` (left column on Desktop `>= 1000px`, single-column below `NowHero` on 360px Mobile) and increments the nav badge.
3. **Next-Week Ripple Surfaces**:
   - **`AnalystsPanel.tsx`**: Reacting analyst's `.preview-tile` renders a subtle 1-line bordered block (`On the desk: “${latest.analystTake}”`) while `activePressReaction(state)` is fresh (`day <= expiresDay`).
   - **`SeasonHero.tsx` & `SeriesHero.tsx`**: At most 1 compact `preview-sub` line below analyst odds if an active reaction or `vsTid` bulletin-board edge applies to the upcoming match (no new card!).
   - **`ResultBanner.tsx`** (via `why.ts`) & **`Recap.tsx` / `SeasonReportView.tsx`** (via `state.events`): Automatically surface press edges and headlines with zero extra layout chrome.
4. **360px Mobile & Capacitor Android APK Ergonomics**:
   - Uses existing `.choice` stacked full-width buttons (`width: 100%`, `min-height: 48px`, `touch-action: manipulation`, `white-space: normal`, `overflow-wrap: anywhere`) — **never** `.btn` for multi-word quotes (`.btn` sets `white-space: nowrap` in `src/index.css:541`).
   - Zero modals and zero text inputs (no Android soft keyboard popping up or colliding with `var(--mobile-nav-total-h)` / `var(--safe-bottom)`).

---

## 5. Ordered Implementation Steps, Pitfalls & Vitest Tests

### Ordered Implementation Steps
1. **`src/types/index.ts`**: Add `PressTrigger`, `PressChoiceId`, `PressChoice`, `PressPrompt`, `PressReaction`, `PressEdge`, `PressState`, and `press?: PressState` on `LeagueState`.
2. **`src/engine/pressQuotes.ts`** *(new file)*: Implement `ensurePress`, `openPress`, `activePressReaction`, `lapsePress`, `pressEdge`, `pressWhyLines`, `spendPressEdges`, `evaluatePressAfterGame`, and `answerPress` (using deterministic `hashText`/`rollText` from `src/engine/round2/state.ts` for copy variation so reloading saves cannot reroll quotes).
3. **`src/engine/round2/hooks.ts` & `src/engine/why.ts`**:
   - Add `pressEdge(state, blueTid, redTid, foeId?)` into `extraEdge()` (or alongside it in `metaContext` and `simWorldsGame`).
   - Append `pressWhyLines(state, sides.foeTid, sides.visitor ? foeId : undefined, sides.ours)` inside `whyLines()`.
4. **`src/engine/league.ts`, `src/engine/international.ts`, `src/engine/owner.ts`**:
   - `league.ts` (`simNextDay`): call `lapsePress(next)` next to `beforeMatchDay`; capture `wasRivalryWeek` **before** `afterMatchDay`; call `spendPressEdges(next, game)` after user's game is recorded; call `evaluatePressAfterGame(next, userGame, { wasRivalryWeek })` **after** `openEvening`, `openMystery`, `runTradeWindow`, and `afterMatchDay`.
   - `league.ts` (`simPlayoffGame`): call `lapsePress(next)` at start; `spendPressEdges(next, game)` after `recordGameStatsIntoState`; call `evaluatePressAfterGame(next, game, { series })` after `finalizeSeriesIfDone` / `finishQualifierSeries` only when `series.winnerTid !== undefined`.
   - `league.ts` (`advancePhase`): call `lapsePress(next)` on phase transitions (`PRESEASON`, `RESIGNING -> FREE_AGENCY`, `FREE_AGENCY -> PRESEASON`).
   - `international.ts` (`simWorldsGame`): call `lapsePress(next)` at start; include `pressEdge` in `edge` and `pressWhyLines` in `extra` for `whyLines`; call `spendPressEdges(next, game, foeClub?.id)` after sim; when `ser.winnerId` is set (and **after** `next.phase = 'RESIGNING'` on Grand Final), call `evaluatePressAfterGame(next, game, { worldsSeries: ser, worlds })`.
   - `owner.ts` (`settleIntoClub`): add `delete state.press`.
5. **`src/engine/pendingQuestions.ts`**: Add `'press'` to `QuestionId`; push `{ id: 'press', label: 'Post-match press desk' }` in `pendingQuestions(state)` when `openPress(state)` is set.
6. **UI Components & Styling**:
   - Create `src/components/PressQuoteCard.tsx` (handles both pending prompt and answered receipt; supports optional `gid` filter for `GameView`).
   - Update `src/components/home/Questions.tsx` (add `'press'` to `TELLS`).
   - Update `src/views/GameView.tsx` (add optional `onChange` prop; render `<PressQuoteCard />` directly under `<ResultBanner />` inside `{liveFinished ? ...}`).
   - Update `src/App.tsx` (pass `onChange={change}` to `GameView`; register `press: <PressQuoteCard state={state} onChange={change} />` in `DashboardView`'s `questions` prop).
   - Update `src/components/AnalystsPanel.tsx` (render `activePressReaction(state)` on matching analyst tile) and `src/components/home/SeasonHero.tsx` / `SeriesHero.tsx` (1-line desk/rivalry echo).
   - Add minimal CSS classes (`.press-card`, `.press-eyebrow`, `.press-quote`, `.press-receipt`, `.press-analyst-take`) to `src/index.css`.

### Codebase-Specific Pitfalls to Avoid
- **Do NOT touch `EVENTS` in `src/engine/seasonEvents.ts`**: `season-events.test.ts` asserts `EVENTS` has exactly 22 items and `OPTIONAL_QUESTIONS = 2`.
- **Worlds visiting clubs have synthetic `tid` (`5000`/`6000`) in `GameRecord`**: Never pass `game.blue.tid`/`game.red.tid` blindly into `state.teams` or `teamRivalries` at Worlds; resolve `foeTid = foeClub.tid` (`undefined` for visitors) and `foeId = foeClub.id`.
- **Worlds Grand Final immediately flips `phase` to `'RESIGNING'`**: `openPress(state)` must remain open in `RESIGNING` for `'worlds_title'` / `'worlds_knockout_exit'`, and `simWorldsGame` must call `evaluatePressAfterGame` *after* setting `next.phase = 'RESIGNING'` (not lapse it until `advancePhase` leaves `RESIGNING`).
- **`rivalryWeek` deletes `se.billed` inside `afterMatchDay`**: Capture `wasRivalryWeek` *before* `afterMatchDay` runs, while running `evaluatePressAfterGame` *after* `openEvening` / `openMystery` / `afterMatchDay` so collision guards see same-day events.
- **Live Sim spoiler safety**: Keep `<PressQuoteCard />` strictly inside `{liveFinished ? (...) : (...)}` in `GameView.tsx`.
- **`fadingLift` in `src/engine/memories.ts` drops negative `moodLift`**: `if (left >= 1)` immediately deletes negative values on the next `evaluateStarAmbition` tick. Keep `cheerUp()` strictly positive (use `hype`/`PressEdge` or `remember(..., { good: false })` for tradeoffs).
- **Avoid `.btn` for quote choices**: `.btn` sets `white-space: nowrap` and overflows 360px screens; use `.choice` stacked buttons.

### Vitest Verification Suite (`src/engine/__tests__/pressQuotes.test.ts`)
1. **Trigger specificity**: Routine mid-table regular-season win (55% odds, heat 10) does **not** trigger; ≤30% upset, heat ≥45 rivalry, revenge game, Reverse Sweep (both won & lost), Bo5 Game 5 decider, League Finals, and Worlds Knockout win/exit/title **do** trigger with correct priority ordering.
2. **Caps, cooldown & collision guards**: Regular-season pressers never fire on `EVENING_DAYS` (`6, 13, 19`), `TRADE_DAY_LIST` (`11, 17`), `mysteryDay`, or when `openQuestion(state)` is open; enforce `REG_COOLDOWN_DAYS = 4`, `MAX_REG_PRESS = 3`, `MAX_POST_PRESS = 2` (+1 Worlds finale override); never fire in `spectatorMode` or when `owner.jobOffers` is set.
3. **Mechanical ripples & edge lifecycle**:
   - `back_player`: `+8` happiness/moodLift + weight-2 `Memory` on target + `+1.0` `pressEdge` only while target starts, consumed after 1 match, visible in `whyLines`.
   - `call_out_rival`: `+10` team rivalry heat (and tier promotion), `+0.03` hype, `+1.5` rival `pressEdge` on next meeting (consumed after rematch, surfaced as `-1.5` in `whyLines`), safe no-op on `teamRivalries` when opponent is a Worlds international visitor (`foeTid === undefined`).
   - `take_blame`: `+5` moodLift to all 5 starters, `-0.02` hype, `+0.5` next-match edge.
   - `stay_humble`: `+2` moodLift to starters, `-4` rivalry heat (clamped ≥0), `0` rival edge.
   - `answerPress` pushes a `TimelineEvent` to `state.events` and populates `activePressReaction(state)` with a valid `AnalystId`.
4. **Silent lapse, bulk-sim & Worlds Final transition**: Ignoring a prompt and calling `simNextDay` / `simDays(6)` lapses `pending` with zero penalty and doesn't burn `regAnswered`; winning/losing Worlds Final keeps the presser open in `RESIGNING` and lapses it on `advancePhase` to `FREE_AGENCY`; `settleIntoClub` clears `state.press`.
5. **Backward-compatible save migration & multi-season stability**: Hydrating a pre-feature save (`delete s.press`) via `hydrateLeague()` and running 5+ full seasons with `withSeed` produces zero NaNs/crashes, bounded `press.log.length <= 12`, and passes existing `season-events.test.ts` and `round2.test.ts` untouched.
