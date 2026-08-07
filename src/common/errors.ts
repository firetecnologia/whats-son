export interface AppError extends Error {
  code: string;
  statusCode: number;
  details?: Record<string, unknown>;
}

export function createAppError(
  code: string,
  message: string,
  statusCode: number,
  details?: Record<string, unknown>
): AppError {
  const error = new Error(message) as AppError;
  error.code = code;
  error.statusCode = statusCode;
  error.details = details;
  return error;
}

export const Errors = {
  UNAUTHORIZED: () => createAppError('UNAUTHORIZED', 'API Key missing or invalid', 401),
  FORBIDDEN: (msg = 'Access denied') => createAppError('FORBIDDEN', msg, 403),
  NOT_FOUND: (resource: string) => createAppError('NOT_FOUND', `${resource} not found`, 404),
  CONFLICT: (msg: string) => createAppError('CONFLICT', msg, 409),
  VALIDATION: (msg: string, details?: Record<string, unknown>) =>
    createAppError('VALIDATION_ERROR', msg, 422, details),
  RATE_LIMITED: () => createAppError('RATE_LIMITED', 'Too many requests', 429),
  INTERNAL: (msg = 'Internal server error') => createAppError('INTERNAL_ERROR', msg, 500),
  CHAT_NOT_FOUND: () => createAppError('CHAT_NOT_FOUND', 'Chat not found', 404),
  AGENT_NOT_FOUND: () => createAppError('AGENT_NOT_FOUND', 'Agent not found', 404),
  REVISION_NOT_FOUND: () => createAppError('REVISION_NOT_FOUND', 'Revision not found', 404),
  INVALID_REVISION_STATE: (msg: string) => createAppError('INVALID_REVISION_STATE', msg, 422),
  WHATSAPP_DISCONNECTED: () =>
    createAppError('WHATSAPP_DISCONNECTED', 'WhatsApp account is disconnected', 422),
  TENANT_SUSPENDED: () => createAppError('TENANT_SUSPENDED', 'Tenant account is suspended', 403),
} as const;
