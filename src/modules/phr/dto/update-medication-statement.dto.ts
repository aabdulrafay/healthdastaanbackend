import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsEnum, IsString, IsDateString, MaxLength } from 'class-validator';
import { MedicationStatementStatus } from '@prisma/client';

export class UpdateMedicationStatementDto {
  @ApiPropertyOptional({ example: 'Updated after checking the medication label' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;

  @ApiPropertyOptional({
    enum: MedicationStatementStatus,
    example: MedicationStatementStatus.stopped,
    description: 'Updated statement status',
  })
  @IsOptional()
  @IsEnum(MedicationStatementStatus)
  status?: MedicationStatementStatus;

  @ApiPropertyOptional({
    example: 'Dosage increased to 850mg twice daily',
    description: 'Updated dosage description',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  dosageText?: string;

  @ApiPropertyOptional({
    example: '2026-11-01T00:00:00.000Z',
    description: 'Updated regimen end timestamp',
  })
  @IsOptional()
  @IsDateString()
  effectiveEnd?: string;
}
