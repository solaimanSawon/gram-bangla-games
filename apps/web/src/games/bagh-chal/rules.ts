import { BAGH_CHAL_BOARD } from './board';
import { normalizeSeed } from './rng';
import type {
  BaghChalMove,
  BaghChalPhase,
  BaghChalState,
  CaptureMove,
  CellValue,
  PlaceGoatMove,
  Side,
  StepMove,
} from './types';

export const TOTAL_TIGERS = 4;
export const TOTAL_GOATS = 20;
export const TIGER_WIN_CAPTURES = 5;
export const DRAW_NO_CAPTURE_PLIES = 50;
export const THREEFOLD_REPETITION_COUNT = 3;

export function getOpponent(side: Side): Side {
  return side === 'goat' ? 'tiger' : 'goat';
}

export function getPositionKey(
  board: readonly CellValue[],
  turn: Side,
  goatsPlaced: number,
): string {
  let encoded = '';
  for (let i = 0; i < board.length; i++) {
    const cell = board[i];
    encoded += cell === 'tiger' ? 'T' : cell === 'goat' ? 'G' : '.';
  }
  return `${encoded}|${turn}|${goatsPlaced}`;
}

export function countOnBoard(board: readonly CellValue[], side: Side): number {
  let count = 0;
  for (let i = 0; i < board.length; i++) {
    if (board[i] === side) count += 1;
  }
  return count;
}

export function createInitialState(seed = 20260420): BaghChalState {
  const board: CellValue[] = new Array<CellValue>(BAGH_CHAL_BOARD.points.length).fill(null);

  for (const cornerId of BAGH_CHAL_BOARD.cornerPoints) {
    board[cornerId] = 'tiger';
  }

  const initialKey = getPositionKey(board, 'goat', 0);

  return {
    board,
    turn: 'goat', // Goats move first
    phase: 'placement',
    goatsPlaced: 0,
    goatsCaptured: 0,
    pliesWithoutCapture: 0,
    moveCount: 0,
    positionCounts: { [initialKey]: 1 },
    status: 'playing',
    winner: null,
    winReason: null,
    drawReason: null,
    lastMove: null,
    rngState: normalizeSeed(seed),
  };
}

export function getTigerCapturesFrom(board: readonly CellValue[], from: number): CaptureMove[] {
  if (board[from] !== 'tiger') return [];
  const moves: CaptureMove[] = [];
  for (const triple of BAGH_CHAL_BOARD.jumpsFrom[from]) {
    if (board[triple.over] === 'goat' && board[triple.to] === null) {
      moves.push({
        kind: 'capture',
        side: 'tiger',
        from: triple.from,
        over: triple.over,
        to: triple.to,
      });
    }
  }
  return moves;
}

export function getStepMovesFrom(
  board: readonly CellValue[],
  side: Side,
  from: number,
): StepMove[] {
  if (board[from] !== side) return [];
  const moves: StepMove[] = [];
  for (const nb of BAGH_CHAL_BOARD.adjacency[from]) {
    if (board[nb] === null) {
      moves.push({ kind: 'step', side, from, to: nb });
    }
  }
  return moves;
}

export function getTigerMovesFrom(board: readonly CellValue[], from: number): (StepMove | CaptureMove)[] {
  return [...getTigerCapturesFrom(board, from), ...getStepMovesFrom(board, 'tiger', from)];
}

export function getGoatPlacementMoves(board: readonly CellValue[]): PlaceGoatMove[] {
  const moves: PlaceGoatMove[] = [];
  for (let id = 0; id < board.length; id++) {
    if (board[id] === null) {
      moves.push({ kind: 'place', side: 'goat', to: id });
    }
  }
  return moves;
}

export function getBlockedTigerPoints(board: readonly CellValue[]): number[] {
  const blocked: number[] = [];
  for (let id = 0; id < board.length; id++) {
    if (board[id] !== 'tiger') continue;
    const hasStep = BAGH_CHAL_BOARD.adjacency[id].some((nb) => board[nb] === null);
    if (hasStep) continue;
    const hasCapture = BAGH_CHAL_BOARD.jumpsFrom[id].some(
      (j) => board[j.over] === 'goat' && board[j.to] === null,
    );
    if (!hasCapture) {
      blocked.push(id);
    }
  }
  return blocked;
}

