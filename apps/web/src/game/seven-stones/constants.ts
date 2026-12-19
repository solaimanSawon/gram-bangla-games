/**
 * Centralized tuning constants for Seven Stones (সাতচাড়া) single-player prototype.
 * Adjust gameplay feel, difficulty, physics, and layout from this single file.
 */
export const SEVEN_STONES_CONFIG = {
  // Logical Phaser world dimensions (responsive via Phaser.Scale.FIT)
  WORLD_WIDTH: 960,
  WORLD_HEIGHT: 600,

  // Playable mud courtyard inset from world edges
  FIELD_PADDING_X: 64,
  FIELD_PADDING_Y: 54,

  // Center stack & rebuilding zone
  CENTER_X: 480,
  CENTER_Y: 278,
  CENTER_CIRCLE_RADIUS: 58,
  PLACE_STONE_RADIUS: 66,
  STACK_HIT_RADIUS: 38,

  // Throwing line & initial player placement
  THROW_LINE_Y: 488,
  PLAYER_START_X: 480,
  PLAYER_START_Y: 518,

  // Core game rules
  TOTAL_STONES: 7,
  MAX_THROWS: 3,
  MAX_LIVES: 3,
  ROUND_DURATION_SECONDS: 120,

  // Player movement & interaction
  PLAYER_RADIUS: 20,
  PLAYER_SPEED: 250,
  PICKUP_RADIUS: 40,
  INVULNERABLE_DURATION_MS: 1400,

  // Aiming & player ball physics
  MIN_DRAG_DISTANCE: 18,
  MAX_DRAG_DISTANCE: 170,
  MIN_THROW_SPEED: 340,
  MAX_THROW_SPEED: 880,
  PLAYER_BALL_RADIUS: 11,
  PLAYER_BALL_DRAG: 175,
  PLAYER_BALL_BOUNCE: 0.42,
  PLAYER_BALL_STOP_SPEED: 36,
  PLAYER_BALL_MAX_FLIGHT_MS: 2600,

  // Scattered stones physics
  STONE_RADIUS: 15,
  STONE_MIN_SCATTER_SPEED: 255,
  STONE_MAX_SCATTER_SPEED: 465,
  STONE_DRAG: 270,
  STONE_BOUNCE: 0.65,
  STONE_MIN_CENTER_CLEARANCE: 92,

  // Defender bot behavior
  BOT_EDGE_INSET: 36,
  BOT_RADIUS: 22,
  BOT_PATROL_SPEED: 105,
  BOT_THROW_INTERVAL_MS: 2600,
  BOT_FIRST_THROW_DELAY_MS: 1600,
  BOT_WINDUP_MS: 550,
  BOT_BALL_SPEED: 400,
  BOT_BALL_RADIUS: 12,
  BOT_BALL_LIFETIME_MS: 3400,
  BOT_AIM_LEAD_FACTOR: 0.25,

  // Visual theme colors (Rural Bangladesh palette)
  COLORS: {
    GRASS_OUTER: 0x287544,
    GRASS_STRIPE: 0x23683c,
    COURTYARD_MUD: 0xdcb482,
    COURTYARD_PATCH: 0xd1a46e,
    COURTYARD_BORDER: 0x9f6b3c,
    CHALK_LINE: 0xfcf9f2,
    CENTER_RING_IDLE: 0xf59e0b,
    CENTER_RING_ACTIVE: 0x16a34a,
    PLAYER_SHIRT: 0x1f5c35,
    PLAYER_HEADBAND: 0xf59e0b,
    BOT_SHIRT: 0xb91c1c,
    BOT_ACCENT: 0xfef3c7,
    PLAYER_BALL: 0xf59e0b,
    BOT_BALL: 0xdc2626,
    STONE_PALETTE: [0x9f3e20, 0xb54825, 0xc2522d, 0xaa4423, 0xd05c35, 0x993a1d, 0xdc6843],
  },
} as const;
