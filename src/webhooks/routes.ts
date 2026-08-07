import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { getPrisma } from '../config/database.js';
import { getWhatsAppProvider } from '../whatsapp/factory.js';
import { ingestWebhookMessage } from '../messages/service.js';
import { getLogger } from '../config/logger.js';
import { getEnv } from '../config/env.js';

export async function webhookRoutes(app: FastifyInstance) {
  const logger = getLogger();
  const env = getEnv();

  // Webhook verification (GET)
  app.get(env.WEBHOOK_PATH, async (request: FastifyRequest, reply: FastifyReply) => {
    const query = request.query as Record<string, string>;
    const mode = query['hub.mode'];
    const token = query['hub.verify_token'];
    const challenge = query['hub.challenge'];

    if (mode === 'subscribe' && token === env.META_VERIFY_TOKEN) {
      logger.info('Webhook verified');
      return reply.code(200).send(challenge);
    }

    return reply.code(403).send({ error: 'Verification failed' });
  });

  // Webhook events (POST)
  app.post(env.WEBHOOK_PATH, async (request: FastifyRequest, reply: FastifyReply) => {
    const body = request.body as Record<string, unknown>;

    // Resolve tenant via phone_number_id
    const entries = body.entry as Array<Record<string, unknown>> | undefined;
    if (!entries) {
      return reply.code(200).send({ ok: true });
    }

    const prisma = getPrisma();

    for (const entry of entries) {
      const changes = entry.changes as Array<Record<string, unknown>> | undefined;
      if (!changes) continue;

      for (const change of changes) {
        if (change.field !== 'messages') continue;

        const value = change.value as Record<string, unknown>;
        const phoneNumberId = value.phone_number_id as string;

        if (!phoneNumberId) continue;

        // Find account by externalAccountId (which is phone_number_id for Meta)
        const account = await prisma.whatsappAccount.findFirst({
          where: { externalAccountId: phoneNumberId },
        });

        if (!account) {
          logger.warn({ phoneNumberId }, 'No WhatsApp account found for phone_number_id');
          continue;
        }

        const provider = getWhatsAppProvider();
        const messages = provider.processWebhook(body);

        for (const msg of messages) {
          try {
            await ingestWebhookMessage(account.tenantId, account.id, msg);
          } catch (err) {
            logger.error({ err, messageId: msg.externalMessageId }, 'Failed to ingest webhook message');
          }
        }
      }
    }

    return reply.code(200).send({ ok: true });
  });
}
