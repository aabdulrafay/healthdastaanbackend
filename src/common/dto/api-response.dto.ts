import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export const WRONG_PORTAL_DESTINATIONS = ['mobile', 'admin'] as const;

export class FieldValidationErrorDto {
  @ApiProperty({ example: 'phone' })
  field: string;

  @ApiProperty({ example: 'PHONE_NUMBER_INVALID' })
  errorCode: string;

  @ApiProperty({ example: 'Use a Pakistani mobile number in an accepted format.' })
  message: string;
}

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

  @ApiPropertyOptional({ type: [FieldValidationErrorDto] })
  errors?: FieldValidationErrorDto[];
}

export class RateLimitedResponseDto extends ErrorResponseDto {
  @ApiProperty({ enum: [429], example: 429 })
  declare statusCode: number;

  @ApiProperty({ enum: ['RATE_LIMITED'], example: 'RATE_LIMITED' })
  declare errorCode: string;

  @ApiProperty({ example: 'Too many failed MFA attempts. Please wait and try again.' })
  declare message: string;

  @ApiPropertyOptional({
    type: 'integer',
    minimum: 1,
    example: 300,
    description: 'Seconds to wait when the MFA attempt limit supplies a retry delay',
  })
  retryAfterSeconds?: number;
}

export class FeatureUnavailableResponseDto extends ErrorResponseDto {
  @ApiProperty({ enum: [503] })
  declare statusCode: number;

  @ApiProperty({ enum: ['FEATURE_DISABLED', 'SERVICE_TEMPORARILY_DISABLED'] })
  declare errorCode: string;

  @ApiProperty({ example: 'appointments' })
  feature: string;
}
