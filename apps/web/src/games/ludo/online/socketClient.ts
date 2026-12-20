import type {
  GramBanglaClientToServerEvents,
  GramBanglaServerToClientEvents,
  SocketAck,
} from '@gram-bangla/shared';
import { io, type Socket } from 'socket.io-client';

export type LudoSocket = Socket<
  GramBanglaServerToClientEvents,
  GramBanglaClientToServerEvents
>;

/**
 * Derives the Socket.IO server URL dynamically from the current page hostname
 * (never hardcoding localhost) so phones on the same LAN Wi-Fi connect seamlessly.
 */
export function resolveDynamicSocketUrl(): string {
  if (typeof window === 'undefined') {
    return 'http://127.0.0.1:4000';
  }

  const configuredUrl = import.meta.env.VITE_API_URL?.trim();
  if (configuredUrl && configuredUrl.length > 0) {
    try {
      const parsed = new URL(configuredUrl);
      const isConfiguredLocal =
        parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
      const isPageLocal =
        window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
      if (isConfiguredLocal && !isPageLocal) {
        parsed.hostname = window.location.hostname;
        return parsed.origin;
      }
      return parsed.origin;
    } catch {
      return window.location.origin;
    }
  }

  // Same-origin goes cleanly through Vite's /socket.io proxy on both localhost and LAN IPs
  return window.location.origin;
}

export function createLudoSocket(): LudoSocket {
  return io(resolveDynamicSocketUrl(), {
    autoConnect: false,
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: 10,
    reconnectionDelay: 900,
    timeout: 7000,
  });
}

export function emitLudoAck<T>(
  emitFn: (ack: (res: SocketAck<T>) => void) => void,
  timeoutMs = 7000,
): Promise<SocketAck<T>> {
  return new Promise((resolve) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve({
          ok: false,
          error: 'সার্ভার থেকে সময়মতো সাড়া পাওয়া যায়নি। সংযোগ যাচাই করে আবার চেষ্টা করুন।',
        });
      }
    }, timeoutMs);

    emitFn((res) => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        resolve(res);
      }
    });
  });
}
