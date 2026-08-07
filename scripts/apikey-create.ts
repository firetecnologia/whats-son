import { PrismaClient } from '@prisma/client';
import crypto from 'crypto';
import { nanoid } from 'nanoid';

function hashApiKey(key: string): string {
  return crypto.createHash('sha256').update(key).digest('hex');
}

function generateApiKey(): string {
  const bytes = crypto.randomBytes(32);
  return `ab_live_${bytes.toString('base64url')}`;
}

async function main() {
  const tenantId = process.argv.find((arg) => arg.startsWith('--tenant-id='))?.split('=')[1]
    || process.argv[process.argv.indexOf('--tenant-id') + 1];

  const name = process.argv.find((arg) => arg.startsWith('--name='))?.split('=')[1]
    || process.argv[process.argv.indexOf('--name') + 1] || 'default';

  if (!tenantId) {
    console.error('Usage: npm run apikey:create -- --tenant-id=<id> [--name="key name"]');
    process.exit(1);
  }

  const prisma = new PrismaClient();
  try {
    const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant) {
      console.error('Tenant not found');
      process.exit(1);
    }

    const apiKey = generateApiKey();
    const keyHash = hashApiKey(apiKey);

    await prisma.apiKey.create({
      data: {
        id: nanoid(),
        tenantId,
        keyHash,
        name,
        enabled: true,
      },
    });

    console.log(`\nAPI Key criada com sucesso!`);
    console.log(`  Tenant: ${tenant.name}`);
    console.log(`  Nome:   ${name}`);
    console.log(`\n  API Key: ${apiKey}`);
    console.log(`\n  ⚠️  Guarde esta chave. Ela não será exibida novamente.`);
  } catch (err) {
    console.error('Erro ao criar API Key:', err);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

main();
