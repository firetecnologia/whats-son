import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { authMiddleware } from '../auth/middleware.js';
import {
  listAgents,
  designAgent,
  testAgent,
  reviewAgentTest,
  activateAgent,
  pauseAgent,
  resumeAgent,
} from './service.js';

const designAgentBody = z.object({
  goal_id: z.string().optional(),
  session_id: z.string().optional(),
  message: z.string().min(1),
  scope_selection: z
    .object({
      type: z.string(),
      chat_refs: z.array(z.string()),
    })
    .optional(),
});

const testAgentBody = z.object({
  revision_id: z.string().min(1),
  session_id: z.string().min(1),
});

const reviewAgentBody = z.object({
  revision_id: z.string().min(1),
  session_id: z.string().min(1),
  verdict: z.enum(['accept', 'too_aggressive', 'too_quiet', 'wrong_scope', 'revise']),
  notes: z.string().optional(),
});

const activateAgentBody = z.object({
  revision_id: z.string().min(1),
  session_id: z.string().min(1),
});

const goalParams = z.object({
  goal_id: z.string(),
});

export async function agentRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authMiddleware);

  app.get('/agents', async (request, reply) => {
    const tenantId = request.auth!.tenantId;
    const result = await listAgents(tenantId);
    return reply.send(result);
  });

  app.post('/agents/design', async (request, reply) => {
    const tenantId = request.auth!.tenantId;
    const apiKeyId = request.auth!.apiKeyId;
    const body = designAgentBody.parse(request.body);
    const result = await designAgent(tenantId, apiKeyId, body);
    return reply.send(result);
  });

  app.post('/agents/test', async (request, reply) => {
    const tenantId = request.auth!.tenantId;
    const apiKeyId = request.auth!.apiKeyId;
    const body = testAgentBody.parse(request.body);
    const result = await testAgent(tenantId, apiKeyId, body);
    return reply.send(result);
  });

  app.post('/agents/review', async (request, reply) => {
    const tenantId = request.auth!.tenantId;
    const apiKeyId = request.auth!.apiKeyId;
    const body = reviewAgentBody.parse(request.body);
    const result = await reviewAgentTest(tenantId, apiKeyId, body);
    return reply.send(result);
  });

  app.post('/agents/activate', async (request, reply) => {
    const tenantId = request.auth!.tenantId;
    const apiKeyId = request.auth!.apiKeyId;
    const body = activateAgentBody.parse(request.body);
    const result = await activateAgent(tenantId, apiKeyId, body);
    return reply.send(result);
  });

  app.post('/agents/:goal_id/pause', async (request, reply) => {
    const tenantId = request.auth!.tenantId;
    const apiKeyId = request.auth!.apiKeyId;
    const params = goalParams.parse(request.params);
    const result = await pauseAgent(tenantId, apiKeyId, params.goal_id);
    return reply.send(result);
  });

  app.post('/agents/:goal_id/resume', async (request, reply) => {
    const tenantId = request.auth!.tenantId;
    const apiKeyId = request.auth!.apiKeyId;
    const params = goalParams.parse(request.params);
    const result = await resumeAgent(tenantId, apiKeyId, params.goal_id);
    return reply.send(result);
  });
}
