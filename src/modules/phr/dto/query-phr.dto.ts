import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsOptional,
  IsInt,
  Min,
  Max,
  IsEnum,
  IsString,
  IsDateString,
  IsUUID,
} from 'class-validator';
import { Type } from 'class-transformer';
import {
  EncounterStatus,
  ConditionClinicalStatus,
  MedicationRequestStatus,
  MedicationStatementStatus,
  AllergyClinicalStatus,
  DocumentType,
  DocumentStatus,
} from '@prisma/client';

export class BasePaginationQueryDto {
  @ApiPropertyOptional({ example: 1, default: 1, description: 'Page number' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ example: 20, default: 20, description: 'Items per page (max 100)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  @ApiPropertyOptional({
    example: '550e8400-e29b-41d4-a716-446655440000',
    description:
      'Target patient UUID (required when practitioners/organizations access patient records)',
  })
  @IsOptional()
  @IsUUID()
  patientId?: string;
}

export class QueryEncountersDto extends BasePaginationQueryDto {
  @ApiPropertyOptional({ enum: EncounterStatus, description: 'Filter by encounter status' })
  @IsOptional()
  @IsEnum(EncounterStatus)
  status?: EncounterStatus;

  @ApiPropertyOptional({
    example: '2026-01-01T00:00:00.000Z',
    description: 'Period start floor (ISO 8601)',
  })
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional({
    example: '2026-12-31T23:59:59.000Z',
    description: 'Period start ceiling (ISO 8601)',
  })
  @IsOptional()
  @IsDateString()
  to?: string;
}

export class QueryObservationsDto extends BasePaginationQueryDto {
  @ApiPropertyOptional({ example: 'vital-signs', description: 'Filter by observation category' })
  @IsOptional()
  @IsString()
  category?: string;

  @ApiPropertyOptional({ example: '85354-9', description: 'Filter by LOINC observation code' })
  @IsOptional()
  @IsString()
  code?: string;

  @ApiPropertyOptional({
    example: '2026-01-01T00:00:00.000Z',
    description: 'Effective time floor (ISO 8601)',
  })
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional({
    example: '2026-12-31T23:59:59.000Z',
    description: 'Effective time ceiling (ISO 8601)',
  })
  @IsOptional()
  @IsDateString()
  to?: string;
}

export class QueryConditionsDto extends BasePaginationQueryDto {
  @ApiPropertyOptional({ enum: ConditionClinicalStatus, description: 'Filter by clinical status' })
  @IsOptional()
  @IsEnum(ConditionClinicalStatus)
  clinicalStatus?: ConditionClinicalStatus;
}

export class QueryMedicationRequestsDto extends BasePaginationQueryDto {
  @ApiPropertyOptional({
    enum: MedicationRequestStatus,
    description: 'Filter by prescription status',
  })
  @IsOptional()
  @IsEnum(MedicationRequestStatus)
  status?: MedicationRequestStatus;
}

export class QueryMedicationStatementsDto extends BasePaginationQueryDto {
  @ApiPropertyOptional({
    enum: MedicationStatementStatus,
    description: 'Filter by adherence status',
  })
  @IsOptional()
  @IsEnum(MedicationStatementStatus)
  status?: MedicationStatementStatus;
}

export class QueryAllergiesDto extends BasePaginationQueryDto {
  @ApiPropertyOptional({
    enum: AllergyClinicalStatus,
    description: 'Filter by allergy clinical status',
  })
  @IsOptional()
  @IsEnum(AllergyClinicalStatus)
  clinicalStatus?: AllergyClinicalStatus;
}

export class QueryDocumentsDto extends BasePaginationQueryDto {
  @ApiPropertyOptional({ enum: DocumentType, description: 'Filter by document type' })
  @IsOptional()
  @IsEnum(DocumentType)
  docType?: DocumentType;

  @ApiPropertyOptional({ enum: DocumentStatus, description: 'Filter by document lifecycle status' })
  @IsOptional()
  @IsEnum(DocumentStatus)
  status?: DocumentStatus;
}
