export type PlayerIndex = 0 | 1;

export type GameMode = 'ai' | 'pvp';

export type ArenaKey = 'open' | 'rails' | 'quick';

export type AiDifficulty = 'easy' | 'medium' | 'hard';

export type PenStyleKey = 'balanced' | 'heavy' | 'light';

export type MatchPhase =
  | 'menu'
  | 'aim'
  | 'simulating'
  | 'ai_thinking'
  | 'round_end'
  | 'match_end';

export interface BalanceTune {
  flickScale: number;
  frictionScale: number;
  knockbackCap: number;
  edgeSaves: number;
  restitution: number;
}

/**
 * Pure data representation of a single Pen Fight shot.
 * Sufficient to replay or synchronize any turn deterministically across clients.
 */
export interface ShotInput {
  turn: PlayerIndex;
  /** Offset along the pen's local X axis in [-L/2, +L/2]. */
  grabLocalOffset: number;
  /** Launch direction in radians. */
  angle: number;
  /** Normalized drag power in [0, 1]. */
  power: number;
}

export interface PenState {
  owner: PlayerIndex;
  x: number;
  y: number;
  theta: number;
  vx: number;
  vy: number;
  omega: number;
  L: number;
  W: number;
  mass: number;
  invMass: number;
  inertia: number;
  invInertia: number;
  linearDamp: number;
  angularDamp: number;
  dragScale: number;
  edgeSavesLeft: number;
  wobbleTimer: number;
  falling: boolean;
  fallProgress: number;
  fallScale: number;
  fallTilt: number;
  fallAlpha: number;
  out: boolean;
}

export interface MatchStats {
  totalTurns: number;
  edgeSavesUsed: number;
  longestRally: number;
}

export interface MatchConfig {
  seed: number;
  mode: GameMode;
  arena: ArenaKey;
  difficulty: AiDifficulty;
  penStyle: PenStyleKey;
  eraserEnabled: boolean;
  winScore: number;
  firstTurn?: PlayerIndex;
  tune?: Partial<BalanceTune>;
}

export type RoundOutcomeKind = 'draw' | 'p1' | 'p2';

export type PhysicsEvent =
  | { type: 'flick'; owner: PlayerIndex; power: number }
  | { type: 'pen_hit'; x: number; y: number; intensity: number }
  | { type: 'eraser_hit'; x: number; y: number; intensity: number }
  | { type: 'rail_hit'; x: number; y: number; intensity: number }
  | { type: 'edge_save'; owner: PlayerIndex; x: number; y: number }
  | { type: 'fall_off'; owner: PlayerIndex }
  | {
      type: 'round_scored';
      outcome: RoundOutcomeKind;
      scores: [number, number];
      isMatchPoint: boolean;
    }
  | { type: 'match_won'; winner: PlayerIndex; scores: [number, number] };

export interface EventCooldowns {
  pen: number;
  eraser: number;
  rail: number;
}

export interface MatchState {
  seed: number;
  rngState: number;
  phase: MatchPhase;
  mode: GameMode;
  arena: ArenaKey;
  difficulty: AiDifficulty;
  penStyle: PenStyleKey;
  eraserEnabled: boolean;
  winScore: number;
  tune: BalanceTune;

  /** Player who shoots first on odd rounds (0 by default; swapped on rematch). */
  firstTurn: PlayerIndex;
  turn: PlayerIndex;
  scores: [number, number];
  round: number;
  rally: number;
  stats: MatchStats;

  settleTimer: number;
  roundEndTimer: number;
  aiTimer: number;
  aiPlan: ShotInput | null;
  eventCooldowns: EventCooldowns;

  pens: [PenState, PenState];
  shotHistory: ShotInput[];
}

export interface Rect2D {
  x: number;
  y: number;
  w: number;
  h: number;
}
