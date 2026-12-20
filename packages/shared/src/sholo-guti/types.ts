export type Player = 'bottom' | 'top';

export type CellValue = Player | null;

export type GameMode = 'ai' | 'pvp';

export type AiDifficulty = 'easy' | 'medium' | 'hard';

export type BoardRegion = 'top_triangle' | 'grid' | 'bottom_triangle';

export interface BoardPoint {
  id: number;
  x: number;
  y: number;
  region: BoardRegion;
}

export type BoardEdge = readonly [number, number];

export interface JumpTriple {
  from: number;
  over: number;
  to: number;
}

export interface StepMove {
  kind: 'step';
  player: Player;
  from: number;
  to: number;
}

export interface CaptureMove {
  kind: 'capture';
  player: Player;
  /** Ordered visited points: [start, landing1, landing2, ...]. */
  path: number[];
  /** Ordered captured enemy point IDs (length === path.length - 1). */
  captured: number[];
}

export type SholoGutiMove = StepMove | CaptureMove;

export type GameStatus = 'playing' | 'won' | 'draw';

export type WinReason = 'all_captured' | 'blockade' | 'resignation' | null;

export interface ActiveCaptureChain {
  pieceAt: number;
  path: number[];
  captured: number[];
}

export interface SholoGutiState {
  board: CellValue[];
  turn: Player;
  status: GameStatus;
  winner: Player | null;
  winReason: WinReason;
  pliesWithoutCapture: number;
  moveCount: number;
  capturedBy: {
    bottom: number;
    top: number;
  };
  activeChain: ActiveCaptureChain | null;
  lastMove: SholoGutiMove | null;
  rngState: number;
}
