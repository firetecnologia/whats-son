import { getPrisma } from '../config/database.js';
import { Errors } from '../common/errors.js';

export async function listChats(tenantId: string, limit = 50) {
  const prisma = getPrisma();
  const safeLimit = Math.min(Math.max(1, limit), 50);

  const chats = await prisma.chat.findMany({
    where: { tenantId },
    orderBy: { lastMessageAt: 'desc' },
    take: safeLimit,
    select: {
      id: true,
      displayName: true,
      type: true,
      unreadCount: true,
      lastMessageAt: true,
      externalChatId: true,
    },
  });

  return {
    ok: true,
    chats: chats.map((c) => ({
      id: c.id,
      external_chat_id: c.externalChatId,
      display_name: c.displayName,
      type: c.type,
      unread_count: c.unreadCount,
      last_message_at: c.lastMessageAt?.toISOString() || null,
    })),
  };
}

export async function searchChats(tenantId: string, query: string, limit = 20) {
  const prisma = getPrisma();
  const safeLimit = Math.min(Math.max(1, limit), 50);

  const chats = await prisma.chat.findMany({
    where: {
      tenantId,
      displayName: { contains: query, mode: 'insensitive' },
    },
    orderBy: { lastMessageAt: 'desc' },
    take: safeLimit,
    select: {
      id: true,
      displayName: true,
      type: true,
      unreadCount: true,
      lastMessageAt: true,
      externalChatId: true,
    },
  });

  return {
    ok: true,
    chats: chats.map((c) => ({
      id: c.id,
      external_chat_id: c.externalChatId,
      display_name: c.displayName,
      type: c.type,
      unread_count: c.unreadCount,
      last_message_at: c.lastMessageAt?.toISOString() || null,
    })),
  };
}

export async function listChatMessages(tenantId: string, chatId: string, limit = 50) {
  const prisma = getPrisma();
  const safeLimit = Math.min(Math.max(1, limit), 50);

  // Validate chat belongs to tenant
  const chat = await prisma.chat.findFirst({
    where: { id: chatId, tenantId },
  });

  if (!chat) throw Errors.CHAT_NOT_FOUND();

  const messages = await prisma.message.findMany({
    where: { chatId, tenantId },
    orderBy: { timestamp: 'desc' },
    take: safeLimit,
    select: {
      id: true,
      externalMessageId: true,
      senderName: true,
      direction: true,
      text: true,
      timestamp: true,
    },
  });

  return {
    ok: true,
    messages: messages.map((m) => ({
      id: m.id,
      external_message_id: m.externalMessageId,
      sender_name: m.senderName,
      direction: m.direction,
      text: m.text,
      timestamp: m.timestamp.toISOString(),
    })),
  };
}
