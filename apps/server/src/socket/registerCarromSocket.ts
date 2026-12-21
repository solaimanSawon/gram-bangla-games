import type {
  GramBanglaClientToServerEvents,
  GramBanglaServerToClientEvents,
} from '@gram-bangla/shared';
import type { Server, Socket } from 'socket.io';
import { CarromRoomManager } from '../rooms/carromRoomManager.js';
import { RoomRegistry } from '../rooms/roomRegistry.js';

export type CarromIOServer = Server<
  GramBanglaClientToServerEvents,
  GramBanglaServerToClientEvents
>;

type CarromSocket = Socket<GramBanglaClientToServerEvents, GramBanglaServerToClientEvents>;

export function registerCarromSocket(
  io: CarromIOServer,
  registry = new RoomRegistry(),
  options?: { shotTimeoutMs?: number; reconnectWindowMs?: number },
): CarromRoomManager {
  const manager = new CarromRoomManager({
    registry,
    shotTimeoutMs: options?.shotTimeoutMs,
    reconnectWindowMs: options?.reconnectWindowMs,
    callbacks: {
      onRoomUpdated: (code, payload) => {
        io.to(code).emit('cr:room_updated', payload);
      },
      onMatchStarted: (code, payload) => {
        io.to(code).emit('cr:match_started', payload);
      },
      onShotResult: (code, payload) => {
        io.to(code).emit('cr:shot_result', payload);
      },
      onTurnTimeout: (code, payload) => {
        io.to(code).emit('cr:turn_timeout', payload);
      },
      onTimerWarning: (code, payload) => {
        io.to(code).emit('cr:timer_warning', payload);
      },
      onDisconnectExpired: (code, payload) => {
        io.to(code).emit('cr:disconnect_expired', payload);
      },
      onStateSync: (code, payload) => {
        io.to(code).emit('cr:state_sync', payload);
      },
      onClosed: (code, payload) => {
        io.to(code).emit('cr:closed', payload);
        io.in(code).socketsLeave(code);
      },
    },
  });

  const handleLeaveOrDisconnect = (socket: CarromSocket, explicit: boolean, code?: string) => {
    const existingCode = code ?? manager.getRoomCodeForSocket(socket.id);
    if (!existingCode) return;

    const outcome = manager.leaveOrDisconnect(socket.id, existingCode, explicit);
    if (explicit) {
      void socket.leave(existingCode.trim().toUpperCase());
    }
    if (!outcome) return;

    if (outcome.closed) {
      io.to(outcome.roomCode).emit('cr:closed', {
        code: outcome.roomCode,
        reasonBn: outcome.reasonBn ?? 'রুমটি বন্ধ হয়ে গেছে।',
      });
      io.in(outcome.roomCode).socketsLeave(outcome.roomCode);
    } else if (outcome.updatedRoom) {
      if (outcome.updatedRoom.disconnectChoicePending) {
        io.to(outcome.roomCode).emit('cr:disconnect_expired', {
          room: outcome.updatedRoom,
          noticeBn:
            outcome.noticeBn ??
            'প্রতিপক্ষ চলে গেছেন — ওয়াকওভার জয় নিন অথবা এআই-এর সাথে চালিয়ে যান।',
        });
      } else {
        io.to(outcome.roomCode).emit('cr:room_updated', {
          room: outcome.updatedRoom,
          noticeBn: outcome.noticeBn,
        });
      }
    }
  };

  io.on('connection', (socket: CarromSocket) => {
    socket.on('cr:create', (payload, ack) => {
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

    socket.on('cr:join', (payload, ack) => {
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

      socket.to(credentials.room.code).emit('cr:room_updated', {
        room: credentials.room,
        noticeBn: `${joinedName} রুমে যোগ দিয়েছেন!`,
      });
    });

    socket.on('cr:reconnect', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.reconnectPlayer(socket.id, payload?.code, payload?.reconnectToken);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }
      const { credentials, playerName } = res.data;
      void socket.join(credentials.room.code);
      ack({ ok: true, data: credentials });
      socket.to(credentials.room.code).emit('cr:state_sync', {
        room: credentials.room,
        state: credentials.state,
        stateHash: credentials.stateHash,
        noticeBn: `🔄 ${playerName} পুনরায় যুক্ত হয়েছেন!`,
      });
    });

    socket.on('cr:toggle_ready', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.toggleReady(socket.id, payload?.code);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }
      const { room, playerName, ready } = res.data;
      ack({ ok: true, data: { room } });
      io.to(room.code).emit('cr:room_updated', {
        room,
        noticeBn: ready
          ? `${playerName} খেলার জন্য প্রস্তুত!`
          : `${playerName} প্রস্তুতি বাতিল করেছেন।`,
      });
    });

    socket.on('cr:update_settings', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.updateSettings(socket.id, payload?.code, payload?.settings);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }
      const { room, readyReset } = res.data;
      ack({ ok: true, data: { room } });
      io.to(room.code).emit('cr:room_updated', {
        room,
        noticeBn: readyReset
          ? 'হোস্ট ম্যাচের সেটিংস বদলেছেন — সবাইকে আবার প্রস্তুত হতে হবে।'
          : 'হোস্ট ম্যাচের সেটিংস আপডেট করেছেন।',
      });
    });

    socket.on('cr:start', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.startMatch(socket.id, payload?.code);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }
      const { room, matchStart } = res.data;
      ack({ ok: true, data: { matchStart } });
      io.to(room.code).emit('cr:room_updated', { room });
      io.to(room.code).emit('cr:match_started', matchStart);
    });

    socket.on('cr:shoot', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.submitShot(socket.id, payload?.code, payload?.shot);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }
      ack({ ok: true, data: { stateHash: res.data.stateHash } });
      io.to(res.data.room.code).emit('cr:shot_result', res.data);
    });

    socket.on('cr:next_board', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.advanceBoard(socket.id, payload?.code);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }
      ack({ ok: true, data: { room: res.data.room } });
      io.to(res.data.room.code).emit('cr:state_sync', res.data);
    });

    socket.on('cr:resign', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.resign(socket.id, payload?.code);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }
      ack({ ok: true, data: { room: res.data.room } });
      io.to(res.data.room.code).emit('cr:state_sync', res.data);
    });

    socket.on('cr:request_rematch', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.requestRematch(socket.id, payload?.code);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }
      const { room, started, matchStart, noticeBn } = res.data;
      ack({ ok: true, data: { room, started } });
      if (started && matchStart) {
        io.to(room.code).emit('cr:match_started', matchStart);
        io.to(room.code).emit('cr:room_updated', { room, noticeBn });
      } else {
        io.to(room.code).emit('cr:room_updated', { room, noticeBn });
      }
    });

    socket.on('cr:resolve_disconnect', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.resolveDisconnectChoice(socket.id, payload?.code, payload?.decision);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }
      ack({ ok: true, data: { room: res.data.room } });
      io.to(res.data.room.code).emit('cr:state_sync', res.data);
    });

    socket.on('cr:quick_chat', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.validateQuickChat(socket.id, payload?.code, payload?.presetId);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }
      ack({ ok: true, data: { sent: true } });
      io.to(payload.code.trim().toUpperCase()).emit('cr:quick_chat', res.data);
    });

    socket.on('cr:leave', (payload, ack) => {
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
