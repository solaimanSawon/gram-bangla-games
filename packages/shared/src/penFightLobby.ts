import type { MatchState, PhysicsEvent, PlayerIndex, ShotInput } from './pen-fight/types.js';

export type PenFightArenaOption = 'open' | 'rails' | 'quick';

export type PenFightWinScoreOption = 2 | 3 | 4;

export type PenFightRoomStatus = 'lobby' | 'started' | 'finished';

export interface PenFightLobbySettings {
  arena: PenFightArenaOption;
  eraserEnabled: boolean;
  winScore: PenFightWinScoreOption;
}

export interface PenFightLobbyPlayer {
  /** Stable logical player ID (persists across reconnects) */
  id: string;
  name: string;
  isHost: boolean;
  ready: boolean;
  playerNumber: 1 | 2;
  connected?: boolean;
  isAi?: boolean;
  aiTakeover?: boolean;
}

export type PenFightMatchEndReason = 'score' | 'resignation' | 'forfeit' | null;

export interface PenFightRoomState {
  code: string;
  gameType?: 'pen-fight';
  status: PenFightRoomStatus;
  hostId: string;
  players: PenFightLobbyPlayer[];
  settings: PenFightLobbySettings;
  createdAt: string;
  /** Epoch ms when the 45-second shot timer expires (null when lobby/finished/paused) */
  shotDeadlineMs?: number | null;
  /** True during the final 15 seconds warning window */
  shotWarningActive?: boolean;
  /** True when a player has been disconnected >2 min and the remaining player must pick forfeit vs AI */
  disconnectChoicePending?: boolean;
  disconnectedPlayerName?: string | null;
  rematchRequestedBy?: string[];
  winnerIndex?: PlayerIndex | null;
  winReason?: PenFightMatchEndReason;
}

export interface PenFightMatchStartPayload {
  roomCode: string;
  seed: number;
  settings: PenFightLobbySettings;
  players: [
    { id: string; name: string; playerNumber: 1 },
    { id: string; name: string; playerNumber: 2 },
  ];
  firstPlayerNumber: 1 | 2;
  firstPlayerId: string;
  firstPlayerName: string;
  /** Phase 9 authoritative initial match state + hash */
  room: PenFightRoomState;
  state: MatchState;
  stateHash: string;
}

export interface PenFightSessionCredentials {
  room: PenFightRoomState;
  selfId: string;
  reconnectToken: string;
  state: MatchState | null;
  stateHash: string | null;
}

export interface PenFightShotPayload {
  grabLocalOffset: number;
  angle: number;
  power: number;
}

export interface PenFightShotResultPayload {
  room: PenFightRoomState;
  shot: ShotInput;
  /** Authoritative settled post-shot state (for hash verify & silent resync) */
  finalState: MatchState;
  stateHash: string;
  events: PhysicsEvent[];
  autoAi: boolean;
  noticeBn?: string;
}

export interface PenFightTurnTimeoutPayload {
  room: PenFightRoomState;
  state: MatchState;
  stateHash: string;
  noticeBn: string;
}

export interface PenFightStateSyncPayload {
  room: PenFightRoomState;
  state: MatchState | null;
  stateHash: string | null;
  noticeBn?: string;
}

export const PEN_FIGHT_QUICK_CHAT_PRESETS = [
  { id: 'smile', textBn: '😀' },
  { id: 'angry', textBn: '😡' },
  { id: 'clap', textBn: '👏' },
  { id: 'great_shot', textBn: 'দারুণ শট!' },
  { id: 'close_save', textBn: 'অল্পের জন্য বাঁচল!' },
  { id: 'watch_out', textBn: 'সাবধান!' },
  { id: 'gg', textBn: 'দারুণ খেলা!' },
] as const;

export type PenFightQuickChatPresetId = (typeof PEN_FIGHT_QUICK_CHAT_PRESETS)[number]['id'];

export interface PenFightQuickChatMessage {
  id: string;
  playerId: string;
  playerName: string;
  playerNumber: 1 | 2;
  presetId: PenFightQuickChatPresetId;
  textBn: string;
  timestamp: number;
}

export type PenFightDisconnectDecision = 'forfeit_win' | 'ai_takeover';

