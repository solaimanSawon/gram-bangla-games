import type { GridCoord, LudoColor } from './types';

export const CLOCKWISE_COLORS: readonly LudoColor[] = ['red', 'green', 'yellow', 'blue'] as const;

export const LUDO_COLOR_META: Record<
  LudoColor,
  {
    nameBn: string;
    fill: string;
    dark: string;
    light: string;
    softBg: string;
  }
> = {
  red: {
    nameBn: 'লাল',
    fill: '#dc2626',
    dark: '#991b1b',
    light: '#f87171',
    softBg: '#fee2e2',
  },
  green: {
    nameBn: 'সবুজ',
    fill: '#16a34a',
    dark: '#166534',
    light: '#4ade80',
    softBg: '#dcfce7',
  },
  yellow: {
    nameBn: 'হলুদ',
    fill: '#eab308',
    dark: '#a16207',
    light: '#fde047',
    softBg: '#fef9c3',
  },
  blue: {
    nameBn: 'নীল',
    fill: '#2563eb',
    dark: '#1e40af',
    light: '#60a5fa',
    softBg: '#dbeafe',
  },
};

export const MAIN_TRACK_LENGTH = 52;
export const LAST_MAIN_TRACK_PROGRESS = 50; // 51 squares traversed (0..50) before home column
export const HOME_PROGRESS = 56; // 51..55 colored home column + 56 final home triangle

export const START_TRACK_INDEX: Record<LudoColor, number> = {
  red: 0,
  green: 13,
  yellow: 26,
  blue: 39,
};

export const STAR_TRACK_INDICES: readonly number[] = [8, 21, 34, 47] as const;

export const SAFE_TRACK_INDICES: ReadonlySet<number> = new Set<number>([
  START_TRACK_INDEX.red,
  START_TRACK_INDEX.green,
  START_TRACK_INDEX.yellow,
  START_TRACK_INDEX.blue,
  ...STAR_TRACK_INDICES,
]);

/**
 * Exact 52-square clockwise main track on a 15x15 standard cross-shaped Ludo board.
 * Index 0 is Red's start square (1, 6).
 */
export const MAIN_TRACK_COORDS: readonly GridCoord[] = [
  // 0..4: Left arm top row -> right (Red start = 0)
  { col: 1, row: 6 },
  { col: 2, row: 6 },
  { col: 3, row: 6 },
  { col: 4, row: 6 },
  { col: 5, row: 6 },
  // 5..10: Top arm left col -> up (Star = 8)
  { col: 6, row: 5 },
  { col: 6, row: 4 },
  { col: 6, row: 3 },
  { col: 6, row: 2 },
  { col: 6, row: 1 },
  { col: 6, row: 0 },
  // 11..12: Top arm crest -> right (Green entry = 11)
  { col: 7, row: 0 },
  { col: 8, row: 0 },
  // 13..17: Top arm right col -> down (Green start = 13)
  { col: 8, row: 1 },
  { col: 8, row: 2 },
  { col: 8, row: 3 },
  { col: 8, row: 4 },
  { col: 8, row: 5 },
  // 18..23: Right arm top row -> right (Star = 21)
  { col: 9, row: 6 },
  { col: 10, row: 6 },
  { col: 11, row: 6 },
  { col: 12, row: 6 },
  { col: 13, row: 6 },
  { col: 14, row: 6 },
  // 24..25: Right arm edge -> down (Yellow entry = 24)
  { col: 14, row: 7 },
  { col: 14, row: 8 },
  // 26..30: Right arm bottom row -> left (Yellow start = 26)
  { col: 13, row: 8 },
  { col: 12, row: 8 },
  { col: 11, row: 8 },
  { col: 10, row: 8 },
  { col: 9, row: 8 },
  // 31..36: Bottom arm right col -> down (Star = 34)
  { col: 8, row: 9 },
  { col: 8, row: 10 },
  { col: 8, row: 11 },
  { col: 8, row: 12 },
  { col: 8, row: 13 },
  { col: 8, row: 14 },
  // 37..38: Bottom arm edge -> left (Blue entry = 37)
  { col: 7, row: 14 },
  { col: 6, row: 14 },
  // 39..43: Bottom arm left col -> up (Blue start = 39)
  { col: 6, row: 13 },
  { col: 6, row: 12 },
  { col: 6, row: 11 },
  { col: 6, row: 10 },
  { col: 6, row: 9 },
  // 44..49: Left arm bottom row -> left (Star = 47)
  { col: 5, row: 8 },
  { col: 4, row: 8 },
  { col: 3, row: 8 },
  { col: 2, row: 8 },
  { col: 1, row: 8 },
  { col: 0, row: 8 },
  // 50..51: Left arm edge -> up (Red entry = 50)
  { col: 0, row: 7 },
  { col: 0, row: 6 },
] as const;

