import crypto from 'node:crypto';
import {
  BOARD_ONLINE_RULES,
  BOARD_QUICK_CHAT_PRESETS,
  DEFAULT_BAGH_CHAL_ONLINE_SETTINGS,
  type BaghChalActionBroadcast,
  type BaghChalHostSidePref,
  type BaghChalOnlineSettings,
  type BaghChalRoomPlayer,
  type BaghChalRoomState,
  type BaghChalSessionCredentials,
  type BoardQuickChatMessage,
  type BoardQuickChatPresetId,
} from '@gram-bangla/shared';
import {
  applyMove,
  chooseAiMove,
  createInitialState,
  getOpponent,
  type BaghChalMove,
  type BaghChalState,
  type Side as BaghChalSide,
} from '@gram-bangla/shared/bagh-chal';
import { RoomRegistry } from './roomRegistry.js';

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

interface InternalBcPlayer extends BaghChalRoomPlayer {
  socketId: string | null;
  reconnectToken: string;
  disconnectTimer: NodeJS.Timeout | null;
  lastChatAt: number;
}

interface InternalBcRoom {
  code: string;
  status: 'lobby' | 'playing' | 'finished';
  hostPlayerId: string;
  players: InternalBcPlayer[];
  settings: BaghChalOnlineSettings;
  createdAt: string;
  state: BaghChalState | null;
  turnDeadlineMs: number | null;
  timeoutWarningActive: boolean;
  rematchRequestedBy: string[];
  turnTimer: NodeJS.Timeout | null;
  aiTimer: NodeJS.Timeout | null;
}

export interface BaghChalRoomCallbacks {
  onRoomUpdated?: (code: string, payload: { room: BaghChalRoomState; noticeBn?: string }) => void;
  onMatchStarted?: (
    code: string,
    payload: { room: BaghChalRoomState; state: BaghChalState; noticeBn?: string },
  ) => void;
  onMoved?: (code: string, payload: BaghChalActionBroadcast) => void;
  onStateSync?: (
    code: string,
    payload: { room: BaghChalRoomState; state: BaghChalState | null; noticeBn?: string },
  ) => void;
  onTimeoutWarning?: (
    code: string,
    payload: { room: BaghChalRoomState; playerId: string; noticeBn: string },
  ) => void;
  onClosed?: (code: string, payload: { code: string; reasonBn: string }) => void;
}

export interface BaghChalRoomManagerOptions {
  registry?: RoomRegistry;
  callbacks?: BaghChalRoomCallbacks;
  turnTimeoutMs?: number;
  reconnectWindowMs?: number;
  aiActionDelayMs?: number;
}

const VALID_HOST_SIDES: readonly BaghChalHostSidePref[] = ['goat', 'tiger', 'random'] as const;

const PRESET_MAP = new Map<string, { id: BoardQuickChatPresetId; textBn: string }>(
  BOARD_QUICK_CHAT_PRESETS.map((p) => [p.id, p]),
);

