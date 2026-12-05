import { IsUUID, IsEnum, IsString, MinLength, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export enum MovableClinicalResourceType {
  encounter = 'encounter',
  observation = 'observation',
  condition = 'condition',
  medication_request = 'medication_request',
  medication_statement = 'medication_statement',
  allergy_intolerance = 'allergy_intolerance',
  document_reference = 'document_reference',
  appointment = 'appointment',
  care_plan = 'care_plan',
  immunization = 'immunization',
  procedure = 'procedure',
}

export class MoveRecordDto {
  @ApiProperty({
    example: '550e8400-e29b-41d4-a716-446655440001',
    description: 'Current (incorrect) patient UUID that owns the clinical record',
  })
  @IsUUID('4', { message: 'sourcePatientId must be a valid UUID v4' })
  sourcePatientId: string;

  @ApiProperty({
    example: '550e8400-e29b-41d4-a716-446655440002',
    description: 'Target (correct) patient UUID that should own the clinical record',
  })
  @IsUUID('4', { message: 'targetPatientId must be a valid UUID v4' })
  targetPatientId: string;

  @ApiProperty({
    enum: MovableClinicalResourceType,
    example: 'encounter',
    description: 'Type of clinical record being moved between patient identities',
  })
  @IsEnum(MovableClinicalResourceType, {
    message: `resourceType must be one of: ${Object.values(MovableClinicalResourceType).join(', ')}`,
  })
  resourceType: MovableClinicalResourceType;

  @ApiProperty({
    example: '550e8400-e29b-41d4-a716-446655440099',
    description: 'UUID of the clinical record being reassociated',
  })
  @IsUUID('4', { message: 'recordId must be a valid UUID v4' })
  recordId: string;

  @ApiProperty({
    example: 'Lab report filed under incorrect patient during hospital intake misidentification.',
    description: 'Mandatory clinical audit reason for moving the record (min 5, max 1000 chars)',
  })
  @IsString({ message: 'reason must be a string' })
  @MinLength(5, { message: 'reason must be at least 5 characters' })
  @MaxLength(1000, { message: 'reason cannot exceed 1000 characters' })
  reason: string;
}
