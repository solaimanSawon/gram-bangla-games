import crypto from 'node:crypto';
import {
  DEFAULT_PEN_FIGHT_LOBBY_SETTINGS,
  PEN_FIGHT_LOBBY_RULES,
  PEN_FIGHT_QUICK_CHAT_PRESETS,
  type PenFightArenaOption,
  type PenFightDisconnectDecision,
  type PenFightLobbyPlayer,
  type PenFightLobbySettings,
  type PenFightMatchEndReason,
  type PenFightMatchStartPayload,
  type PenFightQuickChatMessage,
  type PenFightQuickChatPresetId,
  type PenFightRoomState,
  type PenFightSessionCredentials,
  type PenFightShotResultPayload,
  type PenFightStateSyncPayload,
  type PenFightTurnTimeoutPayload,
  type PenFightWinScoreOption,
} from '@gram-bangla/shared';
import {
  computeMatchStateHash,
  createMatchState,
  planAiShotForPlayer,
  simulateShotToSettle,
  type MatchState,
  type PlayerIndex,
  type ShotInput,
} from '@gram-bangla/shared/pen-fight';
import { RoomRegistry } from './roomRegistry.js';

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

interface InternalPfPlayer extends PenFightLobbyPlayer {
  socketId: string | null;
  reconnectToken: string;
  disconnectTimer: NodeJS.Timeout | null;
  lastChatAt: number;
}

interface InternalPfRoom {
  code: string;
  status: 'lobby' | 'started' | 'finished';
  hostId: string;
  players: InternalPfPlayer[];
  settings: PenFightLobbySettings;
  createdAt: string;
  state: MatchState | null;
  stateHash: string | null;
  lastFirstTurn: PlayerIndex;
  shotDeadlineMs: number | null;
  shotWarningActive: boolean;
  disconnectChoicePending: boolean;
  disconnectedPlayerId: string | null;
  disconnectedPlayerName: string | null;
  rematchRequestedBy: string[];
  winnerIndex: PlayerIndex | null;
  winReason: PenFightMatchEndReason;
  shotWarningTimer: NodeJS.Timeout | null;
  shotTimeoutTimer: NodeJS.Timeout | null;
  aiTimer: NodeJS.Timeout | null;
}

export interface PenFightRoomCallbacks {
  onRoomUpdated?: (code: string, payload: { room: PenFightRoomState; noticeBn?: string }) => void;
  onMatchStarting?: (code: string, payload: PenFightMatchStartPayload) => void;
  onShotResult?: (code: string, payload: PenFightShotResultPayload) => void;
  onTurnTimeout?: (code: string, payload: PenFightTurnTimeoutPayload) => void;
  onTimerWarning?: (code: string, payload: { room: PenFightRoomState; noticeBn: string }) => void;
  onDisconnectExpired?: (code: string, payload: { room: PenFightRoomState; noticeBn: string }) => void;
  onStateSync?: (code: string, payload: PenFightStateSyncPayload) => void;
  onClosed?: (code: string, payload: { code: string; reasonBn: string }) => void;
}

export interface PenFightRoomManagerOptions {
  registry?: RoomRegistry;
  callbacks?: PenFightRoomCallbacks;
  shotTimeoutMs?: number;
  shotWarningRemainingMs?: number;
  reconnectWindowMs?: number;
  aiActionDelayMs?: number;
}

export interface LeaveOutcome {
  roomCode: string;
  closed: boolean;
  reasonBn?: string;
  updatedRoom?: PenFightRoomState;
  state?: MatchState | null;
  stateHash?: string | null;
  noticeBn?: string;
}

const PRESET_MAP = new Map<string, { id: PenFightQuickChatPresetId; textBn: string }>(
  PEN_FIGHT_QUICK_CHAT_PRESETS.map((p) => [p.id, p]),
);

function sanitizeDisplayName(raw: unknown): Result<string> {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'সঠিক নাম লিখুন।' };
  }
  const cleaned = raw.replace(/[\r\n\t\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (
    cleaned.length < PEN_FIGHT_LOBBY_RULES.DISPLAY_NAME_MIN ||
    cleaned.length > PEN_FIGHT_LOBBY_RULES.DISPLAY_NAME_MAX
  ) {
    return {
      ok: false,
      error: 'নাম কমপক্ষে ২ অক্ষর এবং সর্বোচ্চ ২০ অক্ষরের হতে হবে।',
    };
  }
  return { ok: true, data: cleaned };
}

function sanitizeRoomCode(raw: unknown): Result<string> {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'রুম কোড অবশ্যই ৬ অক্ষরের হতে হবে।' };
  }
  const normalized = raw.trim().toUpperCase();
  if (!PEN_FIGHT_LOBBY_RULES.ROOM_CODE_REGEX.test(normalized)) {
    return {
      ok: false,
      error: 'রুম কোড অবশ্যই ৬ অক্ষরের (ইংরেজি অক্ষর ও সংখ্যা) হতে হবে।',
    };
  }
  return { ok: true, data: normalized };
}

