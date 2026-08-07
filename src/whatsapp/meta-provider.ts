import crypto from 'crypto';
import { getEnv } from '../config/env.js';
import { getLogger } from '../config/logger.js';
import {
  WhatsAppProvider,
  WhatsAppConnectionStatus,
  SendMessageResult,
  WebhookMessage,
} from './provider.js';
import { timingSafeEqual } from '../common/crypto.js';

const META_API_VERSION = 'v19.0';
const META_API_BASE = `https://graph.facebook.com/${META_API_VERSION}`;

export class MetaWhatsAppCloudProvider implements WhatsAppProvider {
  private logger = getLogger();

  async getConnectionStatus(): Promise<WhatsAppConnectionStatus> {
    const env = getEnv();
    if (!env.META_ACCESS_TOKEN || !env.META_PHONE_NUMBER_ID) {
      return { status: 'disconnected', setupUrl: 'https://developers.facebook.com' };
    }

    try {
      const response = await fetch(
        `${META_API_BASE}/${env.META_PHONE_NUMBER_ID}?fields=verified_name,display_phone_number`,
        {
          headers: {
            Authorization: `Bearer ${env.META_ACCESS_TOKEN}`,
          },
        }
      );

      if (!response.ok) {
        this.logger.warn({ status: response.status }, 'Meta API check failed');
        return { status: 'disconnected', setupUrl: 'https://developers.facebook.com' };
      }

      const data = await response.json() as Record<string, unknown>;
      return {
        status: 'connected',
        displayName: data.verified_name as string,
        phoneNumber: data.display_phone_number as string,
      };
    } catch (err) {
      this.logger.error({ err }, 'Failed to check Meta connection status');
      return { status: 'disconnected', setupUrl: 'https://developers.facebook.com' };
    }
  }

  async sendText(phoneNumberId: string, to: string, text: string): Promise<SendMessageResult> {
    const env = getEnv();
    if (!env.META_ACCESS_TOKEN) {
      return { success: false, error: 'META_ACCESS_TOKEN not configured' };
    }

    try {
      const response = await fetch(
        `${META_API_BASE}/${phoneNumberId}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${env.META_ACCESS_TOKEN}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to,
            type: 'text',
            text: { body: text },
          }),
        }
      );

      const data = await response.json() as Record<string, unknown>;

      if (!response.ok) {
        this.logger.error({ status: response.status, data }, 'Meta send failed');
        return { success: false, error: (data as any)?.error?.message || 'Send failed' };
      }

      const messages = data.messages as Array<{ id: string }>;
      const messageId = messages?.[0]?.id;

      return { success: true, messageId };
    } catch (err) {
      this.logger.error({ err }, 'Meta sendText error');
      return { success: false, error: 'Network error' };
    }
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

  verifySignature(body: string, signature: string | undefined): boolean {
    if (!signature) return false;
    const env = getEnv();
    if (!env.META_APP_SECRET) return false;

    const expectedSignature = crypto
      .createHmac('sha256', env.META_APP_SECRET)
      .update(body)
      .digest('hex');

    return timingSafeEqual(signature, `sha256=${expectedSignature}`);
  }
}
