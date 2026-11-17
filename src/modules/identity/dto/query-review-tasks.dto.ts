import { IsOptional, IsString, IsInt, Min, Max, IsEnum } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IdentityReviewStatus } from '@prisma/client';

export class QueryReviewTasksDto {
  @ApiPropertyOptional({ example: 1, default: 1, description: 'Page number (1-based)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'page must be an integer' })
  @Min(1, { message: 'page must be at least 1' })
  page?: number = 1;

  @ApiPropertyOptional({ example: 20, default: 20, description: 'Items per page (max 100)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limit must be an integer' })
  @Min(1, { message: 'limit must be at least 1' })
  @Max(100, { message: 'limit cannot exceed 100' })
  limit?: number = 20;

  @ApiPropertyOptional({
    enum: IdentityReviewStatus,
    description: 'Filter by task status',
    example: 'open',
  })
  @IsOptional()
  @IsEnum(IdentityReviewStatus, { message: 'status must be a valid IdentityReviewStatus' })
  status?: IdentityReviewStatus;

  @ApiPropertyOptional({
    example: '550e8400-e29b-41d4-a716-446655440000',
    description: 'Filter tasks by patient UUID',
  })
  @IsOptional()
  @IsString()
  patientId?: string;
}
