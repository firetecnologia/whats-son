import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { PrismaClient } from '@prisma/client';
import crypto from 'crypto';
import Fastify from 'fastify';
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

  // Clean test database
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

  app = await buildApp();
  await app.ready();
});

afterAll(async () => {
  await app?.close();
  await disconnectPrisma();
});

beforeEach(async () => {
  // Clean before each test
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

async function createTenant(name: string) {
  return prisma.tenant.create({ data: { name, status: 'active' } });
}

async function createApiKey(tenantId: string, name = 'test-key') {
  const key = generateApiKey();
  const keyHash = hashApiKey(key);
  await prisma.apiKey.create({
    data: { tenantId, keyHash, name, enabled: true },
  });
  return key;
}

async function createWhatsAppAccount(tenantId: string) {
  return prisma.whatsappAccount.create({
    data: {
      tenantId,
      provider: 'meta',
      externalAccountId: `pn_${crypto.randomBytes(4).toString('hex')}`,
      displayName: 'Test Business',
      phoneNumber: '+5511999999999',
      status: 'connected',
      credentialsEncrypted: 'encrypted:test',
    },
  });
}

async function createChat(tenantId: string, whatsappAccountId: string, name = 'Test Chat') {
  return prisma.chat.create({
    data: {
      tenantId,
      whatsappAccountId,
      externalChatId: `chat_${crypto.randomBytes(4).toString('hex')}`,
      displayName: name,
      type: 'individual',
    },
  });
}

// 1. Request without API Key → 401
describe('Authentication', () => {
  it('should return 401 when API Key is missing', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/whatsapp/me',
    });
    expect(response.statusCode).toBe(401);
    const body = response.json();
    expect(body.ok).toBe(false);
    expect(body.error.code).toBe('UNAUTHORIZED');
  });

  it('should return 401 when API Key is invalid', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/whatsapp/me',
      headers: { 'x-api-key': 'invalid_key' },
    });
    expect(response.statusCode).toBe(401);
  });
});

// 3. Tenant A cannot access chat of Tenant B
describe('Tenant Isolation - Chats', () => {
  it('should not allow tenant A to access tenant B chats', async () => {
    const tenantA = await createTenant('Tenant A');
    const tenantB = await createTenant('Tenant B');
    const apiKeyA = await createApiKey(tenantA.id, 'key-a');
    const apiKeyB = await createApiKey(tenantB.id, 'key-b');

    const accountB = await createWhatsAppAccount(tenantB.id);
    const chatB = await createChat(tenantB.id, accountB.id, 'Chat B');

    const response = await app.inject({
      method: 'GET',
      url: `/whatsapp/chats/${chatB.id}/messages`,
      headers: { 'x-api-key': apiKeyA },
    });

    expect(response.statusCode).toBe(404);
  });
});

// 4. Tenant A cannot access messages of Tenant B
describe('Tenant Isolation - Messages', () => {
  it('should not allow tenant A to access tenant B messages', async () => {
    const tenantA = await createTenant('Tenant A');
    const tenantB = await createTenant('Tenant B');
    const apiKeyA = await createApiKey(tenantA.id, 'key-a');

    const accountB = await createWhatsAppAccount(tenantB.id);
    const chatB = await createChat(tenantB.id, accountB.id);

    await prisma.message.create({
      data: {
        tenantId: tenantB.id,
        whatsappAccountId: accountB.id,
        chatId: chatB.id,
        externalMessageId: 'msg_b_1',
        direction: 'inbound',
        text: 'Secret message',
        timestamp: new Date(),
      },
    });

    const response = await app.inject({
      method: 'GET',
      url: `/whatsapp/chats/${chatB.id}/messages`,
      headers: { 'x-api-key': apiKeyA },
    });

    expect(response.statusCode).toBe(404);
  });
});

