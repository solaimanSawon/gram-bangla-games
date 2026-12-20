import type {
  GramBanglaClientToServerEvents,
  GramBanglaServerToClientEvents,
} from '@gram-bangla/shared';
import type { Server, Socket } from 'socket.io';
import { RoomRegistry } from '../rooms/roomRegistry.js';
import { SholoGutiRoomManager } from '../rooms/sholoGutiRoomManager.js';

type GramBanglaIOServer = Server<
  GramBanglaClientToServerEvents,
  GramBanglaServerToClientEvents
>;

type GramBanglaSocket = Socket<
  GramBanglaClientToServerEvents,
  GramBanglaServerToClientEvents
>;

export function registerSholoGutiSocket(
  io: GramBanglaIOServer,
  registry: RoomRegistry,
  options?: { turnTimeoutMs?: number; reconnectWindowMs?: number },
): SholoGutiRoomManager {
  const manager = new SholoGutiRoomManager({
    registry,
    turnTimeoutMs: options?.turnTimeoutMs,
    reconnectWindowMs: options?.reconnectWindowMs,
    callbacks: {
      onRoomUpdated: (code, payload) => {
        io.to(code).emit('sg:room_updated', payload);
      },
      onMatchStarted: (code, payload) => {
        io.to(code).emit('sg:match_started', payload);
      },
      onMoved: (code, payload) => {
        io.to(code).emit('sg:moved', payload);
      },
      onStateSync: (code, payload) => {
        io.to(code).emit('sg:state_sync', payload);
      },
      onTimeoutWarning: (code, payload) => {
        io.to(code).emit('sg:timeout_warning', payload);
      },
      onClosed: (code, payload) => {
        io.to(code).emit('sg:closed', payload);
        io.in(code).socketsLeave(code);
      },
    },
  });

  io.on('connection', (socket: GramBanglaSocket) => {
    socket.on('sg:create', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.createRoom(socket.id, payload?.displayName);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }
      void socket.join(res.data.room.code);
      ack({ ok: true, data: res.data });
    });

    socket.on('sg:join', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.joinRoom(socket.id, payload?.code, payload?.displayName);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }
      const { credentials, joinedName } = res.data;
      void socket.join(credentials.room.code);
      ack({ ok: true, data: credentials });
      socket.to(credentials.room.code).emit('sg:room_updated', {
        room: credentials.room,
        noticeBn: `${joinedName} ১৬ গুটি রুমে যোগ দিয়েছেন!`,
      });
    });

    socket.on('sg:reconnect', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.reconnectPlayer(socket.id, payload?.code, payload?.reconnectToken);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }
      const { credentials, playerName } = res.data;
      void socket.join(credentials.room.code);
      ack({ ok: true, data: credentials });
      socket.to(credentials.room.code).emit('sg:state_sync', {
        room: credentials.room,
        state: credentials.state,
        noticeBn: `🔄 ${playerName} পুনরায় যুক্ত হয়েছেন!`,
      });
    });

    socket.on('sg:toggle_ready', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.toggleReady(socket.id, payload?.code);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }
      const { room, playerName, ready } = res.data;
      ack({ ok: true, data: { room } });
      io.to(room.code).emit('sg:room_updated', {
        room,
        noticeBn: ready
          ? `${playerName} খেলার জন্য প্রস্তুত!`
          : `${playerName} প্রস্তুতি বাতিল করেছেন।`,
      });
    });

    socket.on('sg:update_settings', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.updateSettings(socket.id, payload?.code, payload?.settings);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }
      ack({ ok: true, data: { room: res.data } });
      io.to(res.data.code).emit('sg:room_updated', {
        room: res.data,
        noticeBn: 'হোস্ট পক্ষ নির্বাচনের সেটিংস আপডেট করেছেন।',
      });
    });

    socket.on('sg:start', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.startMatch(socket.id, payload?.code);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }
      const { room, state } = res.data;
      ack({ ok: true, data: { room, state } });
      io.to(room.code).emit('sg:match_started', {
        room,
        state,
        noticeBn: '🔴 ১৬ গুটি খেলা শুরু হয়েছে! নিচের পক্ষের প্রথম চাল।',
      });
    });

    socket.on('sg:step', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.stepMove(socket.id, payload?.code, payload?.from, payload?.to);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }
      ack({ ok: true, data: { state: res.data.state } });
      io.to(res.data.room.code).emit('sg:moved', res.data);
    });

    socket.on('sg:jump', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.jumpMove(socket.id, payload?.code, payload?.from, payload?.to);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }
      ack({ ok: true, data: { state: res.data.state } });
      io.to(res.data.room.code).emit('sg:moved', res.data);
    });

    socket.on('sg:end_turn', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.endTurn(socket.id, payload?.code);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }
      ack({ ok: true, data: { state: res.data.state } });
      io.to(res.data.room.code).emit('sg:moved', res.data);
    });

    socket.on('sg:resign', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.resign(socket.id, payload?.code);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }
      ack({ ok: true, data: { state: res.data.state } });
      io.to(res.data.room.code).emit('sg:moved', res.data);
    });

    socket.on('sg:request_rematch', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.requestRematch(socket.id, payload?.code);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }
      const { room, started, state, noticeBn } = res.data;
      ack({ ok: true, data: { room, started } });
      if (started && state) {
        io.to(room.code).emit('sg:match_started', { room, state, noticeBn });
      } else {
        io.to(room.code).emit('sg:room_updated', { room, noticeBn });
      }
    });

    socket.on('sg:quick_chat', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const res = manager.validateQuickChat(socket.id, payload?.code, payload?.presetId);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }
      ack({ ok: true, data: { sent: true } });
      io.to(payload.code.trim().toUpperCase()).emit('sg:quick_chat', res.data);
    });

    socket.on('sg:leave', (payload, ack) => {
      const outcome = manager.leaveExplicitly(socket.id, payload?.code);
      if (payload?.code) {
        void socket.leave(payload.code.trim().toUpperCase());
      }
      if (typeof ack === 'function') {
        ack({ ok: true, data: { left: true } });
      }
      if (!outcome) return;

      if (outcome.closed) {
        io.to(outcome.roomCode).emit('sg:closed', {
          code: outcome.roomCode,
          reasonBn: outcome.reasonBn ?? 'রুমটি বন্ধ হয়ে গেছে।',
        });
        io.in(outcome.roomCode).socketsLeave(outcome.roomCode);
      } else if (outcome.room) {
        if (outcome.state) {
          io.to(outcome.roomCode).emit('sg:state_sync', {
            room: outcome.room,
            state: outcome.state,
            noticeBn: outcome.noticeBn,
          });
        } else {
          io.to(outcome.roomCode).emit('sg:room_updated', {
            room: outcome.room,
            noticeBn: outcome.noticeBn,
          });
        }
      }
    });

    socket.on('disconnect', () => {
      const info = manager.handleSocketDisconnect(socket.id);
      if (!info) return;
      io.to(info.roomCode).emit('sg:room_updated', {
        room: info.room,
        noticeBn: info.noticeBn,
      });
    });
  });

  return manager;
}
