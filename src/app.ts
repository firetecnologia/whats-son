import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { nanoid } from 'nanoid';
import { getEnv } from './config/env.js';
import { registerErrorHandler } from './common/error-handler.js';
import { healthRoutes } from './common/routes.js';
import { whatsappRoutes } from './whatsapp/routes.js';
import { chatRoutes } from './chats/routes.js';
import { messageRoutes } from './messages/routes.js';
import { agentRoutes } from './agents/routes.js';
import { webhookRoutes } from './webhooks/routes.js';

export async function buildApp() {
  const env = getEnv();

  const app = Fastify({
    logger: {
      level: env.LOG_LEVEL,
      ...(env.NODE_ENV === 'development' && {
        transport: { target: 'pino-pretty', options: { colorize: true } },
      }),
    },
    trustProxy: true,
    bodyLimit: 1048576, // 1MB
  });

  // Security
  await app.register(helmet, {
    contentSecurityPolicy: false,
  });

  await app.register(cors, {
    origin: env.CORS_ORIGIN === '*' ? true : env.CORS_ORIGIN.split(','),
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
  });

  // Generate request ID
  app.addHook('onRequest', async (request) => {
    (request as any).id = request.headers['x-request-id'] as string || nanoid();
  });

  // Global rate limit
  await app.register(rateLimit, {
    max: env.RATE_LIMIT_MAX,
    timeWindow: env.RATE_LIMIT_WINDOW_MS,
    errorResponseBuilder: () => ({
      ok: false,
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many requests',
      },
    }),
  });

  // Error handler must be registered before routes so encapsulated plugins inherit it
  registerErrorHandler(app);

  // Routes that don't need auth
  await app.register(healthRoutes);

  // API routes
  await app.register(async (api) => {
    await api.register(whatsappRoutes);
    await api.register(chatRoutes);
    await api.register(messageRoutes);
    await api.register(agentRoutes);
  });

  // Webhook routes (no auth, separate path)
  await app.register(webhookRoutes);

  return app;
}
