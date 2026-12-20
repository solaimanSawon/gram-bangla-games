import type { AiDifficulty, ArenaKey, BalanceTune, PenStyleKey } from './types';

export interface ArenaPreset {
  labelBn: string;
  flickMult: number;
  fricMult: number;
  kbMult: number;
  bounceMult: number;
  savesOverride: number | null;
  rails: boolean;
}

export interface PenStylePreset {
  labelBn: string;
  mass: number;
  dragScale: number;
  linearDamp: number;
  angularDamp: number;
}

export interface AiDifficultyPreset {
  labelBn: string;
  angleErr: number;
  powerErr: number;
}

/**
 * Single source of truth for all Pen Fight (কলম টোক্কা) physics & balance tuning values.
 */
export const PEN_FIGHT_CONFIG = {
  LOGICAL_W: 1040,
  LOGICAL_H: 600,

  // Laminated school desk play surface
  DESK: {
    x: 60,
    y: 40,
    w: 920,
    h: 520,
    radius: 16,
    lipZone: 28,
  },

  // Pen physical dimensions
  PEN_LENGTH: 140,
  PEN_WIDTH: 16,
  PEN_CIRCLES: 7,
  HIT_PEN_TOLERANCE: 32,

  // Deterministic fixed-timestep simulation (1/120s with 4 substeps => 480Hz collision resolution)
  FIXED_DT: 1 / 120,
  SUBSTEPS: 4,
  MAX_FRAME_DT: 0.05,

  // Default balance tuning (kept out of normal user UI; dev-only drawer may adjust)
  DEFAULT_TUNE: {
    flickScale: 1.0,
    frictionScale: 1.0,
    knockbackCap: 430,
    edgeSaves: 1,
    restitution: 0.52,
  } satisfies BalanceTune,

  // Arena presets
  ARENAS: {
    open: {
      labelBn: 'খোলা ডেস্ক',
      flickMult: 1.0,
      fricMult: 1.0,
      kbMult: 1.0,
      bounceMult: 1.0,
      savesOverride: null,
      rails: false,
    },
    rails: {
      labelBn: 'রেল গার্ড',
      flickMult: 1.02,
      fricMult: 0.96,
      kbMult: 1.06,
      bounceMult: 1.04,
      savesOverride: null,
      rails: true,
    },
    quick: {
      labelBn: 'দ্রুত ক্লাসিক',
      flickMult: 1.38,
      fricMult: 0.72,
      kbMult: 1.65,
      bounceMult: 1.32,
      savesOverride: 0,
      rails: false,
    },
  } satisfies Record<ArenaKey, ArenaPreset>,

  // Pen weight & feel presets
  STYLES: {
    balanced: {
      labelBn: 'মাঝারি',
      mass: 1.0,
      dragScale: 1.0,
      linearDamp: 2.35,
      angularDamp: 3.15,
    },
    heavy: {
      labelBn: 'ভারী',
      mass: 1.42,
      dragScale: 0.93,
      linearDamp: 2.0,
      angularDamp: 2.65,
    },
    light: {
      labelBn: 'হালকা',
      mass: 0.76,
      dragScale: 1.09,
      linearDamp: 2.75,
      angularDamp: 3.55,
    },
  } satisfies Record<PenStyleKey, PenStylePreset>,

  // AI difficulty presets
  AI_PRESETS: {
    easy: { labelBn: 'সহজ', angleErr: 0.26, powerErr: 0.24 },
    medium: { labelBn: 'মাঝারি', angleErr: 0.11, powerErr: 0.14 },
    hard: { labelBn: 'কঠিন', angleErr: 0.04, powerErr: 0.06 },
  } satisfies Record<AiDifficulty, AiDifficultyPreset>,

  // Slingshot & motion thresholds
  MAX_DRAG_DIST: 145,
  MIN_FLICK_DIST: 12,
  MAX_FLICK_SPEED: 740,
  MAX_SPEED: 880,
  LIP_FRICTION_MULT: 1.48,
  TANGENTIAL_FRICTION_MU: 0.25,
  PEN_COLLISION_CORRECTION: 0.72,

  REST_LINEAR_EPS: 8.5,
  REST_ANGULAR_EPS: 0.16,
  STOP_DELAY_SEC: 0.34,
  ROUND_END_DELAY_SEC: 1.95,
  AI_THINK_DELAY_SEC: 0.68,
  AI_ROUND_START_DELAY_SEC: 0.72,

  // Center rubber eraser obstacle
  ERASER: {
    w: 74,
    h: 36,
    restitution: 0.68,
  },

  // Wooden ruler bumpers for Rail Guard arena
  RAIL_THICKNESS: 14,
  RAIL_SEGMENT_W: 440,
  RAIL_RESTITUTION: 0.72,

  // Sound event rate-limit cooldowns inside physics ticks
  EVENT_COOLDOWN_PEN: 0.055,
  EVENT_COOLDOWN_ERASER: 0.08,
  EVENT_COOLDOWN_RAIL: 0.08,
} as const;