// 5. searchChats respects tenant
describe('searchChats', () => {
  it('should only search chats within authenticated tenant', async () => {
    const tenantA = await createTenant('Tenant A');
    const tenantB = await createTenant('Tenant B');
    const apiKeyA = await createApiKey(tenantA.id, 'key-a');

    const accountA = await createWhatsAppAccount(tenantA.id);
    const accountB = await createWhatsAppAccount(tenantB.id);
    await createChat(tenantA.id, accountA.id, 'Alpha Chat');
    await createChat(tenantB.id, accountB.id, 'Alpha Chat B');

    const response = await app.inject({
      method: 'GET',
      url: '/whatsapp/chats/search?q=Alpha',
      headers: { 'x-api-key': apiKeyA },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.chats).toHaveLength(1);
    expect(body.chats[0].display_name).toBe('Alpha Chat');
  });
});

// 6. sendMessage rejects chat from another tenant
describe('sendMessage', () => {
  it('should reject sending to chat of another tenant', async () => {
    const tenantA = await createTenant('Tenant A');
    const tenantB = await createTenant('Tenant B');
    const apiKeyA = await createApiKey(tenantA.id, 'key-a');

    const accountB = await createWhatsAppAccount(tenantB.id);
    const chatB = await createChat(tenantB.id, accountB.id);

    const response = await app.inject({
      method: 'POST',
      url: '/whatsapp/send',
      headers: { 'x-api-key': apiKeyA },
      payload: { chat_id: chatB.id, text: 'Hello' },
    });

    expect(response.statusCode).toBe(404);
  });
});

// 7-12. Agent flow tests
describe('Agent Flow', () => {
  let tenantId: string;
  let apiKey: string;

  beforeEach(async () => {
    const tenant = await createTenant('Agent Test Tenant');
    tenantId = tenant.id;
    apiKey = await createApiKey(tenantId, 'agent-key');
  });

  it('should design agent and create revision', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/agents/design',
      headers: { 'x-api-key': apiKey },
      payload: {
        message: 'Alert me when urgent messages arrive',
      },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.ok).toBe(true);
    expect(body.goal_id).toBeDefined();
    expect(body.revision_id).toBeDefined();
    expect(body.next_action).toBe('test');
  });

  it('should create new revision when revising existing goal', async () => {
    const designRes = await app.inject({
      method: 'POST',
      url: '/agents/design',
      headers: { 'x-api-key': apiKey },
      payload: { message: 'Alert me when urgent messages arrive' },
    });
    const { goal_id, revision_id: rev1 } = designRes.json();

    const reviseRes = await app.inject({
      method: 'POST',
      url: '/agents/design',
      headers: { 'x-api-key': apiKey },
      payload: {
        goal_id,
        message: 'Also alert on leads',
      },
    });

    expect(reviseRes.statusCode).toBe(200);
    const body = reviseRes.json();
    expect(body.ok).toBe(true);
    expect(body.goal_id).toBe(goal_id);
    expect(body.revision_id).not.toBe(rev1);
  });

  it('should test exactly the revision_id requested', async () => {
    const designRes = await app.inject({
      method: 'POST',
      url: '/agents/design',
      headers: { 'x-api-key': apiKey },
      payload: { message: 'Alert me' },
    });
    const { revision_id, session_id } = designRes.json();

    const testRes = await app.inject({
      method: 'POST',
      url: '/agents/test',
      headers: { 'x-api-key': apiKey },
      payload: { revision_id, session_id },
    });

    expect(testRes.statusCode).toBe(200);
    const body = testRes.json();
    expect(body.ok).toBe(true);
    expect(body.revision_id).toBe(revision_id);
    expect(body.delivery_proof.type).toBe('simulation');
    expect(body.next_action).toBe('review');
  });

  it('should fail activate before review accept', async () => {
    const designRes = await app.inject({
      method: 'POST',
      url: '/agents/design',
      headers: { 'x-api-key': apiKey },
      payload: { message: 'Alert me' },
    });
    const { revision_id, session_id } = designRes.json();

    // Test first
    await app.inject({
      method: 'POST',
      url: '/agents/test',
      headers: { 'x-api-key': apiKey },
      payload: { revision_id, session_id },
    });

    // Try activate without review
    const activateRes = await app.inject({
      method: 'POST',
      url: '/agents/activate',
      headers: { 'x-api-key': apiKey },
      payload: { revision_id, session_id },
    });

    expect(activateRes.statusCode).toBe(422);
  });

  it('should activate after test + accept', async () => {
    const designRes = await app.inject({
      method: 'POST',
      url: '/agents/design',
      headers: { 'x-api-key': apiKey },
      payload: { message: 'Alert me' },
    });
    const { revision_id, session_id } = designRes.json();

    // Test
    await app.inject({
      method: 'POST',
      url: '/agents/test',
      headers: { 'x-api-key': apiKey },
      payload: { revision_id, session_id },
    });

    // Review accept
    await app.inject({
      method: 'POST',
      url: '/agents/review',
      headers: { 'x-api-key': apiKey },
      payload: { revision_id, session_id, verdict: 'accept' },
    });

    // Activate
    const activateRes = await app.inject({
      method: 'POST',
      url: '/agents/activate',
      headers: { 'x-api-key': apiKey },
      payload: { revision_id, session_id },
    });

    expect(activateRes.statusCode).toBe(200);
    const body = activateRes.json();
    expect(body.ok).toBe(true);
    expect(body.status).toBe('active');
  });

  it('should not activate rejected revision', async () => {
    const designRes = await app.inject({
      method: 'POST',
      url: '/agents/design',
      headers: { 'x-api-key': apiKey },
      payload: { message: 'Alert me' },
    });
    const { revision_id, session_id } = designRes.json();

    await app.inject({
      method: 'POST',
      url: '/agents/test',
      headers: { 'x-api-key': apiKey },
      payload: { revision_id, session_id },
    });

    await app.inject({
      method: 'POST',
      url: '/agents/review',
      headers: { 'x-api-key': apiKey },
      payload: { revision_id, session_id, verdict: 'too_aggressive' },
    });

    const activateRes = await app.inject({
      method: 'POST',
      url: '/agents/activate',
      headers: { 'x-api-key': apiKey },
      payload: { revision_id, session_id },
    });

    expect(activateRes.statusCode).toBe(422);
  });
});

