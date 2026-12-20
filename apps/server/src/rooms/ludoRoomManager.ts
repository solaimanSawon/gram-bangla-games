import crypto from 'node:crypto';
import {
  CLOCKWISE_COLORS,
  DEFAULT_LUDO_ONLINE_SETTINGS,
  LUDO_COLOR_META,
  LUDO_ONLINE_RULES,
  LUDO_QUICK_CHAT_PRESETS,
  applyTokenMove,
  chooseLudoAiMove,
  createOnlineLudoState,
  getLegalTokenIds,
  pickSeededRandomLegalToken,
  rollDice,
  type AiDifficulty,
  type LastRollRecord,
  type LudoColor,
  type LudoMoveRecord,
  type LudoOnlineSettings,
  type LudoQuickChatMessage,
  type LudoQuickChatPresetId,
  type LudoRoomPlayer,
  type LudoRoomState,
  type LudoSessionCredentials,
  type LudoState,
  type LudoMovedEventPayload,
  type LudoRolledEventPayload,
  type LudoStateSyncPayload,
} from '@gram-bangla/shared';
import { RoomRegistry } from './roomRegistry.js';

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

const AI_NUM_BN = ['০', '১', '২', '৩', '৪'] as const;

interface InternalLudoPlayer extends LudoRoomPlayer {
  socketId: string | null;
  reconnectToken: string;
  disconnectTimer: NodeJS.Timeout | null;
  lastChatAt: number;
}

interface InternalLudoRoom {
  code: string;
  status: 'lobby' | 'playing' | 'finished';
  hostPlayerId: string;
  players: InternalLudoPlayer[];
  settings: LudoOnlineSettings;
  createdAt: string;
  state: LudoState | null;
  turnDeadlineMs: number | null;
  turnTimer: NodeJS.Timeout | null;
  aiTimer: NodeJS.Timeout | null;
  timeoutFollowupTimer: NodeJS.Timeout | null;
}

export interface LudoRoomCallbacks {
  onRoomUpdated?: (code: string, payload: { room: LudoRoomState; noticeBn?: string }) => void;
  onMatchStarted?: (
    code: string,
    payload: { room: LudoRoomState; state: LudoState; noticeBn?: string },
  ) => void;
  onRolled?: (code: string, payload: LudoRolledEventPayload) => void;
  onMoved?: (code: string, payload: LudoMovedEventPayload) => void;
  onStateSync?: (code: string, payload: LudoStateSyncPayload) => void;
  onClosed?: (code: string, payload: { code: string; reasonBn: string }) => void;
}

export interface LudoRoomManagerOptions {
  registry?: RoomRegistry;
  callbacks?: LudoRoomCallbacks;
  turnTimeoutMs?: number;
  reconnectWindowMs?: number;
  aiActionDelayMs?: number;
  timeoutAutoMoveDelayMs?: number;
}

function sanitizeDisplayName(raw: unknown): Result<string> {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'সঠিক নাম লিখুন।' };
  }
  const cleaned = raw.replace(/[\r\n\t\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (
    cleaned.length < LUDO_ONLINE_RULES.DISPLAY_NAME_MIN ||
    cleaned.length > LUDO_ONLINE_RULES.DISPLAY_NAME_MAX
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
  if (!LUDO_ONLINE_RULES.ROOM_CODE_REGEX.test(normalized)) {
    return {
      ok: false,
      error: 'রুম কোড অবশ্যই ৬ অক্ষরের (ইংরেজি অক্ষর ও সংখ্যা) হতে হবে।',
    };
  }
  return { ok: true, data: normalized };
}

function validateSettingsPatch(raw: unknown): Result<Partial<LudoOnlineSettings>> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ok: false, error: 'সেটিংসের তথ্য সঠিক নয়।' };
  }
  const input = raw as Record<string, unknown>;
  const allowed = new Set(['fillWithAi', 'aiDifficulty']);
  for (const key of Object.keys(input)) {
    if (!allowed.has(key)) {
      return { ok: false, error: 'অবৈধ সেটিংস পাঠানো হয়েছে।' };
    }
  }

  const patch: Partial<LudoOnlineSettings> = {};
  if ('fillWithAi' in input) {
    if (typeof input.fillWithAi !== 'boolean') {
      return { ok: false, error: 'এআই পূরণ সেটিংস সঠিক নয়।' };
    }
    patch.fillWithAi = input.fillWithAi;
  }

  if ('aiDifficulty' in input) {
    if (
      typeof input.aiDifficulty !== 'string' ||
      !LUDO_ONLINE_RULES.VALID_DIFFICULTIES.includes(input.aiDifficulty as AiDifficulty)
    ) {
      return { ok: false, error: 'এআই-এর দক্ষতা সঠিক নয়।' };
    }
    patch.aiDifficulty = input.aiDifficulty as AiDifficulty;
  }

  if (Object.keys(patch).length === 0) {
    return { ok: false, error: 'পরিবর্তনের জন্য কোনো বৈধ সেটিংস নেই।' };
  }

  return { ok: true, data: patch };
}

function safeTokenEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function toPublicPlayer(p: InternalLudoPlayer): LudoRoomPlayer {
  return {
    id: p.id,
    name: p.name,
    color: p.color,
    isHost: p.isHost,
    ready: p.ready,
    isAi: p.isAi,
    aiTakeover: p.aiTakeover,
    connected: p.connected,
    seatIndex: p.seatIndex,
  };
}

function toPublicRoom(room: InternalLudoRoom): LudoRoomState {
  return {
    code: room.code,
    gameType: 'ludo',
    status: room.status,
    hostPlayerId: room.hostPlayerId,
    players: room.players.map(toPublicPlayer),
    settings: { ...room.settings },
    createdAt: room.createdAt,
    turnDeadlineMs: room.turnDeadlineMs,
  };
}

function cloneState(state: LudoState | null): LudoState | null {
  if (!state) return null;
  return structuredClone(state);
}

const PRESET_MAP = new Map<string, { id: LudoQuickChatPresetId; textBn: string }>(
  LUDO_QUICK_CHAT_PRESETS.map((p) => [p.id, p]),
);

/**
 * Authoritative in-memory room & gameplay manager for Online Ludo (2-4 players).
 * - Server owns the match seed, dice rolls, turn timers, reconnect grace window, and AI seats.
 * - Never trusts client dice values, turn claims, or illegal token moves.
 */
export class LudoRoomManager {
  private readonly rooms = new Map<string, InternalLudoRoom>();
  private readonly socketToSession = new Map<string, { code: string; playerId: string }>();
  private readonly registry: RoomRegistry;
  private readonly callbacks: LudoRoomCallbacks;
  private readonly turnTimeoutMs: number;
  private readonly reconnectWindowMs: number;
  private readonly aiActionDelayMs: number;
  private readonly timeoutAutoMoveDelayMs: number;

  constructor(options: LudoRoomManagerOptions = {}) {
    this.registry = options.registry ?? new RoomRegistry();
    this.callbacks = options.callbacks ?? {};
    this.turnTimeoutMs = options.turnTimeoutMs ?? LUDO_ONLINE_RULES.TURN_TIMEOUT_MS;
    this.reconnectWindowMs = options.reconnectWindowMs ?? LUDO_ONLINE_RULES.RECONNECT_WINDOW_MS;
    this.aiActionDelayMs = options.aiActionDelayMs ?? 480;
    this.timeoutAutoMoveDelayMs = options.timeoutAutoMoveDelayMs ?? 420;
  }

  public getSessionForSocket(socketId: string): { code: string; playerId: string } | undefined {
    return this.socketToSession.get(socketId);
  }

  public getRoomSnapshot(code: string): { room: LudoRoomState; state: LudoState | null } | null {
    const room = this.rooms.get(code.trim().toUpperCase());
    if (!room) return null;
    return { room: toPublicRoom(room), state: cloneState(room.state) };
  }

