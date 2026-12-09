import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsOptional,
  IsEnum,
  IsIn,
  IsNumber,
  IsString,
  IsBoolean,
  IsDateString,
  MaxLength,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { ObservationStatus } from '@prisma/client';
import { ALLOWED_UCUM_UNIT_CODES } from './create-observation.dto';

export class UpdateObservationDto {
  @ApiPropertyOptional({
    enum: ObservationStatus,
    example: ObservationStatus.amended,
    description: 'Updated observation status',
  })
  @IsOptional()
  @IsEnum(ObservationStatus)
  status?: ObservationStatus;

  @ApiPropertyOptional({ example: 125, description: 'Updated numerical observation value' })
  @IsOptional()
  @IsNumber()
  @Transform(({ value }) => (value !== undefined && value !== null ? Number(value) : value))
  valueNumeric?: number;

  @ApiPropertyOptional({ example: 'Borderline elevated', description: 'Updated textual finding' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  valueString?: string;

  @ApiPropertyOptional({ example: 'mmHg', description: 'Updated unit of measure' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  unit?: string;

  @ApiPropertyOptional({
    enum: ALLOWED_UCUM_UNIT_CODES,
    example: 'mm[Hg]',
    description: 'Updated UCUM standard unit code',
  })
  @IsOptional()
  @IsString()
  @IsIn(ALLOWED_UCUM_UNIT_CODES)
  @MaxLength(64)
  unitCode?: string;

  @ApiPropertyOptional({ description: 'Updated multi-component JSON object' })
  @IsOptional()
  components?: any;

  @ApiPropertyOptional({ example: 90, description: 'Updated lower normal reference limit' })
  @IsOptional()
  @IsNumber()
  @Transform(({ value }) => (value !== undefined && value !== null ? Number(value) : value))
  referenceLow?: number;

  @ApiPropertyOptional({ example: 130, description: 'Updated upper normal reference limit' })
  @IsOptional()
  @IsNumber()
  @Transform(({ value }) => (value !== undefined && value !== null ? Number(value) : value))
  referenceHigh?: number;

  @ApiPropertyOptional({
    example: true,
    description: 'Active state of observation (set false for soft delete)',
  })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ example: 'Corrected after reviewing the home monitor reading' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;

  @ApiPropertyOptional({
    example: '2026-11-10T09:15:00.000Z',
    description: 'Updated effective date/time',
  })
  @IsOptional()
  @IsDateString()
  effectiveTime?: string;
}
