import { getEnv } from '../config/env.js';
import { WhatsAppProvider } from './provider.js';
import { MetaWhatsAppCloudProvider } from './meta-provider.js';
import { MockWhatsAppProvider } from './mock-provider.js';

let _provider: WhatsAppProvider | null = null;

export function getWhatsAppProvider(): WhatsAppProvider {
  if (_provider) return _provider;

  const env = getEnv();

  if (env.WHATSAPP_PROVIDER === 'mock') {
    _provider = new MockWhatsAppProvider();
  } else {
    _provider = new MetaWhatsAppCloudProvider();
  }

  return _provider;
}

export function resetWhatsAppProvider(): void {
  _provider = null;
}

export function getMockProvider(): MockWhatsAppProvider {
  const provider = getWhatsAppProvider();
  if (!(provider instanceof MockWhatsAppProvider)) {
    throw new Error('Mock provider not available in this mode');
  }
  return provider;
}
