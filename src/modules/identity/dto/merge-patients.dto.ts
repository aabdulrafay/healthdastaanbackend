import { IsUUID, IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class MergePatientsDto {
  @ApiProperty({
    example: '550e8400-e29b-41d4-a716-446655440001',
    description:
      'UUID of the TARGET (surviving) patient. This record will be kept as the master identity.',
  })
  @IsUUID('4', { message: 'targetPatientId must be a valid UUID v4' })
  targetPatientId: string;

  @ApiProperty({
    example: '550e8400-e29b-41d4-a716-446655440002',
    description:
      'UUID of the SOURCE (deprecated) patient. This record will be merged into the target.',
  })
  @IsUUID('4', { message: 'sourcePatientId must be a valid UUID v4' })
  sourcePatientId: string;

  @ApiProperty({
    example: 'CNIC hash match confirmed by records department. Duplicate from hospital onboarding.',
    description: 'Mandatory human-readable reason for the merge (max 1000 chars)',
  })
  @IsString()
  @MaxLength(1000, { message: 'reason cannot exceed 1000 characters' })
  reason: string;

  @ApiPropertyOptional({
    example: '550e8400-e29b-41d4-a716-446655440099',
    description: 'Optional UUID of the identity review task that triggered this merge',
  })
  @IsOptional()
  @IsUUID('4', { message: 'reviewTaskId must be a valid UUID v4' })
  reviewTaskId?: string;
}