export function areAllTigersBlocked(board: readonly CellValue[]): boolean {
  let tigerCount = 0;
  for (let id = 0; id < board.length; id++) {
    if (board[id] !== 'tiger') continue;
    tigerCount += 1;
    const hasStep = BAGH_CHAL_BOARD.adjacency[id].some((nb) => board[nb] === null);
    if (hasStep) return false;
    const hasCapture = BAGH_CHAL_BOARD.jumpsFrom[id].some(
      (j) => board[j.over] === 'goat' && board[j.to] === null,
    );
    if (hasCapture) return false;
  }
  return tigerCount > 0;
}

export function getAllLegalMoves(state: BaghChalState): BaghChalMove[] {
  if (state.status !== 'playing') return [];

  if (state.turn === 'goat') {
    if (state.phase === 'placement') {
      return getGoatPlacementMoves(state.board);
    }
    const moves: StepMove[] = [];
    for (let id = 0; id < state.board.length; id++) {
      if (state.board[id] === 'goat') {
        moves.push(...getStepMovesFrom(state.board, 'goat', id));
      }
    }
    return moves;
  }

  // Tiger turn (captures first, then steps — single capture only, no chains)
  const moves: (CaptureMove | StepMove)[] = [];
  for (let id = 0; id < state.board.length; id++) {
    if (state.board[id] === 'tiger') {
      moves.push(...getTigerCapturesFrom(state.board, id));
      moves.push(...getStepMovesFrom(state.board, 'tiger', id));
    }
  }
  return moves;
}

/**
 * Validates and applies a single serializable Bagh-Chal move immutably.
 * Throws on any illegal move (wrong turn, wrong phase, occupied target, invalid jump, etc.).
 */
