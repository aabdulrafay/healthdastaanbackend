import { GlobalExceptionFilter } from './global-exception.filter';
import {
  ArgumentsHost,
  HttpException,
  HttpStatus,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';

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
      message: 'Database connection failed',
      requestId: 'test-request-id-123',
    });
  });
});
