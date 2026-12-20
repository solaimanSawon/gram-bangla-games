import crypto from 'node:crypto';
import type { OnlineGameType } from '@gram-bangla/shared';

const DEFAULT_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const DEFAULT_LENGTH = 6;

/**
 * Shared room-code directory across all online games (Pen Fight, Ludo, etc.).
 * Ensures 6-character codes never collide across game types and lets deep links
 * (?room=CODE) resolve which game owns a room.
 */
export class RoomRegistry {
  private readonly codeToGame = new Map<string, OnlineGameType>();

  public generateUniqueCode(
    gameType: OnlineGameType,
    alphabet = DEFAULT_ALPHABET,
    length = DEFAULT_LENGTH,
  ): string {
    for (let attempt = 0; attempt < 64; attempt++) {
      const bytes = crypto.randomBytes(length);
      let code = '';
      for (let i = 0; i < length; i++) {
        code += alphabet[bytes[i] % alphabet.length];
      }
      if (!this.codeToGame.has(code)) {
        this.codeToGame.set(code, gameType);
        return code;
      }
    }
    throw new Error('Failed to generate unique room code');
  }

  public getGameType(rawCode: string): OnlineGameType | null {
    const normalized = rawCode.trim().toUpperCase();
    return this.codeToGame.get(normalized) ?? null;
  }

  public unregister(rawCode: string): void {
    this.codeToGame.delete(rawCode.trim().toUpperCase());
  }
}
