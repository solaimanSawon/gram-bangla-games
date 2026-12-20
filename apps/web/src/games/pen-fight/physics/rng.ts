/**
 * Pure deterministic Mulberry32 PRNG.
 * Produces identical sequences across all JavaScript engines for the same seed.
 */
export function normalizeSeed(seed: number): number {
  const normalized = (Math.floor(seed) >>> 0) || 0x9e3779b9;
  return normalized >>> 0;
}

export function nextSeededRandom(rngState: number): { value: number; nextState: number } {
  const nextState = (rngState + 0x6d2b79f5) >>> 0;
  let t = nextState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, nextState };
}
