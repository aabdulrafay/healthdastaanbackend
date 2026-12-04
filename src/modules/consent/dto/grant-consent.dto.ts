import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsNotEmpty,
  IsUUID,
  IsISO8601,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { ConsentGranteeType, ConsentDataType, ConsentPurpose, ConsentAccessType } from '@prisma/client';

export class GrantConsentDto {
  @ApiProperty({
    enum: ConsentGranteeType,
    description: 'Type of entity receiving consent (organization or individual practitioner)',
    example: ConsentGranteeType.practitioner,
  })
  @IsEnum(ConsentGranteeType, {
    message: 'granteeType must be either "organization" or "practitioner"',
  })
  @IsNotEmpty()
  granteeType: ConsentGranteeType;

  @ApiProperty({
    description: 'UUID of the target organization or practitioner',
    example: 'd3b07384-d113-494b-9c8e-aa8939a06f33',
  })
  @IsUUID('4', { message: 'granteeId must be a valid UUID' })
  @IsNotEmpty()
  granteeId: string;

  @ApiProperty({
    enum: ConsentDataType,
    description: 'Category of clinical data shared (or "all" for full personal health record)',
    example: ConsentDataType.all,
  })
  @IsEnum(ConsentDataType, {
    message: 'dataType must be a valid ConsentDataType value',
  })
  @IsNotEmpty()
  dataType: ConsentDataType;

  @ApiProperty({
    enum: ConsentPurpose,
    description: 'Authorized medical purpose for data access',
    example: ConsentPurpose.treatment,
  })
  @IsEnum(ConsentPurpose, {
    message: 'purpose must be a valid ConsentPurpose value',
  })
  @IsNotEmpty()
  purpose: ConsentPurpose;

  @ApiPropertyOptional({
    enum: ConsentAccessType,
    description: 'Access permission type: read (default) or write (submit records to PHR)',
    default: ConsentAccessType.read,
    example: ConsentAccessType.read,
  })
  @IsOptional()
  @IsEnum(ConsentAccessType, {
    message: 'accessType must be either "read" or "write"',
  })
  accessType?: ConsentAccessType;

  @ApiPropertyOptional({
    description: 'ISO-8601 start timestamp for consent validity. Defaults to current timestamp.',
    example: '2026-03-15T00:00:00.000Z',
  })
  @IsOptional()
  @IsISO8601({ strict: false }, { message: 'periodStart must be a valid ISO 8601 date string' })
  periodStart?: string;

  @ApiProperty({
    description: 'ISO-8601 expiration timestamp for consent validity. Must be in the future.',
    example: '2027-03-15T00:00:00.000Z',
  })
  @IsNotEmpty()
  @IsISO8601({ strict: false }, { message: 'periodEnd must be a valid ISO 8601 date string' })
  periodEnd: string;

  @ApiPropertyOptional({
    description: 'Optional clinical or administrative notes regarding this consent grant',
    maxLength: 500,
    example: 'Consent granted for ongoing cardiology consultation and treatment.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}
