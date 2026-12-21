import crypto from 'node:crypto';
import {
  CARROM_ONLINE_RULES,
  CARROM_QUICK_CHAT_PRESETS,
  DEFAULT_CARROM_ONLINE_SETTINGS,
  type CarromDisconnectDecision,
  type CarromMatchEndReason,
  type CarromMatchStartPayload,
  type CarromOnlinePlayer,
  type CarromOnlineSettings,
  type CarromQuickChatMessage,
  type CarromQuickChatPresetId,
  type CarromRoomState,
  type CarromRoomStatus,
  type CarromSessionCredentials,
  type CarromShotResultPayload,
  type CarromStateSyncPayload,
  type CarromTotalBoardsOption,
  type CarromTurnTimeoutPayload,
} from '@gram-bangla/shared';
import {
  CARROM_CONFIG as CFG,
  computeCarromStateHash,
  createCarromMatch,
  isStrikerPositionValid,
  passCarromTurnOnTimeout,
  planCarromAiShot,
  simulateCarromShotToSettle,
  startNextBoard,
  type CarromPlayerIndex,
  type CarromShotInput,
  type CarromState,
} from '@gram-bangla/shared/carrom';
import { RoomRegistry } from './roomRegistry.js';

interface InternalCarromPlayer {
  id: string;
  socketId: string | null;
  reconnectToken: string;
  name: string;
  isHost: boolean;
  ready: boolean;
  playerNumber: 1 | 2;
  connected: boolean;
  isAi: boolean;
  aiTakeover: boolean;
  disconnectTimer: NodeJS.Timeout | null;
}

interface InternalCarromRoom {
  code: string;
  status: CarromRoomStatus;
  hostId: string;
  players: InternalCarromPlayer[];
  settings: CarromOnlineSettings;
  createdAt: string;
  seed: number | null;
  lastFirstTurn: CarromPlayerIndex;
  state: CarromState | null;
  stateHash: string | null;
  shotDeadlineMs: number | null;
  shotWarningActive: boolean;
  shotWarningTimer: NodeJS.Timeout | null;
  shotTimeoutTimer: NodeJS.Timeout | null;
  aiTimer: NodeJS.Timeout | null;
  boardAdvanceTimer: NodeJS.Timeout | null;
  disconnectChoicePending: boolean;
  disconnectedPlayerId: string | null;
  disconnectedPlayerName: string | null;
  rematchRequestedBy: string[];
  winnerIndex: CarromPlayerIndex | 'draw' | null;
  winReason: CarromMatchEndReason;
}

export interface CarromRoomCallbacks {
  onRoomUpdated?: (code: string, payload: { room: CarromRoomState; noticeBn?: string }) => void;
  onMatchStarted?: (code: string, payload: CarromMatchStartPayload) => void;
  onShotResult?: (code: string, payload: CarromShotResultPayload) => void;
  onTurnTimeout?: (code: string, payload: CarromTurnTimeoutPayload) => void;
  onTimerWarning?: (code: string, payload: { room: CarromRoomState; noticeBn: string }) => void;
  onDisconnectExpired?: (
    code: string,
    payload: { room: CarromRoomState; noticeBn: string },
  ) => void;
  onStateSync?: (code: string, payload: CarromStateSyncPayload) => void;
  onClosed?: (code: string, payload: { code: string; reasonBn: string }) => void;
}

export interface CarromRoomManagerOptions {
  registry?: RoomRegistry;
  callbacks?: CarromRoomCallbacks;
  shotTimeoutMs?: number;
  shotWarningRemainingMs?: number;
  reconnectWindowMs?: number;
  aiActionDelayMs?: number;
  boardEndAutoAdvanceMs?: number;
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: string };

function sanitizeDisplayName(raw: unknown): Result<string> {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'অনুগ্রহ করে আপনার নাম লিখুন।' };
  }
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (cleaned.length < CARROM_ONLINE_RULES.DISPLAY_NAME_MIN) {
    return { ok: false, error: 'নাম কমপক্ষে ২ অক্ষরের হতে হবে।' };
  }
  if (cleaned.length > CARROM_ONLINE_RULES.DISPLAY_NAME_MAX) {
    return { ok: false, error: 'নাম সর্বোচ্চ ২০ অক্ষরের হতে পারবে।' };
  }
  return { ok: true, data: cleaned };
}

function sanitizeRoomCode(raw: unknown): Result<string> {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'রুম কোডটি সঠিক নয়।' };
  }
  const normalized = raw.trim().toUpperCase();
  if (!CARROM_ONLINE_RULES.ROOM_CODE_REGEX.test(normalized)) {
    return { ok: false, error: 'রুম কোড অবশ্যই ৬ অক্ষরের (ইংরেজি অক্ষর ও সংখ্যা) হতে হবে।' };
  }
  return { ok: true, data: normalized };
}