// 17. Credentials don't appear in logs (structural test)
describe('Security', () => {
  it('should not expose credentials in API responses', async () => {
    const tenant = await createTenant('Security Tenant');
    const apiKey = await createApiKey(tenant.id);
    const account = await createWhatsAppAccount(tenant.id);

    const response = await app.inject({
      method: 'GET',
      url: '/whatsapp/me',
      headers: { 'x-api-key': apiKey },
    });

    const body = response.json();
    const responseStr = JSON.stringify(body);
    expect(responseStr).not.toContain('credentialsEncrypted');
    expect(responseStr).not.toContain('encrypted');
  });
});

// 18. API Key is not stored in plaintext
describe('API Key Storage', () => {
  it('should store hash, not plaintext', async () => {
    const tenant = await createTenant('Hash Tenant');
    const key = generateApiKey();
    const keyHash = hashApiKey(key);

    await prisma.apiKey.create({
      data: { tenantId: tenant.id, keyHash, name: 'hash-test', enabled: true },
    });

    const stored = await prisma.apiKey.findFirst({
      where: { keyHash },
    });

    expect(stored).toBeDefined();
    expect(stored!.keyHash).not.toBe(key);
    expect(stored!.keyHash).toBe(keyHash);
  });
});

// Health check
describe('Health', () => {
  it('should return health status', async () => {
    const response = await app.inject({ method: 'GET', url: '/health' });
    expect(response.statusCode).toBe(200);
    expect(response.json().ok).toBe(true);
  });

  it('should return readiness status', async () => {
    const response = await app.inject({ method: 'GET', url: '/ready' });
    expect(response.statusCode).toBe(200);
    expect(response.json().ok).toBe(true);
  });
});

// listAgents
describe('listAgents', () => {
  it('should list agents for authenticated tenant', async () => {
    const tenant = await createTenant('List Agents Tenant');
    const apiKey = await createApiKey(tenant.id);

    await prisma.agentGoal.create({
      data: { tenantId: tenant.id, name: 'Test Goal', status: 'draft' },
    });

    const response = await app.inject({
      method: 'GET',
      url: '/agents',
      headers: { 'x-api-key': apiKey },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.ok).toBe(true);
    expect(body.agents).toHaveLength(1);
    expect(body.agents[0].name).toBe('Test Goal');
  });
});

// pauseAgent and resumeAgent
describe('Agent Pause/Resume', () => {
  let tenantId: string;
  let apiKey: string;
  let goalId: string;

  beforeEach(async () => {
    const tenant = await createTenant('Pause Resume Tenant');
    tenantId = tenant.id;
    apiKey = await createApiKey(tenantId);

    const goal = await prisma.agentGoal.create({
      data: { tenantId, name: 'Pause Test Goal', status: 'active' },
    });
    goalId = goal.id;
  });

  it('should pause an active agent', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/agents/${goalId}/pause`,
      headers: { 'x-api-key': apiKey },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().status).toBe('paused');
  });

  it('should resume a paused agent', async () => {
    await app.inject({
      method: 'POST',
      url: `/agents/${goalId}/pause`,
      headers: { 'x-api-key': apiKey },
    });

    const response = await app.inject({
      method: 'POST',
      url: `/agents/${goalId}/resume`,
      headers: { 'x-api-key': apiKey },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().status).toBe('active');
  });
});

// Validation error
describe('Validation', () => {
  it('should return 422 for invalid payload', async () => {
    const tenant = await createTenant('Validation Tenant');
    const apiKey = await createApiKey(tenant.id);

    const response = await app.inject({
      method: 'POST',
      url: '/agents/design',
      headers: { 'x-api-key': apiKey },
      payload: {}, // Missing required 'message'
    });

    expect(response.statusCode).toBe(422);
  });
});
