import { nanoid } from 'nanoid';
import {
  WhatsAppProvider,
  WhatsAppConnectionStatus,
  SendMessageResult,
  WebhookMessage,
} from './provider.js';

export class MockWhatsAppProvider implements WhatsAppProvider {
  private connected = true;
  private messages: WebhookMessage[] = [];

  async getConnectionStatus(): Promise<WhatsAppConnectionStatus> {
    if (!this.connected) {
      return { status: 'disconnected', setupUrl: 'http://localhost:3000/setup' };
    }
    return {
      status: 'connected',
      displayName: 'Mock Business',
      phoneNumber: '+5511999999999',
    };
  }

  async sendText(_phoneNumberId: string, _to: string, _text: string): Promise<SendMessageResult> {
    const messageId = `mock_msg_${nanoid()}`;
    return { success: true, messageId };
  }

  processWebhook(body: Record<string, unknown>): WebhookMessage[] {
    const messages: WebhookMessage[] = [];

    const entries = body.entry as Array<Record<string, unknown>> | undefined;
    if (!entries) return messages;

    for (const entry of entries) {
      const changes = entry.changes as Array<Record<string, unknown>> | undefined;
      if (!changes) continue;

      for (const change of changes) {
        if (change.field !== 'messages') continue;
        const value = change.value as Record<string, unknown>;
        const inboundMessages = value.messages as Array<Record<string, unknown>> | undefined;
        if (inboundMessages) {
          for (const msg of inboundMessages) {
            const normalized = this.normalizeInboundMessage(msg);
            if (normalized) messages.push(normalized);
          }
        }
      }
    }

    return messages;
  }

  normalizeInboundMessage(data: Record<string, unknown>): WebhookMessage | null {
    if (!data.id || !data.from || !data.timestamp) return null;
    const textContent = data.text as Record<string, unknown> | undefined;
    const text = textContent?.body as string | undefined;
    if (!text) return null;

    const timestampMs = Number(data.timestamp) * 1000;
    return {
      externalMessageId: data.id as string,
      externalChatId: data.from as string,
      senderName: undefined,
      text,
      timestamp: new Date(timestampMs),
      rawPayload: data,
    };
  }

  injectMessage(message: WebhookMessage): void {
    this.messages.push(message);
  }

  setConnected(connected: boolean): void {
    this.connected = connected;
  }
}
