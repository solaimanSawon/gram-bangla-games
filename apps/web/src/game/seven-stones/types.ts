export type GamePhase = 'AIMING' | 'REBUILDING' | 'WON' | 'LOST';

export type LossReason = 'TIME_UP' | 'NO_LIVES' | 'OUT_OF_THROWS' | null;

export interface JoystickVector {
  x: number;
  y: number;
}

export interface GameHudSnapshot {
  phase: GamePhase;
  timeLeftSeconds: number;
  timeUsedSeconds: number;
  stonesRebuilt: number;
  totalStones: number;
  lives: number;
  maxLives: number;
  throwsLeft: number;
  maxThrows: number;
  carryingStone: boolean;
  ballInFlight: boolean;
  aimPowerPercent: number;
  lossReason: LossReason;
  statusMessageBn: string;
}

export interface SevenStonesController {
  setJoystickInput: (vector: JoystickVector) => void;
  restart: () => void;
  destroy: () => void;
}
