import { PrismaClient } from '@prisma/client';
import crypto from 'crypto';
import { nanoid } from 'nanoid';

function encryptCredential(plaintext: string): string {
  const key = Buffer.from(process.env.CREDENTIALS_ENCRYPTION_KEY || '', 'hex');
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  let encrypted = cipher.update(plaintext, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted}`;
}

async function main() {
  const tenantId = process.argv.find((arg) => arg.startsWith('--tenant-id='))?.split('=')[1]
    || process.argv[process.argv.indexOf('--tenant-id') + 1];
  const phoneNumberId = process.argv.find((arg) => arg.startsWith('--phone-number-id='))?.split('=')[1]
    || process.argv[process.argv.indexOf('--phone-number-id') + 1];
  const displayName = process.argv.find((arg) => arg.startsWith('--display-name='))?.split('=')[1]
    || process.argv[process.argv.indexOf('--display-name') + 1];
  const phoneNumber = process.argv.find((arg) => arg.startsWith('--phone-number='))?.split('=')[1]
    || process.argv[process.argv.indexOf('--phone-number') + 1];
  const accessToken = process.argv.find((arg) => arg.startsWith('--access-token='))?.split('=')[1]
    || process.argv[process.argv.indexOf('--access-token') + 1];

  if (!tenantId || !phoneNumberId || !displayName || !phoneNumber || !accessToken) {
    console.error(
      'Usage: npm run whatsapp:add-account -- --tenant-id=<id> --phone-number-id=<id> --display-name=<name> --phone-number=<number> --access-token=<token>'
    );
    process.exit(1);
  }

  const prisma = new PrismaClient();
  try {
    const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant) {
      console.error('Tenant not found');
      process.exit(1);
    }

    const credentialsEncrypted = encryptCredential(JSON.stringify({
      access_token: accessToken,
      phone_number_id: phoneNumberId,
    }));

    const account = await prisma.whatsappAccount.create({
      data: {
        id: nanoid(),
        tenantId,
        provider: 'meta',
        externalAccountId: phoneNumberId,
        displayName,
        phoneNumber,
        status: 'connected',
        credentialsEncrypted,
      },
    });

    console.log(`\nConta WhatsApp criada com sucesso!`);
    console.log(`  Tenant: ${tenant.name}`);
    console.log(`  ID:     ${account.id}`);
    console.log(`  Nome:   ${displayName}`);
    console.log(`  Phone:  ${phoneNumber}`);
  } catch (err) {
    console.error('Erro ao criar conta WhatsApp:', err);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

main();
