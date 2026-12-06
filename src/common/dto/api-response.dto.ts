import { ApiProperty } from '@nestjs/swagger';

export const WRONG_PORTAL_DESTINATIONS = ['mobile', 'admin'] as const;

export class ErrorResponseDto {
  @ApiProperty({ example: 400, description: 'HTTP status code' })
  statusCode: number;

  @ApiProperty({ example: 'BAD_REQUEST', description: 'Machine-readable error identifier' })
  errorCode: string;

  @ApiProperty({ example: 'Validation failed', description: 'Human-readable error description' })
  message: string;

  @ApiProperty({
    example: '8f2c3d52-6c19-4b68-8097-3532cf2b6389',
    description: 'Unique request tracing UUID',
  })
  requestId: string;
}
