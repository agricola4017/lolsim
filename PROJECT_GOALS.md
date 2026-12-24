# LoLSim — Central Project Goals, Architecture & Phased Roadmap

> **Repository:** `https://github.com/agricola4017/lolsim.git`
> **Mission:** Build a deeply fun, fast, replayable League of Legends management simulation game combining the **base design of LoL GM**, the **clean UI and legendary depth/fun of Basketball GM**, and the **advanced MOBA systems of MOBA GM**—engineered from scratch with clean, strongly-typed MOBA domain models.

---

## 1. Core Vision & Design Pillars

1. **Fun First — Storylines & Team-Building Arcs**
   - Start with an average roster, tear it down or retool around promising pieces, develop young rookies from debut to retirement, and occasionally sign veteran mercenaries for a championship push.
   - Every player and roster should have a followable **storyline**: career arcs, mentorship chains, breakout seasons, trades, playoff heroics, rivalries, and shared championships.
2. **Clean, Fluid ZenGM-Style UI**
   - Default to the familiar, snappy **LoL GM / Basketball GM** layout: collapsible left sidebar, fixed top bar with a green **Play** dropdown, horizontal game ticker, dense sortable/filterable tables, crisp light & dark themes, and purple-badged God Mode controls.
   - Improve UX where modern web tooling helps (zero page jank, instant hover/comparison cards, intuitive roster drag/swap, rich charts/bars inside compact tables).
3. **Stats That Tell the Truth About Players**
   - Track both **hard ratings (OVR, POT, 15 attributes, skills)** and **meaningful MOBA performance stats (KDA, DPM, DMG%, CS/m, GD@15, CSD@15, KP%, Vision Score, Objectives)**.
   - Every player feels distinct via unique **gamer tags (IGN)**, **procedural SVG avatars**, **skill badges**, and **player archetypes** (*Exciting Newbie, High-IQ Old Head, Late-Career Peak, Lane Bully, Teamfight Carry, Mechanical Prodigy, Shotcalling Support, Mercenary*).
4. **Interactive, Realistic, Rewarding Growth**
   - Stat progression isn't just a black-box RNG roll: **scrim focus**, **veteran mentors**, and **regular-season playing time** meaningfully shape development.
   - Players can occasionally **break past their POT caps**, and strong individual performance or deep team runs **positively cushion stat regression**.
5. **Memorable Games, Awards & Spectator Joy**
   - Rich end-of-season analysis (1st–3rd All-League Teams, All-Star Teams, Regular Season MVP, Semifinals MVP, Finals MVP, ROY, MIP, Season Summary, League History, Hall of Fame).
   - Full **spectator experience**: if your team gets eliminated, follow the rest of the Playoffs / Worlds bracket game-by-game with live play-by-play and box scores.
6. **Extensive God Mode (Including Safe Uncapped Stats)**
   - Deep sandbox control: salary caps/budgets, bulk free-agent generation, filtered bulk player release (with no-penalty option), full player/team/contract editors, force trades, progression tuning, and simulation levers.
   - **Uncapped God Mode Stats (`>100`):** Normally all ratings are capped at `100`. In God Mode, players can be given arbitrarily high ratings (e.g., `150`, `500`, `9999+`). The simulation engine uses smooth logarithmic compression above `100` (`effectiveRating`) so superhuman players dominate predictably without causing `NaN`, `Infinity`, probability overflows, stalled matches, or UI overflow.
7. **Cross-Platform PC & Mobile Compatibility**
   - Fully responsive UI across desktop monitors, tablets, and phones: collapsible slide-over sidebar drawer on mobile, compact sticky topbar & touch-friendly Play controls, horizontally scrollable dense tables with sticky identifier columns, stacked mobile layouts for Roster/Trade/Bracket/Live Game, and `44px` minimum touch targets.
8. **Recognizable Champions Without Overcomplicating Draft**
   - Use real League of Legends champion **names and role identities** (`TOP`, `JGL`, `MID`, `ADC`, `SUP`) for immediate recognizability (no copyrighted riot art assets). Keep draft lightweight, fast, and impactful via role pools, champion comfort, and simple early/mid/late identity.
