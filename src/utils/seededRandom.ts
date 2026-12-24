/**
 * Run a function with Math.random replaced by a seeded generator, so a simulation can be repeated
 * exactly. Used by tests and balance checks; the game itself stays random.
 */
export function withSeed<T>(seed: number, run: () => T): T {
  const original = Math.random;
  let a = seed | 0;
  Math.random = () => {
    // mulberry32
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  try {
    return run();
  } finally {
    Math.random = original;
  }
}
