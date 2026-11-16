import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsEnum, IsString, MaxLength } from 'class-validator';
import { MedicationRequestStatus } from '@prisma/client';

export class UpdateMedicationRequestDto {
  @ApiPropertyOptional({
    enum: MedicationRequestStatus,
    example: MedicationRequestStatus.completed,
    description: 'Updated prescription status',
  })
  @IsOptional()
  @IsEnum(MedicationRequestStatus)
  status?: MedicationRequestStatus;

  @ApiPropertyOptional({
    example: 'Discontinued due to mild allergic rash; switched to Azithromycin',
    description: 'Updated dosage or clinical discontinuation note',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  dosageText?: string;
}
