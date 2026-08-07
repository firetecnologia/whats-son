import { PrismaClient } from '@prisma/client';

async function main() {
  const tenantId = process.argv.find((arg) => arg.startsWith('--tenant-id='))?.split('=')[1]
    || process.argv[process.argv.indexOf('--tenant-id') + 1];

  if (!tenantId) {
    console.error('Usage: npm run tenant:status -- --tenant-id=<id>');
    process.exit(1);
  }

  const prisma = new PrismaClient();
  try {
    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
      include: {
        apiKeys: { select: { id: true, name: true, enabled: true, lastUsedAt: true } },
        whatsappAccounts: {
          select: { id: true, displayName: true, phoneNumber: true, status: true, provider: true },
        },
        _count: { select: { chats: true, messages: true, agentGoals: true, auditLogs: true } },
      },
    });

    if (!tenant) {
      console.error('Tenant not found');
      process.exit(1);
    }

    console.log(`\nTenant: ${tenant.name}`);
    console.log(`  ID:     ${tenant.id}`);
    console.log(`  Status: ${tenant.status}`);
    console.log(`  Created: ${tenant.createdAt.toISOString()}`);

    console.log(`\n  API Keys (${tenant.apiKeys.length}):`);
    for (const k of tenant.apiKeys) {
      console.log(`    - ${k.name} (${k.id}) enabled=${k.enabled} lastUsed=${k.lastUsedAt?.toISOString() || 'never'}`);
    }

    console.log(`\n  WhatsApp Accounts (${tenant.whatsappAccounts.length}):`);
    for (const a of tenant.whatsappAccounts) {
      console.log(`    - ${a.displayName} (${a.phoneNumber}) status=${a.status} provider=${a.provider}`);
    }

    console.log(`\n  Stats:`);
    console.log(`    Chats: ${tenant._count.chats}`);
    console.log(`    Messages: ${tenant._count.messages}`);
    console.log(`    Agent Goals: ${tenant._count.agentGoals}`);
    console.log(`    Audit Logs: ${tenant._count.auditLogs}`);
  } catch (err) {
    console.error('Erro ao buscar status:', err);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

main();
