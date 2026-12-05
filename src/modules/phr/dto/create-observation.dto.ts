import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsString,
  IsOptional,
  IsEnum,
  IsUUID,
  IsNumber,
  IsDateString,
  MaxLength,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { ObservationStatus } from '@prisma/client';

export class CreateObservationDto {
  @ApiPropertyOptional({
    example: '00000000-0000-4000-8000-000000000001',
    description: 'Healthcare organization or clinic UUID',
  })
  @IsOptional()
  @IsUUID('4')
  organizationId?: string;

  @ApiPropertyOptional({
    example: 'a0000000-0000-4000-8000-000000000001',
    description: 'Encounter UUID during which this observation was recorded',
  })
  @IsOptional()
  @IsUUID('4')
  encounterId?: string;

  @ApiProperty({
    example: 'vital-signs',
    description: 'Observation classification (e.g. vital-signs, laboratory, social-history)',
  })
  @IsNotEmpty()
  @IsString()
  @MaxLength(100)
  category: string;

  @ApiProperty({
    example: '85354-9',
    description:
      'Standard clinical LOINC code (e.g. 85354-9 for Blood Pressure, 8867-4 for Heart Rate)',
  })
  @IsNotEmpty()
  @IsString()
  @MaxLength(100)
  code: string;

  @ApiPropertyOptional({
    example: 'Blood Pressure Panel',
    description: 'Human-readable clinical code display',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  codeDisplay?: string;

  @ApiPropertyOptional({
    enum: ObservationStatus,
    example: ObservationStatus.final,
    description: 'Clinical status of the observation',
  })
  @IsOptional()
  @IsEnum(ObservationStatus)
  status?: ObservationStatus;

  @ApiPropertyOptional({ example: 120, description: 'Quantitative measurement value' })
  @IsOptional()
  @IsNumber()
  @Transform(({ value }) => (value !== undefined && value !== null ? Number(value) : value))
  valueNumeric?: number;

  @ApiPropertyOptional({
    example: 'Normal Sinus Rhythm',
    description: 'Qualitative or textual observation finding',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  valueString?: string;

  @ApiPropertyOptional({
    example: 'mmHg',
    description: 'UCUM standard unit of measure (e.g. mmHg, bpm, mg/dL)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  unit?: string;

  @ApiPropertyOptional({
    example: { systolic: { value: 120, unit: 'mmHg' }, diastolic: { value: 80, unit: 'mmHg' } },
    description:
      'JSON object for compound or multi-component observations (e.g. blood pressure pairs)',
  })
  @IsOptional()
  components?: any;

  @ApiPropertyOptional({ example: 90, description: 'Lower normal reference limit' })
  @IsOptional()
  @IsNumber()
  @Transform(({ value }) => (value !== undefined && value !== null ? Number(value) : value))
  referenceLow?: number;

  @ApiPropertyOptional({ example: 140, description: 'Upper normal reference limit' })
  @IsOptional()
  @IsNumber()
  @Transform(({ value }) => (value !== undefined && value !== null ? Number(value) : value))
  referenceHigh?: number;

  @ApiPropertyOptional({
    example: '2026-11-10T09:15:00.000Z',
    description: 'Clinically relevant effective date/time (ISO 8601)',
  })
  @IsOptional()
  @IsDateString()
  effectiveTime?: string;
}