function validateSettingsPatch(raw: unknown): Result<Partial<PenFightLobbySettings>> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ok: false, error: 'সেটিংসের তথ্য সঠিক নয়।' };
  }
  const input = raw as Record<string, unknown>;
  const patch: Partial<PenFightLobbySettings> = {};
  const allowedKeys = new Set(['arena', 'eraserEnabled', 'winScore']);

  for (const key of Object.keys(input)) {
    if (!allowedKeys.has(key)) {
      return { ok: false, error: 'অবৈধ সেটিংস পাঠানো হয়েছে।' };
    }
  }

  if ('arena' in input) {
    if (
      typeof input.arena !== 'string' ||
      !PEN_FIGHT_LOBBY_RULES.VALID_ARENAS.includes(input.arena as PenFightArenaOption)
    ) {
      return { ok: false, error: 'ডেস্কের ধরন সঠিক নয়।' };
    }
    patch.arena = input.arena as PenFightArenaOption;
  }

  if ('eraserEnabled' in input) {
    if (typeof input.eraserEnabled !== 'boolean') {
      return { ok: false, error: 'রাবার সেটিংস সঠিক নয়।' };
    }
    patch.eraserEnabled = input.eraserEnabled;
  }

  if ('winScore' in input) {
    if (
      typeof input.winScore !== 'number' ||
      !PEN_FIGHT_LOBBY_RULES.VALID_WIN_SCORES.includes(input.winScore as PenFightWinScoreOption)
    ) {
      return { ok: false, error: 'জয়ের লক্ষ্য (২, ৩ বা ৪) সঠিক নয়।' };
    }
    patch.winScore = input.winScore as PenFightWinScoreOption;
  }

  if (Object.keys(patch).length === 0) {
    return { ok: false, error: 'পরিবর্তনের জন্য কোনো বৈধ সেটিংস পাওয়া যায়নি।' };
  }

  return { ok: true, data: patch };
}

function validateShotPayload(
  raw: unknown,
  turn: PlayerIndex,
): Result<ShotInput> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ok: false, error: 'শটের তথ্য সঠিক নয়।' };
  }
  const obj = raw as Record<string, unknown>;
  const grabLocalOffset = obj.grabLocalOffset;
  const angle = obj.angle;
  const power = obj.power;

  if (
    typeof grabLocalOffset !== 'number' ||
    !Number.isFinite(grabLocalOffset) ||
    Math.abs(grabLocalOffset) > PEN_FIGHT_LOBBY_RULES.MAX_GRAB_OFFSET + 0.001
  ) {
    return { ok: false, error: 'কলম ধরার অবস্থান বৈধ সীমার বাইরে।' };
  }

  if (typeof angle !== 'number' || !Number.isFinite(angle)) {
    return { ok: false, error: 'শটের কোণ সঠিক নয়।' };
  }

  if (
    typeof power !== 'number' ||
    !Number.isFinite(power) ||
    power < PEN_FIGHT_LOBBY_RULES.MIN_SHOT_POWER ||
    power > PEN_FIGHT_LOBBY_RULES.MAX_SHOT_POWER
  ) {
    return { ok: false, error: 'শটের শক্তি বৈধ সীমার বাইরে (০.০২ থেকে ১.০)।' };
  }

  return {
    ok: true,
    data: {
      turn,
      grabLocalOffset: Math.max(
        -PEN_FIGHT_LOBBY_RULES.MAX_GRAB_OFFSET,
        Math.min(PEN_FIGHT_LOBBY_RULES.MAX_GRAB_OFFSET, grabLocalOffset),
      ),
      angle,
      power,
    },
  };
}

function safeTokenEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function toPublicPlayer(p: InternalPfPlayer): PenFightLobbyPlayer {
  return {
    id: p.id,
    name: p.name,
    isHost: p.isHost,
    ready: p.ready,
    playerNumber: p.playerNumber,
    connected: p.connected,
    isAi: p.isAi,
    aiTakeover: p.aiTakeover,
  };
}

function toPublicRoom(room: InternalPfRoom): PenFightRoomState {
  return {
    code: room.code,
    gameType: 'pen-fight',
    status: room.status,
    hostId: room.hostId,
    players: room.players.map(toPublicPlayer),
    settings: { ...room.settings },
    createdAt: room.createdAt,
    shotDeadlineMs: room.shotDeadlineMs,
    shotWarningActive: room.shotWarningActive,
    disconnectChoicePending: room.disconnectChoicePending,
    disconnectedPlayerName: room.disconnectedPlayerName,
    rematchRequestedBy: [...room.rematchRequestedBy],
    winnerIndex: room.winnerIndex,
    winReason: room.winReason,
  };
}

function cloneState(state: MatchState | null): MatchState | null {
  return state ? structuredClone(state) : null;
}

/**
 * Authoritative in-memory room & deterministic shot-sync manager for Online Pen Fight (Phase 9).
 */
export class PenFightRoomManager {
  private readonly rooms = new Map<string, InternalPfRoom>();
  private readonly socketToSession = new Map<string, { code: string; playerId: string }>();
  private readonly registry: RoomRegistry;
  private readonly callbacks: PenFightRoomCallbacks;
  private readonly shotTimeoutMs: number;
  private readonly shotWarningRemainingMs: number;
  private readonly reconnectWindowMs: number;
  private readonly aiActionDelayMs: number;

  constructor(optionsOrRegistry: PenFightRoomManagerOptions | RoomRegistry = {}) {
    if (optionsOrRegistry instanceof RoomRegistry) {
      this.registry = optionsOrRegistry;
      this.callbacks = {};
      this.shotTimeoutMs = PEN_FIGHT_LOBBY_RULES.SHOT_TIMEOUT_MS;
      this.shotWarningRemainingMs = PEN_FIGHT_LOBBY_RULES.SHOT_WARNING_REMAINING_MS;
      this.reconnectWindowMs = PEN_FIGHT_LOBBY_RULES.RECONNECT_WINDOW_MS;
      this.aiActionDelayMs = 1100;
    } else {
      this.registry = optionsOrRegistry.registry ?? new RoomRegistry();
      this.callbacks = optionsOrRegistry.callbacks ?? {};
      this.shotTimeoutMs = optionsOrRegistry.shotTimeoutMs ?? PEN_FIGHT_LOBBY_RULES.SHOT_TIMEOUT_MS;
      this.shotWarningRemainingMs =
        optionsOrRegistry.shotWarningRemainingMs ?? PEN_FIGHT_LOBBY_RULES.SHOT_WARNING_REMAINING_MS;
      this.reconnectWindowMs =
        optionsOrRegistry.reconnectWindowMs ?? PEN_FIGHT_LOBBY_RULES.RECONNECT_WINDOW_MS;
      this.aiActionDelayMs = optionsOrRegistry.aiActionDelayMs ?? 1100;
    }
  }

