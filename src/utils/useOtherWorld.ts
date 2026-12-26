import { useEffect, useRef } from 'react';
import { addOtherYears, endOtherWorld, nextOtherSeason, openOtherWorld } from '../engine/otherWorld';
import { dropBefore, takeBefore } from '../engine/otherWorldSplit';
import { loadOtherWorld, OtherSave, saveOtherWorld } from '../engine/storage';
import { LeagueState, OtherWorld, OtherYear } from '../types';

function playInWorker(state: LeagueState, world: OtherWorld, season: number, stop: AbortSignal) {
  return new Promise<{ state: LeagueState; year: OtherYear }>((resolve, reject) => {
    const worker = new Worker(new URL('../engine/otherWorld.worker.ts', import.meta.url), { type: 'module' });
    const end = (finish: () => void) => {
      worker.terminate();
      finish();
    };
    worker.onmessage = (e) => end(() => resolve(e.data));
    worker.onerror = (e) => end(() => reject(new Error(e.message)));
    stop.addEventListener('abort', () => end(() => reject(new DOMException('Left the league', 'AbortError'))));
    worker.postMessage({ state, world, season });
  });
}

/** Keeps the other world one season behind or level with the user's own, in the background. */
export function useOtherWorld(
  state: LeagueState,
  slotId: string,
  change: (make: (prev: LeagueState) => LeagueState) => void
): void {
  const todo = nextOtherSeason(state);
  const latest = useRef(todo?.world);
  latest.current = todo?.world;
  const id = todo?.world.id;
  const season = todo?.season;

  useEffect(() => {
    const world = latest.current;
    if (!world || season === undefined) return;
    const stop = new AbortController();
    void (async () => {
      try {
        const start = takeBefore(world.id);
        let save: OtherSave | undefined;
        if (start) {
          save = { id: world.id, state: openOtherWorld(start, world), years: [] };
          await saveOtherWorld(slotId, save);
          dropBefore(world.id);
        } else {
          save = await loadOtherWorld(slotId);
        }
        if (stop.signal.aborted) return;
        if (save?.id !== world.id) {
          change((prev) => endOtherWorld(prev, world.id));
          return;
        }
        // The app may have closed after the copy was saved and before the league was
        for (let next = world.first + save.years.length; next <= season; next++) {
          const res = await playInWorker(save.state, world, next, stop.signal);
          if (stop.signal.aborted) return;
          save = { id: world.id, state: res.state, years: [...save.years, res.year] };
          await saveOtherWorld(slotId, save);
          if (stop.signal.aborted) return;
        }
        const { years } = save;
        if (!stop.signal.aborted) change((prev) => addOtherYears(prev, world.id, years));
      } catch (err) {
        // It is tried again when the season moves on or the app is next opened
        if (!stop.signal.aborted) console.error('The other world could not be played:', err);
      }
    })();
    return () => stop.abort();
  }, [id, season, slotId, change]);
}
