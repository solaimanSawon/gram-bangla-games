import type { SocketAck } from './penFightLobby.js';
import type {
  SnakesLaddersColor,
  SnakesLaddersRollRecord,
  SnakesLaddersState,
} from './snakes-ladders/types.js';

export type SnakesLaddersRoomStatus = 'lobby' | 'playing' | 'finished';

export interface SnakesLaddersOnlineSettings {
  fillWithAi: boolean;
  requireSixToStart: boolean;
}

export const DEFAULT_SNAKES_LADDERS_ONLINE_SETTINGS: SnakesLaddersOnlineSettings = {
  fillWithAi: false,
  requireSixToStart: false,
};

export interface SnakesLaddersRoomPlayer {
  id: string;
  name: string;
  color: SnakesLaddersColor;
  isHost: boolean;
  ready: boolean;
  isAi: boolean;
  aiTakeover: boolean;
  connected: boolean;
  seatIndex: number | null;
}

export interface SnakesLaddersRoomState {
  code: string;
  gameType: 'snakes-ladders';
  status: SnakesLaddersRoomStatus;
  hostPlayerId: string;
  players: SnakesLaddersRoomPlayer[];
  settings: SnakesLaddersOnlineSettings;
  createdAt: string;
  turnDeadlineMs: number | null;
  rematchRequestedBy: string[];
}

export interface SnakesLaddersSessionCredentials {
  room: SnakesLaddersRoomState;
  state: SnakesLaddersState | null;
  selfPlayerId: string;
  reconnectToken: string;
}

export interface SnakesLaddersRolledBroadcast {
  room: SnakesLaddersRoomState;
  state: SnakesLaddersState;
  roll: SnakesLaddersRollRecord;
  auto: boolean;
  noticeBn?: string;
}

export const SNAKES_LADDERS_QUICK_CHAT_PRESETS = [
  { id: 'smile', textBn: '😀' },
  { id: 'angry', textBn: '😡' },
  { id: 'clap', textBn: '👏' },
  { id: 'snake_oh', textBn: 'হায় রে সাপ!' },
  { id: 'nice_ladder', textBn: 'দারুণ মই!' },
  { id: 'six_again', textBn: 'আবার ছক্কা!' },
  { id: 'gg', textBn: 'দারুণ খেলা!' },
] as const;

export type SnakesLaddersQuickChatPresetId =
  (typeof SNAKES_LADDERS_QUICK_CHAT_PRESETS)[number]['id'];

export interface SnakesLaddersQuickChatMessage {
  id: string;
  playerId: string;
  playerName: string;
  color: SnakesLaddersColor;
  presetId: SnakesLaddersQuickChatPresetId;
  textBn: string;
  timestamp: number;
}

export const SNAKES_LADDERS_ONLINE_RULES = {
  ROOM_CODE_LENGTH: 6,
  ROOM_CODE_ALPHABET: 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789',
  ROOM_CODE_REGEX: /^[A-Z0-9]{6}$/,
  DISPLAY_NAME_MIN: 2,
  DISPLAY_NAME_MAX: 20,
  MIN_HUMANS_TO_START: 2,
  MAX_PLAYERS: 4,
  RECONNECT_WINDOW_MS: 120_000,
  TURN_TIMEOUT_MS: 30_000,
  SEAT_COLOR_ORDER: ['red', 'green', 'yellow', 'blue'] as readonly SnakesLaddersColor[],
} as const;

export interface SnakesLaddersClientToServerEvents {
  'sl:create': (
    payload: { displayName: string },
    ack: (res: SocketAck<SnakesLaddersSessionCredentials>) => void,
  ) => void;
  'sl:join': (
    payload: { code: string; displayName: string },
    ack: (res: SocketAck<SnakesLaddersSessionCredentials>) => void,
  ) => void;
  'sl:reconnect': (
    payload: { code: string; reconnectToken: string },
    ack: (res: SocketAck<SnakesLaddersSessionCredentials>) => void,
  ) => void;
  'sl:toggle_ready': (
    payload: { code: string },
    ack: (res: SocketAck<{ room: SnakesLaddersRoomState }>) => void,
  ) => void;
  'sl:update_settings': (
    payload: { code: string; settings: Partial<SnakesLaddersOnlineSettings> },
    ack: (res: SocketAck<{ room: SnakesLaddersRoomState }>) => void,
  ) => void;
  'sl:start': (
    payload: { code: string },
    ack: (res: SocketAck<{ room: SnakesLaddersRoomState; state: SnakesLaddersState }>) => void,
  ) => void;
  'sl:roll': (
    payload: { code: string },
    ack: (res: SocketAck<{ roll: SnakesLaddersRollRecord }>) => void,
  ) => void;
  'sl:request_rematch': (
    payload: { code: string },
    ack: (res: SocketAck<{ room: SnakesLaddersRoomState; started: boolean }>) => void,
  ) => void;
  'sl:quick_chat': (
    payload: { code: string; presetId: SnakesLaddersQuickChatPresetId },
    ack: (res: SocketAck<{ sent: true }>) => void,
  ) => void;
  'sl:leave': (
    payload: { code: string },
    ack: (res: SocketAck<{ left: true }>) => void,
  ) => void;
}

export interface SnakesLaddersServerToClientEvents {
  'sl:room_updated': (payload: { room: SnakesLaddersRoomState; noticeBn?: string }) => void;
  'sl:match_started': (payload: {
    room: SnakesLaddersRoomState;
    state: SnakesLaddersState;
    noticeBn?: string;
  }) => void;
  'sl:rolled': (payload: SnakesLaddersRolledBroadcast) => void;
  'sl:state_sync': (payload: {
    room: SnakesLaddersRoomState;
    state: SnakesLaddersState | null;
    noticeBn?: string;
  }) => void;
  'sl:quick_chat': (payload: SnakesLaddersQuickChatMessage) => void;
  'sl:closed': (payload: { code: string; reasonBn: string }) => void;
}