9. **Franchise Superstars, Smart Strategic AI & League Parity (Without Wasting Stars)**
   - **Superstar Headliners:** Raise a breakout youth prospect or sign a megastar to headline your franchise across eras, watching dramatic skill jumps year over year.
   - **Strategic AI Front Offices:** Every AI org maintains a dynamic multi-year strategy (`Contend / Win Now`, `2–3yr Retool`, `5yr Rebuild`, `Balanced`) driving rational mid-season & offseason trades, free-agent signings, and roster building.
   - **Parity Without Wasted Primes:** Include an optional Rookie/Academy Draft for parity, paired with **star ambition / trade-request mechanics** so generational players don't rot away their prime on stagnant bottom-tier teams.
10. **Holistic All-Time Lore, Dream Matchups & Deep Advanced Analytics**
   - **All-Time Leaderboards:** GOAT Rankings, Best Teams of All Time, Best Single-Season Performances, and a **Dream Matchup Simulator** to pit your roster (or any historical squad) against legendary teams from league history!
   - **BBGM-Depth Advanced Stats:** Track a rich suite of advanced metrics—**LoL VORP**, **Win Shares / Impact Rating**, **Lane / Teamfight / Macro Ratings**, **Damage per Gold (Efficiency)**, **Kill Share / Death Share / DMG%**, **Solo Kill & First Blood %**, **Clutch / Playoff Rating**, and **always-available mid-season & post-season league-wide player comparisons**.
11. **Deep Rivalries, High-Stakes Showdowns & Storyline Quests**
   - **Organic Rivalry Heat (`0–100`) & Tiers:** Track Team×Team and same-role Player×Player heat fueled by Playoff Bo5s, Game 5 *Silver Scrapes* classics, Finals rematches, solo kills, MVP race duels, and **Ex-Team Betrayals / Revenge Games** (`Spark` → `Heated Rivalry` → `Bitter Feud` → `Historic Dynasty Clash`).
   - **Real In-Game Stakes & Spotlight Commentary:** High-heat rivalry games, Revenge Games (traded/former stars facing their old org), **Master vs. Apprentice** clashes (former mentor vs. mentee), and **Streak Bounties** (7+ win streaks) receive marquee tags, special play-by-play commentary, and high-pressure `fortitude`/`leadership` performance swings.
   - **Dynamic Rivalry & Storyline Quests:** Auto-spawn organic quests from league history (*Nemesis Player*, *Bogey Team*, *Playoff Revenge*, *Master vs. Apprentice*, *Streak Bounty*, *Youth Breakthrough*, *Giant Slayer*) rewarding **Org Cash / Bonus Budget**, **Team Hype / FA Prestige**, **Development Momentum Tokens**, and permanent **Legacy Badges** (*Reverse Sweep Hero*, *Silver Scrapes Legend*, *Rivalry Finisher*).
12. **League History Puzzles, Lore Trivia & Pick'Em (Rewarding League Knowledge)**
   - Instead of draft-focused minigames, reward players who closely follow their own save's evolving history with dynamically generated history challenges built straight from their league's real players, stats, teams, and awards:
     - **Immaculate League Grid (3×3):** Fill cells intersecting franchises, roles, awards, and milestones from your save's history.
     - **Mystery Player ("Guess the Legend"):** Deduce a historical or active player from masked career stats, accolades, and hot/cold hints (Role, Region, Peak OVR, Debut Era).
     - **League History Trivia & Stat Showdowns:** Auto-generated quizzes from your own save (*"Who won S2027 Finals MVP?"*, *"Who had the higher VORP in S2028?"*, *"Who knocked you out in S2026?"*).
     - **Playoff Bracket Pick'Em:** Predict series winners & Finals MVP each postseason.
   - **Rewards:** Earn **Historian Rank**, **Org Cash**, **Team Hype**, and **Development Momentum Tokens** for knowing your league's lore!

---

## 2. Reference Synthesis (LoL GM vs. MOBA GM vs. Basketball GM)

Based on direct codebase inspection of `zengm-legacy/lol`, `zengm-legacy/moba`, and `zengm`:

