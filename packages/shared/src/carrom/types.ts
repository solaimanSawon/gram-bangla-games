export type CarromPlayerIndex = 0 | 1;

export type CarromCoinKind = 'white' | 'black' | 'queen';

export type CarromMode = 'ai' | 'pvp';

export type CarromDifficulty = 'easy' | 'medium' | 'hard';

export type CarromPhase =
  | 'menu'
  | 'place_and_aim'
  | 'ai_thinking'
  | 'simulating'
  | 'board_end'
  | 'match_end';

export type CarromQueenStatus = 'on_board' | 'pending_cover' | 'covered' | 'returned';

export interface CarromCoin {
  id: string;
  kind: CarromCoinKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  mass: number;
  pocketed: boolean;
}

export interface CarromStriker {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  mass: number;
  pocketed: boolean;
}

/**
 * Serializable shot input so local play, replays, and future online sync
 * share the exact same deterministic command contract.
 */
export interface CarromShotInput {
  turn: CarromPlayerIndex;
  strikerX: number;
  angle: number;
  power: number;
}

export interface CarromMatchConfig {
  seed: number;
  mode: CarromMode;
  difficulty: CarromDifficulty;
  /** Number of boards in the match: 1 (single board) or 3 (best of 3). Defaults to 3. */
  totalBoards?: 1 | 3;
  /** Whether covering the Queen awards +50 points. Defaults to true. */
  queenPointsEnabled?: boolean;
  /** Player who breaks on board 1 (0 or 1). Defaults to 0. */
  firstTurn?: CarromPlayerIndex;
}

export interface CarromShotTracker {
  touchedAnyCoin: boolean;
  reachedOppositeHalf: boolean;
  strikerPocketed: boolean;
  pocketedCoinIds: string[];
}

export interface CarromState {
  seed: number;
  rngState: number;
  mode: CarromMode;
  difficulty: CarromDifficulty;
  phase: CarromPhase;
  boardNumber: number;
  totalBoards: 1 | 3;
  boardsToWin: 1 | 2;
  queenPointsEnabled: boolean;
  turn: CarromPlayerIndex;
  firstTurnOfBoard: CarromPlayerIndex;
  /** Carried cumulative match scores across best-of-3 boards */
  scores: [number, number];
  /** Scores earned within the current board */
  boardScores: [number, number];
  /** Number of boards won by each player */
  boardsWon: [number, number];
  /** Count of own-color coins pocketed on current board (0..9) */
  pocketedOwnCount: [number, number];
  coins: CarromCoin[];
  striker: CarromStriker;
  queenStatus: CarromQueenStatus;
  queenPendingBy: CarromPlayerIndex | null;
  queenCoveredBy: CarromPlayerIndex | null;
  shotTracker: CarromShotTracker;
  settleTimer: number;
  aiTimer: number;
  aiPlan: CarromShotInput | null;
  eventCooldowns: {
    coin: number;
    cushion: number;
  };
  shotCount: number;
  shotHistory: CarromShotInput[];
  lastMessageBn: string | null;
  lastFoulBn: string | null;
  lastBoardWinner: CarromPlayerIndex | 'draw' | null;
  matchWinner: CarromPlayerIndex | 'draw' | null;
}

export type CarromEvent =
  | { type: 'strike'; owner: CarromPlayerIndex; power: number; x: number; y: number }
  | { type: 'coin_hit'; x: number; y: number; intensity: number }
  | { type: 'cushion_hit'; x: number; y: number; intensity: number }
  | {
      type: 'pocket';
      kind: CarromCoinKind | 'striker';
      x: number;
      y: number;
      pocketIndex: number;
    }
  | { type: 'foul'; owner: CarromPlayerIndex; reasonBn: string }
  | { type: 'queen_pocketed'; owner: CarromPlayerIndex }
  | { type: 'queen_covered'; owner: CarromPlayerIndex }
  | { type: 'queen_returned' }
  | {
      type: 'board_won';
      boardNumber: number;
      winner: CarromPlayerIndex | 'draw';
      boardScores: [number, number];
      scores: [number, number];
      boardsWon: [number, number];
    }
  | {
      type: 'match_won';
      winner: CarromPlayerIndex | 'draw';
      scores: [number, number];
      boardsWon: [number, number];
    };
