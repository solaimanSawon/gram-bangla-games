import { SHOLO_GUTI_BOARD } from './board';
import { normalizeSeed } from './rng';
import type {
  CaptureMove,
  CellValue,
  JumpTriple,
  Player,
  SholoGutiMove,
  SholoGutiState,
  StepMove,
} from './types';

export const TOTAL_PIECES_PER_PLAYER = 16;
export const DRAW_NO_CAPTURE_PLIES = 80;

export function getOpponent(player: Player): Player {
  return player === 'bottom' ? 'top' : 'bottom';
}

export function countPieces(board: readonly CellValue[], player: Player): number {
  let count = 0;
  for (let i = 0; i < board.length; i++) {
    if (board[i] === player) count += 1;
  }
  return count;
}

export function createInitialState(seed = 20260420): SholoGutiState {
  const board: CellValue[] = new Array<CellValue>(SHOLO_GUTI_BOARD.points.length).fill(null);

  for (const id of SHOLO_GUTI_BOARD.initialTopPoints) {
    board[id] = 'top';
  }
  for (const id of SHOLO_GUTI_BOARD.initialBottomPoints) {
    board[id] = 'bottom';
  }

  return {
    board,
    turn: 'bottom', // Bottom player always moves first
    status: 'playing',
    winner: null,
    winReason: null,
    pliesWithoutCapture: 0,
    moveCount: 0,
    capturedBy: {
      bottom: 0,
      top: 0,
    },
    activeChain: null,
    lastMove: null,
    rngState: normalizeSeed(seed),
  };
}

export function getSingleJumpsFrom(
  board: readonly CellValue[],
  player: Player,
  from: number,
): JumpTriple[] {
  if (board[from] !== player) return [];
  const enemy = getOpponent(player);
  const result: JumpTriple[] = [];

  for (const triple of SHOLO_GUTI_BOARD.jumpsFrom[from]) {
    if (board[triple.over] === enemy && board[triple.to] === null) {
      result.push(triple);
    }
  }
  return result;
}

export function getStepMovesForPiece(
  board: readonly CellValue[],
  player: Player,
  from: number,
): StepMove[] {
  if (board[from] !== player) return [];
  const moves: StepMove[] = [];
  for (const neighbor of SHOLO_GUTI_BOARD.adjacency[from]) {
    if (board[neighbor] === null) {
      moves.push({ kind: 'step', player, from, to: neighbor });
    }
  }
  return moves;
}

/**
 * Generates all legal capture chains starting from `from`.
 * Because players may stop a chain after any jump, every intermediate prefix
 * is included as a distinct legal CaptureMove.
 */
export function getCaptureChainsFrom(
  board: readonly CellValue[],
  player: Player,
  from: number,
): CaptureMove[] {
  if (board[from] !== player) return [];
  const enemy = getOpponent(player);
  const results: CaptureMove[] = [];
  const working = board.slice();

  const dfs = (current: number, path: number[], captured: number[]) => {
    for (const triple of SHOLO_GUTI_BOARD.jumpsFrom[current]) {
      if (working[triple.over] !== enemy || working[triple.to] !== null) continue;

      // Apply jump on scratch board
      working[current] = null;
      working[triple.over] = null;
      working[triple.to] = player;

      const nextPath = [...path, triple.to];
      const nextCaptured = [...captured, triple.over];

      results.push({
        kind: 'capture',
        player,
        path: nextPath,
        captured: nextCaptured,
      });

      // Explore continuations (may change direction freely)
      dfs(triple.to, nextPath, nextCaptured);

      // Undo jump on scratch board
      working[triple.to] = null;
      working[triple.over] = enemy;
      working[current] = player;
    }
  };

  dfs(from, [from], []);
  return results;
}

export function hasAnyLegalMove(board: readonly CellValue[], player: Player): boolean {
  const enemy = getOpponent(player);
  for (let id = 0; id < board.length; id++) {
    if (board[id] !== player) continue;
    for (const neighbor of SHOLO_GUTI_BOARD.adjacency[id]) {
      if (board[neighbor] === null) return true;
    }
    for (const triple of SHOLO_GUTI_BOARD.jumpsFrom[id]) {
      if (board[triple.over] === enemy && board[triple.to] === null) return true;
    }
  }
  return false;
}

/**
 * Returns all legal full-turn moves for the current player.
 * Captures are optional (never forced); a turn is either one step OR a capture chain.
 */