export type SocketAck<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export interface PenFightClientToServerEvents {
  'room:create': (
    payload: { displayName: string },
    ack: (res: SocketAck<PenFightSessionCredentials>) => void,
  ) => void;
  'room:join': (
    payload: { code: string; displayName: string },
    ack: (res: SocketAck<PenFightSessionCredentials>) => void,
  ) => void;
  'room:toggle_ready': (
    payload: { code: string },
    ack: (res: SocketAck<{ room: PenFightRoomState }>) => void,
  ) => void;
  'room:update_settings': (
    payload: { code: string; settings: Partial<PenFightLobbySettings> },
    ack: (res: SocketAck<{ room: PenFightRoomState }>) => void,
  ) => void;
  'room:start': (
    payload: { code: string },
    ack: (res: SocketAck<{ matchStart: PenFightMatchStartPayload }>) => void,
  ) => void;
  'room:leave': (
    payload: { code: string },
    ack: (res: SocketAck<{ left: true }>) => void,
  ) => void;
  'pf:reconnect': (
    payload: { code: string; reconnectToken: string },
    ack: (res: SocketAck<PenFightSessionCredentials>) => void,
  ) => void;
  'pf:shoot': (
    payload: { code: string; shot: PenFightShotPayload },
    ack: (res: SocketAck<{ stateHash: string }>) => void,
  ) => void;
  'pf:resign': (
    payload: { code: string },
    ack: (res: SocketAck<{ room: PenFightRoomState }>) => void,
  ) => void;
  'pf:request_rematch': (
    payload: { code: string },
    ack: (res: SocketAck<{ room: PenFightRoomState; started: boolean }>) => void,
  ) => void;
  'pf:resolve_disconnect': (
    payload: { code: string; decision: PenFightDisconnectDecision },
    ack: (res: SocketAck<{ room: PenFightRoomState }>) => void,
  ) => void;
  'pf:quick_chat': (
    payload: { code: string; presetId: PenFightQuickChatPresetId },
    ack: (res: SocketAck<{ sent: true }>) => void,
  ) => void;
}

export interface PenFightServerToClientEvents {
  'room:updated': (payload: { room: PenFightRoomState; noticeBn?: string }) => void;
  'room:match_starting': (payload: PenFightMatchStartPayload) => void;
  'room:closed': (payload: { code: string; reasonBn: string }) => void;
  'pf:shot_result': (payload: PenFightShotResultPayload) => void;
  'pf:turn_timeout': (payload: PenFightTurnTimeoutPayload) => void;
  'pf:timer_warning': (payload: { room: PenFightRoomState; noticeBn: string }) => void;
  'pf:disconnect_expired': (payload: { room: PenFightRoomState; noticeBn: string }) => void;
  'pf:state_sync': (payload: PenFightStateSyncPayload) => void;
  'pf:quick_chat': (payload: PenFightQuickChatMessage) => void;
}

export const PEN_FIGHT_LOBBY_RULES = {
  ROOM_CODE_LENGTH: 6,
  ROOM_CODE_ALPHABET: 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789',
  ROOM_CODE_REGEX: /^[A-Z0-9]{6}$/,
  DISPLAY_NAME_MIN: 2,
  DISPLAY_NAME_MAX: 20,
  MAX_PLAYERS: 2,
  RECONNECT_WINDOW_MS: 120_000,
  SHOT_TIMEOUT_MS: 45_000,
  SHOT_WARNING_REMAINING_MS: 15_000,
  MIN_SHOT_POWER: 0.02,
  MAX_SHOT_POWER: 1.0,
  MAX_GRAB_OFFSET: 70, // PEN_LENGTH / 2
  VALID_ARENAS: ['open', 'rails', 'quick'] as readonly PenFightArenaOption[],
  VALID_WIN_SCORES: [2, 3, 4] as readonly PenFightWinScoreOption[],
} as const;

export const DEFAULT_PEN_FIGHT_LOBBY_SETTINGS: PenFightLobbySettings = {
  arena: 'open',
  eraserEnabled: true,
  winScore: 3,
};

export const PEN_FIGHT_ARENA_LABELS_BN: Record<PenFightArenaOption, string> = {
  open: 'খোলা ডেস্ক',
  rails: 'রেল গার্ড',
  quick: 'দ্রুত ক্লাসিক',
};
