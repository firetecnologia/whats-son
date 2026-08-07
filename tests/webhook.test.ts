import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { PrismaClient } from '@prisma/client';
import crypto from 'crypto';
import { buildApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { disconnectPrisma } from '../src/config/database.js';

let prisma: PrismaClient;
let app: Awaited<ReturnType<typeof buildApp>>;

function hashApiKey(key: string): string {
  return crypto.createHash('sha256').update(key).digest('hex');
}

function generateApiKey(): string {
  const bytes = crypto.randomBytes(32);
  return `ab_live_${bytes.toString('base64url')}`;
}

beforeAll(async () => {
  loadEnv();
  prisma = new PrismaClient();
  await prisma.$connect();
  app = await buildApp();
  await app.ready();
});

afterAll(async () => {
  await app?.close();
  await disconnectPrisma();
});

beforeEach(async () => {
  await prisma.auditLog.deleteMany();
  await prisma.agentReview.deleteMany();
  await prisma.agentTest.deleteMany();
  await prisma.agentRevision.deleteMany();
  await prisma.agentGoal.deleteMany();
  await prisma.message.deleteMany();
  await prisma.chat.deleteMany();
  await prisma.whatsappAccount.deleteMany();
  await prisma.apiKey.deleteMany();
  await prisma.tenant.deleteMany();
});

describe('Webhook Tests', () => {
  it('should not create duplicate messages from duplicate webhooks', async () => {
    const tenant = await prisma.tenant.create({
      data: { name: 'Webhook Tenant', status: 'active' },
    });

    await prisma.whatsappAccount.create({
      data: {
        tenantId: tenant.id,
        provider: 'meta',
        externalAccountId: 'pn_webhook_test',
        displayName: 'Webhook Business',
        phoneNumber: '+5511777777777',
        status: 'connected',
        credentialsEncrypted: 'encrypted:test',
      },
    });

    const msgId = `msg_dup_${Date.now()}`;
    const webhookPayload = {
      object: 'whatsapp_business_account',
      entry: [
        {
          id: 'entry_dup',
          changes: [
            {
              value: {
                messaging_product: 'whatsapp',
                metadata: { phone_number_id: 'pn_webhook_test' },
                contacts: [{ wa_id: '5511666666666' }],
                messages: [
                  {
                    from: '5511666666666',
                    id: msgId,
                    timestamp: Math.floor(Date.now() / 1000).toString(),
                    type: 'text',
                    text: { body: 'Duplicate test message' },
                  },
                ],
              },
              field: 'messages',
            },
          ],
        },
      ],
    };

    // Send same webhook twice
    await app.inject({ method: 'POST', url: '/webhook/meta', payload: webhookPayload });
    await app.inject({ method: 'POST', url: '/webhook/meta', payload: webhookPayload });

    // Should only have one message
    const messages = await prisma.message.findMany({
      where: { externalMessageId: msgId },
    });
    expect(messages).toHaveLength(1);
  });

  it('should resolve tenant by phone_number_id', async () => {
    const tenant = await prisma.tenant.create({
      data: { name: 'Resolve Tenant', status: 'active' },
    });

    await prisma.whatsappAccount.create({
      data: {
        tenantId: tenant.id,
        provider: 'meta',
        externalAccountId: 'pn_resolve_test',
        displayName: 'Resolve Business',
        phoneNumber: '+5511555555555',
        status: 'connected',
        credentialsEncrypted: 'encrypted:test',
      },
    });

    const webhookPayload = {
      object: 'whatsapp_business_account',
      entry: [
        {
          id: 'entry_resolve',
          changes: [
            {
              value: {
                messaging_product: 'whatsapp',
                metadata: { phone_number_id: 'pn_resolve_test' },
                contacts: [{ wa_id: '5511444444444' }],
                messages: [
                  {
                    from: '5511444444444',
                    id: `msg_resolve_${Date.now()}`,
                    timestamp: Math.floor(Date.now() / 1000).toString(),
                    type: 'text',
                    text: { body: 'Resolve test' },
                  },
                ],
              },
              field: 'messages',
            },
          ],
        },
      ],
    };

    const res = await app.inject({ method: 'POST', url: '/webhook/meta', payload: webhookPayload });
    expect(res.statusCode).toBe(200);

    // Verify message was ingested for correct tenant
    const messages = await prisma.message.findMany({
      where: { tenantId: tenant.id },
    });
    expect(messages.length).toBeGreaterThan(0);
  });
});

describe('Invalid Payloads', () => {
  it('should handle invalid webhook payload gracefully', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/webhook/meta',
      payload: { invalid: true },
    });
    expect(res.statusCode).toBe(200); // Should still return 200 for malformed but not crash
  });
});
