import type { CarromDifficulty } from './types.js';

export interface CarromAiPreset {
  labelBn: string;
  angleErrorRad: number;
  powerError: number;
  queenAwareness: number;
  topChoicePool: number;
}

const BOARD_SIZE = 720;
const FRAME_WIDTH = 44;
const PLAY_MIN = FRAME_WIDTH;
const PLAY_MAX = BOARD_SIZE - FRAME_WIDTH;
const PLAY_SIZE = PLAY_MAX - PLAY_MIN;
const CENTER = BOARD_SIZE / 2;
const POCKET_INSET = 24;

export const CARROM_CONFIG = {
  BOARD_SIZE,
  FRAME_WIDTH,
  PLAY_MIN,
  PLAY_MAX,
  PLAY_SIZE,
  CENTER,

  POCKETS: [
    { x: PLAY_MIN + POCKET_INSET, y: PLAY_MIN + POCKET_INSET },
    { x: PLAY_MAX - POCKET_INSET, y: PLAY_MIN + POCKET_INSET },
    { x: PLAY_MIN + POCKET_INSET, y: PLAY_MAX - POCKET_INSET },
    { x: PLAY_MAX - POCKET_INSET, y: PLAY_MAX - POCKET_INSET },
  ] as readonly { x: number; y: number }[],

  POCKET_VISUAL_RADIUS: 25,
  POCKET_CAPTURE_RADIUS: 24.5,

  CENTER_OUTER_RADIUS: 84,
  CENTER_INNER_RADIUS: 20,

  // Striker baselines (Player 0 = bottom / white, Player 1 = top / black)
  BASELINE_OFFSET_FROM_WALL: 92,
  BASELINE_Y: [PLAY_MAX - 92, PLAY_MIN + 92] as readonly [number, number],
  BASELINE_X_MIN: 162,
  BASELINE_X_MAX: 558,
  BASELINE_HALF_BAND: 14,
  BASELINE_END_CIRCLE_RADIUS: 14,

  // Piece dimensions & masses
  COIN_RADIUS: 15.5,
  COIN_MASS: 1.0,
  STRIKER_RADIUS: 21,
  STRIKER_MASS: 2.6,
  RACK_GAP: 0.9,

  // Deterministic fixed-timestep physics
  FIXED_DT: 1 / 120,
  SUBSTEPS: 4,
  MAX_FRAME_DT: 0.05,

  // Powdered wooden Carrom surface friction & bounce tuning
  LINEAR_DAMP: 1.38,
  DRY_FRICTION_DECEL: 44,
  RESTITUTION_COIN: 0.89,
  RESTITUTION_STRIKER: 0.91,
  RESTITUTION_CUSHION: 0.8,
  POSITION_CORRECTION_SLOP: 0.05,

  // Shot controls
  MIN_DRAG_DIST: 16,
  MAX_DRAG_DIST: 155,
  MIN_SHOT_POWER: 0.08,
  MAX_SHOT_POWER: 1.0,
  MAX_SHOT_SPEED: 1480,
  POWER_CURVE_EXP: 1.25,

  // Settle detection
  REST_SPEED_EPS: 8.5,
  SETTLE_DELAY_SEC: 0.2,
  EVENT_COOLDOWN_COIN: 0.03,
  EVENT_COOLDOWN_CUSHION: 0.04,

  // Rules & scoring
  POINTS_OWN_COIN: 10,
  POINTS_OPPONENT_COIN: 10,
  POINTS_QUEEN: 50,
  FOUL_PENALTY: 10,
  TOTAL_BOARDS: 3,
  BOARDS_TO_WIN: 2,
  COINS_PER_COLOR: 9,

  // AI timing & difficulty tuning
  AI_THINK_DELAY_SEC: 0.72,
  AI_PRESETS: {
    easy: {
      labelBn: 'সহজ',
      angleErrorRad: 0.145,
      powerError: 0.24,
      queenAwareness: 0.15,
      topChoicePool: 4,
    },
    medium: {
      labelBn: 'মাঝারি',
      angleErrorRad: 0.055,
      powerError: 0.11,
      queenAwareness: 0.65,
      topChoicePool: 2,
    },
    hard: {
      labelBn: 'কঠিন',
      angleErrorRad: 0.014,
      powerError: 0.04,
      queenAwareness: 1.0,
      topChoicePool: 1,
    },
  } satisfies Record<CarromDifficulty, CarromAiPreset>,
} as const;

export const CARROM_QUEEN_STATUS_LABELS_BN = {
  on_board: 'আছে',
  pending_cover: 'ঢাকা বাকি!',
  covered: 'ঢাকা হয়েছে',
  returned: 'ফিরেছে',
} as const;
