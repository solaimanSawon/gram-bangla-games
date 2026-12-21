import type { BoardJump, SnakesLaddersColor } from './types.js';

export const SNAKES_LADDERS_CONFIG = {
  BOARD_CELLS: 100,
  GRID_SIZE: 10,
  LOGICAL_SIZE: 1000,
  CELL_SIZE: 100,
  MAX_CONSECUTIVE_SIXES: 3,

  LADDERS: [
    { from: 4, to: 25 },
    { from: 13, to: 46 },
    { from: 33, to: 49 },
    { from: 42, to: 63 },
    { from: 50, to: 69 },
    { from: 62, to: 81 },
    { from: 74, to: 92 },
    { from: 85, to: 95 },
  ] as readonly BoardJump[],

  SNAKES: [
    { from: 27, to: 5 },
    { from: 40, to: 3 },
    { from: 43, to: 18 },
    { from: 54, to: 31 },
    { from: 66, to: 45 },
    { from: 76, to: 58 },
    { from: 89, to: 53 },
    { from: 99, to: 41 },
  ] as readonly BoardJump[],

  COLOR_ORDER: ['red', 'green', 'yellow', 'blue'] as readonly SnakesLaddersColor[],

  COLOR_LABELS_BN: {
    red: 'লাল',
    green: 'সবুজ',
    yellow: 'হলুদ',
    blue: 'নীল',
  } satisfies Record<SnakesLaddersColor, string>,

  COLOR_HEX: {
    red: { fill: '#dc2626', stroke: '#7f1d1d', light: '#fee2e2' },
    green: { fill: '#16a34a', stroke: '#14532d', light: '#dcfce7' },
    yellow: { fill: '#eab308', stroke: '#713f12', light: '#fef9c3' },
    blue: { fill: '#2563eb', stroke: '#1e3a8a', light: '#dbeafe' },
  } satisfies Record<SnakesLaddersColor, { fill: string; stroke: string; light: string }>,
} as const;
