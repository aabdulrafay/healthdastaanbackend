import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsNotEmpty, IsEnum, IsOptional, IsUUID, MaxLength } from 'class-validator';
import { Transform } from 'class-transformer';
import { IdentifierType } from '@prisma/client';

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
      'Identifier value or credential (Pakistani CNIC will be AES-256-GCM encrypted and indexed with HMAC-SHA256)',
  })
  @IsNotEmpty()
  @IsString()
  @MaxLength(255)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  value: string;

  @ApiPropertyOptional({
    example: '00000000-0000-4000-8000-000000000001',
    description: 'Issuing organization UUID if hospital-scoped',
  })
  @IsOptional()
  @IsUUID('4')
  organizationId?: string;
}
