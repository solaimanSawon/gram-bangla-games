import type { BaghChalMove, BaghChalState, Side as BaghChalSide } from './bagh-chal/types.js';
import type { SocketAck } from './penFightLobby.js';
import type { Player as SholoGutiSide, SholoGutiState } from './sholo-guti/types.js';

export type BoardRoomStatus = 'lobby' | 'playing' | 'finished';

export const BOARD_ONLINE_RULES = {
  ROOM_CODE_LENGTH: 6,
  ROOM_CODE_ALPHABET: 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789',
  ROOM_CODE_REGEX: /^[A-Z0-9]{6}$/,
  DISPLAY_NAME_MIN: 2,
  DISPLAY_NAME_MAX: 20,
  MAX_PLAYERS: 2,
  RECONNECT_WINDOW_MS: 120_000,
  TURN_TIMEOUT_MS: 60_000,
} as const;

export const BOARD_QUICK_CHAT_PRESETS = [
  { id: 'smile', textBn: '😀' },
  { id: 'angry', textBn: '😡' },
  { id: 'clap', textBn: '👏' },
  { id: 'good_move', textBn: 'ভালো চাল!' },
  { id: 'great_strategy', textBn: 'দারুণ কৌশল!' },
  { id: 'watch_out', textBn: 'সাবধান!' },
  { id: 'gg', textBn: 'দারুণ খেলা!' },
] as const;

export type BoardQuickChatPresetId = (typeof BOARD_QUICK_CHAT_PRESETS)[number]['id'];

export interface BoardQuickChatMessage<TSide extends string = string> {
  id: string;
  playerId: string;
  playerName: string;
  side: TSide | null;
  presetId: BoardQuickChatPresetId;
  textBn: string;
  timestamp: number;
}

// =========================================================================
// SHOLO GUTI (১৬ গুটি) ONLINE CONTRACTS
// =========================================================================

export type SholoGutiHostSidePref = 'bottom' | 'top' | 'random';

export interface SholoGutiOnlineSettings {
  hostSide: SholoGutiHostSidePref;
}

export const DEFAULT_SHOLO_GUTI_ONLINE_SETTINGS: SholoGutiOnlineSettings = {
  hostSide: 'bottom',
};

export interface SholoGutiRoomPlayer {
  id: string;
  name: string;
  isHost: boolean;
  ready: boolean;
  side: SholoGutiSide | null;
  isAi: boolean;
  aiTakeover: boolean;
  connected: boolean;
  consecutiveTimeouts: number;
}

export interface SholoGutiRoomState {
  code: string;
  gameType: 'sholo-guti';
  status: BoardRoomStatus;
  hostPlayerId: string;
  players: SholoGutiRoomPlayer[];
  settings: SholoGutiOnlineSettings;
  createdAt: string;
  turnDeadlineMs: number | null;
  timeoutWarningActive: boolean;
  rematchRequestedBy: string[];
}

export interface SholoGutiSessionCredentials {
  room: SholoGutiRoomState;
  state: SholoGutiState | null;
  selfPlayerId: string;
  reconnectToken: string;
}

export interface SholoGutiActionBroadcast {
  room: SholoGutiRoomState;
  state: SholoGutiState;
  actionKind: 'step' | 'jump' | 'end_turn' | 'ai_move' | 'resign';
  auto: boolean;
  noticeBn?: string;
}

export interface SholoGutiClientToServerEvents {
  'sg:create': (
    payload: { displayName: string },
    ack: (res: SocketAck<SholoGutiSessionCredentials>) => void,
  ) => void;
  'sg:join': (
    payload: { code: string; displayName: string },
    ack: (res: SocketAck<SholoGutiSessionCredentials>) => void,
  ) => void;
  'sg:reconnect': (
    payload: { code: string; reconnectToken: string },
    ack: (res: SocketAck<SholoGutiSessionCredentials>) => void,
  ) => void;
  'sg:toggle_ready': (
    payload: { code: string },
    ack: (res: SocketAck<{ room: SholoGutiRoomState }>) => void,
  ) => void;
  'sg:update_settings': (
    payload: { code: string; settings: Partial<SholoGutiOnlineSettings> },
    ack: (res: SocketAck<{ room: SholoGutiRoomState }>) => void,
  ) => void;
  'sg:start': (
    payload: { code: string },
    ack: (res: SocketAck<{ room: SholoGutiRoomState; state: SholoGutiState }>) => void,
  ) => void;
  'sg:step': (
    payload: { code: string; from: number; to: number },
    ack: (res: SocketAck<{ state: SholoGutiState }>) => void,
  ) => void;
  'sg:jump': (
    payload: { code: string; from: number; to: number },
    ack: (res: SocketAck<{ state: SholoGutiState }>) => void,
  ) => void;
  'sg:end_turn': (
    payload: { code: string },
    ack: (res: SocketAck<{ state: SholoGutiState }>) => void,
  ) => void;
  'sg:resign': (
    payload: { code: string },
    ack: (res: SocketAck<{ state: SholoGutiState }>) => void,
  ) => void;
  'sg:request_rematch': (
    payload: { code: string },
    ack: (res: SocketAck<{ room: SholoGutiRoomState; started: boolean }>) => void,
  ) => void;
  'sg:quick_chat': (
    payload: { code: string; presetId: BoardQuickChatPresetId },
    ack: (res: SocketAck<{ sent: true }>) => void,
  ) => void;
  'sg:leave': (
    payload: { code: string },
    ack: (res: SocketAck<{ left: true }>) => void,
  ) => void;
}

