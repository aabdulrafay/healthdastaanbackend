import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsNotEmpty, IsEnum, IsOptional, IsUUID, MaxLength } from 'class-validator';
import { Transform } from 'class-transformer';
import { IdentifierType } from '@prisma/client';
import {
  IsCnicForIdentifierType,
  IsIssuingCountryForIdentifier,
  IsPassportForIdentifierType,
  normalizeCountryCode,
  normalizeIdentifierValue,
} from 'src/common/validators';

export class CreateIdentifierDto {
  @ApiProperty({
    enum: IdentifierType,
    example: IdentifierType.passport,
    description: 'Type of patient identity credential',
  })
  @IsNotEmpty()
  @IsEnum(IdentifierType)
  idType: IdentifierType;

  @ApiProperty({
    example: 'https://healthdastaan.com/identifiers/passport',
    description: 'URI namespace or naming authority of the identifier system',
  })
  @IsNotEmpty()
  @IsString()
  @MaxLength(255)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  system: string;

  @ApiProperty({
    example: 'AB1234567',
    description:
      'Identifier value (CNIC and passport values are encrypted at rest)',
  })
  @IsNotEmpty()
  @IsString()
  @MaxLength(255)
  @Transform(({ value, obj }) => normalizeIdentifierValue(value, obj))
  @IsCnicForIdentifierType()
  @IsPassportForIdentifierType()
  value: string;

  @ApiPropertyOptional({ example: 'PK', description: 'ISO 3166 alpha-2 issuing country for passport identifiers' })
  @Transform(({ value }) => normalizeCountryCode(value))
  @IsIssuingCountryForIdentifier()
  issuingCountry?: string;

  @ApiPropertyOptional({
    example: '00000000-0000-4000-8000-000000000001',
    description: 'Issuing organization UUID if hospital-scoped',
  })
  @IsOptional()
  @IsUUID('4')
  organizationId?: string;
}
