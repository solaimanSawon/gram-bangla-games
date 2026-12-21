import type {
  BaghChalClientToServerEvents,
  BaghChalServerToClientEvents,
  SholoGutiClientToServerEvents,
  SholoGutiServerToClientEvents,
} from './boardOnline.js';
import type {
  CarromClientToServerEvents,
  CarromServerToClientEvents,
} from './carromOnline.js';
import type {
  SnakesLaddersClientToServerEvents,
  SnakesLaddersServerToClientEvents,
} from './snakesLaddersOnline.js';
import type {
  AiDifficulty,
  LastRollRecord,
  LudoColor,
  LudoMoveRecord,
  LudoState,
} from './ludo/types.js';
import type {
  PenFightClientToServerEvents,
  PenFightServerToClientEvents,
  SocketAck,
} from './penFightLobby.js';

export type OnlineGameType =
  | 'pen-fight'
  | 'ludo'
  | 'sholo-guti'
  | 'bagh-chal'
  | 'carrom'
  | 'snakes-ladders';

export type LudoRoomStatus = 'lobby' | 'playing' | 'finished';

export interface LudoOnlineSettings {
  fillWithAi: boolean;
  aiDifficulty: AiDifficulty;
}

export interface LudoRoomPlayer {
  /** Stable logical player ID (persists across reconnects!) */
  id: string;
  name: string;
  color: LudoColor;
  isHost: boolean;
  ready: boolean;
  isAi: boolean;
  /** True when a human disconnected for > 2 minutes and AI took over their seat */
  aiTakeover: boolean;
  connected: boolean;
  /** Index inside LudoState.players once the match has started (null in lobby) */
  seatIndex: number | null;
}

export interface LudoRoomState {
  code: string;
  gameType: 'ludo';
  status: LudoRoomStatus;
  hostPlayerId: string;
  players: LudoRoomPlayer[];
  settings: LudoOnlineSettings;
  createdAt: string;
  /** Epoch ms when the current human turn times out (null when lobby/finished/AI turn) */
  turnDeadlineMs: number | null;
}

export const LUDO_QUICK_CHAT_PRESETS = [
  { id: 'smile', textBn: '😀' },
  { id: 'angry', textBn: '😡' },
  { id: 'clap', textBn: '👏' },
  { id: 'good_move', textBn: 'ভালো চাল!' },
  { id: 'six_again', textBn: 'আবার ছক্কা!' },
  { id: 'watch_out', textBn: 'সাবধান!' },
  { id: 'gg', textBn: 'দারুণ খেলা!' },
] as const;

export type LudoQuickChatPresetId = (typeof LUDO_QUICK_CHAT_PRESETS)[number]['id'];

export interface LudoQuickChatMessage {
  id: string;
  playerId: string;
  playerName: string;
  color: LudoColor;
  presetId: LudoQuickChatPresetId;
  textBn: string;
  timestamp: number;
}

export interface LudoSessionCredentials {
  room: LudoRoomState;
  state: LudoState | null;
  selfPlayerId: string;
  reconnectToken: string;
}

export interface LudoRolledEventPayload {
  room: LudoRoomState;
  state: LudoState;
  roll: LastRollRecord;
  auto: boolean;
  noticeBn?: string;
}

export interface LudoMovedEventPayload {
  room: LudoRoomState;
  state: LudoState;
  move: LudoMoveRecord;
  auto: boolean;
  noticeBn?: string;
}

export interface LudoStateSyncPayload {
  room: LudoRoomState;
  state: LudoState | null;
  noticeBn?: string;
}

export interface LudoClientToServerEvents {
  'ludo:create': (
    payload: { displayName: string },
    ack: (res: SocketAck<LudoSessionCredentials>) => void,
  ) => void;
  'ludo:join': (
    payload: { code: string; displayName: string },
    ack: (res: SocketAck<LudoSessionCredentials>) => void,
  ) => void;
  'ludo:reconnect': (
    payload: { code: string; reconnectToken: string },
    ack: (res: SocketAck<LudoSessionCredentials>) => void,
  ) => void;
  'ludo:toggle_ready': (
    payload: { code: string },
    ack: (res: SocketAck<{ room: LudoRoomState }>) => void,
  ) => void;
  'ludo:update_settings': (
    payload: { code: string; settings: Partial<LudoOnlineSettings> },
    ack: (res: SocketAck<{ room: LudoRoomState }>) => void,
  ) => void;
  'ludo:start': (
    payload: { code: string },
    ack: (res: SocketAck<{ room: LudoRoomState; state: LudoState }>) => void,
  ) => void;
  'ludo:roll_dice': (
    payload: { code: string },
    ack: (res: SocketAck<{ roll: LastRollRecord }>) => void,
  ) => void;
  'ludo:move_token': (
    payload: { code: string; tokenId: number },
    ack: (res: SocketAck<{ move: LudoMoveRecord }>) => void,
  ) => void;
  'ludo:quick_chat': (
    payload: { code: string; presetId: LudoQuickChatPresetId },
    ack: (res: SocketAck<{ sent: true }>) => void,
  ) => void;
  'ludo:leave': (
    payload: { code: string },
    ack: (res: SocketAck<{ left: true }>) => void,
  ) => void;
}

export interface LudoServerToClientEvents {
  'ludo:room_updated': (payload: { room: LudoRoomState; noticeBn?: string }) => void;
  'ludo:match_started': (payload: {
    room: LudoRoomState;
    state: LudoState;
    noticeBn?: string;
  }) => void;
  'ludo:rolled': (payload: LudoRolledEventPayload) => void;
  'ludo:moved': (payload: LudoMovedEventPayload) => void;
  'ludo:state_sync': (payload: LudoStateSyncPayload) => void;
  'ludo:quick_chat': (payload: LudoQuickChatMessage) => void;
  'ludo:closed': (payload: { code: string; reasonBn: string }) => void;
}

export interface GramBanglaClientToServerEvents
  extends PenFightClientToServerEvents,
    LudoClientToServerEvents,
    SholoGutiClientToServerEvents,
    BaghChalClientToServerEvents,
    CarromClientToServerEvents,
    SnakesLaddersClientToServerEvents {}

export interface GramBanglaServerToClientEvents
  extends PenFightServerToClientEvents,
    LudoServerToClientEvents,
    SholoGutiServerToClientEvents,
    BaghChalServerToClientEvents,
    CarromServerToClientEvents,
    SnakesLaddersServerToClientEvents {}

export const LUDO_ONLINE_RULES = {
  ROOM_CODE_LENGTH: 6,
  ROOM_CODE_ALPHABET: 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789',
  ROOM_CODE_REGEX: /^[A-Z0-9]{6}$/,
  DISPLAY_NAME_MIN: 2,
  DISPLAY_NAME_MAX: 20,
  MIN_HUMANS_TO_START: 2,
  MAX_PLAYERS: 4,
  RECONNECT_WINDOW_MS: 120_000,
  TURN_TIMEOUT_MS: 30_000,
  VALID_DIFFICULTIES: ['easy', 'medium', 'hard'] as readonly AiDifficulty[],
  /** Seat assignment order so 2 players sit diagonally opposite (red vs yellow) */
  SEAT_COLOR_ORDER: ['red', 'yellow', 'green', 'blue'] as readonly LudoColor[],
} as const;

export const DEFAULT_LUDO_ONLINE_SETTINGS: LudoOnlineSettings = {
  fillWithAi: false,
  aiDifficulty: 'medium',
};
