import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { ErrorResponseDto } from '../dto/api-response.dto';

const STATUS_CODE_TO_ERROR_CODE: Record<number, string> = {
  [HttpStatus.BAD_REQUEST]: 'BAD_REQUEST',
  [HttpStatus.UNAUTHORIZED]: 'UNAUTHORIZED',
  [HttpStatus.FORBIDDEN]: 'FORBIDDEN',
  [HttpStatus.NOT_FOUND]: 'NOT_FOUND',
  [HttpStatus.METHOD_NOT_ALLOWED]: 'METHOD_NOT_ALLOWED',
  [HttpStatus.CONFLICT]: 'CONFLICT',
  [HttpStatus.UNPROCESSABLE_ENTITY]: 'UNPROCESSABLE_ENTITY',
  [HttpStatus.TOO_MANY_REQUESTS]: 'TOO_MANY_REQUESTS',
  [HttpStatus.INTERNAL_SERVER_ERROR]: 'INTERNAL_SERVER_ERROR',
  [HttpStatus.NOT_IMPLEMENTED]: 'NOT_IMPLEMENTED',
  [HttpStatus.BAD_GATEWAY]: 'BAD_GATEWAY',
  [HttpStatus.SERVICE_UNAVAILABLE]: 'SERVICE_UNAVAILABLE',
};

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const requestId =
      (request as any)?.requestId ||
      (request as any)?.id ||
      (request?.headers?.['x-request-id'] as string) ||
      'unknown';

    let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    let errorCode = 'INTERNAL_SERVER_ERROR';
    let message = 'An unexpected internal error occurred';

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      const exceptionResponse = exception.getResponse();

      errorCode = STATUS_CODE_TO_ERROR_CODE[statusCode] || `HTTP_${statusCode}`;

      if (typeof exceptionResponse === 'string') {
        message = exceptionResponse;
      } else if (typeof exceptionResponse === 'object' && exceptionResponse !== null) {
        const resp = exceptionResponse as Record<string, any>;
        if (resp.errorCode && typeof resp.errorCode === 'string') {
          errorCode = resp.errorCode;
        } else if (resp.error && typeof resp.error === 'string') {
          errorCode = resp.error.toUpperCase().replace(/\s+/g, '_');
        }

        if (Array.isArray(resp.message)) {
          message = resp.message.join('; ');
        } else if (typeof resp.message === 'string') {
          message = resp.message;
        }
      }
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      // ADR-BE-004: Anti-Enumeration & database error mapping
      switch (exception.code) {
        case 'P2002':
          statusCode = HttpStatus.CONFLICT;
          errorCode = 'CONFLICT';
          message = 'A record with this identifier already exists';
          break;
        case 'P2025':
          statusCode = HttpStatus.NOT_FOUND;
          errorCode = 'NOT_FOUND';
          message = 'Record not found';
          break;
        case 'P2003':
          statusCode = HttpStatus.BAD_REQUEST;
          errorCode = 'BAD_REQUEST';
          message = 'Invalid reference or foreign key relationship';
          break;
        default:
          statusCode = HttpStatus.BAD_REQUEST;
          errorCode = 'DATABASE_ERROR';
          message =
            process.env.NODE_ENV === 'production'
              ? 'A database error occurred'
              : exception.message || 'A database error occurred';
          break;
      }
    } else if (exception instanceof Error) {
      // In production, mask generic errors to prevent information disclosure
      if (process.env.NODE_ENV === 'production') {
        message = 'An unexpected internal error occurred';
      } else {
        message = exception.message || message;
      }
    }

    // Structured logging: log error details with requestId, NO secrets or bodies logged
    this.logger.error({
      requestId,
      statusCode,
      errorCode,
      message,
      path: request?.url,
      method: request?.method,
      stack: exception instanceof Error ? exception.stack : undefined,
    });

    const errorPayload: ErrorResponseDto = {
      statusCode,
      errorCode,
      message,
      requestId,
    };

    response.status(statusCode).json(errorPayload);
  }
}
