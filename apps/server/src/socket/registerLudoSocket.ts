import type {
  GramBanglaClientToServerEvents,
  GramBanglaServerToClientEvents,
} from '@gram-bangla/shared';
import type { Server, Socket } from 'socket.io';
import { LudoRoomManager } from '../rooms/ludoRoomManager.js';
import { RoomRegistry } from '../rooms/roomRegistry.js';

export type GramBanglaIOServer = Server<
  GramBanglaClientToServerEvents,
  GramBanglaServerToClientEvents
>;

type GramBanglaSocket = Socket<
  GramBanglaClientToServerEvents,
  GramBanglaServerToClientEvents
>;

export function registerLudoSocket(
  io: GramBanglaIOServer,
  registry: RoomRegistry,
  options?: { turnTimeoutMs?: number; reconnectWindowMs?: number },
): LudoRoomManager {
  const manager = new LudoRoomManager({
    registry,
    turnTimeoutMs: options?.turnTimeoutMs,
    reconnectWindowMs: options?.reconnectWindowMs,
    callbacks: {
      onRoomUpdated: (code, payload) => {
        io.to(code).emit('ludo:room_updated', payload);
      },
      onMatchStarted: (code, payload) => {
        io.to(code).emit('ludo:match_started', payload);
      },
      onRolled: (code, payload) => {
        io.to(code).emit('ludo:rolled', payload);
      },
      onMoved: (code, payload) => {
        io.to(code).emit('ludo:moved', payload);
      },
      onStateSync: (code, payload) => {
        io.to(code).emit('ludo:state_sync', payload);
      },
      onClosed: (code, payload) => {
        io.to(code).emit('ludo:closed', payload);
        io.in(code).socketsLeave(code);
      },
    },
  });

  io.on('connection', (socket: GramBanglaSocket) => {
    socket.on('ludo:create', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.createRoom(socket.id, payload?.displayName);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }

      void socket.join(res.data.room.code);
      ack({ ok: true, data: res.data });
    });

    socket.on('ludo:join', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.joinRoom(socket.id, payload?.code, payload?.displayName);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }

      const { credentials, joinedName } = res.data;
      void socket.join(credentials.room.code);
      ack({ ok: true, data: credentials });

      socket.to(credentials.room.code).emit('ludo:room_updated', {
        room: credentials.room,
        noticeBn: `${joinedName} লুডু রুমে যোগ দিয়েছেন!`,
      });
    });

    socket.on('ludo:reconnect', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.reconnectPlayer(
        socket.id,
        payload?.code,
        payload?.reconnectToken,
      );
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }

      const { credentials, playerName } = res.data;
      void socket.join(credentials.room.code);
      ack({ ok: true, data: credentials });

      socket.to(credentials.room.code).emit('ludo:state_sync', {
        room: credentials.room,
        state: credentials.state,
        noticeBn: `🔄 ${playerName} পুনরায় যুক্ত হয়েছেন!`,
      });
    });

    socket.on('ludo:toggle_ready', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.toggleReady(socket.id, payload?.code);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }

      const { room, playerName, ready } = res.data;
      ack({ ok: true, data: { room } });
      io.to(room.code).emit('ludo:room_updated', {
        room,
        noticeBn: ready
          ? `${playerName} খেলার জন্য প্রস্তুত!`
          : `${playerName} প্রস্তুতি বাতিল করেছেন।`,
      });
    });

    socket.on('ludo:update_settings', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.updateSettings(socket.id, payload?.code, payload?.settings);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }

      ack({ ok: true, data: { room: res.data } });
      io.to(res.data.code).emit('ludo:room_updated', {
        room: res.data,
        noticeBn: 'হোস্ট লুডু রুমের সেটিংস আপডেট করেছেন।',
      });
    });

    socket.on('ludo:start', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.startMatch(socket.id, payload?.code);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }

      const { room, state } = res.data;
      ack({ ok: true, data: { room, state } });
      io.to(room.code).emit('ludo:match_started', {
        room,
        state,
        noticeBn: '🎲 লুডু খেলা শুরু হয়েছে! সবার জন্য শুভকামনা!',
      });
    });

    socket.on('ludo:roll_dice', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.rollDiceForSocket(socket.id, payload?.code);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }

      ack({ ok: true, data: { roll: res.data.roll } });
      io.to(res.data.room.code).emit('ludo:rolled', res.data);
    });

    socket.on('ludo:move_token', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.moveTokenForSocket(socket.id, payload?.code, payload?.tokenId);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }

      ack({ ok: true, data: { move: res.data.move } });
      io.to(res.data.room.code).emit('ludo:moved', res.data);
    });

    socket.on('ludo:quick_chat', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.validateQuickChat(socket.id, payload?.code, payload?.presetId);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }

      ack({ ok: true, data: { sent: true } });
      const roomCode = payload.code.trim().toUpperCase();
      io.to(roomCode).emit('ludo:quick_chat', res.data);
    });

    socket.on('ludo:leave', (payload, ack) => {
      const outcome = manager.leaveExplicitly(socket.id, payload?.code);
      if (payload?.code) {
        void socket.leave(payload.code.trim().toUpperCase());
      }
      if (typeof ack === 'function') {
        ack({ ok: true, data: { left: true } });
      }
      if (!outcome) return;

      if (outcome.closed) {
        io.to(outcome.roomCode).emit('ludo:closed', {
          code: outcome.roomCode,
          reasonBn: outcome.reasonBn ?? 'রুমটি বন্ধ হয়ে গেছে।',
        });
        io.in(outcome.roomCode).socketsLeave(outcome.roomCode);
      } else if (outcome.room) {
        if (outcome.state) {
          io.to(outcome.roomCode).emit('ludo:state_sync', {
            room: outcome.room,
            state: outcome.state,
            noticeBn: outcome.noticeBn,
          });
        } else {
          io.to(outcome.roomCode).emit('ludo:room_updated', {
            room: outcome.room,
            noticeBn: outcome.noticeBn,
          });
        }
      }
    });

    socket.on('disconnect', () => {
      const info = manager.handleSocketDisconnect(socket.id);
      if (!info) return;
      io.to(info.roomCode).emit('ludo:room_updated', {
        room: info.room,
        noticeBn: info.noticeBn,
      });
    });
  });

  return manager;
}
