import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsString,
  IsOptional,
  IsEnum,
  IsUUID,
  IsDateString,
  MaxLength,
} from 'class-validator';
import { ConditionClinicalStatus, ConditionVerificationStatus } from '@prisma/client';

export class CreateConditionDto {
  @ApiPropertyOptional({
    example: '00000000-0000-4000-8000-000000000001',
    description: 'Healthcare organization UUID',
  })
  @IsOptional()
  @IsUUID('4')
  organizationId?: string;

  @ApiPropertyOptional({
    example: 'a0000000-0000-4000-8000-000000000001',
    description: 'Encounter UUID during which the condition was diagnosed',
  })
  @IsOptional()
  @IsUUID('4')
  encounterId?: string;

  @ApiProperty({
    example: 'I10',
    description: 'Standard ICD-10 or SNOMED-CT clinical condition code',
  })
  @IsNotEmpty()
  @IsString()
  @MaxLength(100)
  code: string;

  @ApiPropertyOptional({
    example: 'Essential (primary) hypertension',
    description: 'Human-readable diagnosis name',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  codeDisplay?: string;

  @ApiProperty({
    enum: ConditionClinicalStatus,
    example: ConditionClinicalStatus.active,
    description: 'Clinical status of the condition',
  })
  @IsNotEmpty()
  @IsEnum(ConditionClinicalStatus)
  clinicalStatus: ConditionClinicalStatus;

  @ApiPropertyOptional({
    enum: ConditionVerificationStatus,
    example: ConditionVerificationStatus.confirmed,
    description: 'Verification certainty of diagnosis',
  })
  @IsOptional()
  @IsEnum(ConditionVerificationStatus)
  verificationStatus?: ConditionVerificationStatus;

  @ApiPropertyOptional({
    example: '2024-01-15',
    description: 'Estimated or actual date of condition onset (YYYY-MM-DD)',
  })
  @IsOptional()
  @IsDateString()
  onsetDate?: string;

  @ApiPropertyOptional({
    example: '2025-06-01',
    description: 'Date of remission or resolution (YYYY-MM-DD)',
  })
  @IsOptional()
  @IsDateString()
  abatementDate?: string;
}