  public getRoomCodeForSocket(socketId: string): string | undefined {
    return this.socketToSession.get(socketId)?.code;
  }

  public getRoomSnapshot(code: string): {
    room: PenFightRoomState;
    state: MatchState | null;
    stateHash: string | null;
  } | null {
    const room = this.rooms.get(code.trim().toUpperCase());
    if (!room) return null;
    return {
      room: toPublicRoom(room),
      state: cloneState(room.state),
      stateHash: room.stateHash,
    };
  }

  private clearTurnAndAiTimers(room: InternalPfRoom): void {
    if (room.shotWarningTimer) {
      clearTimeout(room.shotWarningTimer);
      room.shotWarningTimer = null;
    }
    if (room.shotTimeoutTimer) {
      clearTimeout(room.shotTimeoutTimer);
      room.shotTimeoutTimer = null;
    }
    if (room.aiTimer) {
      clearTimeout(room.aiTimer);
      room.aiTimer = null;
    }
    room.shotDeadlineMs = null;
  }

  private clearAllRoomTimers(room: InternalPfRoom): void {
    this.clearTurnAndAiTimers(room);
    for (const p of room.players) {
      if (p.disconnectTimer) {
        clearTimeout(p.disconnectTimer);
        p.disconnectTimer = null;
      }
    }
  }

  public dispose(): void {
    for (const room of this.rooms.values()) {
      this.clearAllRoomTimers(room);
      this.registry.unregister(room.code);
    }
    this.rooms.clear();
    this.socketToSession.clear();
  }

  public createRoom(
    socketId: string,
    rawDisplayName: unknown,
  ): Result<PenFightSessionCredentials> {
    const nameRes = sanitizeDisplayName(rawDisplayName);
    if (!nameRes.ok) return nameRes;

    const code = this.registry.generateUniqueCode(
      'pen-fight',
      PEN_FIGHT_LOBBY_RULES.ROOM_CODE_ALPHABET,
      PEN_FIGHT_LOBBY_RULES.ROOM_CODE_LENGTH,
    );
    const playerId = crypto.randomBytes(8).toString('hex');
    const reconnectToken = crypto.randomBytes(16).toString('hex');

    const hostPlayer: InternalPfPlayer = {
      id: playerId,
      name: nameRes.data,
      isHost: true,
      ready: false,
      playerNumber: 1,
      connected: true,
      isAi: false,
      aiTakeover: false,
      socketId,
      reconnectToken,
      disconnectTimer: null,
      lastChatAt: 0,
    };

    const room: InternalPfRoom = {
      code,
      status: 'lobby',
      hostId: playerId,
      players: [hostPlayer],
      settings: { ...DEFAULT_PEN_FIGHT_LOBBY_SETTINGS },
      createdAt: new Date().toISOString(),
      state: null,
      stateHash: null,
      lastFirstTurn: 0,
      shotDeadlineMs: null,
      shotWarningActive: false,
      disconnectChoicePending: false,
      disconnectedPlayerId: null,
      disconnectedPlayerName: null,
      rematchRequestedBy: [],
      winnerIndex: null,
      winReason: null,
      shotWarningTimer: null,
      shotTimeoutTimer: null,
      aiTimer: null,
    };

    this.rooms.set(code, room);
    this.socketToSession.set(socketId, { code, playerId });

    return {
      ok: true,
      data: {
        room: toPublicRoom(room),
        selfId: playerId,
        reconnectToken,
        state: null,
        stateHash: null,
      },
    };
  }

  public joinRoom(
    socketId: string,
    rawCode: unknown,
    rawDisplayName: unknown,
  ): Result<{ credentials: PenFightSessionCredentials; joinedName: string }> {
    const codeRes = sanitizeRoomCode(rawCode);
    if (!codeRes.ok) return codeRes;

    const nameRes = sanitizeDisplayName(rawDisplayName);
    if (!nameRes.ok) return nameRes;

    const room = this.rooms.get(codeRes.data);
    if (!room) {
      const otherGame = this.registry.getGameType(codeRes.data);
      if (otherGame && otherGame !== 'pen-fight') {
        return { ok: false, error: 'এই কোডটি অন্য খেলার রুমের — কলম টোক্কা রুমের নয়।' };
      }
      return {
        ok: false,
        error: 'এই কোডের কোনো রুম পাওয়া যায়নি। কোডটি আবার যাচাই করুন।',
      };
    }

    if (room.status !== 'lobby') {
      return { ok: false, error: 'এই রুমে খেলা ইতিমধ্যে শুরু হয়ে গেছে।' };
    }

    const existing = room.players.find((p) => p.socketId === socketId);
    if (existing) {
      return {
        ok: true,
        data: {
          credentials: {
            room: toPublicRoom(room),
            selfId: existing.id,
            reconnectToken: existing.reconnectToken,
            state: cloneState(room.state),
            stateHash: room.stateHash,
          },
          joinedName: existing.name,
        },
      };
    }

    if (room.players.length >= PEN_FIGHT_LOBBY_RULES.MAX_PLAYERS) {
      return {
        ok: false,
        error: 'রুমটি পূর্ণ হয়ে গেছে (সর্বোচ্চ ২ জন খেলোয়াড় খেলতে পারবেন)।',
      };
    }

    const playerId = crypto.randomBytes(8).toString('hex');
    const reconnectToken = crypto.randomBytes(16).toString('hex');
    const guestPlayer: InternalPfPlayer = {
      id: playerId,
      name: nameRes.data,
      isHost: false,
      ready: false,
      playerNumber: 2,
      connected: true,
      isAi: false,
      aiTakeover: false,
      socketId,
      reconnectToken,
      disconnectTimer: null,
      lastChatAt: 0,
    };

    room.players.push(guestPlayer);
    this.socketToSession.set(socketId, { code: room.code, playerId });

    return {
      ok: true,
      data: {
        credentials: {
          room: toPublicRoom(room),
          selfId: playerId,
          reconnectToken,
          state: null,
          stateHash: null,
        },
        joinedName: guestPlayer.name,
      },
    };
  }

