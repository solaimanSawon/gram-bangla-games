export type PenFightArenaOption = 'open' | 'rails' | 'quick';

export type PenFightWinScoreOption = 2 | 3 | 4;

export type PenFightRoomStatus = 'lobby' | 'started';

export interface PenFightLobbySettings {
  arena: PenFightArenaOption;
  eraserEnabled: boolean;
  winScore: PenFightWinScoreOption;
}

export interface PenFightLobbyPlayer {
  id: string;
  name: string;
  isHost: boolean;
  ready: boolean;
  playerNumber: 1 | 2;
}

export interface PenFightRoomState {
  code: string;
  gameType?: 'pen-fight';
  status: PenFightRoomStatus;
  hostId: string;
  players: PenFightLobbyPlayer[];
  settings: PenFightLobbySettings;
  createdAt: string;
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
}

export type SocketAck<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export interface PenFightClientToServerEvents {
  'room:create': (
    payload: { displayName: string },
    ack: (res: SocketAck<{ room: PenFightRoomState; selfId: string }>) => void,
  ) => void;
  'room:join': (
    payload: { code: string; displayName: string },
    ack: (res: SocketAck<{ room: PenFightRoomState; selfId: string }>) => void,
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
}

export interface PenFightServerToClientEvents {
  'room:updated': (payload: { room: PenFightRoomState; noticeBn?: string }) => void;
  'room:match_starting': (payload: PenFightMatchStartPayload) => void;
  'room:closed': (payload: { code: string; reasonBn: string }) => void;
}

export const PEN_FIGHT_LOBBY_RULES = {
  ROOM_CODE_LENGTH: 6,
  ROOM_CODE_ALPHABET: 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789',
  ROOM_CODE_REGEX: /^[A-Z0-9]{6}$/,
  DISPLAY_NAME_MIN: 2,
  DISPLAY_NAME_MAX: 20,
  MAX_PLAYERS: 2,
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
