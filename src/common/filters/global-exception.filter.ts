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

const KNOWN_ERROR_CODES = new Set<string>([
  ...Object.values(STATUS_CODE_TO_ERROR_CODE),
  'DATABASE_ERROR',
  'VALIDATION_FAILED',
  'VITAL_VALUE_INVALID',
  'VITAL_VALUE_OUT_OF_RANGE',
  'VITAL_UNIT_INVALID',
  'VITAL_MEASUREMENT_TIME_INVALID',
  'BLOOD_PRESSURE_INVALID',
  'VITAL_CODE_UNSUPPORTED',
  'RECORD_NOT_EDITABLE_BY_PATIENT',
  'RECORD_AMENDMENT_REASON_REQUIRED',
  'RECORD_TYPE_INVALID',
  'FIELD_LOCKED',
  'RECORD_CORRECTION_ACCESS_DENIED',
  'RECORD_CORRECTION_ALREADY_REVIEWED',
  'RECORD_CORRECTION_AUTHOR_UNAVAILABLE',
  'RECORD_CHANGED',
  'PMDC_CHECK_NOT_APPLICABLE',
  'PMDC_CHECK_REQUIRED',
  'PRACTITIONER_QUALIFICATION_MISMATCH',
  'QUALIFICATION_YEAR_INVALID',
  'PROFILE_CHANGE_FIELD_INVALID',
  'PROFILE_CHANGE_VALUE_INVALID',
  'PROFILE_CHANGE_DOCUMENT_INVALID',
  'PROFILE_CHANGE_NOT_CANCELLABLE',
  'PROFILE_CHANGE_ALREADY_REVIEWED',
  'PROFILE_CHANGE_REVIEW_NOTE_REQUIRED',
  'PROFILE_CHANGE_TARGET_INVALID',
  'PRACTITIONER_REFERENCE_UNAVAILABLE',
  'PRACTITIONER_CAPABILITY_REQUIRED',
  'CAPABILITY_CHANGE_REQUIRED',
  'REFERENCE_NOT_FOUND',
  'IDENTITY_RECONFIRMATION_REQUIRED',
  'IDENTITY_NOT_FOUND',
  'IDENTIFIER_ALREADY_REGISTERED',
  'PHONE_NUMBER_INVALID',
  'CONTACT_IDENTIFIER_INVALID',
  'EMAIL_INVALID',
  'NAME_INVALID',
  'DATE_OF_BIRTH_INVALID',
  'PMDC_NUMBER_INVALID',
  'COUNTRY_CODE_INVALID',
  'CNIC_INVALID',
  'PASSPORT_NUMBER_INVALID',
  'FEE_INVALID',
  'FEE_CURRENCY_INVALID',
  'PRACTITIONER_NOT_APPROVED',
  'PRACTITIONER_REJECTED',
  'REJECTION_REASON_REQUIRED',
  'USER_NOT_VERIFIED',
  'DECISION_ALREADY_RECORDED',
  'INVALID_STATUS_TRANSITION',
  'REGISTRATION_CONFLICT',
  'DUPLICATE_REGISTRATION_NUMBER',
  'ACCOUNT_EXISTS',
  'PENDING_VERIFICATION',
  'ORGANIZATION_PENDING',
  'ACCOUNT_SUSPENDED',
  'ACCOUNT_LOCKED',
  'MFA_REQUIRED',
  'MFA_INVALID',
  'INVALID_CREDENTIALS',
  'OTP_INVALID',
  'OTP_EXPIRED',
  'RATE_LIMITED',
  'PHONE_ALREADY_REGISTERED',
  'EMAIL_ALREADY_REGISTERED',
  'NATIONAL_ID_ALREADY_REGISTERED',
  'PROFILE_INCOMPLETE',
  'CONTACT_ALREADY_VERIFIED',
  'WRONG_PORTAL',
  'SLOT_OVERLAP',
  'SLOT_ALREADY_BOOKED',
  'APPOINTMENT_NOT_CANCELLABLE',
  'APPOINTMENT_NOT_COMPLETABLE',
]);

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
    const extraFields: Record<string, any> = {};

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      const exceptionResponse = exception.getResponse();

      errorCode = STATUS_CODE_TO_ERROR_CODE[statusCode] || 'INTERNAL_SERVER_ERROR';

      if (typeof exceptionResponse === 'string') {
        message = exceptionResponse;
      } else if (typeof exceptionResponse === 'object' && exceptionResponse !== null) {
        const resp = exceptionResponse as Record<string, any>;
        if (resp.errorCode && typeof resp.errorCode === 'string') {
          errorCode = KNOWN_ERROR_CODES.has(resp.errorCode)
            ? resp.errorCode
            : STATUS_CODE_TO_ERROR_CODE[statusCode] || 'INTERNAL_SERVER_ERROR';
        } else if (resp.error && typeof resp.error === 'string') {
          const normalized = resp.error.toUpperCase().replace(/\s+/g, '_');
          if (KNOWN_ERROR_CODES.has(normalized)) {
            errorCode = normalized;
          }
        }

        if (Array.isArray(resp.message)) {
          message = resp.message.join('; ');
        } else if (typeof resp.message === 'string') {
          message = resp.message;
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
          extraFields.errors = resp.errors;
        }
        if (Array.isArray(resp.missingFields) && resp.missingFields.every((field) => typeof field === 'string')) {
          extraFields.missingFields = resp.missingFields;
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
