import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString, IsISO8601, IsInt, Min, Max } from 'class-validator';
import { Type } from 'class-transformer';
import { AuditOutcome } from '@prisma/client';

export class QueryAccessLogDto {
  @ApiPropertyOptional({
    description: 'Filter audit logs by action code (e.g. "consent.grant", "phr.observation.read")',
    example: 'consent.grant',
  })
  @IsOptional()
  @IsString()
  actionCode?: string;

  @ApiPropertyOptional({
    enum: AuditOutcome,
    description: 'Filter audit logs by event outcome (granted, denied, success, failure)',
    example: AuditOutcome.granted,
  })
  @IsOptional()
  @IsEnum(AuditOutcome)
  outcome?: AuditOutcome;

  @ApiPropertyOptional({
    description: 'Filter audit logs starting from ISO-8601 date',
    example: '2026-01-01T00:00:00.000Z',
  })
  @IsOptional()
  @IsISO8601()
  from?: string;

  @ApiPropertyOptional({
    description: 'Filter audit logs up to ISO-8601 date',
    example: '2026-12-31T23:59:59.999Z',
  })
  @IsOptional()
  @IsISO8601()
  to?: string;

  @ApiPropertyOptional({
    description: 'Opaque cursor for keyset pagination (recordedAt, id)',
  })
  @IsOptional()
  @IsString()
  cursor?: string;

  @ApiPropertyOptional({
    description: 'Pagination page number (1-based)',
    default: 1,
    minimum: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({
    description: 'Maximum items per page',
    default: 20,
    minimum: 1,
    maximum: 100,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100, { message: 'limit cannot exceed 100 (PAGINATION_LIMIT_EXCEEDED)' })
  limit?: number = 20;
}
