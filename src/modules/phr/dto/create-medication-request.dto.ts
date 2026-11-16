import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsString,
  IsOptional,
  IsEnum,
  IsUUID,
  IsDateString,
  MaxLength,
} from 'class-validator';
import { MedicationRequestStatus } from '@prisma/client';

export class CreateMedicationRequestDto {
  @ApiPropertyOptional({
    example: '00000000-0000-4000-8000-000000000001',
    description: 'Healthcare organization UUID',
  })
  @IsOptional()
  @IsUUID('4')
  organizationId?: string;

  @ApiPropertyOptional({
    example: 'a0000000-0000-4000-8000-000000000001',
    description: 'Encounter UUID during which prescription was written',
  })
  @IsOptional()
  @IsUUID('4')
  encounterId?: string;

  @ApiProperty({ example: '313782', description: 'Clinical code or RxNorm drug identifier' })
  @IsNotEmpty()
  @IsString()
  @MaxLength(100)
  code: string;

  @ApiProperty({
    example: 'Amoxicillin 500mg Oral Capsule',
    description: 'Medication brand and strength description',
  })
  @IsNotEmpty()
  @IsString()
  @MaxLength(255)
  codeDisplay: string;

  @ApiPropertyOptional({
    example: 'Take 1 capsule orally every 8 hours for 7 days',
    description: 'Structured or free-text dosage instruction',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  dosageText?: string;

  @ApiProperty({
    enum: MedicationRequestStatus,
    example: MedicationRequestStatus.active,
    description: 'Current prescription status',
  })
  @IsNotEmpty()
  @IsEnum(MedicationRequestStatus)
  status: MedicationRequestStatus;

  @ApiPropertyOptional({
    example: '2026-11-10T10:00:00.000Z',
    description: 'Prescription authoring timestamp (ISO 8601)',
  })
  @IsOptional()
  @IsDateString()
  authoredOn?: string;

  @ApiPropertyOptional({ example: 'Dr. Tariq Mahmood', description: 'Prescribing clinician name' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  requesterName?: string;

  @ApiPropertyOptional({
    example: 'b0000000-0000-4000-8000-000000000001',
    description: 'Prescribing practitioner role UUID',
  })
  @IsOptional()
  @IsUUID('4')
  requesterRoleId?: string;
}
