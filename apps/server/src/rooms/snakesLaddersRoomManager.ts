import crypto from 'node:crypto';
import {
  DEFAULT_SNAKES_LADDERS_ONLINE_SETTINGS,
  SNAKES_LADDERS_ONLINE_RULES,
  SNAKES_LADDERS_QUICK_CHAT_PRESETS,
  type SnakesLaddersOnlineSettings,
  type SnakesLaddersQuickChatMessage,
  type SnakesLaddersQuickChatPresetId,
  type SnakesLaddersRolledBroadcast,
  type SnakesLaddersRoomPlayer,
  type SnakesLaddersRoomState,
  type SnakesLaddersRoomStatus,
  type SnakesLaddersSessionCredentials,
} from '@gram-bangla/shared';
import {
  createSnakesLaddersState,
  rollAndApplyTurn,
  type SnakesLaddersColor,
  type SnakesLaddersState,
} from '@gram-bangla/shared/snakes-ladders';
import { RoomRegistry } from './roomRegistry.js';

interface InternalSlPlayer {
  id: string;
  socketId: string | null;
  reconnectToken: string;
  name: string;
  color: SnakesLaddersColor;
  isHost: boolean;
  ready: boolean;
  isAi: boolean;
  aiTakeover: boolean;
  connected: boolean;
  seatIndex: number | null;
  disconnectTimer: NodeJS.Timeout | null;
}

interface InternalSlRoom {
  code: string;
  status: SnakesLaddersRoomStatus;
  hostPlayerId: string;
  players: InternalSlPlayer[];
  settings: SnakesLaddersOnlineSettings;
  createdAt: string;
  state: SnakesLaddersState | null;
  turnDeadlineMs: number | null;
  turnTimer: NodeJS.Timeout | null;
  aiTimer: NodeJS.Timeout | null;
  rematchRequestedBy: string[];
}

export interface SnakesLaddersRoomCallbacks {
  onRoomUpdated?: (code: string, payload: { room: SnakesLaddersRoomState; noticeBn?: string }) => void;
  onRolled?: (code: string, payload: SnakesLaddersRolledBroadcast) => void;
  onStateSync?: (
    code: string,
    payload: { room: SnakesLaddersRoomState; state: SnakesLaddersState | null; noticeBn?: string },
  ) => void;
  onClosed?: (code: string, payload: { code: string; reasonBn: string }) => void;
}

export interface SnakesLaddersRoomManagerOptions {
  registry?: RoomRegistry;
  callbacks?: SnakesLaddersRoomCallbacks;
  turnTimeoutMs?: number;
  reconnectWindowMs?: number;
  aiActionDelayMs?: number;
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: string };

function sanitizeDisplayName(raw: unknown): Result<string> {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'অনুগ্রহ করে আপনার নাম লিখুন।' };
  }
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (cleaned.length < SNAKES_LADDERS_ONLINE_RULES.DISPLAY_NAME_MIN) {
    return { ok: false, error: 'নাম কমপক্ষে ২ অক্ষরের হতে হবে।' };
  }
  if (cleaned.length > SNAKES_LADDERS_ONLINE_RULES.DISPLAY_NAME_MAX) {
    return { ok: false, error: 'নাম সর্বোচ্চ ২০ অক্ষরের হতে পারবে।' };
  }
  return { ok: true, data: cleaned };
}