  public toggleReady(
    socketId: string,
    rawCode: unknown,
  ): Result<{ room: PenFightRoomState; playerName: string; ready: boolean }> {
    const codeRes = sanitizeRoomCode(rawCode);
    if (!codeRes.ok) return codeRes;

    const room = this.rooms.get(codeRes.data);
    if (!room) return { ok: false, error: 'রুমটি আর সক্রিয় নেই।' };
    if (room.status !== 'lobby') return { ok: false, error: 'খেলা ইতিমধ্যে শুরু হয়ে গেছে।' };

    const player = room.players.find((p) => p.socketId === socketId);
    if (!player) return { ok: false, error: 'আপনি এই রুমের সদস্য নন।' };

    player.ready = !player.ready;
    return {
      ok: true,
      data: { room: toPublicRoom(room), playerName: player.name, ready: player.ready },
    };
  }

  public updateSettings(
    socketId: string,
    rawCode: unknown,
    rawSettings: unknown,
  ): Result<{ room: PenFightRoomState; readyReset: boolean }> {
    const codeRes = sanitizeRoomCode(rawCode);
    if (!codeRes.ok) return codeRes;

    const patchRes = validateSettingsPatch(rawSettings);
    if (!patchRes.ok) return patchRes;

    const room = this.rooms.get(codeRes.data);
    if (!room) return { ok: false, error: 'রুমটি আর সক্রিয় নেই।' };
    if (room.status !== 'lobby') {
      return { ok: false, error: 'খেলা শুরু হওয়ার পর সেটিংস বদলানো যাবে না।' };
    }

    const caller = room.players.find((p) => p.socketId === socketId);
    if (!caller || caller.id !== room.hostId) {
      return { ok: false, error: 'শুধু রুমের হোস্ট ম্যাচের সেটিংস পরিবর্তন করতে পারবেন।' };
    }

    room.settings = { ...room.settings, ...patchRes.data };

    // Requirement 2: Changing settings after a player is ready resets their ready state!
    let readyReset = false;
    for (const p of room.players) {
      if (p.ready) {
        p.ready = false;
        readyReset = true;
      }
    }

    return { ok: true, data: { room: toPublicRoom(room), readyReset } };
  }

  private initializeFreshMatch(
    room: InternalPfRoom,
    seed: number,
    firstTurn: PlayerIndex,
  ): PenFightMatchStartPayload {
    this.clearTurnAndAiTimers(room);

    const p1 = room.players[0];
    const p2 = room.players[1];
    p1.playerNumber = 1;
    p2.playerNumber = 2;

    room.status = 'started';
    room.lastFirstTurn = firstTurn;
    room.shotWarningActive = false;
    room.disconnectChoicePending = false;
    room.disconnectedPlayerId = null;
    room.disconnectedPlayerName = null;
    room.rematchRequestedBy = [];
    room.winnerIndex = null;
    room.winReason = null;

    const initialState = createMatchState(
      {
        seed,
        mode: 'pvp',
        arena: room.settings.arena,
        difficulty: 'medium',
        penStyle: 'balanced',
        eraserEnabled: room.settings.eraserEnabled,
        winScore: room.settings.winScore,
        firstTurn,
      },
      false,
    );
    const stateHash = computeMatchStateHash(initialState);

    room.state = initialState;
    room.stateHash = stateHash;

    this.scheduleNextShotTimerOrAi(room);

    const firstPlayerNumber: 1 | 2 = firstTurn === 0 ? 1 : 2;
    const firstPlayer = firstTurn === 0 ? p1 : p2;

    return {
      roomCode: room.code,
      seed,
      settings: { ...room.settings },
      players: [
        { id: p1.id, name: p1.name, playerNumber: 1 },
        { id: p2.id, name: p2.name, playerNumber: 2 },
      ],
      firstPlayerNumber,
      firstPlayerId: firstPlayer.id,
      firstPlayerName: firstPlayer.name,
      room: toPublicRoom(room),
      state: cloneState(initialState)!,
      stateHash,
    };
  }

