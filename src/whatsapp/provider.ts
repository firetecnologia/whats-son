export interface WhatsAppConnectionStatus {
  status: 'connected' | 'disconnected' | 'pending';
  displayName?: string;
  phoneNumber?: string;
  setupUrl?: string;
}

export interface SendMessageResult {
  success: boolean;
  messageId?: string;
  error?: string;
}

export interface WebhookMessage {
  externalMessageId: string;
  externalChatId: string;
  senderName?: string;
  text: string;
  timestamp: Date;
  rawPayload: Record<string, unknown>;
}

export interface WhatsAppProvider {
  getConnectionStatus(): Promise<WhatsAppConnectionStatus>;
  sendText(phoneNumberId: string, to: string, text: string): Promise<SendMessageResult>;
  processWebhook(body: Record<string, unknown>): WebhookMessage[];
  normalizeInboundMessage(data: Record<string, unknown>): WebhookMessage | null;
  verifySignature?(body: string, signature: string | undefined): boolean;
}
