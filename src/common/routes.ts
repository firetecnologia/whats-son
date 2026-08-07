import { FastifyInstance } from 'fastify';
import { getPrisma } from '../config/database.js';
import { getEnv } from '../config/env.js';

export async function healthRoutes(app: FastifyInstance) {
  app.get('/health', async () => {
    return { ok: true, timestamp: new Date().toISOString() };
  });

  app.get('/ready', async (_request, reply) => {
    const checks: Record<string, string> = {};

    // Check database
    try {
      const prisma = getPrisma();
      await prisma.$queryRaw`SELECT 1`;
      checks.database = 'ok';
    } catch {
      checks.database = 'error';
    }

    // Check critical config
    try {
      const env = getEnv();
      checks.encryption_key = env.CREDENTIALS_ENCRYPTION_KEY ? 'ok' : 'missing';
      checks.database_url = env.DATABASE_URL ? 'ok' : 'missing';
    } catch {
      checks.config = 'error';
    }

    const allOk = Object.values(checks).every((v) => v === 'ok');

    return reply.code(allOk ? 200 : 503).send({
      ok: allOk,
      checks,
    });
  });
}
