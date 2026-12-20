import type {
  PenFightClientToServerEvents,
  PenFightServerToClientEvents,
  SocketAck,
} from '@gram-bangla/shared';
import { io, type Socket } from 'socket.io-client';

export type PenFightSocket = Socket<
  PenFightServerToClientEvents,
  PenFightClientToServerEvents
>;

export function createPenFightSocket(): PenFightSocket {
  const configuredUrl = import.meta.env.VITE_API_URL?.trim();
  const targetUrl =
    configuredUrl && configuredUrl.length > 0
      ? configuredUrl
      : typeof window !== 'undefined'
        ? window.location.origin
        : 'http://localhost:4000';

  return io(targetUrl, {
    autoConnect: false,
    transports: ['websocket', 'polling'],
    reconnectionAttempts: 3,
    reconnectionDelay: 800,
    timeout: 6000,
  });
}

export function emitWithAck<T>(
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