| Source | What We Adopt | What We Explicitly Avoid |
| :--- | :--- | :--- |
| **LoL GM** (`zengm-legacy/lol`) | 5-role structure (`TOP/JGL/MID/ADC/SUP`), 15 MOBA attributes, role-weighted OVR, tick-based continuous-clock match sim, clean 8-phase season loop, simple approachable table UI. | Legacy RequireJS/KnockoutJS stack, hardcoded BBGM field aliasing (`fg`=kills, `trb`=gold), skipped rookie/prospect development interactivity, rigid `pot = ovr` hard caps after age 22. |
| **MOBA GM** (`zengm-legacy/moba`) | Multi-region leagues (Splits, MSI, Worlds), champion mastery/synergy/counters & dynamic patch meta, coach tactical sliders, language/residency/YWT roster synergy, import rules, rich God Mode controls. | 9,092-line branch-heavy `season.js`, 6,812-line `GameSim.js` with module-level mutable globals & 110-min stall bugs, unsimulated DPM/Vision fields, leftover basketball UI stubs, fragile preseason resets. |
| **Basketball GM** (`zengm`) | Formula-driven customizable Awards & live Award Races, Season Summary & League History, Hall of Fame, Power Rankings + Monte Carlo playoff/title odds, Player Timelines/Feats, side-by-side Player Comparison, Mood & Negotiations, post-elimination Live Spectator watching, purple God Mode & Danger Zone, fast React + TypeScript + clean table UX. | Basketball-specific contract/draft complexity that doesn't fit esports unless toggled in God Mode. |
| **LolSimBackend** (`agricola4017/LolSimBackend`) | Auto-patching meta balance levers (tracking champion winrates & generating patch nudges), asymmetric lane duels (`riskTaking`/`aggression` vs `consistency`), `OVR Δ / POT Δ`, `YearsStartingWithTeam`, and `Last 5` form indicators. | Disconnected sim layers (laning gold not feeding teamfights/match winner), raw modal Swing UI, missing salary cap/contracts/storylines. |

---

## 3. Core Architecture & Tech Stack

- **Frontend / App Shell:** React 19 + TypeScript + Vite (pure client-side SPA, zero backend required, instant startup, deployable anywhere).
- **State & Persistence:** Clean immutable/serializable `LeagueState` persisted to `IndexedDB` / `localStorage` with JSON import/export; pure simulation functions designed so heavy multi-season sim can later run in a Web Worker with zero rewrite.
- **Styling:** Lightweight custom CSS built around ZenGM's clean, information-dense aesthetic (Bootstrap-like utility feel, light/dark theme toggle, crisp borders, green Play CTA, purple God Mode accents, inline rating underline bars).
- **Domain-Pure Schema (Zero Basketball Aliasing):**
  - **Roles:** `'TOP' | 'JGL' | 'MID' | 'ADC' | 'SUP'`
  - **15 Player Ratings (0–100):**
    - *Mental:* `adaptability`, `fortitude`, `consistency`, `teamPlayer`, `leadership`
    - *Tactical:* `awareness`, `laning`, `teamFighting`, `riskTaking`
    - *Mechanical:* `positioning`, `skillShots`, `lastHitting`, `summonerSpells`
    - *Physical:* `stamina`, `injuryResistance`
  - **Player Archetypes (`archetype`):** `'exciting_newbie' | 'high_iq_vet' | 'late_bloomer' | 'lane_bully' | 'teamfight_carry' | 'mechanical_prodigy' | 'shotcaller' | 'mercenary'`
  - **Per-Game & Season Stats:** `gp`, `wins`, `losses`, `minutes`, `kills`, `deaths`, `assists`, `kda`, `cs`, `csm`, `csAt15`, `csDiff15`, `gold`, `gpm`, `goldDiff15`, `damage`, `dpm`, `damageShare`, `killParticipation`, `visionScore`, `wardsPlaced`, `wardsCleared`, `firstBlood`, `soloKills`, `towers`, `inhibitors`, `dragons`, `heralds`, `barons`, `mvpScore`.
  - **Procedural Avatars:** Deterministic SVG face/portrait generator (skin tone, hair style/color, eyes, brows, glasses/headset, jersey in team primary/secondary colors) seeded per player ID.

---

## 4. Implementation Complexity Ranking & Subagent Model Tiering

To preserve usage limits while maintaining high engineering quality on core systems, all work is ranked by complexity and assigned to appropriately sized models:

