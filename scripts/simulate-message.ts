import { PrismaClient } from '@prisma/client';
import crypto from 'crypto';
import { nanoid } from 'nanoid';

async function main() {
  const tenantId = process.argv.find((arg) => arg.startsWith('--tenant-id='))?.split('=')[1]
    || process.argv[process.argv.indexOf('--tenant-id') + 1];
  const chatId = process.argv.find((arg) => arg.startsWith('--chat-id='))?.split('=')[1]
    || process.argv[process.argv.indexOf('--chat-id') + 1];
  const text = process.argv.find((arg) => arg.startsWith('--text='))?.split('=')[1]
    || process.argv[process.argv.indexOf('--text') + 1];
  const sender = process.argv.find((arg) => arg.startsWith('--sender='))?.split('=')[1]
    || process.argv[process.argv.indexOf('--sender') + 1] || 'Simulated User';

  if (!tenantId || !chatId || !text) {
    console.error(
      'Usage: npm run dev:simulate-message -- --tenant-id=<id> --chat-id=<id> --text="Hello" [--sender="Name"]'
    );
    process.exit(1);
  }

  const prisma = new PrismaClient();
  try {
    const chat = await prisma.chat.findFirst({
      where: { id: chatId, tenantId },
    });
    if (!chat) {
      console.error('Chat not found for this tenant');
      process.exit(1);
    }

    const externalMessageId = `sim_${crypto.randomBytes(8).toString('hex')}`;

    const message = await prisma.message.create({
      data: {
        id: nanoid(),
        tenantId,
        whatsappAccountId: chat.whatsappAccountId,
        chatId: chat.id,
        externalMessageId,
        senderName: sender,
        direction: 'inbound',
        text,
        timestamp: new Date(),
        rawPayload: JSON.stringify({ simulated: true }),
      },
    });

    await prisma.chat.update({
      where: { id: chat.id },
      data: {
        lastMessageAt: new Date(),
        unreadCount: { increment: 1 },
      },
    });

    console.log(`\nMensagem simulada criada!`);
    console.log(`  ID: ${message.id}`);
    console.log(`  External ID: ${externalMessageId}`);
    console.log(`  Chat: ${chat.displayName}`);
    console.log(`  Text: ${text}`);
  } catch (err) {
    console.error('Erro ao simular mensagem:', err);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

main();
