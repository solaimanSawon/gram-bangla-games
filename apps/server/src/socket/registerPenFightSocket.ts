import type {
  GramBanglaClientToServerEvents,
  GramBanglaServerToClientEvents,
} from '@gram-bangla/shared';
import type { Server, Socket } from 'socket.io';
import { PenFightRoomManager } from '../rooms/penFightRoomManager.js';
import { RoomRegistry } from '../rooms/roomRegistry.js';

export type PenFightIOServer = Server<
  GramBanglaClientToServerEvents,
  GramBanglaServerToClientEvents
>;

type PenFightSocket = Socket<
  GramBanglaClientToServerEvents,
  GramBanglaServerToClientEvents
>;

export function registerPenFightSocket(
  io: PenFightIOServer,
  registry = new RoomRegistry(),
  options?: { shotTimeoutMs?: number; reconnectWindowMs?: number },
): PenFightRoomManager {
  const manager = new PenFightRoomManager({
    registry,
    shotTimeoutMs: options?.shotTimeoutMs,
    reconnectWindowMs: options?.reconnectWindowMs,
    callbacks: {
      onRoomUpdated: (code, payload) => {
        io.to(code).emit('room:updated', payload);
      },
      onMatchStarting: (code, payload) => {
        io.to(code).emit('room:match_starting', payload);
      },
      onShotResult: (code, payload) => {
        io.to(code).emit('pf:shot_result', payload);
      },
      onTurnTimeout: (code, payload) => {
        io.to(code).emit('pf:turn_timeout', payload);
      },
      onTimerWarning: (code, payload) => {
        io.to(code).emit('pf:timer_warning', payload);
      },
      onDisconnectExpired: (code, payload) => {
        io.to(code).emit('pf:disconnect_expired', payload);
      },
      onStateSync: (code, payload) => {
        io.to(code).emit('pf:state_sync', payload);
      },
      onClosed: (code, payload) => {
        io.to(code).emit('room:closed', payload);
        io.in(code).socketsLeave(code);
      },
    },
  });

  const handleLeaveOrDisconnect = (socket: PenFightSocket, explicit: boolean, code?: string) => {
    const existingCode = code ?? manager.getRoomCodeForSocket(socket.id);
    if (!existingCode) return;

    const outcome = manager.leaveOrDisconnect(socket.id, existingCode, explicit);
    if (explicit) {
      void socket.leave(existingCode.trim().toUpperCase());
    }
    if (!outcome) return;

    if (outcome.closed) {
      io.to(outcome.roomCode).emit('room:closed', {
        code: outcome.roomCode,
        reasonBn: outcome.reasonBn ?? 'রুমটি বন্ধ হয়ে গেছে।',
      });
      io.in(outcome.roomCode).socketsLeave(outcome.roomCode);
    } else if (outcome.updatedRoom) {
      if (outcome.updatedRoom.disconnectChoicePending) {
        io.to(outcome.roomCode).emit('pf:disconnect_expired', {
          room: outcome.updatedRoom,
          noticeBn:
            outcome.noticeBn ??
            'প্রতিপক্ষ চলে গেছেন — ওয়াকওভার জয় নিন অথবা এআই-এর সাথে চালিয়ে যান।',
        });
      } else {
        io.to(outcome.roomCode).emit('room:updated', {
          room: outcome.updatedRoom,
          noticeBn: outcome.noticeBn,
        });
      }
    }
  };

  io.on('connection', (socket: PenFightSocket) => {
    socket.on('room:create', (payload, ack) => {
      if (typeof ack !== 'function') return;
      handleLeaveOrDisconnect(socket, true);

      const res = manager.createRoom(socket.id, payload?.displayName);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }

      void socket.join(res.data.room.code);
      ack({ ok: true, data: res.data });
    });

    socket.on('room:join', (payload, ack) => {
      if (typeof ack !== 'function') return;
      handleLeaveOrDisconnect(socket, true);

      const res = manager.joinRoom(socket.id, payload?.code, payload?.displayName);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }

      const { credentials, joinedName } = res.data;
      void socket.join(credentials.room.code);
      ack({ ok: true, data: credentials });

      socket.to(credentials.room.code).emit('room:updated', {
        room: credentials.room,
        noticeBn: `${joinedName} রুমে যোগ দিয়েছেন!`,
      });
    });

    socket.on('pf:reconnect', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.reconnectPlayer(socket.id, payload?.code, payload?.reconnectToken);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }
      const { credentials, playerName } = res.data;
      void socket.join(credentials.room.code);
      ack({ ok: true, data: credentials });
      socket.to(credentials.room.code).emit('pf:state_sync', {
        room: credentials.room,
        state: credentials.state,
        stateHash: credentials.stateHash,
        noticeBn: `🔄 ${playerName} পুনরায় যুক্ত হয়েছেন!`,
      });
    });

    socket.on('room:toggle_ready', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.toggleReady(socket.id, payload?.code);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }

      const { room, playerName, ready } = res.data;
      ack({ ok: true, data: { room } });
      io.to(room.code).emit('room:updated', {
        room,
        noticeBn: ready
          ? `${playerName} খেলার জন্য প্রস্তুত!`
          : `${playerName} প্রস্তুতি বাতিল করেছেন।`,
      });
    });

    socket.on('room:update_settings', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.updateSettings(socket.id, payload?.code, payload?.settings);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }

      const { room, readyReset } = res.data;
      ack({ ok: true, data: { room } });
      io.to(room.code).emit('room:updated', {
        room,
        noticeBn: readyReset
          ? 'হোস্ট ম্যাচের সেটিংস বদলেছেন — সবাইকে আবার প্রস্তুত হতে হবে।'
          : 'হোস্ট ম্যাচের সেটিংস আপডেট করেছেন।',
      });
    });

    socket.on('room:start', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.startMatch(socket.id, payload?.code);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }

      const { room, matchStart } = res.data;
      ack({ ok: true, data: { matchStart } });
      io.to(room.code).emit('room:updated', { room });
      io.to(room.code).emit('room:match_starting', matchStart);
    });

    socket.on('pf:shoot', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.submitShot(socket.id, payload?.code, payload?.shot);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }
      ack({ ok: true, data: { stateHash: res.data.stateHash } });
      io.to(res.data.room.code).emit('pf:shot_result', res.data);
    });

    socket.on('pf:resign', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.resign(socket.id, payload?.code);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }
      ack({ ok: true, data: { room: res.data.room } });
      io.to(res.data.room.code).emit('pf:state_sync', res.data);
    });

    socket.on('pf:request_rematch', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.requestRematch(socket.id, payload?.code);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }
      const { room, started, matchStart, noticeBn } = res.data;
      ack({ ok: true, data: { room, started } });
      if (started && matchStart) {
        io.to(room.code).emit('room:match_starting', matchStart);
        io.to(room.code).emit('room:updated', { room, noticeBn });
      } else {
        io.to(room.code).emit('room:updated', { room, noticeBn });
      }
    });

    socket.on('pf:resolve_disconnect', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.resolveDisconnectChoice(socket.id, payload?.code, payload?.decision);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }
      ack({ ok: true, data: { room: res.data.room } });
      io.to(res.data.room.code).emit('pf:state_sync', res.data);
    });

    socket.on('pf:quick_chat', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.validateQuickChat(socket.id, payload?.code, payload?.presetId);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }
      ack({ ok: true, data: { sent: true } });
      io.to(payload.code.trim().toUpperCase()).emit('pf:quick_chat', res.data);
    });

    socket.on('room:leave', (payload, ack) => {
      handleLeaveOrDisconnect(socket, true, payload?.code);
      if (typeof ack === 'function') {
        ack({ ok: true, data: { left: true } });
      }
    });

    socket.on('disconnect', () => {
      handleLeaveOrDisconnect(socket, false);
    });
  });

  return manager;
}
