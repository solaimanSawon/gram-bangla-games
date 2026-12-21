import http from 'node:http';
import os from 'node:os';
import type {
  GramBanglaClientToServerEvents,
  GramBanglaServerToClientEvents,
} from '@gram-bangla/shared';
import { Server } from 'socket.io';
import { createApp, isAllowedOrigin } from './app.js';
import { env } from './config/env.js';
import { RoomRegistry } from './rooms/roomRegistry.js';
import { registerBaghChalSocket } from './socket/registerBaghChalSocket.js';
import { registerCarromSocket } from './socket/registerCarromSocket.js';
import { registerLudoSocket } from './socket/registerLudoSocket.js';
import { registerPenFightSocket } from './socket/registerPenFightSocket.js';
import { registerSholoGutiSocket } from './socket/registerSholoGutiSocket.js';
import { registerSnakesLaddersSocket } from './socket/registerSnakesLaddersSocket.js';

const registry = new RoomRegistry();
const app = createApp(registry);
const httpServer = http.createServer(app);

const allowedOrigins = env.clientOrigin.split(',').map((origin) => origin.trim());

const io = new Server<GramBanglaClientToServerEvents, GramBanglaServerToClientEvents>(httpServer, {
  cors: {
    origin: (origin, callback) => {
      if (isAllowedOrigin(origin, allowedOrigins)) {
        callback(null, true);
        return;
      }
      callback(new Error('CORS origin not allowed'));
    },
    methods: ['GET', 'POST'],
  },
});

const turnTimeoutOverride = Number(process.env.LUDO_TURN_TIMEOUT_MS);
const boardTurnTimeoutOverride = Number(process.env.BOARD_TURN_TIMEOUT_MS);
const reconnectWindowOverride = Number(process.env.LUDO_RECONNECT_WINDOW_MS);

const validBoardTimeout =
  Number.isFinite(boardTurnTimeoutOverride) && boardTurnTimeoutOverride >= 2000
    ? boardTurnTimeoutOverride
    : undefined;
const validReconnectWindow =
  Number.isFinite(reconnectWindowOverride) && reconnectWindowOverride >= 2000
    ? reconnectWindowOverride
    : undefined;

const pfTimeoutOverride = Number(process.env.PEN_FIGHT_SHOT_TIMEOUT_MS);

registerPenFightSocket(io, registry, {
  shotTimeoutMs:
    Number.isFinite(pfTimeoutOverride) && pfTimeoutOverride >= 2000
      ? pfTimeoutOverride
      : undefined,
  reconnectWindowMs: validReconnectWindow,
});
registerLudoSocket(io, registry, {
  turnTimeoutMs:
    Number.isFinite(turnTimeoutOverride) && turnTimeoutOverride >= 2000
      ? turnTimeoutOverride
      : undefined,
  reconnectWindowMs: validReconnectWindow,
});
registerSholoGutiSocket(io, registry, {
  turnTimeoutMs: validBoardTimeout,
  reconnectWindowMs: validReconnectWindow,
});
registerBaghChalSocket(io, registry, {
  turnTimeoutMs: validBoardTimeout,
  reconnectWindowMs: validReconnectWindow,
});
const carromTimeoutOverride = Number(process.env.CARROM_SHOT_TIMEOUT_MS);
registerCarromSocket(io, registry, {
  shotTimeoutMs:
    Number.isFinite(carromTimeoutOverride) && carromTimeoutOverride >= 2000
      ? carromTimeoutOverride
      : undefined,
  reconnectWindowMs: validReconnectWindow,
});
registerSnakesLaddersSocket(io, registry, {
  turnTimeoutMs:
    Number.isFinite(turnTimeoutOverride) && turnTimeoutOverride >= 2000
      ? turnTimeoutOverride
      : undefined,
  reconnectWindowMs: validReconnectWindow,
});

function getLocalLanIp(): string | null {
  const nets = os.networkInterfaces();
  for (const entries of Object.values(nets)) {
    if (!entries) continue;
    for (const net of entries) {
      if (net.family === 'IPv4' && !net.internal) {
        return net.address;
      }
    }
  }
  return null;
}

httpServer.listen(env.port, '0.0.0.0', () => {
  const lanIp = getLocalLanIp();
  console.log(
    `[GramBangla Server] Running on http://localhost:${env.port} (${env.nodeEnv})`,
  );
  if (lanIp) {
    console.log(`[GramBangla Server] LAN address: http://${lanIp}:${env.port}`);
  }
  console.log(`[GramBangla Server] Health endpoint: http://localhost:${env.port}/api/health`);
  console.log(`[GramBangla Server] Socket.IO ready for Pen Fight & Ludo rooms`);
});
