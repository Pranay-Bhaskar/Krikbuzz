import 'dotenv/config';
import type { Server as HttpServer } from 'node:http';
import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { seedAdminFromEnv, type AppVariables } from './auth.js';
import { connectDb, disconnectDb } from './db.js';
import { createApiRoutes } from './routes.js';
import { startDemoSimulator, stopDemoSimulator } from './simulator.js';
import { attachWebSocketServer } from './ws.js';

export function createApp(): Hono<{ Variables: AppVariables }> {
  const app = new Hono<{ Variables: AppVariables }>();

  const corsOrigin = process.env.CORS_ORIGIN || '*';
  app.use(
    '*',
    cors({
      origin: corsOrigin,
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowHeaders: ['Content-Type', 'Authorization'],
    })
  );

  app.route('/', createApiRoutes());

  return app;
}

async function main(): Promise<void> {
  try {
    await connectDb();
  } catch (err) {
    console.error('Failed to connect to MongoDB:', err instanceof Error ? err.message : err);
    process.exit(1);
  }

  await seedAdminFromEnv();

  const app = createApp();
  const port = Number(process.env.PORT) || 8080;

  const server = serve(
    {
      fetch: app.fetch,
      port,
    },
    (info) => {
      console.log(`Krikbuzz Live server listening on http://localhost:${info.port}`);
    }
  ) as unknown as HttpServer;

  attachWebSocketServer(server);
  startDemoSimulator(3000);

  const shutdown = () => {
    stopDemoSimulator();
    server.close(async () => {
      await disconnectDb();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

void main();
