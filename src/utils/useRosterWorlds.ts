import { useEffect, useRef } from 'react';
import { slim } from '../engine/otherWorld';
import { dropSeasonStart, takeSeasonStart } from '../engine/rosterLock';
import { addRosterSeason, dropRosterLocks, pendingRosters } from '../engine/rosterWorlds';
import { loadRosterStart, saveRosterStart } from '../engine/storage';
import { LeagueState, RosterSeason, WhatIfRoster } from '../types';

function playInWorker(state: LeagueState, locked: NonNullable<WhatIfRoster['locked']>, stop: AbortSignal) {
  return new Promise<RosterSeason>((resolve, reject) => {
    const worker = new Worker(new URL('../engine/rosterWorlds.worker.ts', import.meta.url), { type: 'module' });
    const end = (finish: () => void) => {
      worker.terminate();
      finish();
    };
    worker.onmessage = (e) => end(() => resolve(e.data));
    worker.onerror = (e) => end(() => reject(new Error(e.message)));
    stop.addEventListener('abort', () => end(() => reject(new DOMException('Left the league', 'AbortError'))));
    worker.postMessage({ state, locked });
  });
}

/** Plays the picked rosters' season in the background, one after another. */
export function useRosterWorlds(
  state: LeagueState,
  slotId: string,
  change: (make: (prev: LeagueState) => LeagueState) => void
): void {
  const pending = pendingRosters(state);
  const latest = useRef(pending);
  latest.current = pending;
  const key = pending[0]?.locked!.key;

  useEffect(() => {
    if (key === undefined) return;
    const stop = new AbortController();
    void (async () => {
      try {
        let start = takeSeasonStart(key);
        if (start) {
          start = slim(start);
          await saveRosterStart(slotId, { key, state: start });
          dropSeasonStart(key);
        } else {
          const save = await loadRosterStart(slotId);
          start = save?.key === key ? save.state : undefined;
        }
        if (stop.signal.aborted) return;
        if (!start) {
          change((prev) => dropRosterLocks(prev, key));
          return;
        }
        for (const roster of latest.current.filter((r) => r.locked!.key === key)) {
          const season = await playInWorker(start, roster.locked!, stop.signal);
          if (stop.signal.aborted) return;
          change((prev) => addRosterSeason(prev, roster.id, key, season));
        }
      } catch (err) {
        // It is tried again when the app is next opened
        if (!stop.signal.aborted) console.error('The picked rosters could not be played:', err);
      }
    })();
    return () => stop.abort();
  }, [key, slotId, change]);
}
