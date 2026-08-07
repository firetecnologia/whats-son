import { PrismaClient } from '@prisma/client';
import { nanoid } from 'nanoid';

async function main() {
  const name = process.argv.find((arg) => arg.startsWith('--name='))?.split('=')[1]
    || process.argv[process.argv.indexOf('--name') + 1];

  if (!name) {
    console.error('Usage: npm run tenant:create -- --name "Empresa A"');
    process.exit(1);
  }

  const prisma = new PrismaClient();
  try {
    const tenant = await prisma.tenant.create({
      data: { id: nanoid(), name, status: 'active' },
    });

    console.log(`\nTenant criado com sucesso!`);
    console.log(`  ID:   ${tenant.id}`);
    console.log(`  Nome: ${tenant.name}`);
    console.log(`  Status: ${tenant.status}`);
  } catch (err) {
    console.error('Erro ao criar tenant:', err);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

main();
