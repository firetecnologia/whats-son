import { getPrisma } from '../config/database.js';
import { getWhatsAppProvider } from '../whatsapp/factory.js';
import { auditLog } from '../audit/service.js';
import { Errors } from '../common/errors.js';
import { toJson } from '../common/json.js';
import { WebhookMessage } from '../whatsapp/provider.js';
import { nanoid } from 'nanoid';

export async function sendMessage(
  tenantId: string,
  apiKeyId: string,
  chatId: string,
  text: string
) {
  const prisma = getPrisma();

  if (text.length > 4096) {
    throw Errors.VALIDATION('Message text must be 4096 characters or fewer');
  }

  // Validate chat belongs to tenant
  const chat = await prisma.chat.findFirst({
    where: { id: chatId, tenantId },
    include: { tenant: true },
  });

  if (!chat) throw Errors.CHAT_NOT_FOUND();

  // Validate WhatsApp account is connected
  const account = await prisma.whatsappAccount.findFirst({
    where: { id: chat.whatsappAccountId, tenantId },
  });

  if (!account || account.status !== 'connected') {
    throw Errors.WHATSAPP_DISCONNECTED();
  }

  const provider = getWhatsAppProvider();
  const result = await provider.sendText(account.externalAccountId, chat.externalChatId, text);

  if (!result.success) {
    throw Errors.INTERNAL(result.error || 'Failed to send message');
  }

  // Persist outbound message
  const message = await prisma.message.create({
    data: {
      id: nanoid(),
      tenantId,
      whatsappAccountId: chat.whatsappAccountId,
      chatId: chat.id,
      externalMessageId: result.messageId!,
      senderName: 'AgentBridge',
      direction: 'outbound',
      text,
      timestamp: new Date(),
    },
  });

  // Update chat lastMessageAt
  await prisma.chat.update({
    where: { id: chat.id },
    data: { lastMessageAt: new Date() },
  });

  await auditLog({
    tenantId,
    apiKeyId,
    action: 'sendMessage',
    resourceType: 'message',
    resourceId: message.id,
    metadata: { chatId: chat.externalChatId, messageId: result.messageId },
  });

  return {
    ok: true,
    message_id: result.messageId,
    status: 'sent',
  };
}

export async function ingestWebhookMessage(tenantId: string, whatsappAccountId: string, msg: WebhookMessage) {
  const prisma = getPrisma();

  // Deduplication
  const existing = await prisma.message.findUnique({
    where: { externalMessageId: msg.externalMessageId },
  });
  if (existing) return existing;

  // Find or create chat
  let chat = await prisma.chat.findFirst({
    where: {
      tenantId,
      whatsappAccountId,
      externalChatId: msg.externalChatId,
    },
  });

  if (!chat) {
    chat = await prisma.chat.create({
      data: {
        id: nanoid(),
        tenantId,
        whatsappAccountId,
        externalChatId: msg.externalChatId,
        displayName: msg.externalChatId,
        type: 'individual',
      },
    });
  }

  const message = await prisma.message.create({
    data: {
      id: nanoid(),
      tenantId,
      whatsappAccountId,
      chatId: chat.id,
      externalMessageId: msg.externalMessageId,
      senderName: msg.senderName,
      direction: 'inbound',
      text: msg.text,
      timestamp: msg.timestamp,
      rawPayload: toJson(msg.rawPayload),
    },
  });

  await prisma.chat.update({
    where: { id: chat.id },
    data: {
      lastMessageAt: msg.timestamp,
      unreadCount: { increment: 1 },
    },
  });

  return message;
}