| Complexity Tier | Model Assignment | Scope & Modules |
| :--- | :--- | :--- |
| **Tier 1 — High Complexity** | Primary Orchestrator / `pro` (`inherit`) | Core architecture & TypeScript domain types (`src/types/*`), tick-based MOBA Match Engine (`src/engine/gameSim.ts`), Interactive Progression/Mentorship/Breakthrough engine (`src/engine/progression.ts`), Data-driven Schedule & Playoff/Tournament Bracket engine (`src/engine/season.ts`, `src/engine/playoffs.ts`), Trade AI & Free Agency logic, integration & verification. |
| **Tier 2 — Medium Complexity** | `flash` | Reference repo research, Awards & Award Races calculator (`src/engine/awards.ts`), Storyline/Timeline event generator, Player Comparison & Analytics views, Live Play-by-Play & Box Score viewer, Roster/Standings/Playoffs/Trade/FA/God Mode UI pages. |
| **Tier 3 — Low Complexity** | `flash_lite` | Static LoL champion roster dataset (`src/data/champions.ts` — 60+ iconic LoL champion names, roles, early/mid/late curves, classes), realistic regional names/IGN pools & team presets (`src/data/teams.ts`, `src/data/names.ts`), procedural SVG avatar generator (`src/components/PlayerAvatar.tsx`), formatting/stat helper utilities (`src/utils/format.ts`), CSS theme tokens. |

---

## 5. Phased Development Plan & Progress Tracker

### Phase 1: Core LoL GM Skeleton *(Complete — Committed)*
Goal: A playable, genuinely fun, end-to-end League of Legends management sim skeleton with clean architecture and zero legacy debt.
- [x] **1.1 Project Scaffold & Tooling:** Vite + React + TypeScript project setup, clean ZenGM-style responsive CSS (PC + Mobile, light/dark themes, purple God Mode tokens), local save/load + JSON import/export.
- [x] **1.2 Clean Domain Models & Static Data *(Tier 1 + Tier 3)*:** Player, Team, Champion, Game, PlayoffSeries, SeasonStats, Award, TimelineEvent, LeagueSettings types; 65 recognizable LoL champions (names + roles + curves); 10-team league preset; 140+ IGN/name generator; deterministic procedural SVG avatars.
- [x] **1.3 Pure MOBA Match Engine *(Tier 1)*:** Role-weighted OVR/POT, unbounded God Mode math safety (`effectiveRating` >100), lightweight pick/ban draft using champion comfort & role pools, minute-by-minute match simulator generating realistic KDA, DPM, DMG%, CS/m, GD@15, CSD@15, KP%, Vision Score, Towers, Dragons, Rift Heralds, Barons, Nexus win, Gold Timeline, and chronological Play-by-Play log.
- [x] **1.4 Season Lifecycle & Playoffs *(Tier 1)*:** Double round-robin Regular Season (18 games/team), 6-team Best-of-5 Playoff bracket, Spectator watching after user elimination, Offseason awards (MVP, Finals MVP, Semifinals MVPs, ROY, MIP, 1st–3rd All-League, All-Star), interactive player progression (Scrim Focus, Veteran Mentors, Playing Time XP, POT-cap breakthroughs, performance-cushioned regression), retirements, Hall of Fame, Re-signing & Free Agency, rollover to next season.
- [x] **1.5 Core ZenGM-Style Responsive UI *(Tier 2)*:** Collapsible sidebar + mobile slide-over drawer, fixed top navbar with green **Play** dropdown (`Sim 1 Day`, `Sim 3/6 Days`, `Sim to Playoffs`, `Sim Playoffs`, `Next Phase`), top recent-games score ticker, **Dashboard**, **Roster & Dev** (starter/bench swap + Scrim Focus + Veteran Mentor pairs), **Standings & League Stats**, **Playoffs Bracket** (watch/sim any series post-elimination), **Schedule & Live Game / Box Score**, **Player Profile** (avatar, 15 rating bars, inline uncapped God Mode editor, OVR/POT chart, season stats, storyline timeline), **Side-by-Side Player Comparison**, **Free Agents**, **Trade Machine**, **Awards / Races / Hall of Fame / Progression Report**, and **Extensive God Mode** (cap/economy, bulk FA generator, filtered bulk release with no-penalty, uncapped player editor).
- [x] **1.6 Verification & Initial Commit:** TypeScript strict check (`tsc --noEmit`), Vitest engine integration tests (including 9999-OVR God Mode safety & full multi-season simulation), production Vite build, commit to `lolsim`.

