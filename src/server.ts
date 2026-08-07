import { loadEnv } from './config/env.js';
import { getPrisma, disconnectPrisma } from './config/database.js';
import { getLogger } from './config/logger.js';
import { buildApp } from './app.js';

async function main() {
  loadEnv();
  const logger = getLogger();

  // Validate database connection
  try {
    const prisma = getPrisma();
    await prisma.$connect();
    logger.info('Database connected');
  } catch (err) {
    logger.fatal({ err }, 'Failed to connect to database');
    process.exit(1);
  }

  const app = await buildApp();

  const env = loadEnv();
  const port = env.PORT;
  const host = '0.0.0.0';

  try {
    await app.listen({ port, host });
    logger.info({ port, host }, 'AgentBridge server started');
  } catch (err) {
    logger.fatal({ err }, 'Failed to start server');
    process.exit(1);
  }

  // Graceful shutdown
  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'Shutting down...');
    await app.close();
    await disconnectPrisma();
    logger.info('Shutdown complete');
    process.exit(0);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