function validateSettingsPatch(
  current: CarromOnlineSettings,
  patch: unknown,
): Result<CarromOnlineSettings> {
  if (!patch || typeof patch !== 'object') {
    return { ok: false, error: 'সেটিংস তথ্য সঠিক নয়।' };
  }
  const p = patch as Record<string, unknown>;
  const next: CarromOnlineSettings = { ...current };

  if ('totalBoards' in p) {
    if (
      typeof p.totalBoards !== 'number' ||
      !CARROM_ONLINE_RULES.VALID_TOTAL_BOARDS.includes(p.totalBoards as CarromTotalBoardsOption)
    ) {
      return { ok: false, error: 'বোর্ড সংখ্যা ১ অথবা ৩ (বেস্ট-অব-৩) হতে হবে।' };
    }
    next.totalBoards = p.totalBoards as CarromTotalBoardsOption;
  }

  if ('queenPointsEnabled' in p) {
    if (typeof p.queenPointsEnabled !== 'boolean') {
      return { ok: false, error: 'রানি পয়েন্ট অপশন সঠিক নয়।' };
    }
    next.queenPointsEnabled = p.queenPointsEnabled;
  }

  return { ok: true, data: next };
}

function validateShotPayload(
  state: CarromState,
  rawShot: unknown,
  turn: CarromPlayerIndex,
): Result<CarromShotInput> {
  if (!rawShot || typeof rawShot !== 'object') {
    return { ok: false, error: 'শটের তথ্য সঠিক নয়।' };
  }
  const s = rawShot as Record<string, unknown>;
  const strikerX = s.strikerX;
  const angle = s.angle;
  const power = s.power;

  if (
    typeof strikerX !== 'number' ||
    !Number.isFinite(strikerX) ||
    strikerX < CFG.BASELINE_X_MIN - 0.5 ||
    strikerX > CFG.BASELINE_X_MAX + 0.5
  ) {
    return { ok: false, error: 'স্ট্রাইকারের অবস্থান বেসলাইনের সীমার বাইরে।' };
  }

  if (!isStrikerPositionValid(state, strikerX, turn)) {
    return { ok: false, error: 'এই অবস্থানে অন্য গুটি থাকায় স্ট্রাইকার বসানো যাবে না।' };
  }

  if (typeof angle !== 'number' || !Number.isFinite(angle) || Math.abs(angle) > Math.PI * 4) {
    return { ok: false, error: 'শটের কোণ সঠিক নয়।' };
  }

  if (
    typeof power !== 'number' ||
    !Number.isFinite(power) ||
    power < CFG.MIN_SHOT_POWER - 0.001 ||
    power > CFG.MAX_SHOT_POWER + 0.001
  ) {
    return { ok: false, error: 'শটের শক্তি বৈধ সীমার বাইরে।' };
  }

  return {
    ok: true,
    data: {
      turn,
      strikerX: Math.max(CFG.BASELINE_X_MIN, Math.min(CFG.BASELINE_X_MAX, strikerX)),
      angle,
      power: Math.max(CFG.MIN_SHOT_POWER, Math.min(CFG.MAX_SHOT_POWER, power)),
    },
  };
}

function safeTokenEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function toPublicPlayer(p: InternalCarromPlayer): CarromOnlinePlayer {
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

function toPublicRoom(room: InternalCarromRoom): CarromRoomState {
  return {
    code: room.code,
    gameType: 'carrom',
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

function cloneState(state: CarromState | null): CarromState | null {
  return state ? structuredClone(state) : null;
}

/**
 * Authoritative in-memory room & deterministic shot-sync manager for Online Carrom (Phase 11).
 */
export class CarromRoomManager {
  private readonly rooms = new Map<string, InternalCarromRoom>();
  private readonly socketToSession = new Map<string, { code: string; playerId: string }>();
  private readonly registry: RoomRegistry;
  private readonly callbacks: CarromRoomCallbacks;
  private readonly shotTimeoutMs: number;
  private readonly shotWarningRemainingMs: number;
  private readonly reconnectWindowMs: number;
  private readonly aiActionDelayMs: number;
  private readonly boardEndAutoAdvanceMs: number;

  constructor(options: CarromRoomManagerOptions = {}) {
    this.registry = options.registry ?? new RoomRegistry();
    this.callbacks = options.callbacks ?? {};
    this.shotTimeoutMs = options.shotTimeoutMs ?? CARROM_ONLINE_RULES.SHOT_TIMEOUT_MS;
    this.shotWarningRemainingMs =
      options.shotWarningRemainingMs ?? CARROM_ONLINE_RULES.SHOT_WARNING_REMAINING_MS;
    this.reconnectWindowMs =
      options.reconnectWindowMs ?? CARROM_ONLINE_RULES.RECONNECT_WINDOW_MS;
    this.aiActionDelayMs = options.aiActionDelayMs ?? 950;
    this.boardEndAutoAdvanceMs =
      options.boardEndAutoAdvanceMs ?? CARROM_ONLINE_RULES.BOARD_END_AUTO_ADVANCE_MS;
  }

  public getRoomCodeForSocket(socketId: string): string | undefined {
    return this.socketToSession.get(socketId)?.code;
  }

  public getRoomSnapshot(code: string): {
    room: CarromRoomState;
    state: CarromState | null;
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

  public createRoom(socketId: string, rawDisplayName: unknown): Result<CarromSessionCredentials> {
    const nameRes = sanitizeDisplayName(rawDisplayName);
    if (!nameRes.ok) return nameRes;

    const code = this.registry.generateUniqueCode(
      'carrom',
      CARROM_ONLINE_RULES.ROOM_CODE_ALPHABET,
      CARROM_ONLINE_RULES.ROOM_CODE_LENGTH,
    );
    const playerId = crypto.randomUUID();
    const reconnectToken = crypto.randomBytes(24).toString('hex');

    const host: InternalCarromPlayer = {
      id: playerId,
      socketId,
      reconnectToken,
      name: nameRes.data,
      isHost: true,
      ready: false,
      playerNumber: 1,
      connected: true,
      isAi: false,
      aiTakeover: false,
      disconnectTimer: null,
    };

    const room: InternalCarromRoom = {
      code,
      status: 'lobby',
      hostId: playerId,
      players: [host],
      settings: { ...DEFAULT_CARROM_ONLINE_SETTINGS },
      createdAt: new Date().toISOString(),
      seed: null,
      lastFirstTurn: 0,
      state: null,
      stateHash: null,
      shotDeadlineMs: null,
      shotWarningActive: false,
      shotWarningTimer: null,
      shotTimeoutTimer: null,
      aiTimer: null,
      boardAdvanceTimer: null,
      disconnectChoicePending: false,
      disconnectedPlayerId: null,
      disconnectedPlayerName: null,
      rematchRequestedBy: [],
      winnerIndex: null,
      winReason: null,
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
  ): Result<{ credentials: CarromSessionCredentials; joinedName: string }> {
    const codeRes = sanitizeRoomCode(rawCode);
    if (!codeRes.ok) return codeRes;
    const nameRes = sanitizeDisplayName(rawDisplayName);
    if (!nameRes.ok) return nameRes;

    const room = this.rooms.get(codeRes.data);
    if (!room) {
      const otherGame = this.registry.getGameType(codeRes.data);
      if (otherGame && otherGame !== 'carrom') {
        return {
          ok: false,
          error: 'এই রুম কোডটি অন্য খেলার। অনুগ্রহ করে ক্যারামের রুম কোড দিন।',
        };
      }
      return { ok: false, error: 'এই কোডের কোনো ক্যারাম রুম পাওয়া যায়নি।' };
    }

    if (room.status !== 'lobby') {
      return { ok: false, error: 'এই রুমে খেলা ইতিমধ্যে শুরু হয়ে গেছে।' };
    }

    if (room.players.length >= CARROM_ONLINE_RULES.MAX_PLAYERS) {
      return { ok: false, error: 'রুমটি পূর্ণ হয়ে গেছে (সর্বোচ্চ ২ জন)।' };
    }

    const playerId = crypto.randomUUID();
    const reconnectToken = crypto.randomBytes(24).toString('hex');

    const guest: InternalCarromPlayer = {
      id: playerId,
      socketId,
      reconnectToken,
      name: nameRes.data,
      isHost: false,
      ready: false,
      playerNumber: 2,
      connected: true,
      isAi: false,
      aiTakeover: false,
      disconnectTimer: null,
    };

    room.players.push(guest);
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
        joinedName: guest.name,
      },
    };
  }

  public reconnectPlayer(
    socketId: string,
    rawCode: unknown,
    rawToken: unknown,
  ): Result<{ credentials: CarromSessionCredentials; playerName: string }> {
    const codeRes = sanitizeRoomCode(rawCode);
    if (!codeRes.ok) return codeRes;
    if (typeof rawToken !== 'string' || rawToken.length < 16) {
      return { ok: false, error: 'রিকানেক্ট টোকেন সঠিক নয়।' };
    }

    const room = this.rooms.get(codeRes.data);
    if (!room) {
      return { ok: false, error: 'রুমটি আর চালু নেই।' };
    }

    const player = room.players.find((p) => safeTokenEquals(p.reconnectToken, rawToken));
    if (!player) {
      return { ok: false, error: 'আপনার আগের আসনটি খুঁজে পাওয়া যায়নি।' };
    }

    if (player.socketId && player.socketId !== socketId) {
      this.socketToSession.delete(player.socketId);
    }
    if (player.disconnectTimer) {
      clearTimeout(player.disconnectTimer);
      player.disconnectTimer = null;
    }

    player.socketId = socketId;
    player.connected = true;
    player.isAi = false;
    player.aiTakeover = false;

    if (room.disconnectedPlayerId === player.id) {
      room.disconnectChoicePending = false;
      room.disconnectedPlayerId = null;
      room.disconnectedPlayerName = null;
      if (room.status === 'started' && room.state && room.state.phase === 'place_and_aim') {
        this.scheduleNextShotTimerOrAi(room);
      }
    }

    this.socketToSession.set(socketId, { code: room.code, playerId: player.id });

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

  public toggleReady(
    socketId: string,
    rawCode: unknown,
  ): Result<{ room: CarromRoomState; playerName: string; ready: boolean }> {
    const codeRes = sanitizeRoomCode(rawCode);
    if (!codeRes.ok) return codeRes;
    const room = this.rooms.get(codeRes.data);
    if (!room) return { ok: false, error: 'রুমটি খুঁজে পাওয়া যায়নি।' };
    if (room.status !== 'lobby') {
      return { ok: false, error: 'খেলা শুরু হয়ে যাওয়ায় প্রস্তুতি পরিবর্তন করা যাবে না।' };
    }
    const player = room.players.find((p) => p.socketId === socketId);
    if (!player) return { ok: false, error: 'আপনি এই রুমের সদস্য নন।' };

    player.ready = !player.ready;
    return {
      ok: true,
      data: { room: toPublicRoom(room), playerName: player.name, ready: player.ready },
    };
  }

  /**
   * Host updates lobby settings (totalBoards: 1 | 3, queenPointsEnabled: boolean).
   * Changing any setting while any player is ready resets ALL players' ready states!
   */
  public updateSettings(
    socketId: string,
    rawCode: unknown,
    patch: unknown,
  ): Result<{ room: CarromRoomState; readyReset: boolean }> {
    const codeRes = sanitizeRoomCode(rawCode);
    if (!codeRes.ok) return codeRes;
    const room = this.rooms.get(codeRes.data);
    if (!room) return { ok: false, error: 'রুমটি খুঁজে পাওয়া যায়নি।' };
    if (room.status !== 'lobby') {
      return { ok: false, error: 'খেলা শুরু হয়ে যাওয়ায় সেটিংস পরিবর্তন করা যাবে না।' };
    }
    const player = room.players.find((p) => p.socketId === socketId);
    if (!player || player.id !== room.hostId) {
      return { ok: false, error: 'শুধুমাত্র হোস্ট ম্যাচের সেটিংস পরিবর্তন করতে পারবেন।' };
    }

    const validated = validateSettingsPatch(room.settings, patch);
    if (!validated.ok) return validated;

    const changed =
      validated.data.totalBoards !== room.settings.totalBoards ||
      validated.data.queenPointsEnabled !== room.settings.queenPointsEnabled;

    room.settings = validated.data;

    let readyReset = false;
    if (changed && room.players.some((p) => p.ready)) {
      for (const p of room.players) {
        p.ready = false;
      }
      readyReset = true;
    }

    return { ok: true, data: { room: toPublicRoom(room), readyReset } };
  }

  private initializeFreshMatch(
    room: InternalCarromRoom,
    seed: number,
    firstTurn: CarromPlayerIndex,
  ): CarromMatchStartPayload {
    this.clearMatchTimers(room);
    room.status = 'started';
    room.seed = seed;
    room.lastFirstTurn = firstTurn;
    room.rematchRequestedBy = [];
    room.winnerIndex = null;
    room.winReason = null;
    room.disconnectChoicePending = false;
    room.disconnectedPlayerId = null;
    room.disconnectedPlayerName = null;
    room.shotWarningActive = false;

    const state = createCarromMatch(
      {
        seed,
        mode: 'pvp',
        difficulty: 'medium',
        totalBoards: room.settings.totalBoards,
        queenPointsEnabled: room.settings.queenPointsEnabled,
        firstTurn,
      },
      false,
    );

    room.state = state;
    room.stateHash = computeCarromStateHash(state);
    this.scheduleNextShotTimerOrAi(room);

    const firstPlayer = room.players[firstTurn];
    return {
      roomCode: room.code,
      seed,
      settings: { ...room.settings },
      firstPlayerNumber: firstTurn === 0 ? 1 : 2,
      firstPlayerId: firstPlayer.id,
      firstPlayerName: firstPlayer.name,
      room: toPublicRoom(room),
      state: cloneState(state)!,
      stateHash: room.stateHash,
    };
  }

  public startMatch(
    socketId: string,
    rawCode: unknown,
    forcedSeed?: number,
    forcedFirstTurn?: CarromPlayerIndex,
  ): Result<{ room: CarromRoomState; matchStart: CarromMatchStartPayload }> {
    const codeRes = sanitizeRoomCode(rawCode);
    if (!codeRes.ok) return codeRes;
    const room = this.rooms.get(codeRes.data);
    if (!room) return { ok: false, error: 'রুমটি খুঁজে পাওয়া যায়নি।' };
    if (room.status !== 'lobby') {
      return { ok: false, error: 'খেলা ইতিমধ্যে শুরু হয়ে গেছে।' };
    }
    const player = room.players.find((p) => p.socketId === socketId);
    if (!player || player.id !== room.hostId) {
      return { ok: false, error: 'শুধুমাত্র হোস্ট খেলা শুরু করতে পারবেন।' };
    }
    if (room.players.length < CARROM_ONLINE_RULES.MAX_PLAYERS) {
      return { ok: false, error: 'খেলা শুরু করতে ২ জন খেলোয়াড় থাকতে হবে।' };
    }
    if (!room.players.every((p) => p.ready)) {
      return { ok: false, error: 'খেলা শুরু করতে দুজন খেলোয়াড়কেই প্রস্তুত হতে হবে।' };
    }

    const seed = forcedSeed ?? crypto.randomInt(1, 0x7fffffff);
    const firstTurn: CarromPlayerIndex =
      forcedFirstTurn !== undefined ? forcedFirstTurn : crypto.randomInt(0, 2) === 0 ? 0 : 1;

    const matchStart = this.initializeFreshMatch(room, seed, firstTurn);
    return { ok: true, data: { room: toPublicRoom(room), matchStart } };
  }

  public submitShot(
    socketId: string,
    rawCode: unknown,
    rawShot: unknown,
  ): Result<CarromShotResultPayload> {
    const codeRes = sanitizeRoomCode(rawCode);
    if (!codeRes.ok) return codeRes;

    const room = this.rooms.get(codeRes.data);
    if (!room || !room.state || room.status !== 'started' || room.state.phase !== 'place_and_aim') {
      return { ok: false, error: 'এই রুমে এখন শট নেওয়ার অবস্থা নেই।' };
    }
    if (room.disconnectChoicePending) {
      return { ok: false, error: 'সংযোগ বিচ্ছিন্ন খেলোয়াড়ের সিদ্ধান্তের জন্য খেলা অপেক্ষায় আছে।' };
    }

    const player = room.players.find((p) => p.socketId === socketId);
    if (!player) return { ok: false, error: 'আপনি এই ম্যাচের খেলোয়াড় নন।' };
    if (player.isAi) return { ok: false, error: 'এই আসনটি বর্তমানে এআই চালাচ্ছে।' };

    const playerTurnIndex: CarromPlayerIndex = player.playerNumber === 1 ? 0 : 1;
    if (room.state.turn !== playerTurnIndex) {
      return { ok: false, error: 'এখন আপনার পালা নয়! প্রতিপক্ষের শটের জন্য অপেক্ষা করুন।' };
    }

    const shotRes = validateShotPayload(room.state, rawShot, playerTurnIndex);
    if (!shotRes.ok) return shotRes;

    return { ok: true, data: this.executeServerShot(room, shotRes.data, false) };
  }

  private executeServerShot(
    room: InternalCarromRoom,
    shot: CarromShotInput,
    autoAi: boolean,
  ): CarromShotResultPayload {
    this.clearMatchTimers(room);
    const state = room.state!;
    room.shotWarningActive = false;

    const sim = simulateCarromShotToSettle(state, shot);
    room.stateHash = sim.hash;

    if (state.phase === 'match_end') {
      room.status = 'finished';
      room.winnerIndex = state.matchWinner;
      room.winReason = 'score';
      this.clearMatchTimers(room);
    } else if (state.phase === 'board_end') {
      room.shotDeadlineMs = null;
      this.scheduleBoardAdvance(room);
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
      noticeBn: state.lastFoulBn ?? state.lastMessageBn ?? undefined,
    };
  }

  public advanceBoard(
    socketId: string,
    rawCode: unknown,
  ): Result<CarromStateSyncPayload> {
    const codeRes = sanitizeRoomCode(rawCode);
    if (!codeRes.ok) return codeRes;

    const room = this.rooms.get(codeRes.data);
    if (!room || !room.state || room.status !== 'started' || room.state.phase !== 'board_end') {
      return { ok: false, error: 'পরবর্তী বোর্ড শুরুর অবস্থা নেই।' };
    }

    const player = room.players.find((p) => p.socketId === socketId);
    if (!player) return { ok: false, error: 'আপনি এই ম্যাচের খেলোয়াড় নন।' };

    return { ok: true, data: this.performBoardAdvance(room) };
  }

  private performBoardAdvance(room: InternalCarromRoom): CarromStateSyncPayload {
    this.clearMatchTimers(room);
    const state = room.state!;
    startNextBoard(state);
    room.stateHash = computeCarromStateHash(state);
    this.scheduleNextShotTimerOrAi(room);

    const starter = room.players[state.turn];
    return {
      room: toPublicRoom(room),
      state: cloneState(state),
      stateHash: room.stateHash,
      noticeBn: `🎯 বোর্ড ${state.boardNumber} শুরু হয়েছে! প্রথম ব্রেক ${starter?.name ?? ''}-এর।`,
    };
  }

  private scheduleBoardAdvance(room: InternalCarromRoom): void {
    if (room.boardAdvanceTimer) {
      clearTimeout(room.boardAdvanceTimer);
      room.boardAdvanceTimer = null;
    }
    room.boardAdvanceTimer = setTimeout(() => {
      room.boardAdvanceTimer = null;
      if (room.status !== 'started' || !room.state || room.state.phase !== 'board_end') return;
      const sync = this.performBoardAdvance(room);
      this.callbacks.onStateSync?.(room.code, sync);
    }, this.boardEndAutoAdvanceMs);
  }

  private scheduleNextShotTimerOrAi(room: InternalCarromRoom): void {
    this.clearMatchTimers(room);
    const state = room.state;
    if (
      !state ||
      room.status !== 'started' ||
      state.phase !== 'place_and_aim' ||
      room.disconnectChoicePending
    ) {
      return;
    }

    const activePlayer = room.players[state.turn];
    if (!activePlayer) return;

    const expectedShotCount = state.shotCount;
    const expectedBoard = state.boardNumber;
    const expectedTurn = state.turn;

    if (activePlayer.isAi) {
      room.shotDeadlineMs = null;
      room.aiTimer = setTimeout(() => {
        room.aiTimer = null;
        if (
          room.status !== 'started' ||
          !room.state ||
          room.state.phase !== 'place_and_aim' ||
          room.disconnectChoicePending ||
          room.state.turn !== expectedTurn ||
          room.state.boardNumber !== expectedBoard ||
          room.state.shotCount !== expectedShotCount
        ) {
          return;
        }
        const curPlayer = room.players[room.state.turn];
        if (!curPlayer?.isAi) return;

        const aiShot = planCarromAiShot(room.state);
        const result = this.executeServerShot(room, aiShot, true);
        this.callbacks.onShotResult?.(room.code, result);
      }, this.aiActionDelayMs);
      return;
    }

    // 45-second shot timer with 15-second Bangla warning; timeout passes turn (no auto-shot)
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
          room.state.phase !== 'place_and_aim' ||
          room.disconnectChoicePending ||
          room.state.turn !== expectedTurn ||
          room.state.boardNumber !== expectedBoard ||
          room.state.shotCount !== expectedShotCount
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
      this.handleShotTimeout(room, expectedTurn, expectedBoard, expectedShotCount);
    }, this.shotTimeoutMs);
  }

  private handleShotTimeout(
    room: InternalCarromRoom,
    expectedTurn: CarromPlayerIndex,
    expectedBoard: number,
    expectedShotCount: number,
  ): void {
    if (
      room.status !== 'started' ||
      !room.state ||
      room.state.phase !== 'place_and_aim' ||
      room.disconnectChoicePending ||
      room.state.turn !== expectedTurn ||
      room.state.boardNumber !== expectedBoard ||
      room.state.shotCount !== expectedShotCount
    ) {
      return;
    }

    const timedOutPlayer = room.players[expectedTurn];
    passCarromTurnOnTimeout(room.state);
    room.stateHash = computeCarromStateHash(room.state);
    room.shotWarningActive = false;

    this.scheduleNextShotTimerOrAi(room);

    this.callbacks.onTurnTimeout?.(room.code, {
      room: toPublicRoom(room),
      state: cloneState(room.state)!,
      stateHash: room.stateHash,
      noticeBn: `⏱ সময় শেষ! ${timedOutPlayer?.name ?? 'খেলোয়াড়'} শট নেননি — চাল প্রতিপক্ষের কাছে চলে গেছে।`,
    });
  }

  public resign(socketId: string, rawCode: unknown): Result<CarromStateSyncPayload> {
    const codeRes = sanitizeRoomCode(rawCode);
    if (!codeRes.ok) return codeRes;
    const room = this.rooms.get(codeRes.data);
    if (!room || !room.state || room.status !== 'started') {
      return { ok: false, error: 'এই মুহূর্তে হার মানার মতো চলমান ম্যাচ নেই।' };
    }
    const player = room.players.find((p) => p.socketId === socketId);
    if (!player) return { ok: false, error: 'আপনি এই ম্যাচের খেলোয়াড় নন।' };

    this.clearMatchTimers(room);
    const winnerIdx: CarromPlayerIndex = player.playerNumber === 1 ? 1 : 0;
    room.status = 'finished';
    room.winnerIndex = winnerIdx;
    room.winReason = 'resignation';
    room.disconnectChoicePending = false;
    room.state.phase = 'match_end';
    room.state.matchWinner = winnerIdx;
    room.stateHash = computeCarromStateHash(room.state);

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

  public resolveDisconnectChoice(
    socketId: string,
    rawCode: unknown,
    decision: unknown,
  ): Result<CarromStateSyncPayload> {
    const codeRes = sanitizeRoomCode(rawCode);
    if (!codeRes.ok) return codeRes;
    if (decision !== 'forfeit_win' && decision !== 'ai_takeover') {
      return { ok: false, error: 'সিদ্ধান্তটি সঠিক নয়।' };
    }

    const room = this.rooms.get(codeRes.data);
    if (!room || !room.state || room.status !== 'started') {
      return { ok: false, error: 'এই রুমে চলমান ম্যাচ নেই।' };
    }
    if (!room.disconnectChoicePending || !room.disconnectedPlayerId) {
      return { ok: false, error: 'এই মুহূর্তে কোনো ডিসকানেক্ট সিদ্ধান্ত অপেক্ষমাণ নেই।' };
    }

    const chooser = room.players.find((p) => p.socketId === socketId);
    if (!chooser || chooser.id === room.disconnectedPlayerId) {
      return { ok: false, error: 'শুধুমাত্র সংযুক্ত প্রতিপক্ষ এই সিদ্ধান্ত নিতে পারবেন।' };
    }

    const missing = room.players.find((p) => p.id === room.disconnectedPlayerId);
    room.disconnectChoicePending = false;
    room.disconnectedPlayerId = null;
    room.disconnectedPlayerName = null;

    if (decision === 'forfeit_win') {
      this.clearMatchTimers(room);
      const winnerIdx: CarromPlayerIndex = chooser.playerNumber === 1 ? 0 : 1;
      room.status = 'finished';
      room.winnerIndex = winnerIdx;
      room.winReason = 'forfeit';
      room.state.phase = 'match_end';
      room.state.matchWinner = winnerIdx;
      room.stateHash = computeCarromStateHash(room.state);

      return {
        ok: true,
        data: {
          room: toPublicRoom(room),
          state: cloneState(room.state),
          stateHash: room.stateHash,
          noticeBn: `🏆 ${chooser.name} ওয়াকওভার জয় বেছে নিয়েছেন!`,
        },
      };
    }

    // AI Takeover
    if (missing) {
      missing.isAi = true;
      missing.aiTakeover = true;
    }
    this.scheduleNextShotTimerOrAi(room);

    return {
      ok: true,
      data: {
        room: toPublicRoom(room),
        state: cloneState(room.state),
        stateHash: room.stateHash,
        noticeBn: `🤖 ${missing?.name ?? 'প্রতিপক্ষ'}-এর আসনে এআই খেলা চালিয়ে যাচ্ছে!`,
      },
    };
  }

  public requestRematch(
    socketId: string,
    rawCode: unknown,
    forcedSeed?: number,
  ): Result<{
    room: CarromRoomState;
    started: boolean;
    matchStart?: CarromMatchStartPayload;
    noticeBn: string;
  }> {
    const codeRes = sanitizeRoomCode(rawCode);
    if (!codeRes.ok) return codeRes;
    const room = this.rooms.get(codeRes.data);
    if (!room || room.status !== 'finished') {
      return { ok: false, error: 'ম্যাচ শেষ হওয়ার আগে রিম্যাচ চাওয়া যাবে না।' };
    }
    const player = room.players.find((p) => p.socketId === socketId);
    if (!player) return { ok: false, error: 'আপনি এই রুমের খেলোয়াড় নন।' };

    if (!room.rematchRequestedBy.includes(player.id)) {
      room.rematchRequestedBy.push(player.id);
    }

    const connectedHumans = room.players.filter((p) => p.connected && !p.isAi);
    if (connectedHumans.length < 2) {
      return { ok: false, error: 'রিম্যাচের জন্য উভয় খেলোয়াড়কে সংযুক্ত থাকতে হবে।' };
    }

    const bothAgreed = connectedHumans.every((p) => room.rematchRequestedBy.includes(p.id));
    if (!bothAgreed) {
      return {
        ok: true,
        data: {
          room: toPublicRoom(room),
          started: false,
          noticeBn: `🔄 ${player.name} রিম্যাচ খেলতে চান!`,
        },
      };
    }

    // Swap who breaks on rematch!
    const swappedFirstTurn: CarromPlayerIndex = room.lastFirstTurn === 0 ? 1 : 0;
    const seed = forcedSeed ?? crypto.randomInt(1, 0x7fffffff);
    const matchStart = this.initializeFreshMatch(room, seed, swappedFirstTurn);

    return {
      ok: true,
      data: {
        room: toPublicRoom(room),
        started: true,
        matchStart,
        noticeBn: `🔄 রিম্যাচ শুরু হয়েছে! এবার ব্রেক করবেন ${matchStart.firstPlayerName}।`,
      },
    };
  }

  public validateQuickChat(
    socketId: string,
    rawCode: unknown,
    rawPresetId: unknown,
  ): Result<CarromQuickChatMessage> {
    const codeRes = sanitizeRoomCode(rawCode);
    if (!codeRes.ok) return codeRes;
    const room = this.rooms.get(codeRes.data);
    if (!room) return { ok: false, error: 'রুমটি খুঁজে পাওয়া যায়নি।' };
    const player = room.players.find((p) => p.socketId === socketId);
    if (!player) return { ok: false, error: 'আপনি এই রুমের খেলোয়াড় নন।' };

    const preset = CARROM_QUICK_CHAT_PRESETS.find((p) => p.id === rawPresetId);
    if (!preset) {
      return { ok: false, error: 'চ্যাট বার্তাটি অনুমোদিত নয়।' };
    }

    return {
      ok: true,
      data: {
        id: crypto.randomUUID(),
        playerId: player.id,
        playerName: player.name,
        presetId: preset.id as CarromQuickChatPresetId,
        textBn: preset.textBn,
        timestamp: Date.now(),
      },
    };
  }

  public leaveOrDisconnect(
    socketId: string,
    rawCode?: string,
    explicitLeave = false,
  ): {
    roomCode: string;
    closed: boolean;
    reasonBn?: string;
    updatedRoom?: CarromRoomState;
    noticeBn?: string;
  } | null {
    const session = this.socketToSession.get(socketId);
    const code = rawCode ? rawCode.trim().toUpperCase() : session?.code;
    this.socketToSession.delete(socketId);
    if (!code) return null;

    const room = this.rooms.get(code);
    if (!room) return null;

    const idx = room.players.findIndex((p) => p.socketId === socketId);
    if (idx === -1) return null;
    const leaving = room.players[idx];

    if (room.status === 'lobby') {
      if (leaving.id === room.hostId) {
        this.destroyRoom(room);
        return {
          roomCode: code,
          closed: true,
          reasonBn: 'হোস্ট রুম ছেড়ে চলে যাওয়ায় রুমটি বন্ধ হয়ে গেছে।',
        };
      }
      room.players.splice(idx, 1);
      return {
        roomCode: code,
        closed: false,
        updatedRoom: toPublicRoom(room),
        noticeBn: `${leaving.name} রুম ছেড়ে চলে গেছেন।`,
      };
    }

    if (room.status === 'finished') {
      leaving.socketId = null;
      leaving.connected = false;
      const anyConnected = room.players.some((p) => p.connected);
      if (!anyConnected) {
        this.destroyRoom(room);
        return { roomCode: code, closed: true, reasonBn: 'সবাই রুম ছেড়েছেন।' };
      }
      return {
        roomCode: code,
        closed: false,
        updatedRoom: toPublicRoom(room),
        noticeBn: `${leaving.name} রুম ছেড়েছেন।`,
      };
    }

    // Active match: explicit leave triggers immediate disconnect choice; network drop starts 2-min grace
    leaving.socketId = null;
    leaving.connected = false;

    const otherConnected = room.players.some((p) => p.id !== leaving.id && p.connected);
    if (!otherConnected) {
      if (leaving.disconnectTimer) clearTimeout(leaving.disconnectTimer);
      leaving.disconnectTimer = setTimeout(() => {
        if (!room.players.some((p) => p.connected)) {
          this.destroyRoom(room);
        }
      }, this.reconnectWindowMs);
      return null;
    }

    if (explicitLeave) {
      this.clearMatchTimers(room);
      room.disconnectChoicePending = true;
      room.disconnectedPlayerId = leaving.id;
      room.disconnectedPlayerName = leaving.name;
      return {
        roomCode: code,
        closed: false,
        updatedRoom: toPublicRoom(room),
        noticeBn: `⚠️ ${leaving.name} খেলা ছেড়ে দিয়েছেন — ওয়াকওভার জয় নিন অথবা এআই-এর সাথে চালিয়ে যান।`,
      };
    }

    if (leaving.disconnectTimer) clearTimeout(leaving.disconnectTimer);
    leaving.disconnectTimer = setTimeout(() => {
      leaving.disconnectTimer = null;
      if (room.status !== 'started' || leaving.connected) return;
      this.clearMatchTimers(room);
      room.disconnectChoicePending = true;
      room.disconnectedPlayerId = leaving.id;
      room.disconnectedPlayerName = leaving.name;
      this.callbacks.onDisconnectExpired?.(room.code, {
        room: toPublicRoom(room),
        noticeBn: `⚠️ ${leaving.name} ২ মিনিটের মধ্যে ফিরে আসেননি — ওয়াকওভার জয় নিন অথবা এআই-এর সাথে চালিয়ে যান।`,
      });
    }, this.reconnectWindowMs);

    return {
      roomCode: code,
      closed: false,
      updatedRoom: toPublicRoom(room),
      noticeBn: `⚠️ ${leaving.name} সংযোগ বিচ্ছিন্ন হয়েছেন (২ মিনিট অপেক্ষা করা হচ্ছে)...`,
    };
  }

  private clearMatchTimers(room: InternalCarromRoom): void {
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
    if (room.boardAdvanceTimer) {
      clearTimeout(room.boardAdvanceTimer);
      room.boardAdvanceTimer = null;
    }
    room.shotDeadlineMs = null;
  }

  private destroyRoom(room: InternalCarromRoom): void {
    this.clearMatchTimers(room);
    for (const p of room.players) {
      if (p.disconnectTimer) {
        clearTimeout(p.disconnectTimer);
        p.disconnectTimer = null;
      }
      if (p.socketId) {
        this.socketToSession.delete(p.socketId);
      }
    }
    this.rooms.delete(room.code);
    this.registry.unregister(room.code);
  }

  public disposeAll(): void {
    for (const room of [...this.rooms.values()]) {
      this.destroyRoom(room);
    }
  }
}
