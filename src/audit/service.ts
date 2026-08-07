import { getPrisma } from '../config/database.js';

interface AuditEntry {
  tenantId: string;
  apiKeyId?: string;
  action: string;
  resourceType: string;
  resourceId?: string;
  metadata?: Record<string, unknown>;
}

export async function auditLog(entry: AuditEntry): Promise<void> {
  try {
    const prisma = getPrisma();
    await prisma.auditLog.create({
      data: {
        tenantId: entry.tenantId,
        apiKeyId: entry.apiKeyId,
        action: entry.action,
        resourceType: entry.resourceType,
        resourceId: entry.resourceId,
        metadata: entry.metadata as any,
      },
    });
  } catch {
    // Audit logging should never break the main flow
  }
}