  public startMatch(
    socketId: string,
    rawCode: unknown,
    forcedSeed?: number,
    forcedFirstTurn?: PlayerIndex,
  ): Result<{ room: PenFightRoomState; matchStart: PenFightMatchStartPayload }> {
    const codeRes = sanitizeRoomCode(rawCode);
    if (!codeRes.ok) return codeRes;

    const room = this.rooms.get(codeRes.data);
    if (!room) return { ok: false, error: 'রুমটি আর সক্রিয় নেই।' };

    const caller = room.players.find((p) => p.socketId === socketId);
    if (!caller || caller.id !== room.hostId) {
      return { ok: false, error: 'শুধু রুমের হোস্ট ম্যাচ শুরু করতে পারবেন।' };
    }
    if (room.status !== 'lobby') {
      return { ok: false, error: 'এই রুমে খেলা ইতিমধ্যে শুরু হয়ে গেছে।' };
    }
    if (room.players.length < PEN_FIGHT_LOBBY_RULES.MAX_PLAYERS) {
      return { ok: false, error: 'ম্যাচ শুরু করতে রুমে ২ জন খেলোয়াড় থাকতে হবে।' };
    }
    if (!room.players.every((p) => p.ready)) {
      return { ok: false, error: 'ম্যাচ শুরু করতে ২ জন খেলোয়াড়কেই প্রস্তুত হতে হবে।' };
    }

    const seed = forcedSeed ?? crypto.randomInt(1, 0x7fffffff);
    const firstTurn: PlayerIndex =
      forcedFirstTurn !== undefined ? forcedFirstTurn : crypto.randomInt(0, 2) === 0 ? 0 : 1;

    const matchStart = this.initializeFreshMatch(room, seed, firstTurn);
    return { ok: true, data: { room: toPublicRoom(room), matchStart } };
  }

  /**
   * Authoritative server shot validation & deterministic fixed-timestep simulation.
   */
  public submitShot(
    socketId: string,
    rawCode: unknown,
    rawShot: unknown,
  ): Result<PenFightShotResultPayload> {
    const codeRes = sanitizeRoomCode(rawCode);
    if (!codeRes.ok) return codeRes;

    const room = this.rooms.get(codeRes.data);
    if (!room || !room.state || room.status !== 'started' || room.state.phase !== 'aim') {
      return { ok: false, error: 'এই রুমে এখন শট নেওয়ার অবস্থা নেই।' };
    }
    if (room.disconnectChoicePending) {
      return { ok: false, error: 'সংযোগ বিচ্ছিন্ন খেলোয়াড়ের সিদ্ধান্তের জন্য খেলা অপেক্ষায় আছে।' };
    }

    const player = room.players.find((p) => p.socketId === socketId);
    if (!player) return { ok: false, error: 'আপনি এই ম্যাচের খেলোয়াড় নন।' };
    if (player.isAi) return { ok: false, error: 'এই আসনটি বর্তমানে এআই চালাচ্ছে।' };

    const playerTurnIndex: PlayerIndex = player.playerNumber === 1 ? 0 : 1;
    if (room.state.turn !== playerTurnIndex) {
      return { ok: false, error: 'এখন আপনার পালা নয়! প্রতিপক্ষের শটের জন্য অপেক্ষা করুন।' };
    }

    const shotRes = validateShotPayload(rawShot, playerTurnIndex);
    if (!shotRes.ok) return shotRes;

    return { ok: true, data: this.executeServerShot(room, shotRes.data, false) };
  }

  private executeServerShot(
    room: InternalPfRoom,
    shot: ShotInput,
    autoAi: boolean,
  ): PenFightShotResultPayload {
    this.clearTurnAndAiTimers(room);
    const state = room.state!;
    room.shotWarningActive = false;

    const sim = simulateShotToSettle(state, shot);
    room.stateHash = sim.hash;

    if (state.phase === 'match_end') {
      room.status = 'finished';
      room.winnerIndex = state.scores[0] >= state.winScore ? 0 : 1;
      room.winReason = 'score';
      this.clearTurnAndAiTimers(room);
    } else {
      this.scheduleNextShotTimerOrAi(room);
    }

    return {
      room: toPublicRoom(room),
      shot,
      finalState: cloneState(state)!,
      stateHash: sim.hash,
      events: sim.events,
      autoAi,
    };
  }

  private scheduleNextShotTimerOrAi(room: InternalPfRoom): void {
    this.clearTurnAndAiTimers(room);
    const state = room.state;
    if (!state || room.status !== 'started' || state.phase !== 'aim' || room.disconnectChoicePending) {
      return;
    }

    const activePlayer = room.players[state.turn];
    if (!activePlayer) return;

    const expectedTotalTurns = state.stats.totalTurns;
    const expectedRound = state.round;
    const expectedTurn = state.turn;

    if (activePlayer.isAi) {
      room.shotDeadlineMs = null;
      room.aiTimer = setTimeout(() => {
        room.aiTimer = null;
        if (
          room.status !== 'started' ||
          !room.state ||
          room.state.phase !== 'aim' ||
          room.disconnectChoicePending ||
          room.state.turn !== expectedTurn ||
          room.state.round !== expectedRound ||
          room.state.stats.totalTurns !== expectedTotalTurns
        ) {
          return;
        }
        const curPlayer = room.players[room.state.turn];
        if (!curPlayer?.isAi) return;

        const aiShot = planAiShotForPlayer(room.state, room.state.turn);
        if (!aiShot) return;
        const result = this.executeServerShot(room, aiShot, true);
        this.callbacks.onShotResult?.(room.code, result);
      }, this.aiActionDelayMs);
      return;
    }

    // 45-second shot timer with warning at 15s remaining; timeout = pass turn (NO auto shot!)
    const deadline = Date.now() + this.shotTimeoutMs;
    room.shotDeadlineMs = deadline;
    room.shotWarningActive = false;

    const warningDelay = Math.max(10, this.shotTimeoutMs - this.shotWarningRemainingMs);
    if (this.shotTimeoutMs > this.shotWarningRemainingMs) {
      room.shotWarningTimer = setTimeout(() => {
        room.shotWarningTimer = null;
        if (
          room.status !== 'started' ||
          !room.state ||
          room.state.phase !== 'aim' ||
          room.disconnectChoicePending ||
          room.state.turn !== expectedTurn ||
          room.state.round !== expectedRound ||
          room.state.stats.totalTurns !== expectedTotalTurns
        ) {
          return;
        }
        room.shotWarningActive = true;
        this.callbacks.onTimerWarning?.(room.code, {
          room: toPublicRoom(room),
          noticeBn: `⚠️ ${activePlayer.name}: আর মাত্র ১৫ সেকেন্ড বাকি! দ্রুত শট নিন।`,
        });
      }, warningDelay);
    }

    room.shotTimeoutTimer = setTimeout(() => {
      room.shotTimeoutTimer = null;
      this.handleShotTimeout(room, expectedTurn, expectedRound, expectedTotalTurns);
    }, this.shotTimeoutMs);
  }

