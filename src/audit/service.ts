import { getPrisma } from '../config/database.js';
import { toJson } from '../common/json.js';
import { nanoid } from 'nanoid';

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
        id: nanoid(),
        tenantId: entry.tenantId,
        apiKeyId: entry.apiKeyId,
        action: entry.action,
        resourceType: entry.resourceType,
        resourceId: entry.resourceId,
        metadata: toJson(entry.metadata),
      },
    });
  } catch {
    // Audit logging should never break the main flow
  }
}
