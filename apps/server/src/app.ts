import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import { APP_META, GAMES_CATALOG, type HealthResponse } from '@gram-bangla/shared';
import { env } from './config/env.js';
import { RoomRegistry } from './rooms/roomRegistry.js';

const LAN_DEV_ORIGIN_REGEX =
  /^http:\/\/(localhost|127\.0\.0\.1|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}):\d+$/;

export function isAllowedOrigin(origin: string | undefined, allowedOrigins: string[]): boolean {
  if (!origin) return true;
  if (allowedOrigins.includes(origin)) return true;
  if (env.nodeEnv === 'development' && LAN_DEV_ORIGIN_REGEX.test(origin)) return true;
  return false;
}

export function createApp(registry = new RoomRegistry()) {
  const app = express();
  const allowedOrigins = env.clientOrigin.split(',').map((origin) => origin.trim());

  app.use(
    cors({
      origin: (origin, callback) => {
        if (isAllowedOrigin(origin, allowedOrigins)) {
          callback(null, true);
          return;
        }
        callback(new Error('CORS origin not allowed'));
      },
    }),
  );
  app.use(express.json());

  app.get('/api/health', (_req: Request, res: Response<HealthResponse>) => {
    res.status(200).json({
      status: 'ok',
      service: 'gram-bangla-games-server',
      version: APP_META.version,
      environment: env.nodeEnv,
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
    });
  });

  app.get('/api/games', (_req: Request, res: Response) => {
    res.status(200).json({
      games: GAMES_CATALOG,
    });
  });

  app.get('/api/rooms/:code', (req: Request, res: Response) => {
    const rawCode = String(req.params.code ?? '').trim().toUpperCase();
    const gameType = registry.getGameType(rawCode);
    if (!gameType) {
      res.status(404).json({
        found: false,
        code: rawCode,
        error: 'এই কোডের কোনো সক্রিয় রুম পাওয়া যায়নি।',
      });
      return;
    }
    res.status(200).json({
      found: true,
      code: rawCode,
      gameType,
    });
  });

  // Serve the built web app from the same origin in production (single-service deploy).
  const webDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../web/dist');
  if (fs.existsSync(path.join(webDist, 'index.html'))) {
    app.use(express.static(webDist));
    app.get('*', (req: Request, res: Response, next: NextFunction) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/socket.io/')) {
        next();
        return;
      }
      res.sendFile(path.join(webDist, 'index.html'));
    });
  }

  app.use((_req: Request, res: Response) => {
    res.status(404).json({
      error: 'Not Found',
      message: 'The requested API endpoint does not exist.',
    });
  });

  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[server] Unhandled error:', err);
    res.status(500).json({
      error: 'Internal Server Error',
      message: env.nodeEnv === 'development' ? err.message : 'Something went wrong.',
    });
  });

  return app;
}
