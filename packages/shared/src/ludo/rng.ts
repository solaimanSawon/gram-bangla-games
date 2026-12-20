/**
 * Pure deterministic Mulberry32 PRNG for Ludo dice rolls and AI tie-breaking.
 */
export function normalizeSeed(seed: number): number {
  return (Math.floor(seed) >>> 0) || 0x9e3779b9;
}

export function nextSeededRandom(rngState: number): { value: number; nextState: number } {
  const nextState = (rngState + 0x6d2b79f5) >>> 0;
  let t = nextState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, nextState };
}

export function rollSeededDie(rngState: number): { value: number; nextState: number } {
  const { value, nextState } = nextSeededRandom(rngState);
  return {
    value: Math.floor(value * 6) + 1,
    nextState,
  };
}
