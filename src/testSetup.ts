import { afterEach } from 'vitest';

// Tests that play whole seasons never yield. Without a pause between them Vitest can't hear back
// from its own worker, gives up after 60 seconds, and fails a run where every test passed.
afterEach(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
