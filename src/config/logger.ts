import pino from 'pino';
import { getEnv } from './env.js';

let _logger: pino.Logger | null = null;

export function getLogger(): pino.Logger {
  if (_logger) return _logger;

  const env = getEnv();
  _logger = pino({
    level: env.LOG_LEVEL,
    transport: env.NODE_ENV === 'development'
      ? { target: 'pino-pretty', options: { colorize: true } }
      : undefined,
    serializers: {
      req(request) {
        return {
          method: request.method,
          url: request.url,
          hostname: request.hostname,
          remoteAddress: request.ip,
        };
      },
      err(error) {
        return {
          type: error.constructor?.name,
          message: error.message,
          stack: error.stack,
        };
      },
    },
    redact: {
      paths: [
        'req.headers.x-api-key',
        'apiKey',
        'credentials',
        'credentialsEncrypted',
        'access_token',
        'app_secret',
        'encryption_key',
        '*.password',
        '*.token',
        '*.secret',
      ],
      censor: '[REDACTED]',
    },
  });

  return _logger;
}
