import { PrismaClient } from '@prisma/client';

async function main() {
  const keyId = process.argv.find((arg) => arg.startsWith('--key-id='))?.split('=')[1]
    || process.argv[process.argv.indexOf('--key-id') + 1];

  if (!keyId) {
    console.error('Usage: npm run apikey:revoke -- --key-id=<id>');
    process.exit(1);
  }

  const prisma = new PrismaClient();
  try {
    const key = await prisma.apiKey.findUnique({ where: { id: keyId } });
    if (!key) {
      console.error('API Key not found');
      process.exit(1);
    }

    await prisma.apiKey.update({
      where: { id: keyId },
      data: { enabled: false },
    });

    console.log(`\nAPI Key revogada com sucesso!`);
    console.log(`  ID: ${keyId}`);
    console.log(`  Nome: ${key.name}`);
  } catch (err) {
    console.error('Erro ao revogar API Key:', err);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

main();
