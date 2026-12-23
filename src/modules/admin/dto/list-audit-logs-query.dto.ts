import { IsOptional, IsString, IsInt, Min, Max, IsDateString, IsUUID } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class ListAuditLogsQueryDto {
  @ApiPropertyOptional({
    description: 'Opaque cursor for keyset pagination (recordedAt, id)',
  })
  @IsOptional()
  @IsString()
  cursor?: string;

  @ApiPropertyOptional({ example: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'page must be an integer' })
  @Min(1, { message: 'page must be greater than or equal to 1' })
  page?: number = 1;

  @ApiPropertyOptional({ example: 20, default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limit must be an integer' })
  @Min(1, { message: 'limit must be at least 1' })
  @Max(100, { message: 'limit cannot exceed 100 (PAGINATION_LIMIT_EXCEEDED)' })
  limit?: number = 20;

  @ApiPropertyOptional({
    example: '11111111-1111-4111-8111-111111111111',
    description: 'Filter by actor user ID',
  })
  @IsOptional()
  @IsUUID(4, { message: 'actorUserId must be a valid UUID' })
  actorUserId?: string;

  @ApiPropertyOptional({ example: 'USER_BLOCKED', description: 'Filter by action code substring' })
  @IsOptional()
  @IsString()
  actionCode?: string;

  @ApiPropertyOptional({ example: 'users', description: 'Filter by affected resource type' })
  @IsOptional()
  @IsString()
  resourceType?: string;

  @ApiPropertyOptional({ example: '2026-10-01', description: 'Start date filter' })
  @IsOptional()
  @IsDateString({}, { message: 'startDate must be a valid ISO date string' })
  startDate?: string;

  @ApiPropertyOptional({ example: '2026-10-31', description: 'End date filter' })
  @IsOptional()
  @IsDateString({}, { message: 'endDate must be a valid ISO date string' })
  endDate?: string;
}