### Phase 2: Interactive Growth, Mentorship, Scrims & Player Archetypes *(Complete — Committed)*
- [x] **2.1 Player Archetype Engine (`src/engine/archetypes.ts`):** Distinct generation templates, peak age windows, 5-year projected OVR/upside trajectories, and career archetype evolution (*Exciting Newbie, High-IQ Old Head, Late-Career Peak, Lane Bully, Teamfight Carry, Mechanical Prodigy, Shotcaller, Mercenary*).
- [x] **2.2 Interactive Development Hub (`src/views/DevelopmentView.tsx`):** Dedicated sidebar hub for **Team Scrim Focus**, **Veteran Mentorship Lab** (live `S/A/B/C` compatibility grades, predicted mental/OVR boosts, and Mentor Skill Badge transfer preview), **Focus Prospects** (up to 2 per team), live **Playing-Time XP & Performance Cushion** status, and 5-year SVG trajectory curves.
- [x] **2.3 Dynamic POT Breakthroughs & Performance-Cushioned Regression (`src/engine/progression.ts`):** Breakout probability scaled by archetype DNA, performance, scrims, focus reps, and mentorship allowing `ovr > pot` breakthroughs; strong individual & playoff runs cushion age regression; uncapped God Mode `>100` stats preserved safely.
- [x] **2.4 Multi-Season Offseason Progression Report:** Dedicated multi-season Progression Log (`progressionHistory`) showing biggest risers, POT breakthroughs, mentor successes, late bloomers, declines, per-attribute delta pills (`+6 Lan`, `+5 SkS`), unlocked skills, and evolved archetypes.

### Phase 3: BBGM Awards, Advanced Analytics, All-Time Lore, Dream Matchups & Rivalry Quests *(Complete — Committed)*
- [x] **3.1 Live Award Races & All-League Comparison:** In-season MVP, ROY, MIP, and All-League (1st/2nd/3rd Team by role) leaderboards updating every match day and funneling directly into official end-of-season awards.
- [x] **3.2 Complete Awards Suite:** Regular Season MVP, Semifinals MVP, Finals MVP, 1st–3rd All-League Teams, All-Star Teams (Blue vs Red), ROY, MIP.
- [x] **3.3 End-of-Season Summary, Team Legends & Watch List (`src/views/TeamHistoryView.tsx`):** BBGM-style Season Summary, multi-season League History, Hall of Fame, **Franchise Player History & Contribution/YWT Rankings**, and one-click `★` **Flagged / Watch List** tracking.
- [x] **3.4 All-Time Rankings & Dream Matchups (`src/engine/history.ts`, `src/views/LoreAndDreamView.tsx`):** **GOAT Rankings**, **Best Teams of All Time** (with frozen end-of-season roster snapshots), **Best Single-Season Performances**, and a **Historical Dream Matchup Simulator** (Bo1/Bo3/Bo5 exhibitions with full Box Scores & Play-by-Play).
- [x] **3.5 Deep BBGM-Style Advanced Analytics (`src/engine/analytics.ts`):** **LoL VORP**, **Win Shares (WS & WS/18)**, **Lane / Teamfight / Macro Ratings**, **DMG/Gold Efficiency**, **Kill Share**, **Solo Kills/G**, **First Blood %**, and **Playoff Clutch Rating** integrated across League Stats, Compare, and Player Profiles.
- [x] **3.6 Dynamic Rivalry & Storyline Quests (`src/engine/quests.ts`, `src/views/QuestsView.tsx`):** Auto-tracked team & player H2H records + playoff eliminations dynamically spawning *Nemesis Player*, *Bogey Team*, *Playoff Revenge*, *Youth Breakthrough*, and *Giant Slayer* quests rewarding **Org Cash**, **Team Hype**, spendable **Development Momentum Tokens**, and permanent Trophy Room badges.
- [x] **3.7 Playtest Rebalance & Persistence Migration:** Rebalanced BBGM OVR/POT scale (`50s` avg / `60s` great / `70s` star / `80s` superstar / `90–100` generational), multi-shape asymmetric stat spikes with scarce `85/90/100` extremes, heavy-tailed non-flat progression with diminishing-returns playing time, unique combinatorial IGN synthesis, and automatic non-destructive `v1 → v2` save migration preserving ongoing playtests.

