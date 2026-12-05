import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsEnum,
  IsOptional,
  IsUUID,
  IsString,
  IsDateString,
  MaxLength,
} from 'class-validator';
import { EncounterStatus, EncounterClass } from '@prisma/client';

export class CreateEncounterDto {
  @ApiPropertyOptional({
    example: '00000000-0000-4000-8000-000000000001',
    description: 'Healthcare organization hosting the encounter',
  })
  @IsOptional()
  @IsUUID('4')
  organizationId?: string;

  @ApiProperty({
    enum: EncounterStatus,
    example: EncounterStatus.in_progress,
    description: 'Current encounter status',
  })
  @IsNotEmpty()
  @IsEnum(EncounterStatus)
  status: EncounterStatus;

  @ApiPropertyOptional({
    enum: EncounterClass,
    example: EncounterClass.ambulatory,
    description: 'Clinical encounter classification',
  })
  @IsOptional()
  @IsEnum(EncounterClass)
  encounterClass?: EncounterClass;

  @ApiPropertyOptional({
    example: 'Routine cardiovascular checkup and ECG consultation',
    description: 'Reason for visit or clinical summary',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;

  @ApiProperty({
    example: '2026-11-10T09:00:00.000Z',
    description: 'Encounter start timestamp (ISO 8601)',
  })
  @IsNotEmpty()
  @IsDateString()
  periodStart: string;

  @ApiPropertyOptional({
    example: '2026-11-10T10:00:00.000Z',
    description: 'Encounter end timestamp (ISO 8601)',
  })
  @IsOptional()
  @IsDateString()
  periodEnd?: string;

  @ApiPropertyOptional({
    example: 'b0000000-0000-4000-8000-000000000001',
    description: 'Linked appointment UUID if booked through system',
  })
  @IsOptional()
  @IsUUID('4')
  appointmentId?: string;

  @ApiPropertyOptional({
    example: 'c0000000-0000-4000-8000-000000000001',
    description: 'Attending practitioner role UUID',
  })
  @IsOptional()
  @IsUUID('4')
  practitionerRoleId?: string;
}