export function getAllLegalMoves(state: SholoGutiState): SholoGutiMove[] {
  if (state.status !== 'playing') return [];

  // If mid-chain interactively, only continuation captures from the active piece exist
  if (state.activeChain) {
    return getCaptureChainsFrom(state.board, state.turn, state.activeChain.pieceAt);
  }

  const moves: SholoGutiMove[] = [];
  for (let id = 0; id < state.board.length; id++) {
    if (state.board[id] !== state.turn) continue;
    moves.push(...getCaptureChainsFrom(state.board, state.turn, id));
    moves.push(...getStepMovesForPiece(state.board, state.turn, id));
  }
  return moves;
}

function finalizeTurn(
  board: CellValue[],
  mover: Player,
  capturedCount: number,
  lastMove: SholoGutiMove,
  prevState: SholoGutiState,
): SholoGutiState {
  const opponent = getOpponent(mover);
  const nextCapturedBy = {
    bottom: prevState.capturedBy.bottom + (mover === 'bottom' ? capturedCount : 0),
    top: prevState.capturedBy.top + (mover === 'top' ? capturedCount : 0),
  };
  const nextPliesNoCapture = capturedCount > 0 ? 0 : prevState.pliesWithoutCapture + 1;
  const nextMoveCount = prevState.moveCount + 1;

  // 1. Win by capturing all 16 enemy pieces
  if (countPieces(board, opponent) === 0) {
    return {
      ...prevState,
      board,
      turn: opponent,
      status: 'won',
      winner: mover,
      winReason: 'all_captured',
      pliesWithoutCapture: nextPliesNoCapture,
      moveCount: nextMoveCount,
      capturedBy: nextCapturedBy,
      activeChain: null,
      lastMove,
    };
  }

  // 2. Win by blockade (opponent has no legal moves)
  if (!hasAnyLegalMove(board, opponent)) {
    return {
      ...prevState,
      board,
      turn: opponent,
      status: 'won',
      winner: mover,
      winReason: 'blockade',
      pliesWithoutCapture: nextPliesNoCapture,
      moveCount: nextMoveCount,
      capturedBy: nextCapturedBy,
      activeChain: null,
      lastMove,
    };
  }

  // 3. Draw by 80 plies without capture
  if (nextPliesNoCapture >= DRAW_NO_CAPTURE_PLIES) {
    return {
      ...prevState,
      board,
      turn: opponent,
      status: 'draw',
      winner: null,
      winReason: null,
      pliesWithoutCapture: nextPliesNoCapture,
      moveCount: nextMoveCount,
      capturedBy: nextCapturedBy,
      activeChain: null,
      lastMove,
    };
  }

  return {
    ...prevState,
    board,
    turn: opponent,
    status: 'playing',
    winner: null,
    winReason: null,
    pliesWithoutCapture: nextPliesNoCapture,
    moveCount: nextMoveCount,
    capturedBy: nextCapturedBy,
    activeChain: null,
    lastMove,
  };
}

/**
 * Applies a complete serializable move (StepMove or CaptureMove chain) atomically.
 * Used by AI, tests, and future online play.
 */
export function applyMove(state: SholoGutiState, move: SholoGutiMove): SholoGutiState {
  if (state.status !== 'playing' || state.activeChain !== null || move.player !== state.turn) {
    throw new Error('Invalid move for current Sholo Guti state');
  }

  const nextBoard = state.board.slice();

  if (move.kind === 'step') {
    if (
      nextBoard[move.from] !== move.player ||
      nextBoard[move.to] !== null ||
      !SHOLO_GUTI_BOARD.adjacency[move.from].includes(move.to)
    ) {
      throw new Error('Illegal step move');
    }

    nextBoard[move.from] = null;
    nextBoard[move.to] = move.player;
    return finalizeTurn(nextBoard, move.player, 0, move, state);
  }

  // Capture chain validation & execution
  if (move.path.length < 2 || move.captured.length !== move.path.length - 1) {
    throw new Error('Malformed capture chain move');
  }

  const enemy = getOpponent(move.player);
  const start = move.path[0];
  if (nextBoard[start] !== move.player) {
    throw new Error('No friendly piece at capture start');
  }

  for (let i = 0; i < move.captured.length; i++) {
    const from = move.path[i];
    const to = move.path[i + 1];
    const over = move.captured[i];

    const matchingJump = SHOLO_GUTI_BOARD.jumpsFrom[from].find(
      (t) => t.over === over && t.to === to,
    );
    if (!matchingJump || nextBoard[over] !== enemy || nextBoard[to] !== null) {
      throw new Error('Illegal jump in capture chain');
    }

    nextBoard[from] = null;
    nextBoard[over] = null;
    nextBoard[to] = move.player;
  }

  return finalizeTurn(nextBoard, move.player, move.captured.length, move, state);
}