### Phase 4: Cross-League Coverage, Visual Brackets, Rivalries, Lore Puzzles & Smart AI *(Complete — Committed)*
- [x] **4.1 Side-by-Side Player Comparison:** Compare 2–4 players across ratings, OVR/POT trajectories, and historical performance + advanced VORP/WS metrics directly from Free Agency, Trade Machine, and Player Profiles (with green/red best-in-row highlights).
- [x] **4.2 International Worlds Championship & Multi-League Save Manager (`src/engine/international.ts`, `src/views/WorldsView.tsx`, `src/engine/storage.ts`):** Annual 8-team **Worlds Championship** Bo5 knockout bracket pitting your league's Top 3 against 5 persistent International Powerhouses (`LCK`, `LPL`, `LEC`, `PCS`) with SVG-connected bracket diagram, inline box scores & play-by-play, Worlds Champion/Finals MVP awards, Worlds History, plus a full **Multi-League Save Slot Manager** (create, switch, clone, delete).
- [x] **4.3 Power Rankings & Monte Carlo Odds (`src/engine/powerRankings.ts`, `src/views/PowerRankingsView.tsx`):** Live Power Rankings with 200-trial Monte Carlo simulated Playoff % & Championship % odds, Rank Delta arrows (`▲+2`/`▼-1`), Last 5 form pills, and 1-line narrative blurbs.
- [x] **4.4 Visual Playoff Bracket Diagram, Game-State Snapshots & Spectator Polish (`src/views/PlayoffsView.tsx`, `src/App.tsx`):** True horizontal SVG-connected **Playoff Bracket Diagram** (`#1/#2` Bye lanes → QF → SF → Finals → Champion Trophy), live **"If Playoffs Started Today"** bracket snapshot during Regular Season, interactive round snapshot scrubber, saved multi-season **Historical Playoff Brackets** (`playoffHistory`), Live Replay Spoiler Masking in top ticker, and **Hash URL Routing** (`#/roster/0`, `#/player/42`, `#/game/18`) for native Browser Back/Forward navigation.
- [x] **4.4b Auto-Sort Roster, Role-Targeted AI & Playtest UX Polish:** Exact optimal 5-role **Auto-Sort Roster** (`autoSortTeamRoster`), **Drag-and-Drop Roster Reordering** (desktop drag handles + mobile quick-move/Start controls), **Role-Need Targeted AI Free Agency**, realistic pro DPM calibration (`420–720`), single First-Tower fix, GOAT benchwarmer & Mirror-Era Dream Matchup fixes, per-game `GD@15`/`CSD@15`, **1-to-1 Mentorship Lab** (paired players removed from selects + **"Suggest Best Pair"**), **Left-to-Right LoL Scoreboard** with Advanced Stats below, **Live Sim Mode** (live Win Probability bar + log-by-log scoreboard + focused Play-by-Play), **`S` / `Alt+W` / `Alt+P` Keyboard Shortcuts** with auto-navigation to your game/Playoffs/Worlds/Awards + **End Season to Awards**, **SVG Team Crest Icons** + live records & `YOUR W`/`YOUR L` top ticker, **Days-Left Top Badge**, **Animated Signing/Qualification/Championship Celebrations & Re-Sign Expiring Contracts Event**, and **Mobile Stacked Player Cards** on Roster & Free Agents (`44px` touch targets).
- [x] **4.5 Strategic AI Front Offices, Trade Counter-Offers & Anti-Waste Star Ambition (`src/engine/aiStrategy.ts`, `src/views/TradeView.tsx`):** Dynamic AI franchise windows (`Win Now`, `2–3yr Retool`, `5yr Rebuild`, `Balanced`), strategy-aware rational trade valuation, BBGM-style **"What Would Make This Work?"** 1-click counter-offer generator, and **Anti-Waste Star Ambition** (frustrated `63+` OVR stars on losing teams request trades and refuse to re-sign).
- [x] **4.6 League History Puzzles & Save-History Trivia (`src/engine/puzzles.ts`, `src/views/PuzzlesView.tsx`):** Dynamically generated history minigames drawn directly from your own save's players, records, and seasons—**3×3 Immaculate League Grid**, **Guess the Legend (Mystery Player)**, and **Save-History Trivia**—rewarding Historian Rank, Org Cash, Team Hype, and Development Momentum Tokens.
- [x] **4.7 Deep Rivalries & High-Stakes Engine (`src/engine/rivalries.ts`, `src/views/QuestsView.tsx`):** Team×Team Rivalry Heat (`0–100`) & escalating tiers (`Spark` → `Heated Rivalry` → `Bitter Feud` → `Historic Dynasty Clash`), Revenge Games (ex-players vs former org), **Master vs. Apprentice** mentor/mentee lane rivalries, *Reverse Sweep* badges & classic game rewatch links.