function sanitizeDisplayName(raw: unknown): Result<string> {
  if (typeof raw !== 'string') return { ok: false, error: 'সঠিক নাম লিখুন।' };
  const cleaned = raw.replace(/[\r\n\t\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (
    cleaned.length < BOARD_ONLINE_RULES.DISPLAY_NAME_MIN ||
    cleaned.length > BOARD_ONLINE_RULES.DISPLAY_NAME_MAX
  ) {
    return { ok: false, error: 'নাম কমপক্ষে ২ অক্ষর এবং সর্বোচ্চ ২০ অক্ষরের হতে হবে।' };
  }
  return { ok: true, data: cleaned };
}

function sanitizeRoomCode(raw: unknown): Result<string> {
  if (typeof raw !== 'string') return { ok: false, error: 'রুম কোড অবশ্যই ৬ অক্ষরের হতে হবে।' };
  const normalized = raw.trim().toUpperCase();
  if (!BOARD_ONLINE_RULES.ROOM_CODE_REGEX.test(normalized)) {
    return { ok: false, error: 'রুম কোড অবশ্যই ৬ অক্ষরের (ইংরেজি অক্ষর ও সংখ্যা) হতে হবে।' };
  }
  return { ok: true, data: normalized };
}

function safeTokenEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function isPointId(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < 25;
}

function validateMoveShape(raw: unknown): Result<BaghChalMove> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ok: false, error: 'চালের তথ্য সঠিক নয়।' };
  }
  const obj = raw as Record<string, unknown>;
  if (obj.kind === 'place') {
    if (obj.side !== 'goat' || !isPointId(obj.to)) {
      return { ok: false, error: 'অবৈধ ছাগল বসানোর চাল।' };
    }
    return { ok: true, data: { kind: 'place', side: 'goat', to: obj.to } };
  }
  if (obj.kind === 'step') {
    if ((obj.side !== 'goat' && obj.side !== 'tiger') || !isPointId(obj.from) || !isPointId(obj.to)) {
      return { ok: false, error: 'অবৈধ ধাপ চাল।' };
    }
    return { ok: true, data: { kind: 'step', side: obj.side, from: obj.from, to: obj.to } };
  }
  if (obj.kind === 'capture') {
    if (
      obj.side !== 'tiger' ||
      !isPointId(obj.from) ||
      !isPointId(obj.over) ||
      !isPointId(obj.to)
    ) {
      return { ok: false, error: 'অবৈধ শিকার চাল।' };
    }
    return {
      ok: true,
      data: { kind: 'capture', side: 'tiger', from: obj.from, over: obj.over, to: obj.to },
    };
  }
  return { ok: false, error: 'অচেনা চালের ধরন।' };
}

function toPublicPlayer(p: InternalBcPlayer): BaghChalRoomPlayer {
  return {
    id: p.id,
    name: p.name,
    isHost: p.isHost,
    ready: p.ready,
    side: p.side,
    isAi: p.isAi,
    aiTakeover: p.aiTakeover,
    connected: p.connected,
    consecutiveTimeouts: p.consecutiveTimeouts,
  };
}

function toPublicRoom(room: InternalBcRoom): BaghChalRoomState {
  return {
    code: room.code,
    gameType: 'bagh-chal',
    status: room.status,
    hostPlayerId: room.hostPlayerId,
    players: room.players.map(toPublicPlayer),
    settings: { ...room.settings },
    createdAt: room.createdAt,
    turnDeadlineMs: room.turnDeadlineMs,
    timeoutWarningActive: room.timeoutWarningActive,
    rematchRequestedBy: [...room.rematchRequestedBy],
  };
}

function cloneState(state: BaghChalState | null): BaghChalState | null {
  return state ? structuredClone(state) : null;
}

export class BaghChalRoomManager {
  private readonly rooms = new Map<string, InternalBcRoom>();
  private readonly socketToSession = new Map<string, { code: string; playerId: string }>();
  private readonly registry: RoomRegistry;
  private readonly callbacks: BaghChalRoomCallbacks;
  private readonly turnTimeoutMs: number;
  private readonly reconnectWindowMs: number;
  private readonly aiActionDelayMs: number;

  constructor(options: BaghChalRoomManagerOptions = {}) {
    this.registry = options.registry ?? new RoomRegistry();
    this.callbacks = options.callbacks ?? {};
    this.turnTimeoutMs = options.turnTimeoutMs ?? BOARD_ONLINE_RULES.TURN_TIMEOUT_MS;
    this.reconnectWindowMs = options.reconnectWindowMs ?? BOARD_ONLINE_RULES.RECONNECT_WINDOW_MS;
    this.aiActionDelayMs = options.aiActionDelayMs ?? 450;
  }

  public getRoomSnapshot(
    code: string,
  ): { room: BaghChalRoomState; state: BaghChalState | null } | null {
    const room = this.rooms.get(code.trim().toUpperCase());
    if (!room) return null;
    return { room: toPublicRoom(room), state: cloneState(room.state) };
  }

