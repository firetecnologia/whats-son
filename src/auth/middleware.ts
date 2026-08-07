import { FastifyRequest, FastifyReply } from 'fastify';
import { getPrisma } from '../config/database.js';
import { hashApiKey, timingSafeEqual } from '../common/crypto.js';
import { Errors } from '../common/errors.js';

export interface AuthContext {
  tenantId: string;
  apiKeyId: string;
}

declare module 'fastify' {
  interface FastifyRequest {
    auth?: AuthContext;
  }
}

export async function authMiddleware(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const apiKey = request.headers['x-api-key'] as string | undefined;

  if (!apiKey) {
    throw Errors.UNAUTHORIZED();
  }

  const prisma = getPrisma();
  const keyHash = hashApiKey(apiKey);

  const record = await prisma.apiKey.findUnique({
    where: { keyHash },
    select: {
      id: true,
      tenantId: true,
      enabled: true,
      tenant: { select: { status: true } },
    },
  });

  if (!record || !record.enabled) {
    throw Errors.UNAUTHORIZED();
  }

  if (record.tenant.status === 'suspended') {
    throw Errors.TENANT_SUSPENDED();
  }

  // Update lastUsedAt asynchronously
  prisma.apiKey.update({
    where: { id: record.id },
    data: { lastUsedAt: new Date() },
  }).catch(() => {});

  request.auth = {
    tenantId: record.tenantId,
    apiKeyId: record.id,
  };
}
