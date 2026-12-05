import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IdentityReviewStatus } from '@prisma/client';

export class ResolveReviewTaskDto {
  @ApiProperty({
    enum: ['confirmed_same', 'confirmed_different', 'dismissed'],
    description: 'Resolution decision for the identity review task',
    example: 'confirmed_same',
  })
  @IsEnum(['confirmed_same', 'confirmed_different', 'dismissed'], {
    message: 'resolution must be one of: confirmed_same, confirmed_different, dismissed',
  })
  resolution: 'confirmed_same' | 'confirmed_different' | 'dismissed';

  @ApiPropertyOptional({
    example: 'CNIC hash and DOB match confirmed by records verification.',
    description: 'Optional explanation for the resolution decision (max 500 chars)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500, { message: 'reason cannot exceed 500 characters' })
  reason?: string;
}
