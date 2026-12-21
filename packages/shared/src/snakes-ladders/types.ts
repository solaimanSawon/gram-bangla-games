export type SnakesLaddersColor = 'red' | 'green' | 'yellow' | 'blue';

export type SnakesLaddersPhase = 'playing' | 'finished';

export interface BoardJump {
  from: number;
  to: number;
}

export interface SnakesLaddersPlayer {
  index: number;
  color: SnakesLaddersColor;
  nameBn: string;
  isAi: boolean;
  /** 0 = off-board start waiting area, 1..100 = board square */
  position: number;
  snakesHit: number;
  laddersClimbed: number;
  sixesRolled: number;
}

export interface SnakesLaddersRollRecord {
  playerIndex: number;
  color: SnakesLaddersColor;
  dice: number;
  from: number;
  /** Square reached by walking dice steps before any snake/ladder jump */
  landedSquare: number;
  /** Final square after snake or ladder jump (or same as from on overshoot/cancel) */
  to: number;
  /** Step-by-step square indices for hop animation */
  stepPath: number[];
  jumpKind: 'ladder' | 'snake' | null;
  overshoot: boolean;
  blockedNeedSix: boolean;
  threeSixesCancelled: boolean;
  extraTurn: boolean;
  won: boolean;
  summaryBn: string;
}

export interface SnakesLaddersConfig {
  seed: number;
  players: {
    color: SnakesLaddersColor;
    nameBn: string;
    isAi: boolean;
  }[];
  /** If true, a player at 0 must roll 6 to enter square 1. Defaults to false (snappy start). */
  requireSixToStart?: boolean;
}

export interface SnakesLaddersState {
  seed: number;
  rngState: number;
  phase: SnakesLaddersPhase;
  requireSixToStart: boolean;
  players: SnakesLaddersPlayer[];
  currentTurn: number;
  consecutiveSixes: number;
  turnCount: number;
  winnerIndex: number | null;
  rankings: number[];
  lastRoll: SnakesLaddersRollRecord | null;
  messageBn: string;
}