  private handleShotTimeout(
    room: InternalPfRoom,
    expectedTurn: PlayerIndex,
    expectedRound: number,
    expectedTotalTurns: number,
  ): void {
    if (
      room.status !== 'started' ||
      !room.state ||
      room.state.phase !== 'aim' ||
      room.disconnectChoicePending ||
      room.state.turn !== expectedTurn ||
      room.state.round !== expectedRound ||
      room.state.stats.totalTurns !== expectedTotalTurns
    ) {
      return;
    }

    const timedOutPlayer = room.players[expectedTurn];
    // Requirement 5: timeout = turn passes with a small penalty note in Bangla (NO auto shot!)
    room.state.turn = expectedTurn === 0 ? 1 : 0;
    room.shotWarningActive = false;
    room.stateHash = computeMatchStateHash(room.state);

    this.scheduleNextShotTimerOrAi(room);

    const noticeBn = `⏱ সময় শেষ! ${timedOutPlayer?.name ?? 'খেলোয়াড়'} শট নেননি — পেনাল্টি হিসেবে চাল প্রতিপক্ষের কাছে চলে গেছে।`;
    this.callbacks.onTurnTimeout?.(room.code, {
      room: toPublicRoom(room),
      state: cloneState(room.state)!,
      stateHash: room.stateHash,
      noticeBn,
    });
  }

  public resign(
    socketId: string,
    rawCode: unknown,
  ): Result<PenFightStateSyncPayload> {
    const codeRes = sanitizeRoomCode(rawCode);
    if (!codeRes.ok) return codeRes;

    const room = this.rooms.get(codeRes.data);
    if (!room || !room.state || room.status !== 'started') {
      return { ok: false, error: 'এই রুমে কোনো সক্রিয় ম্যাচ চলছে না।' };
    }

    const player = room.players.find((p) => p.socketId === socketId);
    if (!player) return { ok: false, error: 'আপনি এই ম্যাচের খেলোয়াড় নন।' };

    const loserIndex: PlayerIndex = player.playerNumber === 1 ? 0 : 1;
    const winnerIndex: PlayerIndex = loserIndex === 0 ? 1 : 0;

    this.clearTurnAndAiTimers(room);
    room.status = 'finished';
    room.state.phase = 'match_end';
    room.winnerIndex = winnerIndex;
    room.winReason = 'resignation';
    room.disconnectChoicePending = false;
    room.stateHash = computeMatchStateHash(room.state);

    return {
      ok: true,
      data: {
        room: toPublicRoom(room),
        state: cloneState(room.state),
        stateHash: room.stateHash,
        noticeBn: `🏳️ ${player.name} হার মেনেছেন!`,
      },
    };
  }

  public requestRematch(
    socketId: string,
    rawCode: unknown,
  ): Result<{
    room: PenFightRoomState;
    started: boolean;
    matchStart?: PenFightMatchStartPayload;
    noticeBn: string;
  }> {
    const codeRes = sanitizeRoomCode(rawCode);
    if (!codeRes.ok) return codeRes;

    const room = this.rooms.get(codeRes.data);
    if (!room) return { ok: false, error: 'রুমটি আর সক্রিয় নেই।' };
    if (room.status !== 'finished') {
      return { ok: false, error: 'ম্যাচ শেষ হওয়ার পর রিম্যাচ চাওয়া যাবে।' };
    }

    const player = room.players.find((p) => p.socketId === socketId);
    if (!player) return { ok: false, error: 'আপনি এই রুমের সদস্য নন।' };

    if (!room.rematchRequestedBy.includes(player.id)) {
      room.rematchRequestedBy.push(player.id);
    }

    const humans = room.players.filter((p) => !p.isAi);
    const allHumansAgreed =
      humans.length >= 2 && humans.every((p) => room.rematchRequestedBy.includes(p.id));

    if (!allHumansAgreed) {
      return {
        ok: true,
        data: {
          room: toPublicRoom(room),
          started: false,
          noticeBn: `🔄 ${player.name} রিম্যাচ খেলতে চান!`,
        },
      };
    }

    // Both agreed -> SWAP who shoots first and start fresh match!
    const nextFirstTurn: PlayerIndex = room.lastFirstTurn === 0 ? 1 : 0;
    const seed = crypto.randomInt(1, 0x7fffffff);
    const matchStart = this.initializeFreshMatch(room, seed, nextFirstTurn);

    return {
      ok: true,
      data: {
        room: toPublicRoom(room),
        started: true,
        matchStart,
        noticeBn: `🔄 রিম্যাচ শুরু হয়েছে! এবার প্রথমে শট নেবেন ${matchStart.firstPlayerName}।`,
      },
    };
  }

