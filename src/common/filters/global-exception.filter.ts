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
import { randomUUID } from 'crypto';
import { errorEntry, isErrorCodeForStatus, safeRequestId } from '../utils/api-error.util';
import { ErrorResponseDto, WRONG_PORTAL_DESTINATIONS } from '../dto/api-response.dto';

const STATUS_CODE_TO_ERROR_CODE: Record<number, string> = {
  [HttpStatus.BAD_REQUEST]: 'BAD_REQUEST',
  [HttpStatus.UNAUTHORIZED]: 'UNAUTHORIZED',
  [HttpStatus.FORBIDDEN]: 'FORBIDDEN',
  [HttpStatus.NOT_FOUND]: 'NOT_FOUND',
  [HttpStatus.METHOD_NOT_ALLOWED]: 'METHOD_NOT_ALLOWED',
  [HttpStatus.CONFLICT]: 'CONFLICT',
  [HttpStatus.PAYLOAD_TOO_LARGE]: 'PAYLOAD_TOO_LARGE',
  [HttpStatus.UNPROCESSABLE_ENTITY]: 'UNPROCESSABLE_ENTITY',
  [HttpStatus.TOO_MANY_REQUESTS]: 'TOO_MANY_REQUESTS',
  [HttpStatus.INTERNAL_SERVER_ERROR]: 'INTERNAL_SERVER_ERROR',
  [HttpStatus.NOT_IMPLEMENTED]: 'NOT_IMPLEMENTED',
  [HttpStatus.BAD_GATEWAY]: 'BAD_GATEWAY',
  [HttpStatus.SERVICE_UNAVAILABLE]: 'SERVICE_UNAVAILABLE',
};

