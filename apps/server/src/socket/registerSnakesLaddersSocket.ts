import type {
  GramBanglaClientToServerEvents,
  GramBanglaServerToClientEvents,
} from '@gram-bangla/shared';
import type { Server, Socket } from 'socket.io';
import { RoomRegistry } from '../rooms/roomRegistry.js';
import { SnakesLaddersRoomManager } from '../rooms/snakesLaddersRoomManager.js';

export type SnakesLaddersIOServer = Server<
  GramBanglaClientToServerEvents,
  GramBanglaServerToClientEvents
>;

type SlSocket = Socket<GramBanglaClientToServerEvents, GramBanglaServerToClientEvents>;

export function registerSnakesLaddersSocket(
  io: SnakesLaddersIOServer,
  registry = new RoomRegistry(),
  options?: { turnTimeoutMs?: number; reconnectWindowMs?: number },
): SnakesLaddersRoomManager {
  const manager = new SnakesLaddersRoomManager({
    registry,
    turnTimeoutMs: options?.turnTimeoutMs,
    reconnectWindowMs: options?.reconnectWindowMs,
    callbacks: {
      onRoomUpdated: (code, payload) => {
        io.to(code).emit('sl:room_updated', payload);
      },
      onRolled: (code, payload) => {
        io.to(code).emit('sl:rolled', payload);
      },
      onStateSync: (code, payload) => {
        io.to(code).emit('sl:state_sync', payload);
      },
      onClosed: (code, payload) => {
        io.to(code).emit('sl:closed', payload);
        io.in(code).socketsLeave(code);
      },
    },
  });

  const handleLeaveOrDisconnect = (socket: SlSocket, explicit: boolean, code?: string) => {
    const existingCode = code ?? manager.getRoomCodeForSocket(socket.id);
    if (!existingCode) return;

    const outcome = manager.leaveOrDisconnect(socket.id, existingCode, explicit);
    if (explicit) {
      void socket.leave(existingCode.trim().toUpperCase());
    }
    if (!outcome) return;

    if (outcome.closed) {
      io.to(outcome.roomCode).emit('sl:closed', {
        code: outcome.roomCode,
        reasonBn: outcome.reasonBn ?? 'রুমটি বন্ধ হয়ে গেছে।',
      });
      io.in(outcome.roomCode).socketsLeave(outcome.roomCode);
    } else if (outcome.updatedRoom) {
      if (outcome.state) {
        io.to(outcome.roomCode).emit('sl:state_sync', {
          room: outcome.updatedRoom,
          state: outcome.state,
          noticeBn: outcome.noticeBn,
        });
      } else {
        io.to(outcome.roomCode).emit('sl:room_updated', {
          room: outcome.updatedRoom,
          noticeBn: outcome.noticeBn,
        });
      }
    }
  };

  io.on('connection', (socket: SlSocket) => {
    socket.on('sl:create', (payload, ack) => {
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

    socket.on('sl:join', (payload, ack) => {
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
      socket.to(credentials.room.code).emit('sl:room_updated', {
        room: credentials.room,
        noticeBn: `${joinedName} রুমে যোগ দিয়েছেন!`,
      });
    });

    socket.on('sl:reconnect', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.reconnectPlayer(socket.id, payload?.code, payload?.reconnectToken);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }
      const { credentials, playerName } = res.data;
      void socket.join(credentials.room.code);
      ack({ ok: true, data: credentials });
      socket.to(credentials.room.code).emit('sl:state_sync', {
        room: credentials.room,
        state: credentials.state,
        noticeBn: `🔄 ${playerName} পুনরায় যুক্ত হয়েছেন!`,
      });
    });

    socket.on('sl:toggle_ready', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.toggleReady(socket.id, payload?.code);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }
      const { room, playerName, ready } = res.data;
      ack({ ok: true, data: { room } });
      io.to(room.code).emit('sl:room_updated', {
        room,
        noticeBn: ready
          ? `${playerName} খেলার জন্য প্রস্তুত!`
          : `${playerName} প্রস্তুতি বাতিল করেছেন।`,
      });
    });

    socket.on('sl:update_settings', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.updateSettings(socket.id, payload?.code, payload?.settings);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }
      const { room, readyReset } = res.data;
      ack({ ok: true, data: { room } });
      io.to(room.code).emit('sl:room_updated', {
        room,
        noticeBn: readyReset
          ? 'হোস্ট সেটিংস বদলেছেন — সবাইকে আবার প্রস্তুত হতে হবে।'
          : 'হোস্ট সেটিংস আপডেট করেছেন।',
      });
    });

    socket.on('sl:start', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.startMatch(socket.id, payload?.code);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }
      ack({ ok: true, data: res.data });
      io.to(res.data.room.code).emit('sl:match_started', {
        room: res.data.room,
        state: res.data.state,
        noticeBn: '🎲 সাপ-লুডু খেলা শুরু হয়েছে!',
      });
    });

    socket.on('sl:roll', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.rollDice(socket.id, payload?.code);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }
      ack({ ok: true, data: { roll: res.data.roll } });
      io.to(res.data.room.code).emit('sl:rolled', res.data);
    });

    socket.on('sl:request_rematch', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.requestRematch(socket.id, payload?.code);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }
      const { room, state, started, noticeBn } = res.data;
      ack({ ok: true, data: { room, started } });
      if (started && state) {
        io.to(room.code).emit('sl:match_started', { room, state, noticeBn });
      } else {
        io.to(room.code).emit('sl:room_updated', { room, noticeBn });
      }
    });

    socket.on('sl:quick_chat', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.validateQuickChat(socket.id, payload?.code, payload?.presetId);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }
      ack({ ok: true, data: { sent: true } });
      io.to(payload.code.trim().toUpperCase()).emit('sl:quick_chat', res.data);
    });

    socket.on('sl:leave', (payload, ack) => {
      handleLeaveOrDisconnect(socket, true, payload?.code);
      if (typeof ack === 'function') ack({ ok: true, data: { left: true } });
    });

    socket.on('disconnect', () => {
      handleLeaveOrDisconnect(socket, false);
    });
  });

  return manager;
}