  private clearTurnAndAiTimers(room: InternalLudoRoom): void {
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = null;
    }
    if (room.aiTimer) {
      clearTimeout(room.aiTimer);
      room.aiTimer = null;
    }
    if (room.timeoutFollowupTimer) {
      clearTimeout(room.timeoutFollowupTimer);
      room.timeoutFollowupTimer = null;
    }
    room.turnDeadlineMs = null;
  }

  private clearAllRoomTimers(room: InternalLudoRoom): void {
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

  private pickNextAvailableColor(room: InternalLudoRoom): LudoColor | null {
    const taken = new Set(room.players.map((p) => p.color));
    for (const color of LUDO_ONLINE_RULES.SEAT_COLOR_ORDER) {
      if (!taken.has(color)) return color;
    }
    return null;
  }

  public createRoom(
    socketId: string,
    rawDisplayName: unknown,
  ): Result<LudoSessionCredentials> {
    const nameRes = sanitizeDisplayName(rawDisplayName);
    if (!nameRes.ok) return nameRes;

    const code = this.registry.generateUniqueCode(
      'ludo',
      LUDO_ONLINE_RULES.ROOM_CODE_ALPHABET,
      LUDO_ONLINE_RULES.ROOM_CODE_LENGTH,
    );

    const playerId = crypto.randomBytes(8).toString('hex');
    const reconnectToken = crypto.randomBytes(16).toString('hex');

    const host: InternalLudoPlayer = {
      id: playerId,
      name: nameRes.data,
      color: LUDO_ONLINE_RULES.SEAT_COLOR_ORDER[0],
      isHost: true,
      ready: false,
      isAi: false,
      aiTakeover: false,
      connected: true,
      seatIndex: null,
      socketId,
      reconnectToken,
      disconnectTimer: null,
      lastChatAt: 0,
    };

    const room: InternalLudoRoom = {
      code,
      status: 'lobby',
      hostPlayerId: playerId,
      players: [host],
      settings: { ...DEFAULT_LUDO_ONLINE_SETTINGS },
      createdAt: new Date().toISOString(),
      state: null,
      turnDeadlineMs: null,
      turnTimer: null,
      aiTimer: null,
      timeoutFollowupTimer: null,
    };

    this.rooms.set(code, room);
    this.socketToSession.set(socketId, { code, playerId });

    return {
      ok: true,
      data: {
        room: toPublicRoom(room),
        state: null,
        selfPlayerId: playerId,
        reconnectToken,
      },
    };
  }

  public joinRoom(
    socketId: string,
    rawCode: unknown,
    rawDisplayName: unknown,
  ): Result<{ credentials: LudoSessionCredentials; joinedName: string }> {
    const codeRes = sanitizeRoomCode(rawCode);
    if (!codeRes.ok) return codeRes;

    const nameRes = sanitizeDisplayName(rawDisplayName);
    if (!nameRes.ok) return nameRes;

    const room = this.rooms.get(codeRes.data);
    if (!room) {
      const otherGame = this.registry.getGameType(codeRes.data);
      if (otherGame === 'pen-fight') {
        return {
          ok: false,
          error: 'এই কোডটি কলম টোক্কা রুমের — লুডু রুমের নয়।',
        };
      }
      return {
        ok: false,
        error: 'এই কোডের কোনো লুডু রুম পাওয়া যায়নি। কোডটি আবার যাচাই করুন।',
      };
    }

    if (room.status !== 'lobby') {
      return {
        ok: false,
        error: 'এই রুমে খেলা ইতিমধ্যে শুরু হয়ে গেছে।',
      };
    }

    const existing = room.players.find((p) => p.socketId === socketId);
    if (existing) {
      return {
        ok: true,
        data: {
          credentials: {
            room: toPublicRoom(room),
            state: cloneState(room.state),
            selfPlayerId: existing.id,
            reconnectToken: existing.reconnectToken,
          },
          joinedName: existing.name,
        },
      };
    }

    if (room.players.length >= LUDO_ONLINE_RULES.MAX_PLAYERS) {
      return {
        ok: false,
        error: 'রুমটি পূর্ণ হয়ে গেছে (সর্বোচ্চ ৪ জন খেলোয়াড় খেলতে পারবেন)।',
      };
    }

    const nextColor = this.pickNextAvailableColor(room);
    if (!nextColor) {
      return { ok: false, error: 'রুমে কোনো খালি রঙ বাকি নেই।' };
    }

    const playerId = crypto.randomBytes(8).toString('hex');
    const reconnectToken = crypto.randomBytes(16).toString('hex');
    const guest: InternalLudoPlayer = {
      id: playerId,
      name: nameRes.data,
      color: nextColor,
      isHost: false,
      ready: false,
      isAi: false,
      aiTakeover: false,
      connected: true,
      seatIndex: null,
      socketId,
      reconnectToken,
      disconnectTimer: null,
      lastChatAt: 0,
    };

    room.players.push(guest);
    this.socketToSession.set(socketId, { code: room.code, playerId });

    return {
      ok: true,
      data: {
        credentials: {
          room: toPublicRoom(room),
          state: null,
          selfPlayerId: playerId,
          reconnectToken,
        },
        joinedName: guest.name,
      },
    };
  }

  public toggleReady(
    socketId: string,
    rawCode: unknown,
  ): Result<{ room: LudoRoomState; playerName: string; ready: boolean }> {
    const codeRes = sanitizeRoomCode(rawCode);
    if (!codeRes.ok) return codeRes;

    const room = this.rooms.get(codeRes.data);
    if (!room) return { ok: false, error: 'রুমটি আর সক্রিয় নেই।' };
    if (room.status !== 'lobby') {
      return { ok: false, error: 'খেলা ইতিমধ্যে শুরু হয়ে গেছে।' };
    }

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
  ): Result<LudoRoomState> {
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
    if (!caller || caller.id !== room.hostPlayerId) {
      return { ok: false, error: 'শুধু রুমের হোস্ট সেটিংস পরিবর্তন করতে পারবেন।' };
    }

    room.settings = { ...room.settings, ...patchRes.data };
    return { ok: true, data: toPublicRoom(room) };
  }

  public startMatch(
    socketId: string,
    rawCode: unknown,
    forcedSeed?: number,
  ): Result<{ room: LudoRoomState; state: LudoState }> {
    const codeRes = sanitizeRoomCode(rawCode);
    if (!codeRes.ok) return codeRes;

    const room = this.rooms.get(codeRes.data);
    if (!room) return { ok: false, error: 'রুমটি আর সক্রিয় নেই।' };
    if (room.status !== 'lobby') {
      return { ok: false, error: 'এই রুমে খেলা ইতিমধ্যে শুরু হয়ে গেছে।' };
    }

    const caller = room.players.find((p) => p.socketId === socketId);
    if (!caller || caller.id !== room.hostPlayerId) {
      return { ok: false, error: 'শুধু রুমের হোস্ট খেলা শুরু করতে পারবেন।' };
    }

    const humans = room.players.filter((p) => !p.isAi);
    if (humans.length < LUDO_ONLINE_RULES.MIN_HUMANS_TO_START) {
      return { ok: false, error: 'খেলা শুরু করতে কমপক্ষে ২ জন খেলোয়াড় থাকতে হবে।' };
    }

    const readyCount = humans.filter((p) => p.ready).length;
    if (readyCount < LUDO_ONLINE_RULES.MIN_HUMANS_TO_START || readyCount < humans.length) {
      return { ok: false, error: 'খেলা শুরু করতে উপস্থিত সবাইকে প্রস্তুত হতে হবে।' };
    }

    // Fill empty seats with AI bots if host enabled fillWithAi
    if (room.settings.fillWithAi && room.players.length < LUDO_ONLINE_RULES.MAX_PLAYERS) {
      let aiIndex = 1;
      while (room.players.length < LUDO_ONLINE_RULES.MAX_PLAYERS) {
        const nextColor = this.pickNextAvailableColor(room);
        if (!nextColor) break;
        const colorName = LUDO_COLOR_META[nextColor].nameBn;
        room.players.push({
          id: `ai_${nextColor}_${crypto.randomBytes(4).toString('hex')}`,
          name: `এআই ${AI_NUM_BN[aiIndex] ?? aiIndex} (${colorName})`,
          color: nextColor,
          isHost: false,
          ready: true,
          isAi: true,
          aiTakeover: false,
          connected: true,
          seatIndex: null,
          socketId: null,
          reconnectToken: '',
          disconnectTimer: null,
          lastChatAt: 0,
        });
        aiIndex += 1;
      }
    }

    // Order participating seats clockwise (red -> green -> yellow -> blue)
    room.players.sort(
      (a, b) => CLOCKWISE_COLORS.indexOf(a.color) - CLOCKWISE_COLORS.indexOf(b.color),
    );
    room.players.forEach((p, idx) => {
      p.seatIndex = idx;
    });

    const seed =
      forcedSeed !== undefined ? forcedSeed : crypto.randomInt(1, 0x7fffffff);

    const seats = room.players.map((p) => ({
      color: p.color,
      nameBn: p.isAi ? p.name : `${p.name} (${LUDO_COLOR_META[p.color].nameBn})`,
      isAi: p.isAi,
    }));

    room.state = createOnlineLudoState(seats, seed);
    room.status = 'playing';

    this.scheduleNextTurnOrAi(room);

    return {
      ok: true,
      data: {
        room: toPublicRoom(room),
        state: cloneState(room.state)!,
      },
    };
  }

  /**
   * Authoritative server-side dice roll.
   * Rejects out-of-turn requests and never accepts a dice value from the client.
   */
  public rollDiceForSocket(
    socketId: string,
    rawCode: unknown,
    forcedValueForTest?: number,
  ): Result<LudoRolledEventPayload> {
    const codeRes = sanitizeRoomCode(rawCode);
    if (!codeRes.ok) return codeRes;

    const room = this.rooms.get(codeRes.data);
    if (!room || !room.state || room.status !== 'playing') {
      return { ok: false, error: 'এই রুমে কোনো সক্রিয় খেলা চলছে না।' };
    }

    const player = room.players.find((p) => p.socketId === socketId);
    if (!player || player.seatIndex === null) {
      return { ok: false, error: 'আপনি এই ম্যাচের খেলোয়াড় নন।' };
    }

    if (player.isAi) {
      return { ok: false, error: 'এই আসনটি বর্তমানে এআই নিয়ন্ত্রণ করছে।' };
    }

    if (room.state.turnIndex !== player.seatIndex) {
      return { ok: false, error: 'এখন আপনার পালা নয়! নিজের পালার জন্য অপেক্ষা করুন।' };
    }

    if (room.state.turnPhase !== 'awaiting_roll') {
      return { ok: false, error: 'ছক্কা ইতিমধ্যে চালা হয়েছে, এখন একটি বৈধ গুটি চালুন।' };
    }

    return {
      ok: true,
      data: this.executeServerRoll(room, false, forcedValueForTest),
    };
  }

  /**
   * Authoritative server-side token move.
   * Rejects out-of-turn or illegal token moves against the shared Ludo rules core.
   */
  public moveTokenForSocket(
    socketId: string,
    rawCode: unknown,
    rawTokenId: unknown,
  ): Result<LudoMovedEventPayload> {
    const codeRes = sanitizeRoomCode(rawCode);
    if (!codeRes.ok) return codeRes;

    if (
      typeof rawTokenId !== 'number' ||
      !Number.isInteger(rawTokenId) ||
      rawTokenId < 0 ||
      rawTokenId > 3
    ) {
      return { ok: false, error: 'অবৈধ গুটি নির্বাচন করা হয়েছে।' };
    }

    const room = this.rooms.get(codeRes.data);
    if (!room || !room.state || room.status !== 'playing') {
      return { ok: false, error: 'এই রুমে কোনো সক্রিয় খেলা চলছে না।' };
    }

    const player = room.players.find((p) => p.socketId === socketId);
    if (!player || player.seatIndex === null) {
      return { ok: false, error: 'আপনি এই ম্যাচের খেলোয়াড় নন।' };
    }

    if (player.isAi) {
      return { ok: false, error: 'এই আসনটি বর্তমানে এআই নিয়ন্ত্রণ করছে।' };
    }

    if (room.state.turnIndex !== player.seatIndex) {
      return { ok: false, error: 'এখন আপনার পালা নয়!' };
    }

    if (room.state.turnPhase !== 'awaiting_move') {
      return { ok: false, error: 'আগে ছক্কা চালতে হবে।' };
    }

    const legalIds = getLegalTokenIds(room.state);
    if (!legalIds.includes(rawTokenId)) {
      return { ok: false, error: 'এই গুটিটি এখন চালা যাবে না (অবৈধ চাল)।' };
    }

    return {
      ok: true,
      data: this.executeServerMove(room, rawTokenId, false),
    };
  }

  private executeServerRoll(
    room: InternalLudoRoom,
    auto: boolean,
    forcedValueForTest?: number,
  ): LudoRolledEventPayload {
    this.clearTurnAndAiTimers(room);
    const prevState = room.state!;
    const activePlayerName = prevState.players[prevState.turnIndex].nameBn;

    const nextState = rollDice(prevState, forcedValueForTest);
    room.state = nextState;
    const roll: LastRollRecord = nextState.lastRoll!;

    let noticeBn: string | undefined;
    if (auto) {
      noticeBn = `⏱ সময় শেষ! ${activePlayerName}-এর হয়ে স্বয়ংক্রিয় ছক্কা চালা হয়েছে।`;
    } else if (roll.outcome === 'three_sixes') {
      noticeBn = `⚠️ ${activePlayerName} পরপর ৩ বার ৬ তুলেছে — চাল বাতিল!`;
    } else if (roll.outcome === 'no_moves') {
      noticeBn = `${activePlayerName}-এর কোনো বৈধ চাল নেই — পরের পালা।`;
    }

    if (!auto) {
      this.scheduleNextTurnOrAi(room);
    }

    return {
      room: toPublicRoom(room),
      state: cloneState(nextState)!,
      roll,
      auto,
      noticeBn,
    };
  }

  private executeServerMove(
    room: InternalLudoRoom,
    tokenId: number,
    auto: boolean,
  ): LudoMovedEventPayload {
    this.clearTurnAndAiTimers(room);
    const prevState = room.state!;
    const activeName = prevState.players[prevState.turnIndex].nameBn;

    const nextState = applyTokenMove(prevState, tokenId);
    room.state = nextState;
    const move: LudoMoveRecord = nextState.lastMove!;

    if (nextState.status === 'finished') {
      room.status = 'finished';
      this.clearAllRoomTimers(room);
    } else {
      this.scheduleNextTurnOrAi(room);
    }

    const noticeBn = auto
      ? `⏱ সময় শেষ! ${activeName}-এর হয়ে স্বয়ংক্রিয় চাল দেওয়া হয়েছে।`
      : undefined;

    return {
      room: toPublicRoom(room),
      state: cloneState(nextState)!,
      move,
      auto,
      noticeBn,
    };
  }

  private scheduleNextTurnOrAi(room: InternalLudoRoom): void {
    this.clearTurnAndAiTimers(room);
    const state = room.state;
    if (!state || room.status !== 'playing' || state.status !== 'playing') {
      return;
    }

    const activeSeat = room.players[state.turnIndex];
    if (!activeSeat) return;

    // AI seat (either fillWithAi bot or AI-takeover after 2-minute disconnect)
    if (activeSeat.isAi) {
      room.turnDeadlineMs = null;
      const expectedMoveCount = state.moveCount;
      const expectedTurnIndex = state.turnIndex;
      const expectedPhase = state.turnPhase;

      room.aiTimer = setTimeout(() => {
        room.aiTimer = null;
        if (
          room.status !== 'playing' ||
          !room.state ||
          room.state.status !== 'playing' ||
          room.state.turnIndex !== expectedTurnIndex ||
          room.state.moveCount !== expectedMoveCount ||
          room.state.turnPhase !== expectedPhase
        ) {
          return;
        }
        const curSeat = room.players[room.state.turnIndex];
        if (!curSeat?.isAi) return;

        if (room.state.turnPhase === 'awaiting_roll') {
          const payload = this.executeServerRoll(room, false);
          this.callbacks.onRolled?.(room.code, payload);
        } else if (room.state.turnPhase === 'awaiting_move') {
          const { tokenId, nextRngState } = chooseLudoAiMove(
            room.state,
            room.settings.aiDifficulty,
          );
          if (tokenId === null) return;
          room.state = { ...room.state, rngState: nextRngState };
          const payload = this.executeServerMove(room, tokenId, false);
          this.callbacks.onMoved?.(room.code, payload);
        }
      }, this.aiActionDelayMs);
      return;
    }

    // Human seat: start 30-second turn timer
    const deadline = Date.now() + this.turnTimeoutMs;
    room.turnDeadlineMs = deadline;

    const expectedMoveCount = state.moveCount;
    const expectedTurnIndex = state.turnIndex;
    const expectedPhase = state.turnPhase;

    room.turnTimer = setTimeout(() => {
      room.turnTimer = null;
      this.handleTurnTimeout(room, expectedTurnIndex, expectedMoveCount, expectedPhase);
    }, this.turnTimeoutMs);
  }

  private handleTurnTimeout(
    room: InternalLudoRoom,
    expectedTurnIndex: number,
    expectedMoveCount: number,
    expectedPhase: 'awaiting_roll' | 'awaiting_move',
  ): void {
    if (
      room.status !== 'playing' ||
      !room.state ||
      room.state.status !== 'playing' ||
      room.state.turnIndex !== expectedTurnIndex ||
      room.state.moveCount !== expectedMoveCount ||
      room.state.turnPhase !== expectedPhase
    ) {
      return;
    }

    if (room.state.turnPhase === 'awaiting_roll') {
      const rollPayload = this.executeServerRoll(room, true);
      const afterRollState = rollPayload.state;
      // If roll produced legal moves, automatically make a random legal move right after
      if (afterRollState.turnPhase === 'awaiting_move') {
        this.callbacks.onRolled?.(room.code, rollPayload);
        const postRollMoveCount = afterRollState.moveCount;
        const postRollTurnIndex = afterRollState.turnIndex;
        room.timeoutFollowupTimer = setTimeout(() => {
          room.timeoutFollowupTimer = null;
          if (
            room.status !== 'playing' ||
            !room.state ||
            room.state.turnPhase !== 'awaiting_move' ||
            room.state.moveCount !== postRollMoveCount ||
            room.state.turnIndex !== postRollTurnIndex
          ) {
            return;
          }
          const { tokenId, nextRngState } = pickSeededRandomLegalToken(room.state);
          if (tokenId === null) {
            this.scheduleNextTurnOrAi(room);
            return;
          }
          room.state = { ...room.state, rngState: nextRngState };
          const movePayload = this.executeServerMove(room, tokenId, true);
          this.callbacks.onMoved?.(room.code, movePayload);
        }, this.timeoutAutoMoveDelayMs);
      } else {
        // No moves or three sixes: turn already passed; schedule next turn cleanly
        this.scheduleNextTurnOrAi(room);
        this.callbacks.onRolled?.(room.code, {
          ...rollPayload,
          room: toPublicRoom(room),
        });
      }
      return;
    }

    if (room.state.turnPhase === 'awaiting_move') {
      const { tokenId, nextRngState } = pickSeededRandomLegalToken(room.state);
      if (tokenId === null) {
        this.scheduleNextTurnOrAi(room);
        return;
      }
      room.state = { ...room.state, rngState: nextRngState };
      const movePayload = this.executeServerMove(room, tokenId, true);
      this.callbacks.onMoved?.(room.code, movePayload);
    }
  }

  public reconnectPlayer(
    socketId: string,
    rawCode: unknown,
    rawToken: unknown,
  ): Result<{ credentials: LudoSessionCredentials; playerName: string }> {
    const codeRes = sanitizeRoomCode(rawCode);
    if (!codeRes.ok) return codeRes;

    if (typeof rawToken !== 'string' || rawToken.trim().length < 16) {
      return { ok: false, error: 'রিকানেক্ট টোকেন সঠিক নয়।' };
    }

    const room = this.rooms.get(codeRes.data);
    if (!room) {
      return { ok: false, error: 'রুমটি আর চালু নেই।' };
    }

    const player = room.players.find(
      (p) => p.reconnectToken.length > 0 && safeTokenEquals(p.reconnectToken, rawToken.trim()),
    );
    if (!player) {
      return { ok: false, error: 'এই রুমের সাথে আপনার সেশন মেলেনি।' };
    }

    if (player.disconnectTimer) {
      clearTimeout(player.disconnectTimer);
      player.disconnectTimer = null;
    }

    // Remove old socket mapping if any
    if (player.socketId && player.socketId !== socketId) {
      this.socketToSession.delete(player.socketId);
    }

    player.socketId = socketId;
    player.connected = true;
    this.socketToSession.set(socketId, { code: room.code, playerId: player.id });

    // If AI had taken over after 2 minutes while the match is still running, let human reclaim seat
    if (player.aiTakeover && room.status === 'playing' && room.state && player.seatIndex !== null) {
      player.isAi = false;
      player.aiTakeover = false;
      const colorName = LUDO_COLOR_META[player.color].nameBn;
      room.state.players[player.seatIndex].isAi = false;
      room.state.players[player.seatIndex].nameBn = `${player.name} (${colorName})`;
      if (room.state.turnIndex === player.seatIndex) {
        this.scheduleNextTurnOrAi(room);
      }
    }

    return {
      ok: true,
      data: {
        credentials: {
          room: toPublicRoom(room),
          state: cloneState(room.state),
          selfPlayerId: player.id,
          reconnectToken: player.reconnectToken,
        },
        playerName: player.name,
      },
    };
  }

  public validateQuickChat(
    socketId: string,
    rawCode: unknown,
    rawPresetId: unknown,
  ): Result<LudoQuickChatMessage> {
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
        color: player.color,
        presetId: preset.id,
        textBn: preset.textBn,
        timestamp: now,
      },
    };
  }

  /**
   * Explicit leave (user clicked "Leave Room").
   */
  public leaveExplicitly(socketId: string, rawCode?: string): {
    roomCode: string;
    closed: boolean;
    reasonBn?: string;
    room?: LudoRoomState;
    state?: LudoState | null;
    noticeBn?: string;
  } | null {
    const session = this.socketToSession.get(socketId);
    if (!session) return null;
    if (rawCode && rawCode.trim().toUpperCase() !== session.code) return null;

    const room = this.rooms.get(session.code);
    this.socketToSession.delete(socketId);
    if (!room) return null;

    const player = room.players.find((p) => p.id === session.playerId);
    if (!player) return null;

    if (player.disconnectTimer) {
      clearTimeout(player.disconnectTimer);
      player.disconnectTimer = null;
    }

    // In lobby: remove player; if host leaves or empty, close room
    if (room.status === 'lobby') {
      const remaining = room.players.filter((p) => p.id !== player.id);
      if (player.id === room.hostPlayerId || remaining.length === 0) {
        this.clearAllRoomTimers(room);
        for (const rem of remaining) {
          if (rem.socketId) this.socketToSession.delete(rem.socketId);
        }
        this.rooms.delete(room.code);
        this.registry.unregister(room.code);
        return {
          roomCode: room.code,
          closed: true,
          reasonBn: `হোস্ট (${player.name}) রুম ছেড়ে চলে গেছেন, তাই লুডু রুম বন্ধ হয়ে গেছে।`,
        };
      }

      room.players = remaining;
      return {
        roomCode: room.code,
        closed: false,
        room: toPublicRoom(room),
        state: null,
        noticeBn: `${player.name} লবি ছেড়ে চলে গেছেন।`,
      };
    }

    // During playing match: immediately hand their seat over to AI so match continues!
    if (room.status === 'playing' && room.state && player.seatIndex !== null) {
      player.socketId = null;
      player.connected = false;
      player.isAi = true;
      player.aiTakeover = true;
      player.reconnectToken = ''; // Explicit leave forfeits seat
      const colorName = LUDO_COLOR_META[player.color].nameBn;
      room.state.players[player.seatIndex].isAi = true;
      room.state.players[player.seatIndex].nameBn = `${player.name} (এআই)`;

      // If zero connected humans remain, clean up the room
      const anyConnectedHuman = room.players.some((p) => !p.isAi && p.connected);
      if (!anyConnectedHuman) {
        this.clearAllRoomTimers(room);
        this.rooms.delete(room.code);
        this.registry.unregister(room.code);
        return {
          roomCode: room.code,
          closed: true,
          reasonBn: 'সব খেলোয়াড় রুম ছেড়ে চলে গেছেন।',
        };
      }

      if (room.state.turnIndex === player.seatIndex) {
        this.scheduleNextTurnOrAi(room);
      }

      return {
        roomCode: room.code,
        closed: false,
        room: toPublicRoom(room),
        state: cloneState(room.state),
        noticeBn: `🤖 ${player.name} খেলা ছেড়েছেন — এখন এআই তাঁর আসন চালাবে।`,
      };
    }

    // Finished room cleanup when last player leaves
    player.socketId = null;
    player.connected = false;
    const anyLeft = room.players.some((p) => p.connected && !p.isAi);
    if (!anyLeft) {
      this.clearAllRoomTimers(room);
      this.rooms.delete(room.code);
      this.registry.unregister(room.code);
    }
    return {
      roomCode: room.code,
      closed: false,
      room: toPublicRoom(room),
      state: cloneState(room.state),
    };
  }

  /**
   * Unintentional disconnect (page refresh, Wi-Fi drop, tab close).
   * Gives a 2-minute reconnect window before AI takeover (during playing) or removal (in lobby).
   */
  public handleSocketDisconnect(socketId: string): {
    roomCode: string;
    room: LudoRoomState;
    noticeBn: string;
  } | null {
    const session = this.socketToSession.get(socketId);
    if (!session) return null;
    this.socketToSession.delete(socketId);

    const room = this.rooms.get(session.code);
    if (!room) return null;

    const player = room.players.find((p) => p.id === session.playerId);
    if (!player || player.socketId !== socketId) return null;

    player.socketId = null;
    player.connected = false;

    if (room.status === 'finished') {
      const anyLeft = room.players.some((p) => p.connected && !p.isAi);
      if (!anyLeft) {
        this.clearAllRoomTimers(room);
        this.rooms.delete(room.code);
        this.registry.unregister(room.code);
      }
      return null;
    }

    // Start 2-minute reconnect grace timer
    if (player.disconnectTimer) {
      clearTimeout(player.disconnectTimer);
    }
    player.disconnectTimer = setTimeout(() => {
      player.disconnectTimer = null;
      this.handleReconnectExpired(room.code, player.id);
    }, this.reconnectWindowMs);

    const noticeBn =
      room.status === 'playing'
        ? `⚠️ ${player.name} সংযোগ হারিয়েছেন — ২ মিনিটের মধ্যে ফিরতে পারবেন।`
        : `⚠️ ${player.name} সংযোগ হারিয়েছেন (পুনরায় যুক্ত হওয়ার অপেক্ষায়)...`;

    return {
      roomCode: room.code,
      room: toPublicRoom(room),
      noticeBn,
    };
  }

  private handleReconnectExpired(roomCode: string, playerId: string): void {
    const room = this.rooms.get(roomCode);
    if (!room) return;
    const player = room.players.find((p) => p.id === playerId);
    if (!player || player.connected) return;

    if (room.status === 'lobby') {
      const remaining = room.players.filter((p) => p.id !== player.id);
      if (player.id === room.hostPlayerId || remaining.length === 0) {
        this.clearAllRoomTimers(room);
        for (const rem of remaining) {
          if (rem.socketId) this.socketToSession.delete(rem.socketId);
        }
        this.rooms.delete(room.code);
        this.registry.unregister(room.code);
        this.callbacks.onClosed?.(room.code, {
          code: room.code,
          reasonBn: `হোস্ট (${player.name}) ফিরে না আসায় লুডু রুম বন্ধ হয়ে গেছে।`,
        });
        return;
      }

      room.players = remaining;
      this.callbacks.onRoomUpdated?.(room.code, {
        room: toPublicRoom(room),
        noticeBn: `${player.name} ফিরে না আসায় লবি থেকে সরানো হয়েছে।`,
      });
      return;
    }

    if (room.status === 'playing' && room.state && player.seatIndex !== null) {
      player.isAi = true;
      player.aiTakeover = true;
      room.state.players[player.seatIndex].isAi = true;
      room.state.players[player.seatIndex].nameBn = `${player.name} (এআই)`;

      // If no connected human remains at all, clean up the room
      const anyConnectedHuman = room.players.some((p) => !p.isAi && p.connected);
      if (!anyConnectedHuman) {
        this.clearAllRoomTimers(room);
        this.rooms.delete(room.code);
        this.registry.unregister(room.code);
        return;
      }

      if (room.state.turnIndex === player.seatIndex) {
        this.scheduleNextTurnOrAi(room);
      }

      this.callbacks.onStateSync?.(room.code, {
        room: toPublicRoom(room),
        state: cloneState(room.state),
        noticeBn: `🤖 ${player.name} ২ মিনিটে ফিরেননি — এখন এআই তাঁর হয়ে খেলবে।`,
      });
    }
  }
}