function mappedCode(status: number): string {
  return STATUS_CODE_TO_ERROR_CODE[status] || `HTTP_${status}`;
}

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const requestId =
      safeRequestId((request as Request & { requestId?: string })?.requestId) ?? randomUUID();
    response.setHeader?.('X-Request-Id', requestId);

    let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    let errorCode = 'INTERNAL_SERVER_ERROR';
    let message = errorEntry('INTERNAL_SERVER_ERROR')!.messageEn;
    const extraFields: Record<string, any> = {};

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      const exceptionResponse = exception.getResponse();

      errorCode = mappedCode(statusCode);

      if (typeof exceptionResponse === 'string') {
        message = exceptionResponse;
      } else if (typeof exceptionResponse === 'object' && exceptionResponse !== null) {
        const resp = exceptionResponse as Record<string, any>;
        if (resp.errorCode && typeof resp.errorCode === 'string') {
          if (isErrorCodeForStatus(resp.errorCode, statusCode)) errorCode = resp.errorCode;
        } else if (resp.error && typeof resp.error === 'string') {
          const normalized = resp.error.toUpperCase().replace(/\s+/g, '_');
          if (isErrorCodeForStatus(normalized, statusCode)) {
            errorCode = normalized;
          }
        }

        if (Array.isArray(resp.message)) {
          message = resp.message.join('; ');
          if (
            statusCode === HttpStatus.BAD_REQUEST &&
            !resp.errorCode &&
            resp.message.some(
              (m) =>
                typeof m === 'string' &&
                (m.includes('PAGINATION_LIMIT_EXCEEDED') ||
                  m.includes('limit cannot exceed 100') ||
                  m.includes('limit must not be greater than 100')),
            )
          ) {
            errorCode = 'PAGINATION_LIMIT_EXCEEDED';
          }
        } else if (typeof resp.message === 'string') {
          message = resp.message;
        }

        if (
          statusCode === HttpStatus.SERVICE_UNAVAILABLE &&
          ['FEATURE_DISABLED', 'SERVICE_TEMPORARILY_DISABLED'].includes(errorCode) &&
          typeof resp.feature === 'string'
        ) {
          extraFields.feature = resp.feature;
        }
        if (typeof resp.applicationToken === 'string') {
          extraFields.applicationToken = resp.applicationToken;
        }
        if (typeof resp.practitionerStatus === 'string') {
          extraFields.practitionerStatus = resp.practitionerStatus;
        }
        if (typeof resp.rejectionReason === 'string') {
          extraFields.rejectionReason = resp.rejectionReason;
        }
        if (typeof resp.retryAfterSeconds === 'number') {
          extraFields.retryAfterSeconds = resp.retryAfterSeconds;
        }
        if (typeof resp.field === 'string') {
          extraFields.field = resp.field;
        }
        if (
          Array.isArray(resp.errors) &&
          resp.errors.every(
            (fieldError) =>
              fieldError &&
              typeof fieldError.field === 'string' &&
              typeof fieldError.errorCode === 'string' &&
              typeof fieldError.message === 'string',
          )
        ) {
          extraFields.errors = resp.errors.map(({ field, errorCode, message }) => ({
            field,
            errorCode: isErrorCodeForStatus(errorCode, 400) ? errorCode : 'VALIDATION_FAILED',
            message,
          }));
        }
        if (Array.isArray(resp.missingFields) && resp.missingFields.every((field) => typeof field === 'string')) {
          extraFields.missingFields = resp.missingFields;
        }
        if (resp.resourceType === 'OperationOutcome' && Array.isArray(resp.issue)) {
          extraFields.resourceType = 'OperationOutcome';
          extraFields.issue = resp.issue;
        }
        if (
          statusCode === HttpStatus.FORBIDDEN &&
          errorCode === 'WRONG_PORTAL' &&
          request?.method === 'POST' &&
          request.path === '/v1/auth/login' &&
          WRONG_PORTAL_DESTINATIONS.some((destination) => destination === resp.destination)
        ) {
          extraFields.destination = resp.destination;
        }
        if (
          statusCode === HttpStatus.SERVICE_UNAVAILABLE &&
          request?.path === '/v1/health/ready' &&
          typeof resp.rls === 'object' &&
          resp.rls !== null
        ) {
          if (typeof resp.status === 'string') extraFields.status = resp.status;
          if (typeof resp.db === 'string') extraFields.db = resp.db;
          if (typeof resp.hapi === 'string') extraFields.hapi = resp.hapi;
          extraFields.rls = resp.rls;
        }
      }

      const reqPath = request?.url || '';
      if (
        statusCode === HttpStatus.TOO_MANY_REQUESTS &&
        errorCode === 'TOO_MANY_REQUESTS' &&
        (reqPath.startsWith('/v1/auth') || reqPath.startsWith('/v1/organizations/register'))
      ) {
        errorCode = 'RATE_LIMITED';
      }
    } else if (exception instanceof Error && 'type' in exception &&
      (exception.type === 'entity.too.large' || exception.type === 'parameters.too.many')) {
      statusCode = HttpStatus.PAYLOAD_TOO_LARGE;
      errorCode = 'PAYLOAD_TOO_LARGE';
      message = errorEntry(errorCode)!.messageEn;
    } else if (exception instanceof Error && 'type' in exception && exception.type === 'entity.parse.failed') {
      statusCode = HttpStatus.BAD_REQUEST;
      errorCode = 'BAD_REQUEST';
      message = errorEntry(errorCode)!.messageEn;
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
          message = errorEntry('DATABASE_ERROR')!.messageEn;
          break;
      }
    }

    if (statusCode === HttpStatus.INTERNAL_SERVER_ERROR) {
      // Diagnostic exceptions can contain SQL, personal data or credentials.
      this.logger.error({ requestId, statusCode, errorCode: 'INTERNAL_SERVER_ERROR', method: request?.method });
      response.status(statusCode).json({
        statusCode,
        errorCode: 'INTERNAL_SERVER_ERROR',
        message: errorEntry('INTERNAL_SERVER_ERROR')!.messageEn,
        requestId,
      });
      return;
    }

    if (
      typeof extraFields.retryAfterSeconds === 'number' &&
      typeof (response as any)?.setHeader === 'function'
    ) {
      response.setHeader('Retry-After', String(extraFields.retryAfterSeconds));
    }

    const errorPayload: ErrorResponseDto & Record<string, any> = {
      statusCode,
      errorCode,
      message,
      requestId,
      ...extraFields,
    };

    response.status(statusCode).json(errorPayload);
  }
}