  public resolveDisconnectChoice(
    socketId: string,
    rawCode: unknown,
    rawDecision: unknown,
  ): Result<PenFightStateSyncPayload> {
    const codeRes = sanitizeRoomCode(rawCode);
    if (!codeRes.ok) return codeRes;

    if (rawDecision !== 'forfeit_win' && rawDecision !== 'ai_takeover') {
      return { ok: false, error: 'সঠিক বিকল্প নির্বাচন করুন।' };
    }

    const room = this.rooms.get(codeRes.data);
    if (!room || !room.state || room.status !== 'started' || !room.disconnectChoicePending) {
      return { ok: false, error: 'বর্তমানে কোনো সংযোগ বিচ্ছিন্ন সিদ্ধান্ত অপেক্ষমাণ নেই।' };
    }

    const caller = room.players.find((p) => p.socketId === socketId);
    if (!caller || caller.id === room.disconnectedPlayerId) {
      return { ok: false, error: 'শুধু উপস্থিত প্রতিপক্ষ এই সিদ্ধান্ত নিতে পারবেন।' };
    }

    const decision: PenFightDisconnectDecision = rawDecision;
    const discPlayer = room.players.find((p) => p.id === room.disconnectedPlayerId);
    room.disconnectChoicePending = false;
    room.disconnectedPlayerId = null;
    room.disconnectedPlayerName = null;

    if (decision === 'forfeit_win') {
      this.clearTurnAndAiTimers(room);
      room.status = 'finished';
      room.state.phase = 'match_end';
      room.winnerIndex = caller.playerNumber === 1 ? 0 : 1;
      room.winReason = 'forfeit';
      room.stateHash = computeMatchStateHash(room.state);

      return {
        ok: true,
        data: {
          room: toPublicRoom(room),
          state: cloneState(room.state),
          stateHash: room.stateHash,
          noticeBn: `🏆 প্রতিপক্ষ ফিরে না আসায় ${caller.name} ওয়াকওভার জয় পেয়েছেন!`,
        },
      };
    }

    // AI Takeover
    if (discPlayer) {
      discPlayer.isAi = true;
      discPlayer.aiTakeover = true;
    }
    this.scheduleNextShotTimerOrAi(room);

    return {
      ok: true,
      data: {
        room: toPublicRoom(room),
        state: cloneState(room.state),
        stateHash: room.stateHash,
        noticeBn: `🤖 ${discPlayer?.name ?? 'প্রতিপক্ষ'}-এর আসনে এআই বসানো হয়েছে — খেলা চলবে!`,
      },
    };
  }

  public reconnectPlayer(
    socketId: string,
    rawCode: unknown,
    rawToken: unknown,
  ): Result<{ credentials: PenFightSessionCredentials; playerName: string }> {
    const codeRes = sanitizeRoomCode(rawCode);
    if (!codeRes.ok) return codeRes;
    if (typeof rawToken !== 'string' || rawToken.trim().length < 16) {
      return { ok: false, error: 'রিকানেক্ট টোকেন সঠিক নয়।' };
    }

    const room = this.rooms.get(codeRes.data);
    if (!room) return { ok: false, error: 'রুমটি আর চালু নেই।' };

    const player = room.players.find(
      (p) => p.reconnectToken.length > 0 && safeTokenEquals(p.reconnectToken, rawToken.trim()),
    );
    if (!player) return { ok: false, error: 'এই রুমের সাথে আপনার সেশন মেলেনি।' };

    if (player.disconnectTimer) {
      clearTimeout(player.disconnectTimer);
      player.disconnectTimer = null;
    }
    if (player.socketId && player.socketId !== socketId) {
      this.socketToSession.delete(player.socketId);
    }

    player.socketId = socketId;
    player.connected = true;
    this.socketToSession.set(socketId, { code: room.code, playerId: player.id });

    // If they return before opponent finalized forfeit, cancel pending choice or reclaim AI seat!
    if (room.status === 'started' && room.state) {
      if (room.disconnectedPlayerId === player.id) {
        room.disconnectChoicePending = false;
        room.disconnectedPlayerId = null;
        room.disconnectedPlayerName = null;
      }
      if (player.aiTakeover) {
        player.isAi = false;
        player.aiTakeover = false;
      }
      this.scheduleNextShotTimerOrAi(room);
    }

    return {
      ok: true,
      data: {
        credentials: {
          room: toPublicRoom(room),
          selfId: player.id,
          reconnectToken: player.reconnectToken,
          state: cloneState(room.state),
          stateHash: room.stateHash,
        },
        playerName: player.name,
      },
    };
  }

  public validateQuickChat(
    socketId: string,
    rawCode: unknown,
    rawPresetId: unknown,
  ): Result<PenFightQuickChatMessage> {
    const codeRes = sanitizeRoomCode(rawCode);
    if (!codeRes.ok) return codeRes;
    if (typeof rawPresetId !== 'string' || !PRESET_MAP.has(rawPresetId)) {
      return { ok: false, error: 'শুধু নির্ধারিত কুইক চ্যাট পাঠানো যাবে।' };
    }
    const room = this.rooms.get(codeRes.data);
    if (!room) return { ok: false, error: 'রুমটি আর সক্রিয় নেই।' };
    const player = room.players.find((p) => p.socketId === socketId);
    if (!player) return { ok: false, error: 'আপনি এই রুমের সদস্য নন।' };

    const now = Date.now();
    if (now - player.lastChatAt < 900) {
      return { ok: false, error: 'একটু অপেক্ষা করে আবার মেসেজ পাঠান।' };
    }
    player.lastChatAt = now;

    const preset = PRESET_MAP.get(rawPresetId)!;
    return {
      ok: true,
      data: {
        id: crypto.randomBytes(6).toString('hex'),
        playerId: player.id,
        playerName: player.name,
        playerNumber: player.playerNumber,
        presetId: preset.id,
        textBn: preset.textBn,
        timestamp: now,
      },
    };
  }

