import { TEST_DATABASE_URL } from './test-database.js';

// Set test environment
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.CREDENTIALS_ENCRYPTION_KEY = '0'.repeat(64);
process.env.META_VERIFY_TOKEN = 'test-verify-token';
process.env.META_APP_SECRET = 'test-app-secret';
process.env.WHATSAPP_PROVIDER = 'mock';
process.env.LOG_LEVEL = 'warn';
process.env.RATE_LIMIT_MAX = '1000';
process.env.RATE_LIMIT_WINDOW_MS = '60000';
process.env.SEND_MESSAGE_RATE_LIMIT_MAX = '100';
process.env.SEND_MESSAGE_RATE_LIMIT_WINDOW_MS = '60000';
