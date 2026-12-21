import type {
  SnakesLaddersClientToServerEvents,
  SnakesLaddersServerToClientEvents,
  SocketAck,
} from '@gram-bangla/shared';
import { io, type Socket } from 'socket.io-client';
import { resolveDynamicSocketUrl } from '../../ludo/online/socketClient';

export type SnakesLaddersSocket = Socket<
  SnakesLaddersServerToClientEvents,
  SnakesLaddersClientToServerEvents
>;

export function createSnakesLaddersSocket(): SnakesLaddersSocket {
  return io(resolveDynamicSocketUrl(), {
    autoConnect: false,
    transports: ['websocket', 'polling'],
    reconnectionAttempts: 5,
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