### Phase 5: Extensive God Mode, Customizability, Insights & BBGM Mobile UX *(Complete — Committed)*
- [x] **5.1 League Economy & Rules Configuration:** Hard/soft/no salary cap, min/max contracts, progression/regression multipliers, POT breakthrough rate, Spectator Mode, Force Trades, Disable Firing, No-Penalty Releases.
- [x] **5.2 Bulk Free Agent Generator:** Generate $N$ free agents in bulk with filters for role distribution, age range, uncapped OVR/POT range, region, and archetype.
- [x] **5.3 Filtered Bulk Release Tool:** Release players across any team (or league-wide) using multi-criteria filters (OVR, age, role, salary) with a **"No Cap/Cash Penalty"** toggle and instant 1-click **"Send to Free Agency (No Penalty)"** actions.
- [x] **5.4 Full Entity Editors, City-Owned Franchise Branding & Sandbox Tools:** Edit any player (including uncapped `>100` attributes & rating locks) or franchise (`godModeEditTeam` — City, Mascot, Full Name, Abbrev, Primary/Secondary Colors, 15 selectable SVG Crest Icons, Cash, Hype, and live `<TeamLogo />` preview). All 10 domestic teams (*Seattle Stormbreakers*, *Los Angeles Monarchs*, *Paris Koi*, *London Syndicate*, *Seoul Wardens*, *Incheon Kraken*, *Beijing Dragons*, *Shenzhen Spectres*, *São Paulo Forge*, *Mexico City Mirage*) and 5 Worlds powerhouses (*Gwangju Zenith*, *Busan Vipers*, *Shanghai Redstars*, *Berlin Knights*, *Taipei Lotus*) own a recognizable city, distinct 2-color palette, and bespoke matching SVG crest rendered across Ticker, Standings, Dashboard, Roster, Schedule, Box Scores, Playoffs, Worlds, Power Rankings, and Trade Machine (with automatic `v2 → v3` save migration upgrading untouched default teams). Includes Force Trade, Switch Team anytime, **Auto-Play $N$ Seasons** (`1 / 3 / 5 / 10`), Multi-League Save Slot Manager, and Full JSON Export/Import.
- [x] **5.5 Playtest Polish, Insights, Last-5 Trends & BBGM Mobile UX:**
  - **Archetype Hover Tooltips (`ArchetypeBadge`):** Rich hover/focus tooltip cards across Player Profile, Roster, Standings, Free Agents, Development Hub, and Quick-Scout Modal displaying Archetype tagline, Peak Age Window, Breakthrough Bonus, Mental/Mech Aging Resistance, and Signature Ratings.
  - **Last-5 Form & Trend Analytics (`trends.ts`):** Dedicated **Last 5 Games Form & Trend** card on Player Profile (`W-L`, `🔥 Hot` / `Steady` / `❄️ Cold` badge, Last-5 KDA, DPM, CS/m, GD@15, and chronological game chips), **Last 5** team form column on Standings (`W-L` + `W`/`L` micro-pills), and Roster **L5** column.
  - **Season Deltas, Rank Tags & Last-Season Finish Badges:** Season `+/-` OVR/POT chips (`OvrDelta`) on Roster & Player Profile, clickable top-25 league rank superscripts (KDA/DPM/CS/GD@15) linking straight to Standings > Player Stats, and `LastSeasonBadge` early-season context badges.
  - **Deep Season Summary, Match Highlights & Event Map:** Rich `SeasonSummaryPanel` recap, game narrative tags (`gameTags.ts`: Comeback, Stomp, Back & Forth, Bloodbath, Nail-Biter), player game badges (`playerGameBadges.ts`: Stomped Lane, Farm God, DPM God, Teamfight Demon, Deathless, Solo Assassin, Hard Carry, Vision King), `MatchTimeline` gold-diff event map, and Standings `K±/G` & `Gold±/G` margin columns + "Next vs you" indicator.
  - **BBGM Mobile App UX Foundations:** Lean fixed mobile topbar keeping 2-line Season/Phase/Days-Left visible, collapsible top **Score Ticker** persisted to `localStorage`, thumb-friendly **Mobile Bottom Tab Bar** (`Home`, `Roster`, `Playoffs/Worlds`, `Stats`, `More`), centered **Quick-Scout Player Modal** (`ⓘ` button on Standings & Free Agents), and `viewport-fit=cover` + `env(safe-area-inset-*)` support.
