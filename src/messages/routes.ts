import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { authMiddleware } from '../auth/middleware.js';
import { sendMessage } from './service.js';

const sendMessageBody = z.object({
  chat_id: z.string().min(1),
  text: z.string().min(1).max(4096),
});

export async function messageRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authMiddleware);

  app.post('/whatsapp/send', async (request, reply) => {
    const tenantId = request.auth!.tenantId;
    const apiKeyId = request.auth!.apiKeyId;
    const body = sendMessageBody.parse(request.body);

    const result = await sendMessage(tenantId, apiKeyId, body.chat_id, body.text);
    return reply.send(result);
  });
}
