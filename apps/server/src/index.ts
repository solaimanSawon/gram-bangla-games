import http from 'node:http';
import type {
  PenFightClientToServerEvents,
  PenFightServerToClientEvents,
} from '@gram-bangla/shared';
import { Server } from 'socket.io';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { registerPenFightSocket } from './socket/registerPenFightSocket.js';

const app = createApp();
const httpServer = http.createServer(app);

const allowedOrigins = env.clientOrigin.split(',').map((origin) => origin.trim());

const io = new Server<PenFightClientToServerEvents, PenFightServerToClientEvents>(httpServer, {
  cors: {
    origin: (origin, callback) => {
      if (
        !origin ||
        allowedOrigins.includes(origin) ||
        (env.nodeEnv === 'development' && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin))
      ) {
        callback(null, true);
        return;
      }
      callback(new Error('CORS origin not allowed'));
    },
    methods: ['GET', 'POST'],
  },
});

registerPenFightSocket(io);

httpServer.listen(env.port, () => {
  console.log(
    `[GramBangla Server] Running on http://localhost:${env.port} (${env.nodeEnv})`,
  );
  console.log(`[GramBangla Server] Health endpoint: http://localhost:${env.port}/api/health`);
  console.log(`[GramBangla Server] Socket.IO ready for Pen Fight lobbies`);
});
