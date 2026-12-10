import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsNotEmpty, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

export enum CorrectableRecordType {
  observation = 'observation',
  condition = 'condition',
  allergy = 'allergy',
  medication_statement = 'medication_statement',
  document_reference = 'document_reference',
}

export enum CorrectionDecision {
  amend = 'amend',
  decline = 'decline',
}

export class CreateRecordCorrectionDto {
  @ApiProperty({ maxLength: 1000 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  reason: string;
}

export class ReviewRecordCorrectionDto {
  @ApiProperty({ enum: CorrectionDecision })
  @IsEnum(CorrectionDecision)
  decision: CorrectionDecision;

  @ApiProperty({ maxLength: 1000 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  note: string;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    description: 'Matching clinical record update fields. Required for an amendment.',
  })
  @IsOptional()
  @IsObject()
  changes?: Record<string, unknown>;
}
