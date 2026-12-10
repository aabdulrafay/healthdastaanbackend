import { IsOptional, IsEnum, IsDateString, IsString, MaxLength } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { ConditionClinicalStatus, ConditionVerificationStatus } from '@prisma/client';

export class UpdateConditionDto {
  @ApiPropertyOptional({ example: 'Corrected following a new assessment' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;

  @ApiPropertyOptional({
    enum: ConditionClinicalStatus,
    example: ConditionClinicalStatus.resolved,
    description: 'Updated clinical status',
  })
  @IsOptional()
  @IsEnum(ConditionClinicalStatus)
  clinicalStatus?: ConditionClinicalStatus;

  @ApiPropertyOptional({
    enum: ConditionVerificationStatus,
    example: ConditionVerificationStatus.confirmed,
    description: 'Updated verification status',
  })
  @IsOptional()
  @IsEnum(ConditionVerificationStatus)
  verificationStatus?: ConditionVerificationStatus;

  @ApiPropertyOptional({
    example: 'Essential hypertension well-managed under medication',
    description: 'Updated clinical description',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  codeDisplay?: string;

  @ApiPropertyOptional({ example: '2024-01-15', description: 'Updated onset date' })
  @IsOptional()
  @IsDateString()
  onsetDate?: string;

  @ApiPropertyOptional({
    example: '2026-11-01',
    description: 'Date condition was resolved or went into remission',
  })
  @IsOptional()
  @IsDateString()
  abatementDate?: string;
}
