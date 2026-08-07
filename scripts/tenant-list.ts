import { PrismaClient } from '@prisma/client';

async function main() {
  const prisma = new PrismaClient();
  try {
    const tenants = await prisma.tenant.findMany({
      include: {
        _count: {
          select: {
            apiKeys: true,
            whatsappAccounts: true,
            chats: true,
            agentGoals: true,
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    if (tenants.length === 0) {
      console.log('\nNenhum tenant encontrado.');
      return;
    }

    console.log('\nTenants:');
    console.log('─'.repeat(80));
    for (const t of tenants) {
      console.log(`  ${t.name} (${t.id})`);
      console.log(`    Status: ${t.status}`);
      console.log(`    API Keys: ${t._count.apiKeys}`);
      console.log(`    WhatsApp Accounts: ${t._count.whatsappAccounts}`);
      console.log(`    Chats: ${t._count.chats}`);
      console.log(`    Agent Goals: ${t._count.agentGoals}`);
      console.log('');
    }
  } catch (err) {
    console.error('Erro ao listar tenants:', err);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

main();
