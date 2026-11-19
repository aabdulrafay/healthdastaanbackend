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
import { MedicationStatementStatus, InformationSource } from '@prisma/client';

export class CreateMedicationStatementDto {
  @ApiPropertyOptional({
    example: '00000000-0000-4000-8000-000000000001',
    description: 'Healthcare organization UUID (defaults to system org)',
  })
  @IsOptional()
  @IsUUID('4')
  organizationId?: string;

  @ApiProperty({ example: '197361', description: 'Medication code or identifier' })
  @IsNotEmpty()
  @IsString()
  @MaxLength(100)
  code: string;

  @ApiProperty({
    example: 'Metformin 500mg Oral Tablet',
    description: 'Medication brand and strength description',
  })
  @IsNotEmpty()
  @IsString()
  @MaxLength(255)
  codeDisplay: string;

  @ApiPropertyOptional({
    example: 'Take 1 tablet twice daily with meals',
    description: 'Patient-reported dosage schedule',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  dosageText?: string;

  @ApiProperty({
    enum: MedicationStatementStatus,
    example: MedicationStatementStatus.active,
    description: 'Current adherence status',
  })
  @IsNotEmpty()
  @IsEnum(MedicationStatementStatus)
  status: MedicationStatementStatus;

  @ApiPropertyOptional({
    enum: InformationSource,
    example: InformationSource.patient,
    description: 'Source reporting this medication statement',
  })
  @IsOptional()
  @IsEnum(InformationSource)
  informationSource?: InformationSource;

  @ApiPropertyOptional({
    example: '2025-01-01T00:00:00.000Z',
    description: 'Timestamp when medication regimen began (ISO 8601)',
  })
  @IsOptional()
  @IsDateString()
  effectiveStart?: string;

  @ApiPropertyOptional({
    example: '2026-01-01T00:00:00.000Z',
    description: 'Timestamp when medication regimen ended or will end (ISO 8601)',
  })
  @IsOptional()
  @IsDateString()
  effectiveEnd?: string;
}
