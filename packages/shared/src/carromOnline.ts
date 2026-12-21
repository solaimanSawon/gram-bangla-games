import type {
  CarromEvent,
  CarromPlayerIndex,
  CarromShotInput,
  CarromState,
} from './carrom/types.js';
import type { SocketAck } from './penFightLobby.js';

export type CarromTotalBoardsOption = 1 | 3;

export type CarromRoomStatus = 'lobby' | 'started' | 'finished';

export type CarromMatchEndReason = 'score' | 'resignation' | 'forfeit' | null;

export type CarromDisconnectDecision = 'forfeit_win' | 'ai_takeover';

export interface CarromOnlineSettings {
  totalBoards: CarromTotalBoardsOption;
  queenPointsEnabled: boolean;
}

export const DEFAULT_CARROM_ONLINE_SETTINGS: CarromOnlineSettings = {
  totalBoards: 3,
  queenPointsEnabled: true,
};

export interface CarromOnlinePlayer {
  /** Stable logical player ID (persists across reconnects) */
  id: string;
  name: string;
  isHost: boolean;
  ready: boolean;
  /** 1 = White / bottom baseline (index 0), 2 = Black / top baseline (index 1, rotated view) */
  playerNumber: 1 | 2;
  connected: boolean;
  isAi: boolean;
  aiTakeover: boolean;
}

export interface CarromRoomState {
  code: string;
  gameType: 'carrom';
  status: CarromRoomStatus;
  hostId: string;
  players: CarromOnlinePlayer[];
  settings: CarromOnlineSettings;
  createdAt: string;
  /** Epoch ms when the 45-second shot timer expires (null when lobby/finished/paused) */
  shotDeadlineMs: number | null;
  /** True during the final 15-second warning window */
  shotWarningActive: boolean;
  /** True when a player has been disconnected >2 min and opponent must choose forfeit vs AI */
  disconnectChoicePending: boolean;
  disconnectedPlayerName: string | null;
  rematchRequestedBy: string[];
  winnerIndex: CarromPlayerIndex | 'draw' | null;
  winReason: CarromMatchEndReason;
}

export interface CarromMatchStartPayload {
  roomCode: string;
  seed: number;
  settings: CarromOnlineSettings;
  firstPlayerNumber: 1 | 2;
  firstPlayerId: string;
  firstPlayerName: string;
  room: CarromRoomState;
  state: CarromState;
  stateHash: string;
}

export interface CarromSessionCredentials {
  room: CarromRoomState;
  selfId: string;
  reconnectToken: string;
  state: CarromState | null;
  stateHash: string | null;
}

export interface CarromShotPayload {
  strikerX: number;
  angle: number;
  power: number;
}

export interface CarromShotResultPayload {
  room: CarromRoomState;
  shot: CarromShotInput;
  /** Authoritative settled post-shot state for hash verification & silent resync */
  finalState: CarromState;
  stateHash: string;
  events: CarromEvent[];
  autoAi: boolean;
  noticeBn?: string;
}

export interface CarromTurnTimeoutPayload {
  room: CarromRoomState;
  state: CarromState;
  stateHash: string;
  noticeBn: string;
}

export interface CarromStateSyncPayload {
  room: CarromRoomState;
  state: CarromState | null;
  stateHash: string | null;
  noticeBn?: string;
}

export const CARROM_QUICK_CHAT_PRESETS = [
  { id: 'smile', textBn: '😀' },
  { id: 'angry', textBn: '😡' },
  { id: 'clap', textBn: '👏' },
  { id: 'great_shot', textBn: 'দারুণ শট!' },
  { id: 'watch_queen', textBn: 'রানি সাবধান!' },
  { id: 'nice_cover', textBn: 'দারুণ কভার!' },
  { id: 'gg', textBn: 'দারুণ খেলা!' },
] as const;

export type CarromQuickChatPresetId = (typeof CARROM_QUICK_CHAT_PRESETS)[number]['id'];

