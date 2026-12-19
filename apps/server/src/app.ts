import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import { APP_META, GAMES_CATALOG, type HealthResponse } from '@gram-bangla/shared';
import { env } from './config/env.js';

export function createApp() {
  const app = express();

  app.use(
    cors({
      origin: env.clientOrigin.split(',').map((origin) => origin.trim()),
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
