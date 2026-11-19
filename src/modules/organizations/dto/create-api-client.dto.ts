import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayNotEmpty,
  IsArray,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateApiClientDto {
  @ApiProperty({
    example: 'Main EHR System Connector',
    description: 'Human-readable name or label for the API client integration',
  })
  @IsNotEmpty({ message: 'API client name is required' })
  @IsString({ message: 'API client name must be a string' })
  @MinLength(2, { message: 'API client name must be at least 2 characters' })
  @MaxLength(100, { message: 'API client name must not exceed 100 characters' })
  name: string;

  @ApiProperty({
    example: ['fhir:read', 'fhir:write', 'appointments:read'],
    description: 'OAuth2 scopes granted to this API client',
    type: [String],
  })
  @IsArray({ message: 'Scopes must be an array of strings' })
  @ArrayNotEmpty({ message: 'At least one scope must be provided' })
  @IsString({ each: true, message: 'Each scope must be a string' })
  scopes: string[];

  @ApiPropertyOptional({
    example: '11111111-2222-3333-4444-555555555555',
    description: 'Organization UUID (optional if user belongs to single organization)',
  })
  @IsOptional()
  @IsUUID('4', { message: 'organizationId must be a valid UUIDv4' })
  organizationId?: string;
}