/**
 * Interactive helper: performs a single adjacent step move for the active player.
 */
export function applySingleStep(state: SholoGutiState, from: number, to: number): SholoGutiState {
  if (state.activeChain !== null) {
    throw new Error('Cannot step while inside a capture chain');
  }
  return applyMove(state, { kind: 'step', player: state.turn, from, to });
}

/**
 * Interactive helper: performs ONE capture jump and either keeps the chain open
 * (if continuation captures exist and enemy still has pieces) or finalizes the turn.
 */
export function applyChainJump(state: SholoGutiState, from: number, to: number): SholoGutiState {
  if (state.status !== 'playing') {
    throw new Error('Game is already finished');
  }

  if (state.activeChain && state.activeChain.pieceAt !== from) {
    throw new Error('Must continue capture chain with the same piece');
  }

  const jump = getSingleJumpsFrom(state.board, state.turn, from).find((j) => j.to === to);
  if (!jump) {
    throw new Error('Illegal capture jump');
  }

  const nextBoard = state.board.slice();
  nextBoard[jump.from] = null;
  nextBoard[jump.over] = null;
  nextBoard[jump.to] = state.turn;

  const nextPath = state.activeChain ? [...state.activeChain.path, jump.to] : [jump.from, jump.to];
  const nextCaptured = state.activeChain
    ? [...state.activeChain.captured, jump.over]
    : [jump.over];

  const enemy = getOpponent(state.turn);
  const enemyStillAlive = countPieces(nextBoard, enemy) > 0;
  const continuations = enemyStillAlive ? getSingleJumpsFrom(nextBoard, state.turn, jump.to) : [];

  if (continuations.length > 0) {
    return {
      ...state,
      board: nextBoard,
      capturedBy: {
        bottom: state.capturedBy.bottom + (state.turn === 'bottom' ? 1 : 0),
        top: state.capturedBy.top + (state.turn === 'top' ? 1 : 0),
      },
      activeChain: {
        pieceAt: jump.to,
        path: nextPath,
        captured: nextCaptured,
      },
    };
  }

  // Finalize full chain immediately when no more jumps exist (or all enemy pieces captured)
  // Note: prevState.capturedBy already includes earlier chain jumps if activeChain existed,
  // so pass delta = 1 for this final jump!
  const finalMove: CaptureMove = {
    kind: 'capture',
    player: state.turn,
    path: nextPath,
    captured: nextCaptured,
  };
  return finalizeTurn(nextBoard, state.turn, 1, finalMove, state);
}

/**
 * Interactive helper: ends an active capture chain early when the player clicks "চাল শেষ".
 */
export function endCaptureChain(state: SholoGutiState): SholoGutiState {
  if (state.status !== 'playing' || !state.activeChain) {
    return state;
  }

  const finalMove: CaptureMove = {
    kind: 'capture',
    player: state.turn,
    path: [...state.activeChain.path],
    captured: [...state.activeChain.captured],
  };

  // All captured pieces in activeChain were already tallied in capturedBy during applyChainJump;
  // finalizeTurn with capturedCount = 0 would increment pliesWithoutCapture, so handle explicitly:
  const mover = state.turn;
  const opponent = getOpponent(mover);
  const nextMoveCount = state.moveCount + 1;

  if (countPieces(state.board, opponent) === 0) {
    return {
      ...state,
      turn: opponent,
      status: 'won',
      winner: mover,
      winReason: 'all_captured',
      pliesWithoutCapture: 0,
      moveCount: nextMoveCount,
      activeChain: null,
      lastMove: finalMove,
    };
  }

  if (!hasAnyLegalMove(state.board, opponent)) {
    return {
      ...state,
      turn: opponent,
      status: 'won',
      winner: mover,
      winReason: 'blockade',
      pliesWithoutCapture: 0,
      moveCount: nextMoveCount,
      activeChain: null,
      lastMove: finalMove,
    };
  }

  return {
    ...state,
    turn: opponent,
    status: 'playing',
    winner: null,
    winReason: null,
    pliesWithoutCapture: 0,
    moveCount: nextMoveCount,
    activeChain: null,
    lastMove: finalMove,
  };
}
