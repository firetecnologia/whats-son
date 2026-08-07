import { PrismaClient } from '@prisma/client';
import crypto from 'crypto';
import { nanoid } from 'nanoid';

const prisma = new PrismaClient();

function hashApiKey(key: string): string {
  return crypto.createHash('sha256').update(key).digest('hex');
}

function generateApiKey(): string {
  const bytes = crypto.randomBytes(32);
  return `ab_live_${bytes.toString('base64url')}`;
}

async function main() {
  console.log('Seeding database...');

  // Create demo tenant
  const tenant = await prisma.tenant.upsert({
    where: { id: 'demo-tenant' },
    update: {},
    create: {
      id: 'demo-tenant',
      name: 'Demo Company',
      status: 'active',
    },
  });

  console.log(`Tenant: ${tenant.name} (${tenant.id})`);

  // Create API key
  const apiKey = generateApiKey();
  const keyHash = hashApiKey(apiKey);

  await prisma.apiKey.create({
    data: {
      id: nanoid(),
      tenantId: tenant.id,
      keyHash,
      name: 'demo-key',
      enabled: true,
    },
  });

  console.log(`API Key: ${apiKey}`);
  console.log(`⚠️  Save this key - it won't be shown again!`);

  console.log('\nSeed completed!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
