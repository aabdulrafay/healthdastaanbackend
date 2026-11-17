import { IsOptional, IsUUID } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class DetectDuplicatesDto {
  @ApiPropertyOptional({
    example: '550e8400-e29b-41d4-a716-446655440001',
    description:
      'Optional: scope detection to a single patient UUID. Omit to run across all patients.',
  })
  @IsOptional()
  @IsUUID('4', { message: 'patientId must be a valid UUID v4' })
  patientId?: string;
}
