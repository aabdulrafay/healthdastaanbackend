import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsOptional,
  IsString,
  IsNumber,
  IsEnum,
  IsDateString,
  IsObject,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { ConditionClinicalStatus, ObservationStatus } from '@prisma/client';

export class SharedCreateObservationDto {
  @ApiProperty({ example: 'laboratory', description: 'Category (e.g. vital-signs, laboratory)' })
  @IsString()
  @MaxLength(64)
  category: string;

  @ApiProperty({ example: '718-7', description: 'LOINC/SNOMED observation code' })
  @IsString()
  @MaxLength(64)
  code: string;

  @ApiPropertyOptional({ example: 'http://loinc.org' })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  codeSystem?: string;

  @ApiPropertyOptional({ example: 'Hemoglobin [Mass/volume] in Blood' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  codeDisplay?: string;

  @ApiPropertyOptional({ example: 14.2 })
  @IsOptional()
  @IsNumber()
  valueNumeric?: number;

  @ApiPropertyOptional({ example: 'Positive' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  valueString?: string;

  @ApiPropertyOptional({ example: 'g/dL' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  unit?: string;

  @ApiPropertyOptional({ example: 'g/dL' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  unitCode?: string;

  @ApiPropertyOptional({ enum: ObservationStatus, default: ObservationStatus.final })
  @IsOptional()
  @IsEnum(ObservationStatus)
  status?: ObservationStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  components?: Record<string, any>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  referenceLow?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  referenceHigh?: number;

  @ApiPropertyOptional({ example: '2026-12-04T10:00:00Z' })
  @IsOptional()
  @IsDateString()
  effectiveTime?: string;

  @ApiPropertyOptional({ description: 'Ignored: source organization always comes from token' })
  @IsOptional()
  @IsUUID()
  organizationId?: string;
}

export class SharedCreateConditionDto {
  @ApiProperty({ example: 'E11.9', description: 'ICD-10 or SNOMED condition code' })
  @IsString()
  @MaxLength(64)
  code: string;

  @ApiPropertyOptional({ example: 'http://hl7.org/fhir/sid/icd-10' })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  codeSystem?: string;

  @ApiPropertyOptional({ example: 'Type 2 diabetes mellitus without complications' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  codeDisplay?: string;

  @ApiPropertyOptional({ enum: ConditionClinicalStatus, default: ConditionClinicalStatus.active })
  @IsOptional()
  @IsEnum(ConditionClinicalStatus)
  clinicalStatus?: ConditionClinicalStatus;

  @ApiPropertyOptional({ example: '2026-12-01' })
  @IsOptional()
  @IsDateString()
  onsetDate?: string;

  @ApiPropertyOptional({ description: 'Ignored: source organization always comes from token' })
  @IsOptional()
  @IsUUID()
  organizationId?: string;
}