function sanitizeRoomCode(raw: unknown): Result<string> {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'রুম কোডটি সঠিক নয়।' };
  }
  const normalized = raw.trim().toUpperCase();
  if (!SNAKES_LADDERS_ONLINE_RULES.ROOM_CODE_REGEX.test(normalized)) {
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

function toPublicPlayer(p: InternalSlPlayer): SnakesLaddersRoomPlayer {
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

function toPublicRoom(room: InternalSlRoom): SnakesLaddersRoomState {
  return {
    code: room.code,
    gameType: 'snakes-ladders',
    status: room.status,
    hostPlayerId: room.hostPlayerId,
    players: room.players.map(toPublicPlayer),
    settings: { ...room.settings },
    createdAt: room.createdAt,
    turnDeadlineMs: room.turnDeadlineMs,
    rematchRequestedBy: [...room.rematchRequestedBy],
  };
}

function cloneState(state: SnakesLaddersState | null): SnakesLaddersState | null {
  return state ? structuredClone(state) : null;
}

/**
 * Authoritative 2–4 player room manager for Online Snakes & Ladders (সাপ-লুডু).
 */
export class SnakesLaddersRoomManager {
  private readonly rooms = new Map<string, InternalSlRoom>();
  private readonly socketToSession = new Map<string, { code: string; playerId: string }>();
  private readonly registry: RoomRegistry;
  private readonly callbacks: SnakesLaddersRoomCallbacks;
  private readonly turnTimeoutMs: number;
  private readonly reconnectWindowMs: number;
  private readonly aiActionDelayMs: number;

  constructor(options: SnakesLaddersRoomManagerOptions = {}) {
    this.registry = options.registry ?? new RoomRegistry();
    this.callbacks = options.callbacks ?? {};
    this.turnTimeoutMs = options.turnTimeoutMs ?? SNAKES_LADDERS_ONLINE_RULES.TURN_TIMEOUT_MS;
    this.reconnectWindowMs =
      options.reconnectWindowMs ?? SNAKES_LADDERS_ONLINE_RULES.RECONNECT_WINDOW_MS;
    this.aiActionDelayMs = options.aiActionDelayMs ?? 850;
  }

  public getRoomCodeForSocket(socketId: string): string | undefined {
    return this.socketToSession.get(socketId)?.code;
  }

  public getRoomSnapshot(code: string): {
    room: SnakesLaddersRoomState;
    state: SnakesLaddersState | null;
  } | null {
    const room = this.rooms.get(code.trim().toUpperCase());
    if (!room) return null;
    return {
      room: toPublicRoom(room),
      state: cloneState(room.state),
    };
  }

  private pickNextAvailableColor(room: InternalSlRoom): SnakesLaddersColor {
    const used = new Set(room.players.map((p) => p.color));
    for (const c of SNAKES_LADDERS_ONLINE_RULES.SEAT_COLOR_ORDER) {
      if (!used.has(c)) return c;
    }
    return 'blue';
  }

  public createRoom(
    socketId: string,
    rawDisplayName: unknown,
  ): Result<SnakesLaddersSessionCredentials> {
    const nameRes = sanitizeDisplayName(rawDisplayName);
    if (!nameRes.ok) return nameRes;

    const code = this.registry.generateUniqueCode(
      'snakes-ladders',
      SNAKES_LADDERS_ONLINE_RULES.ROOM_CODE_ALPHABET,
      SNAKES_LADDERS_ONLINE_RULES.ROOM_CODE_LENGTH,
    );
    const playerId = crypto.randomUUID();
    const reconnectToken = crypto.randomBytes(24).toString('hex');

    const host: InternalSlPlayer = {
      id: playerId,
      socketId,
      reconnectToken,
      name: nameRes.data,
      color: SNAKES_LADDERS_ONLINE_RULES.SEAT_COLOR_ORDER[0],
      isHost: true,
      ready: false,
      isAi: false,
      aiTakeover: false,
      connected: true,
      seatIndex: null,
      disconnectTimer: null,
    };

    const room: InternalSlRoom = {
      code,
      status: 'lobby',
      hostPlayerId: playerId,
      players: [host],
      settings: { ...DEFAULT_SNAKES_LADDERS_ONLINE_SETTINGS },
      createdAt: new Date().toISOString(),
      state: null,
      turnDeadlineMs: null,
      turnTimer: null,
      aiTimer: null,
      rematchRequestedBy: [],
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
  ): Result<{ credentials: SnakesLaddersSessionCredentials; joinedName: string }> {
    const codeRes = sanitizeRoomCode(rawCode);
    if (!codeRes.ok) return codeRes;
    const nameRes = sanitizeDisplayName(rawDisplayName);
    if (!nameRes.ok) return nameRes;

    const room = this.rooms.get(codeRes.data);
    if (!room) {
      const otherGame = this.registry.getGameType(codeRes.data);
      if (otherGame && otherGame !== 'snakes-ladders') {
        return {
          ok: false,
          error: 'এই রুম কোডটি অন্য খেলার। অনুগ্রহ করে সাপ-লুডুর রুম কোড দিন।',
        };
      }
      return { ok: false, error: 'এই কোডের কোনো সাপ-লুডু রুম পাওয়া যায়নি।' };
    }

    if (room.status !== 'lobby') {
      return { ok: false, error: 'এই রুমে খেলা ইতিমধ্যে শুরু হয়ে গেছে।' };
    }

    if (room.players.length >= SNAKES_LADDERS_ONLINE_RULES.MAX_PLAYERS) {
      return { ok: false, error: 'রুমটি পূর্ণ হয়ে গেছে (সর্বোচ্চ ৪ জন)।' };
    }

    const playerId = crypto.randomUUID();
    const reconnectToken = crypto.randomBytes(24).toString('hex');

    const guest: InternalSlPlayer = {
      id: playerId,
      socketId,
      reconnectToken,
      name: nameRes.data,
      color: this.pickNextAvailableColor(room),
      isHost: false,
      ready: false,
      isAi: false,
      aiTakeover: false,
      connected: true,
      seatIndex: null,
      disconnectTimer: null,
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

  public reconnectPlayer(
    socketId: string,
    rawCode: unknown,
    rawToken: unknown,
  ): Result<{ credentials: SnakesLaddersSessionCredentials; playerName: string }> {
    const codeRes = sanitizeRoomCode(rawCode);
    if (!codeRes.ok) return codeRes;
    if (typeof rawToken !== 'string' || rawToken.length < 16) {
      return { ok: false, error: 'রিকানেক্ট টোকেন সঠিক নয়।' };
    }

    const room = this.rooms.get(codeRes.data);
    if (!room) {
      return { ok: false, error: 'রুমটি আর চালু নেই।' };
    }

    const player = room.players.find((p) => !p.isAi && safeTokenEquals(p.reconnectToken, rawToken));
    if (!player) {
      // Check if AI took over this human's seat
      const aiSeat = room.players.find(
        (p) => p.aiTakeover && safeTokenEquals(p.reconnectToken, rawToken),
      );
      if (!aiSeat) {
        return { ok: false, error: 'আপনার আগের আসনটি খুঁজে পাওয়া যায়নি।' };
      }
      if (aiSeat.socketId && aiSeat.socketId !== socketId) {
        this.socketToSession.delete(aiSeat.socketId);
      }
      aiSeat.socketId = socketId;
      aiSeat.connected = true;
      aiSeat.isAi = false;
      aiSeat.aiTakeover = false;
      if (room.state && aiSeat.seatIndex !== null && room.state.players[aiSeat.seatIndex]) {
        room.state.players[aiSeat.seatIndex].isAi = false;
      }
      this.socketToSession.set(socketId, { code: room.code, playerId: aiSeat.id });
      this.scheduleNextTurnOrAi(room);
      return {
        ok: true,
        data: {
          credentials: {
            room: toPublicRoom(room),
            state: cloneState(room.state),
            selfPlayerId: aiSeat.id,
            reconnectToken: aiSeat.reconnectToken,
          },
          playerName: aiSeat.name,
        },
      };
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
    this.socketToSession.set(socketId, { code: room.code, playerId: player.id });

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

  public toggleReady(
    socketId: string,
    rawCode: unknown,
  ): Result<{ room: SnakesLaddersRoomState; playerName: string; ready: boolean }> {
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

  public updateSettings(
    socketId: string,
    rawCode: unknown,
    patch: unknown,
  ): Result<{ room: SnakesLaddersRoomState; readyReset: boolean }> {
    const codeRes = sanitizeRoomCode(rawCode);
    if (!codeRes.ok) return codeRes;
    const room = this.rooms.get(codeRes.data);
    if (!room) return { ok: false, error: 'রুমটি খুঁজে পাওয়া যায়নি।' };
    if (room.status !== 'lobby') {
      return { ok: false, error: 'খেলা শুরু হয়ে যাওয়ায় সেটিংস পরিবর্তন করা যাবে না।' };
    }
    const player = room.players.find((p) => p.socketId === socketId);
    if (!player || player.id !== room.hostPlayerId) {
      return { ok: false, error: 'শুধুমাত্র হোস্ট সেটিংস পরিবর্তন করতে পারবেন।' };
    }
    if (!patch || typeof patch !== 'object') {
      return { ok: false, error: 'সেটিংস তথ্য সঠিক নয়।' };
    }

    const p = patch as Record<string, unknown>;
    const next: SnakesLaddersOnlineSettings = { ...room.settings };

    if ('fillWithAi' in p) {
      if (typeof p.fillWithAi !== 'boolean') {
        return { ok: false, error: 'এআই পূরণ অপশন সঠিক নয়।' };
      }
      next.fillWithAi = p.fillWithAi;
    }

    if ('requireSixToStart' in p) {
      if (typeof p.requireSixToStart !== 'boolean') {
        return { ok: false, error: '৬ দিয়ে শুরু অপশন সঠিক নয়।' };
      }
      next.requireSixToStart = p.requireSixToStart;
    }

    const changed =
      next.fillWithAi !== room.settings.fillWithAi ||
      next.requireSixToStart !== room.settings.requireSixToStart;
    room.settings = next;

    let readyReset = false;
    if (changed && room.players.some((pl) => pl.ready)) {
      for (const pl of room.players) {
        pl.ready = false;
      }
      readyReset = true;
    }

    return { ok: true, data: { room: toPublicRoom(room), readyReset } };
  }

  private initializeFreshMatch(room: InternalSlRoom, forcedSeed?: number): SnakesLaddersState {
    this.clearTimers(room);
    // Keep only real human players when resetting for rematch, then re-add AI bots if enabled
    room.players = room.players.filter((p) => !(p.isAi && !p.aiTakeover));
    for (const p of room.players) {
      if (p.aiTakeover && !p.connected) {
        p.isAi = true;
      }
    }

    if (room.settings.fillWithAi) {
      let botNum = 1;
      while (room.players.length < SNAKES_LADDERS_ONLINE_RULES.MAX_PLAYERS) {
        room.players.push({
          id: `ai-${crypto.randomUUID()}`,
          socketId: null,
          reconnectToken: '',
          name: `এআই ${botNum++}`,
          color: this.pickNextAvailableColor(room),
          isHost: false,
          ready: true,
          isAi: true,
          aiTakeover: false,
          connected: true,
          seatIndex: null,
          disconnectTimer: null,
        });
      }
    }

    room.players.forEach((p, idx) => {
      p.seatIndex = idx;
    });

    const seed = forcedSeed ?? crypto.randomInt(1, 0x7fffffff);
    const state = createSnakesLaddersState({
      seed,
      requireSixToStart: room.settings.requireSixToStart,
      players: room.players.map((p) => ({
        color: p.color,
        nameBn: p.name,
        isAi: p.isAi,
      })),
    });

    room.status = 'playing';
    room.state = state;
    room.rematchRequestedBy = [];
    this.scheduleNextTurnOrAi(room);
    return state;
  }

  public startMatch(
    socketId: string,
    rawCode: unknown,
    forcedSeed?: number,
  ): Result<{ room: SnakesLaddersRoomState; state: SnakesLaddersState }> {
    const codeRes = sanitizeRoomCode(rawCode);
    if (!codeRes.ok) return codeRes;
    const room = this.rooms.get(codeRes.data);
    if (!room) return { ok: false, error: 'রুমটি খুঁজে পাওয়া যায়নি।' };
    if (room.status !== 'lobby') {
      return { ok: false, error: 'খেলা ইতিমধ্যে শুরু হয়ে গেছে।' };
    }
    const player = room.players.find((p) => p.socketId === socketId);
    if (!player || player.id !== room.hostPlayerId) {
      return { ok: false, error: 'শুধুমাত্র হোস্ট খেলা শুরু করতে পারবেন।' };
    }
    if (room.players.length < SNAKES_LADDERS_ONLINE_RULES.MIN_HUMANS_TO_START) {
      return { ok: false, error: 'কমপক্ষে ২ জন খেলোয়াড় যুক্ত হলে খেলা শুরু করা যাবে।' };
    }
    if (!room.players.every((p) => p.ready)) {
      return { ok: false, error: 'খেলা শুরু করতে সব খেলোয়াড়কে প্রস্তুত হতে হবে।' };
    }

    const state = this.initializeFreshMatch(room, forcedSeed);
    return { ok: true, data: { room: toPublicRoom(room), state: cloneState(state)! } };
  }

  public rollDice(
    socketId: string,
    rawCode: unknown,
  ): Result<SnakesLaddersRolledBroadcast> {
    const codeRes = sanitizeRoomCode(rawCode);
    if (!codeRes.ok) return codeRes;
    const room = this.rooms.get(codeRes.data);
    if (!room || !room.state || room.status !== 'playing' || room.state.phase !== 'playing') {
      return { ok: false, error: 'এই রুমে এখন ছক্কা চালার অবস্থা নেই।' };
    }

    const player = room.players.find((p) => p.socketId === socketId);
    if (!player || player.seatIndex === null) {
      return { ok: false, error: 'আপনি এই ম্যাচের খেলোয়াড় নন।' };
    }
    if (player.isAi) {
      return { ok: false, error: 'এই আসনটি বর্তমানে এআই চালাচ্ছে।' };
    }
    if (room.state.currentTurn !== player.seatIndex) {
      return { ok: false, error: 'এখন আপনার পালা নয়! প্রতিপক্ষের চালের জন্য অপেক্ষা করুন।' };
    }

    return { ok: true, data: this.executeServerRoll(room, false) };
  }

  private executeServerRoll(
    room: InternalSlRoom,
    auto: boolean,
    customNotice?: string,
  ): SnakesLaddersRolledBroadcast {
    this.clearTimers(room);
    const state = room.state!;
    const roll = rollAndApplyTurn(state)!;

    if (state.phase === 'finished') {
      room.status = 'finished';
      room.turnDeadlineMs = null;
    } else {
      this.scheduleNextTurnOrAi(room);
    }

    return {
      room: toPublicRoom(room),
      state: cloneState(state)!,
      roll,
      auto,
      noticeBn: customNotice ?? roll.summaryBn,
    };
  }

  private scheduleNextTurnOrAi(room: InternalSlRoom): void {
    this.clearTimers(room);
    const state = room.state;
    if (!state || room.status !== 'playing' || state.phase !== 'playing') return;

    const activePlayer = room.players[state.currentTurn];
    if (!activePlayer) return;

    const expectedTurnCount = state.turnCount;

    if (activePlayer.isAi) {
      room.turnDeadlineMs = null;
      room.aiTimer = setTimeout(() => {
        room.aiTimer = null;
        if (
          room.status !== 'playing' ||
          !room.state ||
          room.state.phase !== 'playing' ||
          room.state.turnCount !== expectedTurnCount
        ) {
          return;
        }
        const cur = room.players[room.state.currentTurn];
        if (!cur?.isAi) return;
        const broadcast = this.executeServerRoll(room, true);
        this.callbacks.onRolled?.(room.code, broadcast);
      }, this.aiActionDelayMs);
      return;
    }

    room.turnDeadlineMs = Date.now() + this.turnTimeoutMs;
    room.turnTimer = setTimeout(() => {
      room.turnTimer = null;
      if (
        room.status !== 'playing' ||
        !room.state ||
        room.state.phase !== 'playing' ||
        room.state.turnCount !== expectedTurnCount
      ) {
        return;
      }
      const broadcast = this.executeServerRoll(
        room,
        true,
        `⏱ সময় শেষ! ${activePlayer.name}-এর পক্ষ থেকে স্বয়ংক্রিয় ছক্কা চালা হয়েছে।`,
      );
      this.callbacks.onRolled?.(room.code, broadcast);
    }, this.turnTimeoutMs);
  }

  public requestRematch(
    socketId: string,
    rawCode: unknown,
    forcedSeed?: number,
  ): Result<{
    room: SnakesLaddersRoomState;
    state: SnakesLaddersState | null;
    started: boolean;
    noticeBn: string;
  }> {
    const codeRes = sanitizeRoomCode(rawCode);
    if (!codeRes.ok) return codeRes;
    const room = this.rooms.get(codeRes.data);
    if (!room || room.status !== 'finished') {
      return { ok: false, error: 'ম্যাচ শেষ হওয়ার আগে রিম্যাচ চাওয়া যাবে না।' };
    }
    const player = room.players.find((p) => p.socketId === socketId);
    if (!player) return { ok: false, error: 'আপনি এই রুমের সদস্য নন।' };

    if (!room.rematchRequestedBy.includes(player.id)) {
      room.rematchRequestedBy.push(player.id);
    }

    const connectedHumans = room.players.filter((p) => p.connected && !p.isAi);
    if (connectedHumans.length < 2) {
      return { ok: false, error: 'রিম্যাচের জন্য কমপক্ষে ২ জন খেলোয়াড় সংযুক্ত থাকতে হবে।' };
    }

    const allAgreed = connectedHumans.every((p) => room.rematchRequestedBy.includes(p.id));
    if (!allAgreed) {
      return {
        ok: true,
        data: {
          room: toPublicRoom(room),
          state: cloneState(room.state),
          started: false,
          noticeBn: `🔄 ${player.name} আবার খেলতে চান!`,
        },
      };
    }

    const state = this.initializeFreshMatch(room, forcedSeed);
    return {
      ok: true,
      data: {
        room: toPublicRoom(room),
        state: cloneState(state),
        started: true,
        noticeBn: '🔄 নতুন সাপ-লুডু ম্যাচ শুরু হয়েছে!',
      },
    };
  }

  public validateQuickChat(
    socketId: string,
    rawCode: unknown,
    rawPresetId: unknown,
  ): Result<SnakesLaddersQuickChatMessage> {
    const codeRes = sanitizeRoomCode(rawCode);
    if (!codeRes.ok) return codeRes;
    const room = this.rooms.get(codeRes.data);
    if (!room) return { ok: false, error: 'রুমটি খুঁজে পাওয়া যায়নি।' };
    const player = room.players.find((p) => p.socketId === socketId);
    if (!player) return { ok: false, error: 'আপনি এই রুমের সদস্য নন।' };

    const preset = SNAKES_LADDERS_QUICK_CHAT_PRESETS.find((p) => p.id === rawPresetId);
    if (!preset) return { ok: false, error: 'চ্যাট বার্তাটি অনুমোদিত নয়।' };

    return {
      ok: true,
      data: {
        id: crypto.randomUUID(),
        playerId: player.id,
        playerName: player.name,
        color: player.color,
        presetId: preset.id as SnakesLaddersQuickChatPresetId,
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
    updatedRoom?: SnakesLaddersRoomState;
    state?: SnakesLaddersState | null;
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
      if (leaving.id === room.hostPlayerId) {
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

    leaving.socketId = null;
    leaving.connected = false;

    const anyHumanConnected = room.players.some((p) => !p.isAi && p.connected);
    if (!anyHumanConnected) {
      if (explicitLeave) {
        this.destroyRoom(room);
        return { roomCode: code, closed: true, reasonBn: 'সবাই রুম ছেড়েছেন।' };
      }
      if (leaving.disconnectTimer) clearTimeout(leaving.disconnectTimer);
      leaving.disconnectTimer = setTimeout(() => {
        if (!room.players.some((p) => !p.isAi && p.connected)) {
          this.destroyRoom(room);
        }
      }, this.reconnectWindowMs);
      return null;
    }

    if (room.status === 'finished') {
      return {
        roomCode: code,
        closed: false,
        updatedRoom: toPublicRoom(room),
        state: cloneState(room.state),
        noticeBn: `${leaving.name} রুম ছেড়েছেন।`,
      };
    }

    if (explicitLeave) {
      leaving.isAi = true;
      leaving.aiTakeover = true;
      if (room.state && leaving.seatIndex !== null && room.state.players[leaving.seatIndex]) {
        room.state.players[leaving.seatIndex].isAi = true;
      }
      this.scheduleNextTurnOrAi(room);
      return {
        roomCode: code,
        closed: false,
        updatedRoom: toPublicRoom(room),
        state: cloneState(room.state),
        noticeBn: `🤖 ${leaving.name} খেলা ছেড়ে দিয়েছেন — তার আসনে এআই খেলছে।`,
      };
    }

    if (leaving.disconnectTimer) clearTimeout(leaving.disconnectTimer);
    leaving.disconnectTimer = setTimeout(() => {
      leaving.disconnectTimer = null;
      if (room.status !== 'playing' || leaving.connected) return;
      leaving.isAi = true;
      leaving.aiTakeover = true;
      if (room.state && leaving.seatIndex !== null && room.state.players[leaving.seatIndex]) {
        room.state.players[leaving.seatIndex].isAi = true;
      }
      this.scheduleNextTurnOrAi(room);
      this.callbacks.onStateSync?.(room.code, {
        room: toPublicRoom(room),
        state: cloneState(room.state),
        noticeBn: `🤖 ${leaving.name} ২ মিনিটে ফিরে আসেননি — তার আসনে এআই খেলা চালিয়ে যাচ্ছে!`,
      });
    }, this.reconnectWindowMs);

    return {
      roomCode: code,
      closed: false,
      updatedRoom: toPublicRoom(room),
      state: cloneState(room.state),
      noticeBn: `⚠️ ${leaving.name} সংযোগ বিচ্ছিন্ন হয়েছেন (২ মিনিট অপেক্ষা করা হচ্ছে)...`,
    };
  }

  private clearTimers(room: InternalSlRoom): void {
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

  private destroyRoom(room: InternalSlRoom): void {
    this.clearTimers(room);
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