export interface SholoGutiServerToClientEvents {
  'sg:room_updated': (payload: { room: SholoGutiRoomState; noticeBn?: string }) => void;
  'sg:match_started': (payload: {
    room: SholoGutiRoomState;
    state: SholoGutiState;
    noticeBn?: string;
  }) => void;
  'sg:moved': (payload: SholoGutiActionBroadcast) => void;
  'sg:state_sync': (payload: {
    room: SholoGutiRoomState;
    state: SholoGutiState | null;
    noticeBn?: string;
  }) => void;
  'sg:timeout_warning': (payload: {
    room: SholoGutiRoomState;
    playerId: string;
    noticeBn: string;
  }) => void;
  'sg:quick_chat': (payload: BoardQuickChatMessage<SholoGutiSide>) => void;
  'sg:closed': (payload: { code: string; reasonBn: string }) => void;
}

// =========================================================================
// BAGH-CHAL (বাঘ-ছাগল) ONLINE CONTRACTS
// =========================================================================

export type BaghChalHostSidePref = 'goat' | 'tiger' | 'random';

export interface BaghChalOnlineSettings {
  hostSide: BaghChalHostSidePref;
}

export const DEFAULT_BAGH_CHAL_ONLINE_SETTINGS: BaghChalOnlineSettings = {
  hostSide: 'goat',
};

export interface BaghChalRoomPlayer {
  id: string;
  name: string;
  isHost: boolean;
  ready: boolean;
  side: BaghChalSide | null;
  isAi: boolean;
  aiTakeover: boolean;
  connected: boolean;
  consecutiveTimeouts: number;
}

export interface BaghChalRoomState {
  code: string;
  gameType: 'bagh-chal';
  status: BoardRoomStatus;
  hostPlayerId: string;
  players: BaghChalRoomPlayer[];
  settings: BaghChalOnlineSettings;
  createdAt: string;
  turnDeadlineMs: number | null;
  timeoutWarningActive: boolean;
  rematchRequestedBy: string[];
}

export interface BaghChalSessionCredentials {
  room: BaghChalRoomState;
  state: BaghChalState | null;
  selfPlayerId: string;
  reconnectToken: string;
}

export interface BaghChalActionBroadcast {
  room: BaghChalRoomState;
  state: BaghChalState;
  move?: BaghChalMove;
  actionKind: 'move' | 'ai_move' | 'resign';
  auto: boolean;
  noticeBn?: string;
}

export interface BaghChalClientToServerEvents {
  'bc:create': (
    payload: { displayName: string },
    ack: (res: SocketAck<BaghChalSessionCredentials>) => void,
  ) => void;
  'bc:join': (
    payload: { code: string; displayName: string },
    ack: (res: SocketAck<BaghChalSessionCredentials>) => void,
  ) => void;
  'bc:reconnect': (
    payload: { code: string; reconnectToken: string },
    ack: (res: SocketAck<BaghChalSessionCredentials>) => void,
  ) => void;
  'bc:toggle_ready': (
    payload: { code: string },
    ack: (res: SocketAck<{ room: BaghChalRoomState }>) => void,
  ) => void;
  'bc:update_settings': (
    payload: { code: string; settings: Partial<BaghChalOnlineSettings> },
    ack: (res: SocketAck<{ room: BaghChalRoomState }>) => void,
  ) => void;
  'bc:start': (
    payload: { code: string },
    ack: (res: SocketAck<{ room: BaghChalRoomState; state: BaghChalState }>) => void,
  ) => void;
  'bc:move': (
    payload: { code: string; move: BaghChalMove },
    ack: (res: SocketAck<{ state: BaghChalState }>) => void,
  ) => void;
  'bc:resign': (
    payload: { code: string },
    ack: (res: SocketAck<{ state: BaghChalState }>) => void,
  ) => void;
  'bc:request_rematch': (
    payload: { code: string },
    ack: (res: SocketAck<{ room: BaghChalRoomState; started: boolean }>) => void,
  ) => void;
  'bc:quick_chat': (
    payload: { code: string; presetId: BoardQuickChatPresetId },
    ack: (res: SocketAck<{ sent: true }>) => void,
  ) => void;
  'bc:leave': (
    payload: { code: string },
    ack: (res: SocketAck<{ left: true }>) => void,
  ) => void;
}

export interface BaghChalServerToClientEvents {
  'bc:room_updated': (payload: { room: BaghChalRoomState; noticeBn?: string }) => void;
  'bc:match_started': (payload: {
    room: BaghChalRoomState;
    state: BaghChalState;
    noticeBn?: string;
  }) => void;
  'bc:moved': (payload: BaghChalActionBroadcast) => void;
  'bc:state_sync': (payload: {
    room: BaghChalRoomState;
    state: BaghChalState | null;
    noticeBn?: string;
  }) => void;
  'bc:timeout_warning': (payload: {
    room: BaghChalRoomState;
    playerId: string;
    noticeBn: string;
  }) => void;
  'bc:quick_chat': (payload: BoardQuickChatMessage<BaghChalSide>) => void;
  'bc:closed': (payload: { code: string; reasonBn: string }) => void;
}
