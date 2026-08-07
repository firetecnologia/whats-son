import { FastifyInstance, FastifyError } from 'fastify';
import { ZodError } from 'zod';
import { AppError } from './errors.js';

export function registerErrorHandler(app: FastifyInstance): void {
  app.setErrorHandler((error: FastifyError, _request, reply) => {
    const logger = app.log;

    // Zod validation errors
    if (error instanceof ZodError) {
      return reply.code(422).send({
        ok: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Validation failed',
          details: error.errors.map((e) => ({
            path: e.path.join('.'),
            message: e.message,
          })),
        },
      });
    }

    // Application errors
    if ('code' in error && 'statusCode' in error) {
      const appErr = error as AppError;
      return reply.code(appErr.statusCode).send({
        ok: false,
        error: {
          code: appErr.code,
          message: appErr.message,
        },
      });
    }

    // Fastify 404
    if (error.statusCode === 404) {
      return reply.code(404).send({
        ok: false,
        error: {
          code: 'NOT_FOUND',
          message: 'Route not found',
        },
      });
    }

    // Default 500
    logger.error({ err: error }, 'Unhandled error');
    return reply.code(500).send({
      ok: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Internal server error',
      },
    });
  });
}
