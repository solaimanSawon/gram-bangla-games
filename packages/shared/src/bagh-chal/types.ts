export type Side = 'goat' | 'tiger';

export type CellValue = Side | null;

export type BaghChalPhase = 'placement' | 'movement';

export type GameMode = 'play_goat' | 'play_tiger' | 'pvp';

export type AiDifficulty = 'easy' | 'medium' | 'hard';

export interface BoardPoint {
  id: number;
  x: number;
  y: number;
}

export type BoardEdge = readonly [number, number];

export interface JumpTriple {
  from: number;
  over: number;
  to: number;
}

export interface PlaceGoatMove {
  kind: 'place';
  side: 'goat';
  to: number;
}

export interface StepMove {
  kind: 'step';
  side: Side;
  from: number;
  to: number;
}

export interface CaptureMove {
  kind: 'capture';
  side: 'tiger';
  from: number;
  over: number;
  to: number;
}

export type BaghChalMove = PlaceGoatMove | StepMove | CaptureMove;

export type GameStatus = 'playing' | 'won' | 'draw';

export type WinReason = 'five_captured' | 'tigers_blocked' | 'goats_blocked' | 'resignation' | null;

export type DrawReason = 'fifty_moves' | 'threefold_repetition' | null;

export interface BaghChalState {
  board: CellValue[];
  turn: Side;
  phase: BaghChalPhase;
  goatsPlaced: number;
  goatsCaptured: number;
  pliesWithoutCapture: number;
  moveCount: number;
  positionCounts: Record<string, number>;
  status: GameStatus;
  winner: Side | null;
  winReason: WinReason;
  drawReason: DrawReason;
  lastMove: BaghChalMove | null;
  rngState: number;
}