/**
 * 5 colored home-column squares (progress 51..55) per color leading to the center triangle (56).
 */
export const HOME_COLUMN_COORDS: Record<LudoColor, readonly GridCoord[]> = {
  red: [
    { col: 1, row: 7 },
    { col: 2, row: 7 },
    { col: 3, row: 7 },
    { col: 4, row: 7 },
    { col: 5, row: 7 },
  ],
  green: [
    { col: 7, row: 1 },
    { col: 7, row: 2 },
    { col: 7, row: 3 },
    { col: 7, row: 4 },
    { col: 7, row: 5 },
  ],
  yellow: [
    { col: 13, row: 7 },
    { col: 12, row: 7 },
    { col: 11, row: 7 },
    { col: 10, row: 7 },
    { col: 9, row: 7 },
  ],
  blue: [
    { col: 7, row: 13 },
    { col: 7, row: 12 },
    { col: 7, row: 11 },
    { col: 7, row: 10 },
    { col: 7, row: 9 },
  ],
};

/**
 * Base yard pad positions (in 15x15 grid coordinates, fractional cell centers) for each color's 4 tokens.
 */
export const BASE_TOKEN_COORDS: Record<LudoColor, readonly GridCoord[]> = {
  red: [
    { col: 1.7, row: 1.7 },
    { col: 3.3, row: 1.7 },
    { col: 1.7, row: 3.3 },
    { col: 3.3, row: 3.3 },
  ],
  green: [
    { col: 10.7, row: 1.7 },
    { col: 12.3, row: 1.7 },
    { col: 10.7, row: 3.3 },
    { col: 12.3, row: 3.3 },
  ],
  yellow: [
    { col: 10.7, row: 10.7 },
    { col: 12.3, row: 10.7 },
    { col: 10.7, row: 12.3 },
    { col: 12.3, row: 12.3 },
  ],
  blue: [
    { col: 1.7, row: 10.7 },
    { col: 3.3, row: 10.7 },
    { col: 1.7, row: 12.3 },
    { col: 3.3, row: 12.3 },
  ],
};

/**
 * Final home triangle resting coordinates (progress === 56) inside the 3x3 center (cols 6..8, rows 6..8).
 */
export const HOME_TRIANGLE_COORDS: Record<LudoColor, GridCoord> = {
  red: { col: 6.45, row: 7 },
  green: { col: 7, row: 6.45 },
  yellow: { col: 7.55, row: 7 },
  blue: { col: 7, row: 7.55 },
};

export function getGlobalTrackIndex(color: LudoColor, progress: number): number | null {
  if (progress < 0 || progress > LAST_MAIN_TRACK_PROGRESS) return null;
  return (START_TRACK_INDEX[color] + progress) % MAIN_TRACK_LENGTH;
}

export function isSafeTrackIndex(trackIndex: number): boolean {
  return SAFE_TRACK_INDICES.has(trackIndex);
}

export function getTokenGridCoord(
  color: LudoColor,
  tokenId: number,
  progress: number,
): GridCoord {
  if (progress < 0) {
    return BASE_TOKEN_COORDS[color][tokenId] ?? BASE_TOKEN_COORDS[color][0];
  }
  if (progress <= LAST_MAIN_TRACK_PROGRESS) {
    const idx = (START_TRACK_INDEX[color] + progress) % MAIN_TRACK_LENGTH;
    return MAIN_TRACK_COORDS[idx];
  }
  if (progress < HOME_PROGRESS) {
    const colIdx = progress - (LAST_MAIN_TRACK_PROGRESS + 1);
    return HOME_COLUMN_COORDS[color][colIdx];
  }
  return HOME_TRIANGLE_COORDS[color];
}

export function getStepProgressPath(fromProgress: number, toProgress: number): number[] {
  if (fromProgress < 0) {
    return [toProgress];
  }
  const steps: number[] = [];
  for (let p = fromProgress + 1; p <= toProgress; p++) {
    steps.push(p);
  }
  return steps;
}