### Phase 6: Draft Flavor, Meta Evolution & Polish
- [ ] **6.1 Optional Interactive Pick/Ban Coach Mode:** Play out quick 10-ban / 10-pick drafts for marquee or playoff matches, or let AI auto-draft instantly.
- [ ] **6.2 Dynamic Seasonal Patch Meta:** Yearly champion strength shifts, champion pick/ban/win-rate leaderboards, and player champion-pool comfort growth.
- [ ] **6.3 Performance & Power-User UX:** Web Worker offload for fast multi-season simulation, `Ctrl+K` Command Palette (jump to any `@player`, `/team`, or view), keyboard shortcuts (`Alt+P` to play), CSV export on all tables.
- [x] **6.4 Android APK Mobile Export & BBGM-Style Mobile App UX (Capacitor + PWA):** *(Complete — Committed)*
  - **BBGM Mobile Patterns & Android 15/16 Edge-to-Edge Polish:** Native Android `WindowInsets` (`systemBars | displayCutout | ime` in `MainActivity.java`) reserving exact status-bar, camera-cutout, nav-bar, and keyboard space with `#1B222C` dark bar theming; non-overflowing `360px`-safe mobile topbar (`--topbar-total-h`); smoothly scrollable mobile slide-over drawer bounded above `--mobile-nav-total-h` (with body scroll-lock, `overscroll-behavior: contain`, and 1-tap `Tools` header shortcut so God Mode/Tools are always reachable); swipable single-row tabs; unclipped fixed mobile archetype cards; collapsible top **Score Ticker**; thumb-friendly **Mobile Bottom Tab Bar** (`Home`, `Roster`, `Playoffs/Worlds`, `Stats`, `More`); centered **Quick-Peek Player Scout Modal** (`ⓘ`); and native Android hardware Back / swipe-back history navigation (`@capacitor/app`).
  - **Android Packaging (`com.agricola4017.lolsim`):** Wrapped the Vite/React SPA (`base: './'`) with **Capacitor 8** (`@capacitor/core`, `@capacitor/android`, `@capacitor/app`, `capacitor.config.ts`, `android/`), procedural mipmap launcher icons (`scripts/generate-icons.mjs`), offline **PWA** manifest + service worker (`public/manifest.webmanifest`, `public/sw.js`), one-command local APK builder (`npm run apk:debug` → `releases/LoLSim-android.apk`), and automated GitHub Actions APK artifact pipeline (`.github/workflows/build-android-apk.yml`).

---

## 6. Architectural Guardrails (Lessons from Legacy ZenGM)

1. **Never alias domain fields:** Every stat and rating uses its true MOBA name in TypeScript interfaces.
2. **Pure, stateless simulation functions:** `simulateGame(home, away, champions, config, rng)` takes inputs and returns a complete `GameResult`—zero module-level mutable globals.
3. **Data-driven tournaments:** Schedules, groups, and playoff brackets are driven by declarative stage definitions, never hardcoded league-type switch trees.
4. **Hard termination guarantees:** Every simulated match progresses deterministically toward Nexus destruction (typical 24–42 min, hard safety ceiling at 55 min with escalating death timers & Baron/Elder pressure—no 110-minute 0/0/0 stalls).
5. **History is first-class:** Every season snapshots player ratings, stats, team rosters, box scores, awards, and storyline events so career retrospectives are always rich and accurate.
6. **Unbounded God Mode Math Safety:** Any rating $> 100$ passes through a monotonic logarithmic saturation helper (`effectiveRating`) inside match probabilities and economic scaling, while preserving linear OVR display and clamped `[0, 100%]` visual progress bars—preventing `NaN`, `Infinity`, or broken simulation loops at any rating magnitude.
7. **Responsive First (PC + Mobile + Android APK Path):** Every view must render cleanly from `360px` mobile screens to ultrawide desktop displays without horizontal page breakage, with zero server dependencies so it packages cleanly into an Android `.apk` via Capacitor.
8. **Backward-Compatible Save Persistence:** Every phase update automatically migrates existing `localStorage` playtest leagues non-destructively so user saves persist across updates (plus an optional one-click OVR scale rebalancer for older saves).
9. **True BBGM Rating Scale & Non-Flat Stat Shapes:** `50s` = average pro, `60s` = great career player, `70s` = star, `80s` = superstar, `90–100` = generational unicorn. Players spawn with distinct asymmetric stat spikes (e.g., a `50 OVR` with `72` Laning / `30` Team Fighting) while single-stat extremes (`85` rare, `90` generational, `100` league-breaking) stay genuinely scarce; progression uses a heavy-tailed jump distribution with modest diminishing-returns playing-time impact.