  private clearTurnAndAiTimers(room: InternalBcRoom): void {
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = null;
    }
    if (room.aiTimer) {
      clearTimeout(room.aiTimer);
      room.aiTimer = null;
    }
    room.turnDeadlineMs = null;
  }

  private clearAllRoomTimers(room: InternalBcRoom): void {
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

  public createRoom(socketId: string, rawDisplayName: unknown): Result<BaghChalSessionCredentials> {
    const nameRes = sanitizeDisplayName(rawDisplayName);
    if (!nameRes.ok) return nameRes;

    const code = this.registry.generateUniqueCode(
      'bagh-chal',
      BOARD_ONLINE_RULES.ROOM_CODE_ALPHABET,
      BOARD_ONLINE_RULES.ROOM_CODE_LENGTH,
    );
    const playerId = crypto.randomBytes(8).toString('hex');
    const reconnectToken = crypto.randomBytes(16).toString('hex');

    const host: InternalBcPlayer = {
      id: playerId,
      name: nameRes.data,
      isHost: true,
      ready: false,
      side: null,
      isAi: false,
      aiTakeover: false,
      connected: true,
      consecutiveTimeouts: 0,
      socketId,
      reconnectToken,
      disconnectTimer: null,
      lastChatAt: 0,
    };

    const room: InternalBcRoom = {
      code,
      status: 'lobby',
      hostPlayerId: playerId,
      players: [host],
      settings: { ...DEFAULT_BAGH_CHAL_ONLINE_SETTINGS },
      createdAt: new Date().toISOString(),
      state: null,
      turnDeadlineMs: null,
      timeoutWarningActive: false,
      rematchRequestedBy: [],
      turnTimer: null,
      aiTimer: null,
    };

    this.rooms.set(code, room);
    this.socketToSession.set(socketId, { code, playerId });

    return {
      ok: true,
      data: { room: toPublicRoom(room), state: null, selfPlayerId: playerId, reconnectToken },
    };
  }

  public joinRoom(
    socketId: string,
    rawCode: unknown,
    rawDisplayName: unknown,
  ): Result<{ credentials: BaghChalSessionCredentials; joinedName: string }> {
    const codeRes = sanitizeRoomCode(rawCode);
    if (!codeRes.ok) return codeRes;
    const nameRes = sanitizeDisplayName(rawDisplayName);
    if (!nameRes.ok) return nameRes;

    const room = this.rooms.get(codeRes.data);
    if (!room) {
      const otherGame = this.registry.getGameType(codeRes.data);
      if (otherGame && otherGame !== 'bagh-chal') {
        return { ok: false, error: 'এই কোডটি অন্য খেলার রুমের — বাঘ-ছাগল রুমের নয়।' };
      }
      return { ok: false, error: 'এই কোডের কোনো বাঘ-ছাগল রুম পাওয়া যায়নি।' };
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
            state: cloneState(room.state),
            selfPlayerId: existing.id,
            reconnectToken: existing.reconnectToken,
          },
          joinedName: existing.name,
        },
      };
    }

    if (room.players.length >= BOARD_ONLINE_RULES.MAX_PLAYERS) {
      return { ok: false, error: 'রুমটি পূর্ণ হয়ে গেছে (সর্বোচ্চ ২ জন খেলতে পারবেন)।' };
    }

    const playerId = crypto.randomBytes(8).toString('hex');
    const reconnectToken = crypto.randomBytes(16).toString('hex');
    const guest: InternalBcPlayer = {
      id: playerId,
      name: nameRes.data,
      isHost: false,
      ready: false,
      side: null,
      isAi: false,
      aiTakeover: false,
      connected: true,
      consecutiveTimeouts: 0,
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
  ): Result<{ room: BaghChalRoomState; playerName: string; ready: boolean }> {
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
  ): Result<BaghChalRoomState> {
    const codeRes = sanitizeRoomCode(rawCode);
    if (!codeRes.ok) return codeRes;
    if (typeof rawSettings !== 'object' || rawSettings === null || Array.isArray(rawSettings)) {
      return { ok: false, error: 'সেটিংসের তথ্য সঠিক নয়।' };
    }
    const input = rawSettings as Record<string, unknown>;
    if (
      typeof input.hostSide !== 'string' ||
      !VALID_HOST_SIDES.includes(input.hostSide as BaghChalHostSidePref)
    ) {
      return { ok: false, error: 'পক্ষ নির্বাচনের মান সঠিক নয়।' };
    }

    const room = this.rooms.get(codeRes.data);
    if (!room) return { ok: false, error: 'রুমটি আর সক্রিয় নেই।' };
    if (room.status !== 'lobby') {
      return { ok: false, error: 'খেলা শুরু হওয়ার পর সেটিংস বদলানো যাবে না।' };
    }
    const caller = room.players.find((p) => p.socketId === socketId);
    if (!caller || caller.id !== room.hostPlayerId) {
      return { ok: false, error: 'শুধু রুমের হোস্ট সেটিংস পরিবর্তন করতে পারবেন।' };
    }

    room.settings = { hostSide: input.hostSide as BaghChalHostSidePref };
    return { ok: true, data: toPublicRoom(room) };
  }

  public startMatch(
    socketId: string,
    rawCode: unknown,
    forcedSeed?: number,
    forcedStateForTest?: BaghChalState,
  ): Result<{ room: BaghChalRoomState; state: BaghChalState }> {
    const codeRes = sanitizeRoomCode(rawCode);
    if (!codeRes.ok) return codeRes;
    const room = this.rooms.get(codeRes.data);
    if (!room) return { ok: false, error: 'রুমটি আর সক্রিয় নেই।' };
    if (room.status !== 'lobby') return { ok: false, error: 'খেলা ইতিমধ্যে শুরু হয়ে গেছে।' };

    const caller = room.players.find((p) => p.socketId === socketId);
    if (!caller || caller.id !== room.hostPlayerId) {
      return { ok: false, error: 'শুধু রুমের হোস্ট খেলা শুরু করতে পারবেন।' };
    }
    if (room.players.length < 2) {
      return { ok: false, error: 'খেলা শুরু করতে ২ জন খেলোয়াড় থাকতে হবে।' };
    }
    if (!room.players.every((p) => p.ready)) {
      return { ok: false, error: 'খেলা শুরু করতে দুজনকেই প্রস্তুত হতে হবে।' };
    }

    const host = room.players.find((p) => p.id === room.hostPlayerId)!;
    const guest = room.players.find((p) => p.id !== room.hostPlayerId)!;

    let hostSide: BaghChalSide;
    if (room.settings.hostSide === 'random') {
      hostSide = crypto.randomInt(0, 2) === 0 ? 'goat' : 'tiger';
    } else {
      hostSide = room.settings.hostSide;
    }

    host.side = hostSide;
    guest.side = getOpponent(hostSide);
    host.consecutiveTimeouts = 0;
    guest.consecutiveTimeouts = 0;

    const seed = forcedSeed ?? crypto.randomInt(1, 0x7fffffff);
    room.state = forcedStateForTest ? structuredClone(forcedStateForTest) : createInitialState(seed);
    room.status = 'playing';
    room.timeoutWarningActive = false;
    room.rematchRequestedBy = [];

    this.scheduleNextTurnOrAi(room);

    return {
      ok: true,
      data: { room: toPublicRoom(room), state: cloneState(room.state)! },
    };
  }

  public makeMove(
    socketId: string,
    rawCode: unknown,
    rawMove: unknown,
  ): Result<BaghChalActionBroadcast> {
    const codeRes = sanitizeRoomCode(rawCode);
    if (!codeRes.ok) return codeRes;
    const moveRes = validateMoveShape(rawMove);
    if (!moveRes.ok) return moveRes;

    const room = this.rooms.get(codeRes.data);
    if (!room || !room.state || room.status !== 'playing' || room.state.status !== 'playing') {
      return { ok: false, error: 'এই রুমে কোনো সক্রিয় খেলা চলছে না।' };
    }

    const player = room.players.find((p) => p.socketId === socketId);
    if (!player || !player.side) {
      return { ok: false, error: 'আপনি এই ম্যাচের খেলোয়াড় নন।' };
    }
    if (player.isAi) {
      return { ok: false, error: 'এই আসনটি বর্তমানে এআই চালাচ্ছে।' };
    }
    if (player.side !== room.state.turn) {
      return { ok: false, error: 'এখন আপনার পালা নয়!' };
    }
    if (moveRes.data.side !== player.side) {
      return { ok: false, error: 'নিজের পক্ষের গুটি দিয়ে চাল দিন।' };
    }

    let nextState: BaghChalState;
    try {
      nextState = applyMove(room.state, moveRes.data);
    } catch {
      return { ok: false, error: 'অবৈধ চাল! নিয়ম মেনে বৈধ ঘরে চাল দিন।' };
    }

    player.consecutiveTimeouts = 0;
    room.timeoutWarningActive = false;
    const noticeBn =
      moveRes.data.kind === 'capture'
        ? `🐅 ${player.name} একটি ছাগল শিকার করেছে!`
        : undefined;

    return {
      ok: true,
      data: this.commitNewState(room, nextState, 'move', false, moveRes.data, noticeBn),
    };
  }

  public resign(socketId: string, rawCode: unknown): Result<BaghChalActionBroadcast> {
    const codeRes = sanitizeRoomCode(rawCode);
    if (!codeRes.ok) return codeRes;

    const room = this.rooms.get(codeRes.data);
    if (!room || !room.state || room.status !== 'playing' || room.state.status !== 'playing') {
      return { ok: false, error: 'এই রুমে কোনো সক্রিয় খেলা চলছে না।' };
    }

    const player = room.players.find((p) => p.socketId === socketId);
    if (!player || !player.side) {
      return { ok: false, error: 'আপনি এই ম্যাচের খেলোয়াড় নন।' };
    }

    const winnerSide = getOpponent(player.side);
    const nextState: BaghChalState = {
      ...room.state,
      status: 'won',
      winner: winnerSide,
      winReason: 'resignation',
      drawReason: null,
    };

    const noticeBn = `🏳️ ${player.name} হার মেনেছেন!`;
    return {
      ok: true,
      data: this.commitNewState(room, nextState, 'resign', false, undefined, noticeBn),
    };
  }

  public requestRematch(
    socketId: string,
    rawCode: unknown,
  ): Result<{ room: BaghChalRoomState; started: boolean; state?: BaghChalState; noticeBn: string }> {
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

    const activeHumans = room.players.filter((p) => !p.isAi);
    const allHumansAgreed =
      activeHumans.length >= 2 && activeHumans.every((p) => room.rematchRequestedBy.includes(p.id));

    if (!allHumansAgreed) {
      return {
        ok: true,
        data: {
          room: toPublicRoom(room),
          started: false,
          noticeBn: `🔄 ${player.name} পক্ষ বদলে রিম্যাচ খেলতে চান!`,
        },
      };
    }

    // Swap Goat <-> Tiger for rematch!
    for (const p of room.players) {
      p.side = p.side === 'goat' ? 'tiger' : 'goat';
      p.consecutiveTimeouts = 0;
    }

    const seed = crypto.randomInt(1, 0x7fffffff);
    room.state = createInitialState(seed);
    room.status = 'playing';
    room.timeoutWarningActive = false;
    room.rematchRequestedBy = [];

    this.scheduleNextTurnOrAi(room);

    return {
      ok: true,
      data: {
        room: toPublicRoom(room),
        started: true,
        state: cloneState(room.state)!,
        noticeBn: '🔄 পক্ষ বদলে (ছাগল ↔ বাঘ) নতুন ম্যাচ শুরু হয়েছে!',
      },
    };
  }

  private commitNewState(
    room: InternalBcRoom,
    nextState: BaghChalState,
    actionKind: BaghChalActionBroadcast['actionKind'],
    auto: boolean,
    move?: BaghChalMove,
    noticeBn?: string,
  ): BaghChalActionBroadcast {
    this.clearTurnAndAiTimers(room);
    room.state = nextState;

    if (nextState.status !== 'playing') {
      room.status = 'finished';
      room.timeoutWarningActive = false;
      this.clearTurnAndAiTimers(room);
    } else {
      this.scheduleNextTurnOrAi(room);
    }

    return {
      room: toPublicRoom(room),
      state: cloneState(nextState)!,
      move,
      actionKind,
      auto,
      noticeBn,
    };
  }

  private scheduleNextTurnOrAi(room: InternalBcRoom): void {
    this.clearTurnAndAiTimers(room);
    const state = room.state;
    if (!state || room.status !== 'playing' || state.status !== 'playing') return;

    const activePlayer = room.players.find((p) => p.side === state.turn);
    if (!activePlayer) return;

    const expectedMoveCount = state.moveCount;
    const expectedTurn = state.turn;

    if (activePlayer.isAi) {
      room.turnDeadlineMs = null;
      room.aiTimer = setTimeout(() => {
        room.aiTimer = null;
        if (
          room.status !== 'playing' ||
          !room.state ||
          room.state.status !== 'playing' ||
          room.state.turn !== expectedTurn ||
          room.state.moveCount !== expectedMoveCount
        ) {
          return;
        }
        const curPlayer = room.players.find((p) => p.side === room.state!.turn);
        if (!curPlayer?.isAi) return;

        const { move, nextRngState } = chooseAiMove(room.state, 'medium');
        if (!move) return;
        const nextState = applyMove({ ...room.state, rngState: nextRngState }, move);
        const broadcast = this.commitNewState(room, nextState, 'ai_move', true, move);
        this.callbacks.onMoved?.(room.code, broadcast);
      }, this.aiActionDelayMs);
      return;
    }

    room.turnDeadlineMs = Date.now() + this.turnTimeoutMs;
    room.turnTimer = setTimeout(() => {
      room.turnTimer = null;
      this.handleTurnTimeout(room, activePlayer.id, expectedTurn, expectedMoveCount);
    }, this.turnTimeoutMs);
  }

  private handleTurnTimeout(
    room: InternalBcRoom,
    playerId: string,
    expectedTurn: BaghChalSide,
    expectedMoveCount: number,
  ): void {
    if (
      room.status !== 'playing' ||
      !room.state ||
      room.state.status !== 'playing' ||
      room.state.turn !== expectedTurn ||
      room.state.moveCount !== expectedMoveCount
    ) {
      return;
    }

    const player = room.players.find((p) => p.id === playerId);
    if (!player || player.isAi) return;

    if (player.consecutiveTimeouts === 0) {
      player.consecutiveTimeouts = 1;
      room.timeoutWarningActive = true;
      const noticeBn = `⚠️ সতর্কতা (${player.name}): ৬০ সেকেন্ড শেষ! পরের বার সময় শেষ হলে এআই আপনার হয়ে চাল দেবে।`;
      this.scheduleNextTurnOrAi(room);
      this.callbacks.onTimeoutWarning?.(room.code, {
        room: toPublicRoom(room),
        playerId: player.id,
        noticeBn,
      });
      return;
    }

    player.consecutiveTimeouts = 0;
    room.timeoutWarningActive = false;

    const { move, nextRngState } = chooseAiMove(room.state, 'medium');
    if (!move) return;
    const nextState = applyMove({ ...room.state, rngState: nextRngState }, move);
    const noticeBn = `⏱ পরপর ২ বার সময় শেষ! ${player.name}-এর হয়ে এআই একটি বৈধ চাল দিয়েছে।`;
    const broadcast = this.commitNewState(room, nextState, 'ai_move', true, move, noticeBn);
    this.callbacks.onMoved?.(room.code, broadcast);
  }

  public reconnectPlayer(
    socketId: string,
    rawCode: unknown,
    rawToken: unknown,
  ): Result<{ credentials: BaghChalSessionCredentials; playerName: string }> {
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

    if (player.aiTakeover && room.status === 'playing' && room.state) {
      player.isAi = false;
      player.aiTakeover = false;
      if (room.state.turn === player.side) {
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
  ): Result<BoardQuickChatMessage<BaghChalSide>> {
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
        side: player.side,
        presetId: preset.id,
        textBn: preset.textBn,
        timestamp: now,
      },
    };
  }

  public leaveExplicitly(socketId: string, rawCode?: string): {
    roomCode: string;
    closed: boolean;
    reasonBn?: string;
    room?: BaghChalRoomState;
    state?: BaghChalState | null;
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
          reasonBn: `হোস্ট (${player.name}) রুম ছেড়ে চলে গেছেন, তাই বাঘ-ছাগল রুম বন্ধ হয়ে গেছে।`,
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

    if (room.status === 'playing' && room.state) {
      player.socketId = null;
      player.connected = false;
      player.isAi = true;
      player.aiTakeover = true;
      player.reconnectToken = '';

      const anyHuman = room.players.some((p) => !p.isAi && p.connected);
      if (!anyHuman) {
        this.clearAllRoomTimers(room);
        this.rooms.delete(room.code);
        this.registry.unregister(room.code);
        return {
          roomCode: room.code,
          closed: true,
          reasonBn: 'সব খেলোয়াড় রুম ছেড়ে চলে গেছেন।',
        };
      }

      if (room.state.turn === player.side) {
        this.scheduleNextTurnOrAi(room);
      }

      return {
        roomCode: room.code,
        closed: false,
        room: toPublicRoom(room),
        state: cloneState(room.state),
        noticeBn: `🤖 ${player.name} খেলা ছেড়েছেন — এখন এআই তাঁর হয়ে খেলবে।`,
      };
    }

    player.socketId = null;
    player.connected = false;
    room.rematchRequestedBy = room.rematchRequestedBy.filter((id) => id !== player.id);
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
      noticeBn: `${player.name} রুম ছেড়ে চলে গেছেন।`,
    };
  }

  public handleSocketDisconnect(socketId: string): {
    roomCode: string;
    room: BaghChalRoomState;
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

    if (player.disconnectTimer) clearTimeout(player.disconnectTimer);
    player.disconnectTimer = setTimeout(() => {
      player.disconnectTimer = null;
      this.handleReconnectExpired(room.code, player.id);
    }, this.reconnectWindowMs);

    const noticeBn =
      room.status === 'playing'
        ? `⚠️ ${player.name} সংযোগ হারিয়েছেন — ২ মিনিটের মধ্যে ফিরতে পারবেন।`
        : `⚠️ ${player.name} সংযোগ হারিয়েছেন (পুনরায় যুক্ত হওয়ার অপেক্ষায়)...`;

    return { roomCode: room.code, room: toPublicRoom(room), noticeBn };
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
          reasonBn: `হোস্ট (${player.name}) ফিরে না আসায় বাঘ-ছাগল রুম বন্ধ হয়ে গেছে।`,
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

    if (room.status === 'playing' && room.state) {
      player.isAi = true;
      player.aiTakeover = true;

      const anyHuman = room.players.some((p) => !p.isAi && p.connected);
      if (!anyHuman) {
        this.clearAllRoomTimers(room);
        this.rooms.delete(room.code);
        this.registry.unregister(room.code);
        return;
      }

      if (room.state.turn === player.side) {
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
