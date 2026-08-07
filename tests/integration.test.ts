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

describe('Full Integration Flow', () => {
  it('should complete entire lifecycle: create tenant → authenticate → webhook → list → agent flow', async () => {
    // 1. Create tenant
    const tenant = await prisma.tenant.create({
      data: { name: 'Integration Tenant', status: 'active' },
    });
    expect(tenant.id).toBeDefined();

    // 2. Create API key
    const apiKeyValue = generateApiKey();
    const keyHash = hashApiKey(apiKeyValue);
    await prisma.apiKey.create({
      data: { tenantId: tenant.id, keyHash, name: 'integration-key', enabled: true },
    });

    // 3. Create WhatsApp account
    const account = await prisma.whatsappAccount.create({
      data: {
        tenantId: tenant.id,
        provider: 'meta',
        externalAccountId: 'pn_integration_test',
        displayName: 'Integration Business',
        phoneNumber: '+5511888888888',
        status: 'connected',
        credentialsEncrypted: 'encrypted:test',
      },
    });

    // 4. Test getMe
    const meRes = await app.inject({
      method: 'GET',
      url: '/whatsapp/me',
      headers: { 'x-api-key': apiKeyValue },
    });
    expect(meRes.statusCode).toBe(200);
    expect(meRes.json().status).toBe('connected');

    // 5. Simulate webhook message
    const webhookPayload = {
      object: 'whatsapp_business_account',
      entry: [
        {
          id: 'entry_1',
          changes: [
            {
              value: {
                messaging_product: 'whatsapp',
                metadata: { phone_number_id: 'pn_integration_test' },
                contacts: [{ wa_id: '5511977777777' }],
                messages: [
                  {
                    from: '5511977777777',
                    id: `msg_${Date.now()}`,
                    timestamp: Math.floor(Date.now() / 1000).toString(),
                    type: 'text',
                    text: { body: 'Hello from integration test' },
                  },
                ],
              },
              field: 'messages',
            },
          ],
        },
      ],
    };

    const webhookRes = await app.inject({
      method: 'POST',
      url: '/webhook/meta',
      payload: webhookPayload,
    });
    expect(webhookRes.statusCode).toBe(200);

    // 6. List chats
    const chatsRes = await app.inject({
      method: 'GET',
      url: '/whatsapp/chats',
      headers: { 'x-api-key': apiKeyValue },
    });
    expect(chatsRes.statusCode).toBe(200);
    const chats = chatsRes.json().chats;
    expect(chats.length).toBeGreaterThan(0);

    const chatId = chats[0].id;

    // 7. List messages
    const messagesRes = await app.inject({
      method: 'GET',
      url: `/whatsapp/chats/${chatId}/messages`,
      headers: { 'x-api-key': apiKeyValue },
    });
    expect(messagesRes.statusCode).toBe(200);
    expect(messagesRes.json().messages.length).toBeGreaterThan(0);
    expect(messagesRes.json().messages[0].text).toBe('Hello from integration test');

    // 8. Design agent
    const designRes = await app.inject({
      method: 'POST',
      url: '/agents/design',
      headers: { 'x-api-key': apiKeyValue },
      payload: {
        message: 'Notify me when leads arrive',
        scope_selection: { type: 'selected_chats', chat_refs: [chatId] },
      },
    });
    expect(designRes.statusCode).toBe(200);
    const { goal_id, session_id, revision_id } = designRes.json();
    expect(goal_id).toBeDefined();
    expect(revision_id).toBeDefined();

    // 9. Test agent
    const testRes = await app.inject({
      method: 'POST',
      url: '/agents/test',
      headers: { 'x-api-key': apiKeyValue },
      payload: { revision_id, session_id },
    });
    expect(testRes.statusCode).toBe(200);
    expect(testRes.json().next_action).toBe('review');

    // 10. Review agent
    const reviewRes = await app.inject({
      method: 'POST',
      url: '/agents/review',
      headers: { 'x-api-key': apiKeyValue },
      payload: { revision_id, session_id, verdict: 'accept', notes: 'Looks good' },
    });
    expect(reviewRes.statusCode).toBe(200);
    expect(reviewRes.json().next_action).toBe('activate');

    // 11. Activate agent
    const activateRes = await app.inject({
      method: 'POST',
      url: '/agents/activate',
      headers: { 'x-api-key': apiKeyValue },
      payload: { revision_id, session_id },
    });
    expect(activateRes.statusCode).toBe(200);
    expect(activateRes.json().status).toBe('active');

    // 12. Verify goal is active
    const goal = await prisma.agentGoal.findUnique({ where: { id: goal_id } });
    expect(goal!.status).toBe('active');
    expect(goal!.activeRevisionId).toBe(revision_id);

    // 13. List agents
    const agentsRes = await app.inject({
      method: 'GET',
      url: '/agents',
      headers: { 'x-api-key': apiKeyValue },
    });
    expect(agentsRes.statusCode).toBe(200);
    expect(agentsRes.json().agents.length).toBe(1);
  });
});
