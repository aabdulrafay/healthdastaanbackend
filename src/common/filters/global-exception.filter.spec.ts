import { GlobalExceptionFilter } from './global-exception.filter';
import { ArgumentsHost, HttpStatus, NotFoundException, BadRequestException, ForbiddenException, InternalServerErrorException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

describe('GlobalExceptionFilter', () => {
  let filter: GlobalExceptionFilter;
  let mockJson: jest.Mock;
  let mockStatus: jest.Mock;
  let mockResponse: any;
  let mockRequest: any;
  let mockArgumentsHost: ArgumentsHost;

  beforeEach(() => {
    filter = new GlobalExceptionFilter();
    mockJson = jest.fn();
    mockStatus = jest.fn().mockImplementation(() => ({ json: mockJson }));
    mockResponse = {
      status: mockStatus,
      json: mockJson,
    };
    mockRequest = {
      url: '/v1/test',
      method: 'GET',
      headers: {
        'x-request-id': 'test-request-id-123',
      },
      requestId: 'test-request-id-123',
    };
    mockArgumentsHost = {
      switchToHttp: jest.fn().mockReturnValue({
        getResponse: () => mockResponse,
        getRequest: () => mockRequest,
      }),
    } as unknown as ArgumentsHost;
  });

  it('should be defined', () => {
    expect(filter).toBeDefined();
  });

  it.each([
    ['/v1/auth/login', 'FORBIDDEN', 'mobile'],
    ['/v1/auth/login', 'WRONG_PORTAL', 'https://example.test'],
    ['/v1/auth/logout', 'WRONG_PORTAL', 'admin'],
  ])('omits the destination for %s with %s and %s', (path, errorCode, destination) => {
    mockRequest.path = path;
    mockRequest.method = 'POST';
    filter.catch(new ForbiddenException({ errorCode, destination, message: 'Denied' }), mockArgumentsHost);
    expect(mockJson).toHaveBeenCalledWith({
      statusCode: 403,
      errorCode,
      message: 'Denied',
      requestId: 'test-request-id-123',
    });
  });

  it('should catch HttpException and return standard error format', () => {
    const exception = new NotFoundException('Resource was not found');

    filter.catch(exception, mockArgumentsHost);

    expect(mockStatus).toHaveBeenCalledWith(HttpStatus.NOT_FOUND);
    expect(mockJson).toHaveBeenCalledWith({
      statusCode: 404,
      errorCode: 'NOT_FOUND',
      message: 'Resource was not found',
      requestId: 'test-request-id-123',
    });
  });

  it('should format ValidationPipe array messages into a single message string', () => {
    const exception = new BadRequestException([
      'name should not be empty',
      'email must be an email',
    ]);

    filter.catch(exception, mockArgumentsHost);

    expect(mockStatus).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
    expect(mockJson).toHaveBeenCalledWith({
      statusCode: 400,
      errorCode: 'BAD_REQUEST',
      message: 'name should not be empty; email must be an email',
      requestId: 'test-request-id-123',
    });
  });

  it('should handle unhandled standard Error with 500 status', () => {
    const exception = new Error('Database connection failed');

    filter.catch(exception, mockArgumentsHost);

    expect(mockStatus).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(mockJson).toHaveBeenCalledWith({
      statusCode: 500,
      errorCode: 'INTERNAL_SERVER_ERROR',
      message: 'Something went wrong. Try again in a moment.',
      requestId: 'test-request-id-123',
    });
  });

  it('should discard all fields from an explicit HTTP 500 and generate a request ID when missing', () => {
    delete mockRequest.requestId;
    filter.catch(new InternalServerErrorException({
      message: 'SQL error for private account',
      field: 'internal field',
      applicationToken: 'private token',
      stack: 'private stack',
    }), mockArgumentsHost);
    expect(mockJson).toHaveBeenCalledWith({
      statusCode: 500,
      errorCode: 'INTERNAL_SERVER_ERROR',
      message: 'Something went wrong. Try again in a moment.',
      requestId: expect.stringMatching(/^[a-f0-9-]{36}$/),
    });
  });

  it('should map Prisma P2002 unique constraint error to 409 CONFLICT', () => {
    const prismaError = new Prisma.PrismaClientKnownRequestError(
      'Unique constraint failed on the fields: (`email`)',
      { code: 'P2002', clientVersion: '6.3.0' },
    );

    filter.catch(prismaError, mockArgumentsHost);

    expect(mockStatus).toHaveBeenCalledWith(HttpStatus.CONFLICT);
    expect(mockJson).toHaveBeenCalledWith({
      statusCode: 409,
      errorCode: 'CONFLICT',
      message: 'A record with this identifier already exists',
      requestId: 'test-request-id-123',
    });
  });

  it('should map Prisma P2025 record not found error to 404 NOT_FOUND', () => {
    const prismaError = new Prisma.PrismaClientKnownRequestError(
      'An operation failed because it depends on one or more records that were required but not found.',
      { code: 'P2025', clientVersion: '6.3.0' },
    );

    filter.catch(prismaError, mockArgumentsHost);

    expect(mockStatus).toHaveBeenCalledWith(HttpStatus.NOT_FOUND);
    expect(mockJson).toHaveBeenCalledWith({
      statusCode: 404,
      errorCode: 'NOT_FOUND',
      message: 'Record not found',
      requestId: 'test-request-id-123',
    });
  });

  it('should map Prisma P2003 foreign key violation to 400 BAD_REQUEST', () => {
    const prismaError = new Prisma.PrismaClientKnownRequestError(
      'Foreign key constraint failed on the field: `organizationId`',
      { code: 'P2003', clientVersion: '6.3.0' },
    );

    filter.catch(prismaError, mockArgumentsHost);

    expect(mockStatus).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
    expect(mockJson).toHaveBeenCalledWith({
      statusCode: 400,
      errorCode: 'BAD_REQUEST',
      message: 'Invalid reference or foreign key relationship',
      requestId: 'test-request-id-123',
    });
  });

  it('should mask generic Error message in production environment', () => {
    const originalEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const exception = new Error('Sensitive SQL table column internal leakage');

      filter.catch(exception, mockArgumentsHost);

      expect(mockStatus).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
      expect(mockJson).toHaveBeenCalledWith({
        statusCode: 500,
        errorCode: 'INTERNAL_SERVER_ERROR',
        message: 'Something went wrong. Try again in a moment.',
        requestId: 'test-request-id-123',
      });
    } finally {
      process.env.NODE_ENV = originalEnv;
    }
  });

  it('should sanitize non-Error unknown throws without leaking details', () => {
    filter.catch({ secret: 'db-password' }, mockArgumentsHost);

    expect(mockStatus).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(mockJson).toHaveBeenCalledWith({
      statusCode: 500,
      errorCode: 'INTERNAL_SERVER_ERROR',
      message: 'Something went wrong. Try again in a moment.',
      requestId: 'test-request-id-123',
    });
  });

  it('should reject uncatalogued custom errorCode strings and fall back to status mapping', () => {
    const { HttpException } = require('@nestjs/common');
    const exception = new HttpException(
      { errorCode: 'NOT_IN_CATALOGUE_CODE', message: 'Invalid' },
      HttpStatus.BAD_REQUEST,
    );

    filter.catch(exception, mockArgumentsHost);

    expect(mockStatus).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
    expect(mockJson).toHaveBeenCalledWith({
      statusCode: 400,
      errorCode: 'BAD_REQUEST',
      message: 'Invalid',
      requestId: 'test-request-id-123',
    });
  });

  it('should map 429 on /v1/auth paths to RATE_LIMITED and set Retry-After header when present', () => {
    const { HttpException } = require('@nestjs/common');
    mockRequest.url = '/v1/auth/login';
    mockResponse.setHeader = jest.fn();

    const exception = new HttpException(
      { message: 'Too many attempts', retryAfterSeconds: 60 },
      HttpStatus.TOO_MANY_REQUESTS,
    );

    filter.catch(exception, mockArgumentsHost);

    expect(mockResponse.setHeader).toHaveBeenCalledWith('Retry-After', '60');
    expect(mockStatus).toHaveBeenCalledWith(HttpStatus.TOO_MANY_REQUESTS);
    expect(mockJson).toHaveBeenCalledWith({
      statusCode: 429,
      errorCode: 'RATE_LIMITED',
      message: 'Too many attempts',
      requestId: 'test-request-id-123',
      retryAfterSeconds: 60,
    });
  });

  it('should preserve rls, db, hapi, and status on 503 /v1/health/ready responses', () => {
    const { ServiceUnavailableException } = require('@nestjs/common');
    mockRequest.path = '/v1/health/ready';
    mockRequest.url = '/v1/health/ready';

    const rls = { enforced: true, role: 'healthdastaan_app', isSuperuser: false, bypassRls: false };
    const exception = new ServiceUnavailableException({
      status: 'not_ready',
      db: 'ok',
      hapi: 'down',
      rls,
    });

    filter.catch(exception, mockArgumentsHost);

    expect(mockStatus).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
    expect(mockJson).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 503,
        errorCode: 'SERVICE_UNAVAILABLE',
        status: 'not_ready',
        db: 'ok',
        hapi: 'down',
        rls,
      }),
    );
  });
});