export function applyMove(state: BaghChalState, move: BaghChalMove): BaghChalState {
  if (state.status !== 'playing') {
    throw new Error('Cannot move after game has ended');
  }
  if (move.side !== state.turn) {
    throw new Error('Move side does not match active turn');
  }

  const nextBoard = state.board.slice();
  let nextGoatsPlaced = state.goatsPlaced;
  let nextGoatsCaptured = state.goatsCaptured;
  let capturedThisTurn = false;

  if (move.kind === 'place') {
    if (state.turn !== 'goat' || state.phase !== 'placement' || state.goatsPlaced >= TOTAL_GOATS) {
      throw new Error('Goat placement is only allowed during placement phase');
    }
    if (move.to < 0 || move.to >= nextBoard.length || nextBoard[move.to] !== null) {
      throw new Error('Cannot place goat on an invalid or occupied point');
    }
    nextBoard[move.to] = 'goat';
    nextGoatsPlaced += 1;
  } else if (move.kind === 'step') {
    if (move.side === 'goat' && state.phase === 'placement') {
      throw new Error('Goats cannot step until all 20 goats are placed');
    }
    if (
      move.from < 0 ||
      move.from >= nextBoard.length ||
      move.to < 0 ||
      move.to >= nextBoard.length ||
      nextBoard[move.from] !== move.side ||
      nextBoard[move.to] !== null ||
      !BAGH_CHAL_BOARD.adjacency[move.from].includes(move.to)
    ) {
      throw new Error('Illegal step move');
    }
    nextBoard[move.from] = null;
    nextBoard[move.to] = move.side;
  } else if (move.kind === 'capture') {
    if (move.side !== 'tiger') {
      throw new Error('Only tigers can capture');
    }
    const matching = BAGH_CHAL_BOARD.jumpsFrom[move.from]?.find(
      (j) => j.over === move.over && j.to === move.to,
    );
    if (
      !matching ||
      nextBoard[move.from] !== 'tiger' ||
      nextBoard[move.over] !== 'goat' ||
      nextBoard[move.to] !== null
    ) {
      throw new Error('Illegal tiger capture move');
    }
    nextBoard[move.from] = null;
    nextBoard[move.over] = null;
    nextBoard[move.to] = 'tiger';
    nextGoatsCaptured += 1;
    capturedThisTurn = true;
  } else {
    throw new Error('Unknown move kind');
  }

  const nextPhase: BaghChalPhase = nextGoatsPlaced >= TOTAL_GOATS ? 'movement' : 'placement';
  const nextTurn = getOpponent(state.turn);
  const nextMoveCount = state.moveCount + 1;

  // 50-ply no-capture counter counts ONLY after placement phase ends (movement phase)
  let nextPliesNoCapture = 0;
  if (state.phase === 'movement') {
    nextPliesNoCapture = capturedThisTurn ? 0 : state.pliesWithoutCapture + 1;
  }

  const posKey = getPositionKey(nextBoard, nextTurn, nextGoatsPlaced);
  const nextPositionCounts: Record<string, number> = {
    ...state.positionCounts,
    [posKey]: (state.positionCounts[posKey] ?? 0) + 1,
  };

  // 1. Tigers win by capturing 5 goats
  if (nextGoatsCaptured >= TIGER_WIN_CAPTURES) {
    return {
      ...state,
      board: nextBoard,
      turn: nextTurn,
      phase: nextPhase,
      goatsPlaced: nextGoatsPlaced,
      goatsCaptured: nextGoatsCaptured,
      pliesWithoutCapture: nextPliesNoCapture,
      moveCount: nextMoveCount,
      positionCounts: nextPositionCounts,
      status: 'won',
      winner: 'tiger',
      winReason: 'five_captured',
      drawReason: null,
      lastMove: move,
    };
  }

  // 2. Goats win if all 4 tigers have no legal step or capture
  if (areAllTigersBlocked(nextBoard)) {
    return {
      ...state,
      board: nextBoard,
      turn: nextTurn,
      phase: nextPhase,
      goatsPlaced: nextGoatsPlaced,
      goatsCaptured: nextGoatsCaptured,
      pliesWithoutCapture: nextPliesNoCapture,
      moveCount: nextMoveCount,
      positionCounts: nextPositionCounts,
      status: 'won',
      winner: 'goat',
      winReason: 'tigers_blocked',
      drawReason: null,
      lastMove: move,
    };
  }

  // 3. If it's goat's turn in movement phase and goats have no legal moves -> tigers win
  if (nextTurn === 'goat' && nextPhase === 'movement') {
    let goatHasMove = false;
    for (let id = 0; id < nextBoard.length; id++) {
      if (
        nextBoard[id] === 'goat' &&
        BAGH_CHAL_BOARD.adjacency[id].some((nb) => nextBoard[nb] === null)
      ) {
        goatHasMove = true;
        break;
      }
    }
    if (!goatHasMove) {
      return {
        ...state,
        board: nextBoard,
        turn: nextTurn,
        phase: nextPhase,
        goatsPlaced: nextGoatsPlaced,
        goatsCaptured: nextGoatsCaptured,
        pliesWithoutCapture: nextPliesNoCapture,
        moveCount: nextMoveCount,
        positionCounts: nextPositionCounts,
        status: 'won',
        winner: 'tiger',
        winReason: 'goats_blocked',
        drawReason: null,
        lastMove: move,
      };
    }
  }

  // 4. Draw: 50 plies without capture after placement ends
  if (nextPliesNoCapture >= DRAW_NO_CAPTURE_PLIES) {
    return {
      ...state,
      board: nextBoard,
      turn: nextTurn,
      phase: nextPhase,
      goatsPlaced: nextGoatsPlaced,
      goatsCaptured: nextGoatsCaptured,
      pliesWithoutCapture: nextPliesNoCapture,
      moveCount: nextMoveCount,
      positionCounts: nextPositionCounts,
      status: 'draw',
      winner: null,
      winReason: null,
      drawReason: 'fifty_moves',
      lastMove: move,
    };
  }

  // 5. Draw: threefold position repetition
  if (nextPositionCounts[posKey] >= THREEFOLD_REPETITION_COUNT) {
    return {
      ...state,
      board: nextBoard,
      turn: nextTurn,
      phase: nextPhase,
      goatsPlaced: nextGoatsPlaced,
      goatsCaptured: nextGoatsCaptured,
      pliesWithoutCapture: nextPliesNoCapture,
      moveCount: nextMoveCount,
      positionCounts: nextPositionCounts,
      status: 'draw',
      winner: null,
      winReason: null,
      drawReason: 'threefold_repetition',
      lastMove: move,
    };
  }

  return {
    ...state,
    board: nextBoard,
    turn: nextTurn,
    phase: nextPhase,
    goatsPlaced: nextGoatsPlaced,
    goatsCaptured: nextGoatsCaptured,
    pliesWithoutCapture: nextPliesNoCapture,
    moveCount: nextMoveCount,
    positionCounts: nextPositionCounts,
    status: 'playing',
    winner: null,
    winReason: null,
    drawReason: null,
    lastMove: move,
  };
}
