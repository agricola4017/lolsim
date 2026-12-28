/**
 * Picking and filling narrative lines. Every choice comes from a hash of what it is about, never from
 * Math.random, so words can't change a result and the same match always reads the same way.
 */

export function hashSeed(...parts: (string | number)[]): number {
  let h = 2166136261;
  for (const c of parts.join('|')) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

export const roll = (...parts: (string | number)[]) => hashSeed(...parts) / 2 ** 32;

export function pick<T>(list: readonly T[], ...parts: (string | number)[]): T {
  return list[hashSeed(...parts) % list.length];
}

export type Vars = Record<string, string | number>;

export const fill = (template: string, vars: Vars) =>
  template.replace(/\{(\w+)\}/g, (all, key: string) => (key in vars ? String(vars[key]) : all));

/** Picks lines for one match or page without saying the same one twice. */
export function createVoice(...seed: (string | number)[]) {
  const used = new Set<string>();
  let count = 0;
  return (pool: readonly string[], vars: Vars = {}): string => {
    const start = hashSeed(...seed, count++, pool.length) % pool.length;
    let template = pool[start];
    for (let i = 0; i < pool.length; i++) {
      template = pool[(start + i) % pool.length];
      if (!used.has(template)) break;
    }
    used.add(template);
    return fill(template, vars);
  };
}
