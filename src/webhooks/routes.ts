import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { getPrisma } from '../config/database.js';
import { getWhatsAppProvider } from '../whatsapp/factory.js';
import { ingestWebhookMessage } from '../messages/service.js';
import { getLogger } from '../config/logger.js';
import { getEnv } from '../config/env.js';

interface RawBodyRequest extends FastifyRequest {
  rawBody?: string;
}

export async function webhookRoutes(app: FastifyInstance) {
  const logger = getLogger();
  const env = getEnv();

  // Keep the raw payload so Meta's HMAC signature can be verified
  app.addContentTypeParser(
    'application/json',
    { parseAs: 'string' },
    (request, body, done) => {
      (request as RawBodyRequest).rawBody = body as string;
      try {
        done(null, JSON.parse(body as string));
      } catch {
        done(null, {});
      }
    }
  );

  // Webhook verification (GET)
  app.get(env.WEBHOOK_PATH, async (request: FastifyRequest, reply: FastifyReply) => {
    const query = request.query as Record<string, string>;
    const mode = query['hub.mode'];
    const token = query['hub.verify_token'];
    const challenge = query['hub.challenge'];

    if (mode === 'subscribe' && env.META_VERIFY_TOKEN && token === env.META_VERIFY_TOKEN) {
      logger.info('Webhook verified');
      return reply.code(200).send(challenge);
    }

    return reply.code(403).send({ error: 'Verification failed' });
  });

  // Webhook events (POST)
  app.post(env.WEBHOOK_PATH, async (request: FastifyRequest, reply: FastifyReply) => {
    const body = request.body as Record<string, unknown>;
    const provider = getWhatsAppProvider();

    if (provider.verifySignature && env.META_APP_SECRET) {
      const signature = request.headers['x-hub-signature-256'] as string | undefined;
      const rawBody = (request as RawBodyRequest).rawBody ?? '';

      if (!provider.verifySignature(rawBody, signature)) {
        logger.warn('Rejected webhook with invalid signature');
        return reply.code(401).send({
          ok: false,
          error: { code: 'INVALID_SIGNATURE', message: 'Invalid webhook signature' },
        });
      }
    }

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
        const metadata = value.metadata as Record<string, unknown> | undefined;
        const phoneNumberId = (metadata?.phone_number_id ?? value.phone_number_id) as
          | string
          | undefined;

        if (!phoneNumberId) continue;

        // Find account by externalAccountId (which is phone_number_id for Meta)
        const account = await prisma.whatsappAccount.findFirst({
          where: { externalAccountId: phoneNumberId },
        });

        if (!account) {
          logger.warn({ phoneNumberId }, 'No WhatsApp account found for phone_number_id');
          continue;
        }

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