export interface CarromQuickChatMessage {
  id: string;
  playerId: string;
  playerName: string;
  presetId: CarromQuickChatPresetId;
  textBn: string;
  timestamp: number;
}

export const CARROM_ONLINE_RULES = {
  ROOM_CODE_LENGTH: 6,
  ROOM_CODE_ALPHABET: 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789',
  ROOM_CODE_REGEX: /^[A-Z0-9]{6}$/,
  DISPLAY_NAME_MIN: 2,
  DISPLAY_NAME_MAX: 20,
  MAX_PLAYERS: 2,
  VALID_TOTAL_BOARDS: [1, 3] as readonly CarromTotalBoardsOption[],
  SHOT_TIMEOUT_MS: 45_000,
  SHOT_WARNING_REMAINING_MS: 15_000,
  RECONNECT_WINDOW_MS: 120_000,
  BOARD_END_AUTO_ADVANCE_MS: 3_500,
} as const;

export interface CarromClientToServerEvents {
  'cr:create': (
    payload: { displayName: string },
    ack: (res: SocketAck<CarromSessionCredentials>) => void,
  ) => void;
  'cr:join': (
    payload: { code: string; displayName: string },
    ack: (res: SocketAck<CarromSessionCredentials>) => void,
  ) => void;
  'cr:reconnect': (
    payload: { code: string; reconnectToken: string },
    ack: (res: SocketAck<CarromSessionCredentials>) => void,
  ) => void;
  'cr:toggle_ready': (
    payload: { code: string },
    ack: (res: SocketAck<{ room: CarromRoomState }>) => void,
  ) => void;
  'cr:update_settings': (
    payload: { code: string; settings: Partial<CarromOnlineSettings> },
    ack: (res: SocketAck<{ room: CarromRoomState }>) => void,
  ) => void;
  'cr:start': (
    payload: { code: string },
    ack: (res: SocketAck<{ matchStart: CarromMatchStartPayload }>) => void,
  ) => void;
  'cr:shoot': (
    payload: { code: string; shot: CarromShotPayload },
    ack: (res: SocketAck<{ stateHash: string }>) => void,
  ) => void;
  'cr:next_board': (
    payload: { code: string },
    ack: (res: SocketAck<{ room: CarromRoomState }>) => void,
  ) => void;
  'cr:resign': (
    payload: { code: string },
    ack: (res: SocketAck<{ room: CarromRoomState }>) => void,
  ) => void;
  'cr:request_rematch': (
    payload: { code: string },
    ack: (res: SocketAck<{ room: CarromRoomState; started: boolean }>) => void,
  ) => void;
  'cr:resolve_disconnect': (
    payload: { code: string; decision: CarromDisconnectDecision },
    ack: (res: SocketAck<{ room: CarromRoomState }>) => void,
  ) => void;
  'cr:quick_chat': (
    payload: { code: string; presetId: CarromQuickChatPresetId },
    ack: (res: SocketAck<{ sent: true }>) => void,
  ) => void;
  'cr:leave': (
    payload: { code: string },
    ack: (res: SocketAck<{ left: true }>) => void,
  ) => void;
}

export interface CarromServerToClientEvents {
  'cr:room_updated': (payload: { room: CarromRoomState; noticeBn?: string }) => void;
  'cr:match_started': (payload: CarromMatchStartPayload) => void;
  'cr:shot_result': (payload: CarromShotResultPayload) => void;
  'cr:turn_timeout': (payload: CarromTurnTimeoutPayload) => void;
  'cr:timer_warning': (payload: { room: CarromRoomState; noticeBn: string }) => void;
  'cr:disconnect_expired': (payload: { room: CarromRoomState; noticeBn: string }) => void;
  'cr:state_sync': (payload: CarromStateSyncPayload) => void;
  'cr:quick_chat': (payload: CarromQuickChatMessage) => void;
  'cr:closed': (payload: { code: string; reasonBn: string }) => void;
}
