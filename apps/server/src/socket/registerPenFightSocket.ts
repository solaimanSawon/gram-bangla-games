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
): PenFightRoomManager {
  const manager = new PenFightRoomManager(registry);

  const cleanupPreviousRoom = (socket: PenFightSocket) => {
    const existingCode = manager.getRoomCodeForSocket(socket.id);
    if (!existingCode) return;

    const outcome = manager.leaveOrDisconnect(socket.id, existingCode);
    void socket.leave(existingCode);
    if (!outcome) return;

    if (outcome.closed) {
      io.to(outcome.roomCode).emit('room:closed', {
        code: outcome.roomCode,
        reasonBn: outcome.reasonBn ?? 'রুমটি বন্ধ হয়ে গেছে।',
      });
      io.in(outcome.roomCode).socketsLeave(outcome.roomCode);
    } else if (outcome.updatedRoom) {
      io.to(outcome.roomCode).emit('room:updated', {
        room: outcome.updatedRoom,
        noticeBn: outcome.noticeBn,
      });
    }
  };

  io.on('connection', (socket: PenFightSocket) => {
    socket.on('room:create', (payload, ack) => {
      if (typeof ack !== 'function') return;
      cleanupPreviousRoom(socket);

      const res = manager.createRoom(socket.id, payload?.displayName);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }

      void socket.join(res.data.code);
      ack({ ok: true, data: { room: res.data, selfId: socket.id } });
    });

    socket.on('room:join', (payload, ack) => {
      if (typeof ack !== 'function') return;
      cleanupPreviousRoom(socket);

      const res = manager.joinRoom(socket.id, payload?.code, payload?.displayName);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }

      const { room, joinedName } = res.data;
      void socket.join(room.code);
      ack({ ok: true, data: { room, selfId: socket.id } });

      socket.to(room.code).emit('room:updated', {
        room,
        noticeBn: `${joinedName} রুমে যোগ দিয়েছেন!`,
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

      ack({ ok: true, data: { room: res.data } });
      io.to(res.data.code).emit('room:updated', {
        room: res.data,
        noticeBn: 'হোস্ট ম্যাচের সেটিংস আপডেট করেছেন।',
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

    socket.on('room:leave', (payload, ack) => {
      const outcome = manager.leaveOrDisconnect(socket.id, payload?.code);
      if (payload?.code) {
        void socket.leave(payload.code.trim().toUpperCase());
      }
      if (typeof ack === 'function') {
        ack({ ok: true, data: { left: true } });
      }
      if (!outcome) return;

      if (outcome.closed) {
        io.to(outcome.roomCode).emit('room:closed', {
          code: outcome.roomCode,
          reasonBn: outcome.reasonBn ?? 'হোস্ট রুম ছেড়ে চলে গেছেন।',
        });
        io.in(outcome.roomCode).socketsLeave(outcome.roomCode);
      } else if (outcome.updatedRoom) {
        io.to(outcome.roomCode).emit('room:updated', {
          room: outcome.updatedRoom,
          noticeBn: outcome.noticeBn,
        });
      }
    });

    socket.on('disconnect', () => {
      cleanupPreviousRoom(socket);
    });
  });

  return manager;
}
