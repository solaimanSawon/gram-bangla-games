export type LudoColor = 'red' | 'green' | 'yellow' | 'blue';

export type AiDifficulty = 'easy' | 'medium' | 'hard';

export type LudoSetupMode = 'ai_1' | 'ai_2' | 'ai_3' | 'pvp_2';

export interface GridCoord {
  col: number;
  row: number;
}

export interface LudoToken {
  id: number; // 0..3
  /**
   * -1 = in base
   * 0..50 = on 52-square main track (relative to player's start square)
   * 51..55 = 5 colored home column squares
   * 56 = entered final home triangle (finished)
   */
  progress: number;
}

export interface LudoPlayer {
  color: LudoColor;
  nameBn: string;
  isAi: boolean;
  tokens: [LudoToken, LudoToken, LudoToken, LudoToken];
  captures: number;
  finishedCount: number;
}

export type RollOutcome = 'legal_moves' | 'no_moves' | 'three_sixes';

export interface LastRollRecord {
  playerIndex: number;
  color: LudoColor;
  value: number;
  outcome: RollOutcome;
}

export interface CapturedTokenInfo {
  playerIndex: number;
  color: LudoColor;
  tokenId: number;
  fromTrackIndex: number;
}

/**
 * Serializable plain-object move record suitable for replay, step animation, and online sync.
 */
export interface LudoMoveRecord {
  playerIndex: number;
  color: LudoColor;
  tokenId: number;
  dice: number;
  fromProgress: number;
  toProgress: number;
  pathSteps: number[];
  captured: CapturedTokenInfo[];
  reachedHome: boolean;
  extraTurn: boolean;
}

export interface LudoRanking {
  rank: number;
  playerIndex: number;
  color: LudoColor;
  nameBn: string;
  isAi: boolean;
  tokensHome: number;
  totalProgress: number;
  captures: number;
}

export type LudoTurnPhase = 'awaiting_roll' | 'awaiting_move';

export type LudoGameStatus = 'playing' | 'finished';

export interface LudoConfig {
  mode: LudoSetupMode;
  humanColor: LudoColor;
  difficulty: AiDifficulty;
  seed: number;
}

export interface LudoOnlineSeatInput {
  color: LudoColor;
  nameBn: string;
  isAi: boolean;
}

export interface LudoState {
  players: LudoPlayer[];
  turnIndex: number;
  turnPhase: LudoTurnPhase;
  currentDice: number | null;
  consecutiveSixes: number;
  status: LudoGameStatus;
  winnerIndex: number | null;
  rankings: LudoRanking[];
  moveCount: number;
  lastRoll: LastRollRecord | null;
  lastMove: LudoMoveRecord | null;
  rngState: number;
}
