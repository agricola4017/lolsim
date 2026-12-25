# LoLSim — League of Legends Management Simulator

A fast, client-side League of Legends esports management simulator inspired by **Basketball GM**, **LoL GM**, and **MOBA GM**—built cleanly in React, TypeScript, and Vite with responsive PC + Mobile UI.

See [PROJECT_GOALS.md](./PROJECT_GOALS.md) for the central vision, reference architecture analysis, complexity-tiered roadmap, and phase progress tracker.

## Phase 1 Highlights
- **MOBA-Native Engine:** 15 attributes, 5 roles (`TOP`, `JGL`, `MID`, `ADC`, `SUP`), 65 recognizable LoL champions, pick/ban draft, and minute-by-minute match simulation tracking KDA, DPM, DMG%, CS/m, GD@15, CSD@15, KP%, Vision Score, Objectives, Gold Timeline, and live Play-by-Play.
- **Interactive Growth & Storylines:** Player archetypes (*Exciting Newbie, High-IQ Old Head, Late-Career Peak, Lane Bully, Teamfight Carry, Mechanical Prodigy, Shotcaller, Mercenary*), deterministic SVG portraits, Team Scrim Focus, Veteran Mentorship pairs, Playing-Time XP, POT-cap breakthroughs, performance-cushioned aging, and chronological player timelines.
- **Awards, Spectator Mode & Comparison:** Live Award Races, Regular Season / Semifinals / Finals MVP, 1st–3rd All-League & All-Star teams, Hall of Fame, watchable Playoff brackets even after elimination, and side-by-side Player Comparison.
- **Extensive God Mode (Uncapped Stats Safe):** Configure salary caps, bulk-generate free agents, filtered bulk player release (with no-penalty option), force trades, switch teams, and edit ratings arbitrarily high (`>100` up to `999,999`) with smooth logarithmic math saturation so matches never break.
- **PC & Mobile Ready:** Collapsible sidebar / mobile drawer, light & dark themes, horizontally scrollable dense tables with sticky identifier columns, and touch-friendly controls.

## Running Locally

```bash
npm install
npm run dev
```

Run tests & production build:
```bash
npm run typecheck
npm test
npm run build
```

## Android APK Packaging & Mobile Play

LoLSim ships with a native **Capacitor 8 Android** wrapper (`com.agricola4017.lolsim`), custom adaptive launcher icons, Android hardware-back gesture routing, and an offline **PWA** manifest + service worker.

### 1. Build an Installable `.apk` Locally
```bash
npm run apk:debug
```
This builds the production Vite bundle, syncs assets & icons into `android/`, compiles the APK via Gradle, and outputs:
- `releases/LoLSim-android.apk` *(ready to transfer to your Android phone via USB, Google Drive, Quick Share, or `adb install -r releases/LoLSim-android.apk`)*

### 2. Automated Cloud APK Builds (GitHub Actions)
Every push to `main` (or manual **Run workflow** dispatch) triggers `.github/workflows/build-android-apk.yml`, uploading `LoLSim-Android-Debug-APK` as a downloadable artifact in GitHub Actions. A build of `main` also publishes `LoLSim-android.apk` under the repository's Releases.

### Signing
Android only installs an update signed with the same key as the installed app, and uninstalling deletes the save. Cloud builds use the same `debug.keystore` as local builds, stored as the `ANDROID_KEYSTORE_B64` repository secret:

```powershell
wsl bash -c "base64 -w0 /mnt/c/Users/$env:USERNAME/.android/debug.keystore | gh secret set ANDROID_KEYSTORE_B64 -R agricola4017/lolsim"
```

Keep a backup of `~/.android/debug.keystore`, and never commit it.

### 3. Transferring Your PC League Save to Your Phone
Open **God Mode & Config → Export JSON** on PC, send the `.json` file to your phone, and tap **Import League** inside the Android app!
