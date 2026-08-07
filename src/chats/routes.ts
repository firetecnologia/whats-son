import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { authMiddleware } from '../auth/middleware.js';
import { listChats, searchChats, listChatMessages } from './service.js';

const listChatsQuery = z.object({
  limit: z.coerce.number().min(1).max(50).default(50),
});

const searchChatsQuery = z.object({
  q: z.string().min(1),
  limit: z.coerce.number().min(1).max(50).default(20),
});

const listMessagesParams = z.object({
  chat_id: z.string(),
});

const listMessagesQuery = z.object({
  limit: z.coerce.number().min(1).max(50).default(50),
});

export async function chatRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authMiddleware);

  app.get('/whatsapp/chats', async (request, reply) => {
    const tenantId = request.auth!.tenantId;
    const query = listChatsQuery.parse(request.query);
    const result = await listChats(tenantId, query.limit);
    return reply.send(result);
  });

  app.get('/whatsapp/chats/search', async (request, reply) => {
    const tenantId = request.auth!.tenantId;
    const query = searchChatsQuery.parse(request.query);
    const result = await searchChats(tenantId, query.q, query.limit);
    return reply.send(result);
  });

  app.get('/whatsapp/chats/:chat_id/messages', async (request, reply) => {
    const tenantId = request.auth!.tenantId;
    const params = listMessagesParams.parse(request.params);
    const query = listMessagesQuery.parse(request.query);
    const result = await listChatMessages(tenantId, params.chat_id, query.limit);
    return reply.send(result);
  });
}