  public leaveOrDisconnect(
    socketId: string,
    expectedCode?: string,
    isExplicitLeave = true,
  ): LeaveOutcome | null {
    const session = this.socketToSession.get(socketId);
    const code = expectedCode ? expectedCode.trim().toUpperCase() : session?.code;
    if (!session || !code || session.code !== code) return null;

    const room = this.rooms.get(code);
    this.socketToSession.delete(socketId);
    if (!room) return null;

    const player = room.players.find((p) => p.id === session.playerId);
    if (!player) return null;

    // Unintentional disconnect during an active match -> 2-minute reconnect window!
    if (!isExplicitLeave && room.status === 'started') {
      player.socketId = null;
      player.connected = false;

      if (player.disconnectTimer) clearTimeout(player.disconnectTimer);
      player.disconnectTimer = setTimeout(() => {
        player.disconnectTimer = null;
        this.handleReconnectExpired(room.code, player.id);
      }, this.reconnectWindowMs);

      return {
        roomCode: room.code,
        closed: false,
        updatedRoom: toPublicRoom(room),
        state: cloneState(room.state),
        stateHash: room.stateHash,
        noticeBn: `⚠️ ${player.name} সংযোগ হারিয়েছেন — ২ মিনিটের মধ্যে ফিরতে পারবেন।`,
      };
    }

    if (player.disconnectTimer) {
      clearTimeout(player.disconnectTimer);
      player.disconnectTimer = null;
    }

    // Lobby leave or disconnect -> preserve Phase 3A host-close / guest-remove behavior
    if (room.status === 'lobby') {
      const remaining = room.players.filter((p) => p.id !== player.id);
      if (player.id === room.hostId || remaining.length === 0) {
        this.clearAllRoomTimers(room);
        for (const rem of remaining) {
          if (rem.socketId) this.socketToSession.delete(rem.socketId);
        }
        this.rooms.delete(code);
        this.registry.unregister(code);
        return {
          roomCode: code,
          closed: true,
          reasonBn: `হোস্ট (${player.name}) রুম ছেড়ে চলে গেছেন, তাই রুমটি বন্ধ হয়ে গেছে।`,
        };
      }

      room.players = remaining;
      room.players[0].playerNumber = 1;
      room.players[0].ready = false;
      return {
        roomCode: code,
        closed: false,
        updatedRoom: toPublicRoom(room),
        noticeBn: `${player.name} রুম ছেড়ে চলে গেছেন।`,
      };
    }

    // Explicit leave during active match -> immediately offer opponent forfeit/AI choice (or close if none left)
    if (room.status === 'started' && room.state) {
      player.socketId = null;
      player.connected = false;
      player.reconnectToken = '';

      const remainingHuman = room.players.find((p) => p.id !== player.id && !p.isAi && p.connected);
      if (!remainingHuman) {
        this.clearAllRoomTimers(room);
        this.rooms.delete(code);
        this.registry.unregister(code);
        return { roomCode: code, closed: true, reasonBn: 'সব খেলোয়াড় রুম ছেড়ে চলে গেছেন।' };
      }

      this.clearTurnAndAiTimers(room);
      room.disconnectChoicePending = true;
      room.disconnectedPlayerId = player.id;
      room.disconnectedPlayerName = player.name;

      return {
        roomCode: code,
        closed: false,
        updatedRoom: toPublicRoom(room),
        state: cloneState(room.state),
        stateHash: room.stateHash,
        noticeBn: `⚠️ ${player.name} রুম ছেড়েছেন — ওয়াকওভার জয় নিন অথবা এআই-এর সাথে খেলুন।`,
      };
    }

    // Finished room cleanup
    player.socketId = null;
    player.connected = false;
    room.rematchRequestedBy = room.rematchRequestedBy.filter((id) => id !== player.id);
    const anyLeft = room.players.some((p) => p.connected && !p.isAi);
    if (!anyLeft) {
      this.clearAllRoomTimers(room);
      this.rooms.delete(code);
      this.registry.unregister(code);
    }
    return {
      roomCode: code,
      closed: false,
      updatedRoom: toPublicRoom(room),
      state: cloneState(room.state),
      stateHash: room.stateHash,
      noticeBn: `${player.name} রুম ছেড়ে চলে গেছেন।`,
    };
  }

  private handleReconnectExpired(roomCode: string, playerId: string): void {
    const room = this.rooms.get(roomCode);
    if (!room || room.status !== 'started' || !room.state) return;

    const player = room.players.find((p) => p.id === playerId);
    if (!player || player.connected) return;

    const remainingHuman = room.players.find((p) => p.id !== player.id && !p.isAi && p.connected);
    if (!remainingHuman) {
      this.clearAllRoomTimers(room);
      this.rooms.delete(room.code);
      this.registry.unregister(room.code);
      return;
    }

    this.clearTurnAndAiTimers(room);
    room.disconnectChoicePending = true;
    room.disconnectedPlayerId = player.id;
    room.disconnectedPlayerName = player.name;

    this.callbacks.onDisconnectExpired?.(room.code, {
      room: toPublicRoom(room),
      noticeBn: `⚠️ ${player.name} ২ মিনিটে ফিরেননি — আপনি ওয়াকওভার জয় নিতে পারেন অথবা এআই-এর সাথে খেলা চালিয়ে যেতে পারেন।`,
    });
  }
}
