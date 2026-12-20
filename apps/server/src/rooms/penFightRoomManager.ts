import crypto from 'node:crypto';
import {
  DEFAULT_PEN_FIGHT_LOBBY_SETTINGS,
  PEN_FIGHT_LOBBY_RULES,
  type PenFightArenaOption,
  type PenFightLobbyPlayer,
  type PenFightLobbySettings,
  type PenFightMatchStartPayload,
  type PenFightRoomState,
  type PenFightWinScoreOption,
} from '@gram-bangla/shared';

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

export interface LeaveOutcome {
  roomCode: string;
  closed: boolean;
  reasonBn?: string;
  updatedRoom?: PenFightRoomState;
  noticeBn?: string;
  remainingPlayerIds: string[];
}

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

function validateSettingsPatch(
  raw: unknown,
): Result<Partial<PenFightLobbySettings>> {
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

function cloneRoom(room: PenFightRoomState): PenFightRoomState {
  return {
    ...room,
    settings: { ...room.settings },
    players: room.players.map((p) => ({ ...p })),
  };
}

/**
 * In-memory room manager for Pen Fight Phase 3A lobbies.
 * Never trusts client state; validates all inputs and ownership server-side.
 */
export class PenFightRoomManager {
  private readonly rooms = new Map<string, PenFightRoomState>();
  private readonly socketToRoom = new Map<string, string>();

  private generateUniqueRoomCode(): string {
    const alphabet = PEN_FIGHT_LOBBY_RULES.ROOM_CODE_ALPHABET;
    const length = PEN_FIGHT_LOBBY_RULES.ROOM_CODE_LENGTH;

    for (let attempt = 0; attempt < 64; attempt++) {
      const bytes = crypto.randomBytes(length);
      let code = '';
      for (let i = 0; i < length; i++) {
        code += alphabet[bytes[i] % alphabet.length];
      }
      if (!this.rooms.has(code)) {
        return code;
      }
    }

    throw new Error('Failed to generate unique room code');
  }

  public getRoomCodeForSocket(socketId: string): string | undefined {
    return this.socketToRoom.get(socketId);
  }

  public createRoom(socketId: string, rawDisplayName: unknown): Result<PenFightRoomState> {
    const nameRes = sanitizeDisplayName(rawDisplayName);
    if (!nameRes.ok) return nameRes;

    const code = this.generateUniqueRoomCode();
    const hostPlayer: PenFightLobbyPlayer = {
      id: socketId,
      name: nameRes.data,
      isHost: true,
      ready: false,
      playerNumber: 1,
    };

    const room: PenFightRoomState = {
      code,
      status: 'lobby',
      hostId: socketId,
      players: [hostPlayer],
      settings: { ...DEFAULT_PEN_FIGHT_LOBBY_SETTINGS },
      createdAt: new Date().toISOString(),
    };

    this.rooms.set(code, room);
    this.socketToRoom.set(socketId, code);
    return { ok: true, data: cloneRoom(room) };
  }

  public joinRoom(
    socketId: string,
    rawCode: unknown,
    rawDisplayName: unknown,
  ): Result<{ room: PenFightRoomState; joinedName: string }> {
    const codeRes = sanitizeRoomCode(rawCode);
    if (!codeRes.ok) return codeRes;

    const nameRes = sanitizeDisplayName(rawDisplayName);
    if (!nameRes.ok) return nameRes;

    const room = this.rooms.get(codeRes.data);
    if (!room) {
      return {
        ok: false,
        error: 'এই কোডের কোনো রুম পাওয়া যায়নি। কোডটি আবার যাচাই করুন।',
      };
    }

    if (room.status === 'started') {
      return {
        ok: false,
        error: 'এই রুমে খেলা ইতিমধ্যে শুরু হয়ে গেছে।',
      };
    }

    const alreadyInRoom = room.players.some((p) => p.id === socketId);
    if (alreadyInRoom) {
      return { ok: true, data: { room: cloneRoom(room), joinedName: nameRes.data } };
    }

    if (room.players.length >= PEN_FIGHT_LOBBY_RULES.MAX_PLAYERS) {
      return {
        ok: false,
        error: 'রুমটি পূর্ণ হয়ে গেছে (সর্বোচ্চ ২ জন খেলোয়াড় খেলতে পারবেন)।',
      };
    }

    const guestPlayer: PenFightLobbyPlayer = {
      id: socketId,
      name: nameRes.data,
      isHost: false,
      ready: false,
      playerNumber: 2,
    };

    room.players.push(guestPlayer);
    this.socketToRoom.set(socketId, room.code);

    return { ok: true, data: { room: cloneRoom(room), joinedName: guestPlayer.name } };
  }

  public toggleReady(
    socketId: string,
    rawCode: unknown,
  ): Result<{ room: PenFightRoomState; playerName: string; ready: boolean }> {
    const codeRes = sanitizeRoomCode(rawCode);
    if (!codeRes.ok) return codeRes;

    const room = this.rooms.get(codeRes.data);
    if (!room) {
      return { ok: false, error: 'রুমটি আর সক্রিয় নেই।' };
    }

    if (room.status !== 'lobby') {
      return { ok: false, error: 'খেলা ইতিমধ্যে শুরু হয়ে গেছে।' };
    }

    const player = room.players.find((p) => p.id === socketId);
    if (!player) {
      return { ok: false, error: 'আপনি এই রুমের সদস্য নন।' };
    }

    player.ready = !player.ready;
    return {
      ok: true,
      data: { room: cloneRoom(room), playerName: player.name, ready: player.ready },
    };
  }

  public updateSettings(
    socketId: string,
    rawCode: unknown,
    rawSettings: unknown,
  ): Result<PenFightRoomState> {
    const codeRes = sanitizeRoomCode(rawCode);
    if (!codeRes.ok) return codeRes;

    const patchRes = validateSettingsPatch(rawSettings);
    if (!patchRes.ok) return patchRes;

    const room = this.rooms.get(codeRes.data);
    if (!room) {
      return { ok: false, error: 'রুমটি আর সক্রিয় নেই।' };
    }

    if (room.status !== 'lobby') {
      return { ok: false, error: 'খেলা শুরু হওয়ার পর সেটিংস বদলানো যাবে না।' };
    }

    if (room.hostId !== socketId) {
      return { ok: false, error: 'শুধু রুমের হোস্ট ম্যাচের সেটিংস পরিবর্তন করতে পারবেন।' };
    }

    room.settings = {
      ...room.settings,
      ...patchRes.data,
    };

    return { ok: true, data: cloneRoom(room) };
  }

  public startMatch(
    socketId: string,
    rawCode: unknown,
  ): Result<{ room: PenFightRoomState; matchStart: PenFightMatchStartPayload }> {
    const codeRes = sanitizeRoomCode(rawCode);
    if (!codeRes.ok) return codeRes;

    const room = this.rooms.get(codeRes.data);
    if (!room) {
      return { ok: false, error: 'রুমটি আর সক্রিয় নেই।' };
    }

    if (room.hostId !== socketId) {
      return { ok: false, error: 'শুধু রুমের হোস্ট ম্যাচ শুরু করতে পারবেন।' };
    }

    if (room.status === 'started') {
      return { ok: false, error: 'এই রুমে খেলা ইতিমধ্যে শুরু হয়ে গেছে।' };
    }

    if (room.players.length < PEN_FIGHT_LOBBY_RULES.MAX_PLAYERS) {
      return { ok: false, error: 'ম্যাচ শুরু করতে রুমে ২ জন খেলোয়াড় থাকতে হবে।' };
    }

    const allReady = room.players.every((p) => p.ready);
    if (!allReady) {
      return { ok: false, error: 'ম্যাচ শুরু করতে ২ জন খেলোয়াড়কেই প্রস্তুত হতে হবে।' };
    }

    room.status = 'started';

    const p1 = room.players[0];
    const p2 = room.players[1];
    p1.playerNumber = 1;
    p2.playerNumber = 2;

    const seed = crypto.randomInt(1, 0x7fffffff);
    const firstPlayerNumber: 1 | 2 = crypto.randomInt(0, 2) === 0 ? 1 : 2;
    const firstPlayer = firstPlayerNumber === 1 ? p1 : p2;

    const matchStart: PenFightMatchStartPayload = {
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
    };

    return { ok: true, data: { room: cloneRoom(room), matchStart } };
  }

  public leaveOrDisconnect(socketId: string, expectedCode?: string): LeaveOutcome | null {
    const mappedCode = this.socketToRoom.get(socketId);
    const code = expectedCode ? expectedCode.trim().toUpperCase() : mappedCode;
    if (!code || mappedCode !== code) {
      return null;
    }

    const room = this.rooms.get(code);
    this.socketToRoom.delete(socketId);
    if (!room) {
      return null;
    }

    const leavingPlayer = room.players.find((p) => p.id === socketId);
    const remainingPlayers = room.players.filter((p) => p.id !== socketId);
    const remainingPlayerIds = remainingPlayers.map((p) => p.id);

    // If host leaves (or no players remain), close the room and notify remaining player
    if (room.hostId === socketId || remainingPlayers.length === 0) {
      for (const remaining of remainingPlayers) {
        this.socketToRoom.delete(remaining.id);
      }
      this.rooms.delete(code);
      return {
        roomCode: code,
        closed: true,
        reasonBn: leavingPlayer
          ? `হোস্ট (${leavingPlayer.name}) রুম ছেড়ে চলে গেছেন, তাই রুমটি বন্ধ হয়ে গেছে।`
          : 'হোস্ট রুম ছেড়ে চলে গেছেন, তাই রুমটি বন্ধ হয়ে গেছে।',
        remainingPlayerIds,
      };
    }

    // Non-host left: remove them, keep room open in lobby state, and notify host
    room.players = remainingPlayers;
    room.status = 'lobby';
    room.players[0].playerNumber = 1;
    room.players[0].ready = false;

    return {
      roomCode: code,
      closed: false,
      updatedRoom: cloneRoom(room),
      noticeBn: leavingPlayer
        ? `${leavingPlayer.name} রুম ছেড়ে চলে গেছেন।`
        : 'অন্য খেলোয়াড় রুম ছেড়ে চলে গেছেন।',
      remainingPlayerIds,
    };
  }
}
