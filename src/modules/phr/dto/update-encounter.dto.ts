import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString, IsDateString, MaxLength } from 'class-validator';
import { EncounterStatus, EncounterClass } from '@prisma/client';

export class UpdateEncounterDto {
  @ApiPropertyOptional({
    enum: EncounterStatus,
    example: EncounterStatus.finished,
    description: 'Updated encounter status',
  })
  @IsOptional()
  @IsEnum(EncounterStatus)
  status?: EncounterStatus;

  @ApiPropertyOptional({
    enum: EncounterClass,
    example: EncounterClass.ambulatory,
    description: 'Updated encounter classification',
  })
  @IsOptional()
  @IsEnum(EncounterClass)
  encounterClass?: EncounterClass;

  @ApiPropertyOptional({
    example: 'Follow-up consultation completed with prescription',
    description: 'Updated reason or clinical summary',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;

  @ApiPropertyOptional({
    example: '2026-11-10T09:00:00.000Z',
    description: 'Updated encounter start timestamp (ISO 8601)',
  })
  @IsOptional()
  @IsDateString()
  periodStart?: string;

  @ApiPropertyOptional({
    example: '2026-11-10T10:30:00.000Z',
    description: 'Updated encounter end timestamp (ISO 8601)',
  })
  @IsOptional()
  @IsDateString()
  periodEnd?: string;
}
