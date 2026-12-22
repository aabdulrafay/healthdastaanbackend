import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { MedicationDoseStatus } from '@prisma/client';
import { IsDateString, IsEnum, IsOptional } from 'class-validator';

export class CreateMedicationDoseLogDto {
  @ApiProperty({
    enum: MedicationDoseStatus,
    example: MedicationDoseStatus.taken,
    description: 'Dose adherence status (taken, missed, or skipped)',
  })
  @IsEnum(MedicationDoseStatus)
  status: MedicationDoseStatus;

  @ApiProperty({
    example: '2026-12-22T09:00:00.000Z',
    description: 'Scheduled date and time for the dose (ISO 8601)',
  })
  @IsDateString()
  scheduledAt: string;

  @ApiPropertyOptional({
    example: '2026-12-22T09:05:00.000Z',
    description: 'Actual timestamp when the dose log was recorded (ISO 8601)',
  })
  @IsOptional()
  @IsDateString()
  recordedAt?: string;
}
