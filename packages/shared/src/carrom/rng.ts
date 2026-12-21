/**
 * Deterministic 32-bit PRNG (Mulberry32) used solely for AI aim variance/tie-breaking.
 * Board setup has zero jitter and uses no randomness at all.
 */
export function normalizeCarromSeed(seed: number): number {
  const s = (seed >>> 0) || 0x9e3779b9;
  return s;
}

export function nextCarromRandom(rngState: number): { value: number; nextState: number } {
  const nextState = (rngState + 0x6d2b79f5) >>> 0;
  let t = Math.imul(nextState ^ (nextState >>> 15), 1 | nextState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, nextState };
}
