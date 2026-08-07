import { FastifyInstance } from 'fastify';
import { getPrisma } from '../config/database.js';
import { getWhatsAppProvider } from '../whatsapp/factory.js';
import { authMiddleware } from '../auth/middleware.js';

export async function whatsappRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authMiddleware);

  app.get('/whatsapp/me', async (request, reply) => {
    const tenantId = request.auth!.tenantId;
    const prisma = getPrisma();

    const account = await prisma.whatsappAccount.findFirst({
      where: { tenantId, status: 'connected' },
    });

    if (!account) {
      return reply.send({
        ok: true,
        status: 'disconnected',
        setup_url: 'https://developers.facebook.com',
      });
    }

    const provider = getWhatsAppProvider();
    const status = await provider.getConnectionStatus();

    return reply.send({
      ok: true,
      status: status.status,
      display_name: account.displayName,
      phone: account.phoneNumber,
    });
  });
}
