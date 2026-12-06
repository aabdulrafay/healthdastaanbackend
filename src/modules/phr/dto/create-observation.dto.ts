import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsString,
  IsOptional,
  IsEnum,
  IsIn,
  IsUUID,
  IsNumber,
  IsDateString,
  MaxLength,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { ObservationStatus } from '@prisma/client';

export const ALLOWED_OBSERVATION_CODE_SYSTEMS = ['http://loinc.org'] as const;

export const ALLOWED_UCUM_UNIT_CODES = [
  '/min',
  '{beats}/min',
  '{score}',
  '{count}',
  '1',
  '%',
  'mmHg',
  'mm[Hg]',
  'kPa',
  'mg/dL',
  'g/dL',
  'mmol/L',
  'umol/L',
  'ug/dL',
  'ug/L',
  'ng/mL',
  'pg/mL',
  'mEq/L',
  'U/L',
  'IU/L',
  'mIU/L',
  '10*3/uL',
  '10*6/uL',
  '10*9/L',
  '10*12/L',
  'fL',
  'pg',
  'kg',
  'g',
  'mg',
  'ug',
  'cm',
  'm',
  'kg/m2',
  'mL',
  'L',
  'dL',
  'mL/min',
  'mL/min/{1.73_m2}',
  'Cel',
  '[degF]',
  '[pH]',
  '[lb_av]',
  '[in_i]',
  'ms',
  's',
  'min',
  'h',
  'd',
] as const;

export class CreateObservationDto {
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

  @ApiPropertyOptional({
    enum: ALLOWED_OBSERVATION_CODE_SYSTEMS,
    example: 'http://loinc.org',
    description: 'Terminology system URI for the observation code (allowlist: http://loinc.org)',
    default: 'http://loinc.org',
  })
  @IsOptional()
  @IsString()
  @IsIn(ALLOWED_OBSERVATION_CODE_SYSTEMS)
  @MaxLength(128)
  codeSystem?: string;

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
    description: 'Human-readable unit of measure (e.g. mmHg, bpm, mg/dL)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  unit?: string;

  @ApiPropertyOptional({
    enum: ALLOWED_UCUM_UNIT_CODES,
    example: 'mm[Hg]',
    description: 'UCUM standard unit code (e.g. mm[Hg], /min, mg/dL, g/dL, Cel)',
  })
  @IsOptional()
  @IsString()
  @IsIn(ALLOWED_UCUM_UNIT_CODES)
  @MaxLength(64)
  unitCode?: string;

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
