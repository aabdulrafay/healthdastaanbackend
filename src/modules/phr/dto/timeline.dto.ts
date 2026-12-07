import { Transform, Type } from 'class-transformer';
import { ArrayNotEmpty, IsDateString, IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export const timelineTypes = [
  'encounter', 'observation', 'condition', 'medication_request',
  'medication_statement', 'allergy', 'document',
] as const;

export type TimelineRecordType = (typeof timelineTypes)[number];

export class QueryTimelineDto {
  @ApiPropertyOptional({ enum: timelineTypes, isArray: true, description: 'Repeated or comma-separated record types' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    (Array.isArray(value) ? value : [value]).flatMap((part: unknown) =>
      typeof part === 'string' ? part.split(',').map((type) => type.trim()) : [part],
    ),
  )
  @ArrayNotEmpty()
  @IsIn(timelineTypes, { each: true })
  types?: TimelineRecordType[];

  @ApiPropertyOptional({ type: String, format: 'date-time' })
  @IsOptional()
  @IsDateString({ strict: true, strictSeparator: true })
  from?: string;

  @ApiPropertyOptional({ type: String, format: 'date-time' })
  @IsOptional()
  @IsDateString({ strict: true, strictSeparator: true })
  to?: string;

  @ApiPropertyOptional({ default: 1, minimum: 1, maximum: 1000000 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000000)
  page = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}

export class TimelineItemDto {
  @ApiProperty({ format: 'uuid' })
  recordId: string;

  @ApiProperty({ enum: timelineTypes })
  recordType: TimelineRecordType;

  @ApiProperty({ format: 'date-time' })
  timestamp: string;

  @ApiProperty({ type: String, nullable: true })
  title: string | null;

  @ApiProperty({ type: String, nullable: true })
  summary: string | null;

  @ApiProperty({ format: 'uuid' })
  organizationId: string;

  @ApiProperty({ type: String, nullable: true })
  sourceLabel: string | null;

  @ApiProperty()
  isSelfReported: boolean;

  @ApiProperty({ type: String, nullable: true })
  verificationStatus: string | null;

  @ApiProperty({ type: String, nullable: true })
  status: string | null;
}

export class TimelinePageDto {
  @ApiProperty({ example: true })
  success: boolean;

  @ApiProperty({ type: [TimelineItemDto] })
  data: TimelineItemDto[];

  @ApiProperty({ example: { page: 1, limit: 20, total: 0, totalPages: 0 } })
  meta: { page: number; limit: number; total: number; totalPages: number };

  @ApiProperty()
  requestId: string;
}
