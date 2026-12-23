import { BadRequestException } from '@nestjs/common';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export const DEFAULT_PAGE_LIMIT = 20;
export const MAX_PAGE_LIMIT = 100;

export class PaginationQueryDto {
  @ApiPropertyOptional({ example: 1, default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({
    example: DEFAULT_PAGE_LIMIT,
    default: DEFAULT_PAGE_LIMIT,
    minimum: 1,
    maximum: MAX_PAGE_LIMIT,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_LIMIT, {
    message: `limit cannot exceed ${MAX_PAGE_LIMIT} (PAGINATION_LIMIT_EXCEEDED)`,
  })
  limit?: number = DEFAULT_PAGE_LIMIT;
}

export class CursorPaginationQueryDto {
  @ApiPropertyOptional({
    description: 'Opaque pagination cursor returned by the previous response',
  })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  cursor?: string;

  @ApiPropertyOptional({
    example: DEFAULT_PAGE_LIMIT,
    default: DEFAULT_PAGE_LIMIT,
    minimum: 1,
    maximum: MAX_PAGE_LIMIT,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_LIMIT, {
    message: `limit cannot exceed ${MAX_PAGE_LIMIT} (PAGINATION_LIMIT_EXCEEDED)`,
  })
  limit?: number = DEFAULT_PAGE_LIMIT;
}

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface CursorMeta {
  nextCursor: string | null;
  limit: number;
}

export function normalizePageParams(query?: { page?: number; limit?: number }): {
  page: number;
  limit: number;
  skip: number;
} {
  const page = Math.max(1, Math.floor(query?.page ?? 1));
  const rawLimit = query?.limit ?? DEFAULT_PAGE_LIMIT;
  if (rawLimit > MAX_PAGE_LIMIT) {
    throw new BadRequestException({
      errorCode: 'PAGINATION_LIMIT_EXCEEDED',
      message: `Page size cannot exceed ${MAX_PAGE_LIMIT}.`,
    });
  }
  const limit = Math.max(1, Math.floor(rawLimit));
  return { page, limit, skip: (page - 1) * limit };
}

export function buildPageMeta(page: number, limit: number, total: number): PageMeta {
  return {
    page,
    limit,
    total,
    totalPages: total === 0 ? 0 : Math.ceil(total / limit),
  };
}

export function encodeCursor(createdAt: Date, id: string): string {
  return Buffer.from(
    JSON.stringify({ t: createdAt.toISOString(), id }),
    'utf8',
  ).toString('base64url');
}

export function decodeCursor(cursor?: string): { createdAt: Date; id: string } | null {
  if (!cursor || !cursor.trim()) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(cursor.trim(), 'base64url').toString('utf8'),
    ) as { t?: string; id?: string };
    if (!parsed?.t || !parsed?.id) {
      throw new Error('Missing cursor fields');
    }
    const createdAt = new Date(parsed.t);
    if (Number.isNaN(createdAt.getTime())) {
      throw new Error('Invalid cursor timestamp');
    }
    return { createdAt, id: parsed.id };
  } catch {
    throw new BadRequestException({
      errorCode: 'BAD_REQUEST',
      message: 'Invalid pagination cursor.',
    });
  }
}

export function buildCursorWhere(
  cursor?: string,
  dateField = 'createdAt',
): Record<string, unknown> | undefined {
  const decoded = decodeCursor(cursor);
  if (!decoded) return undefined;
  return {
    OR: [
      { [dateField]: { lt: decoded.createdAt } },
      {
        AND: [{ [dateField]: decoded.createdAt }, { id: { lt: decoded.id } }],
      },
    ],
  };
}

export function buildCursorPage<T extends { id: string }>(
  rows: T[],
  limit: number,
  getDate: (row: T) => Date,
): { data: T[]; meta: CursorMeta } {
  const hasMore = rows.length > limit;
  const data = hasMore ? rows.slice(0, limit) : rows;
  const last = data.length > 0 ? data[data.length - 1] : null;
  return {
    data,
    meta: {
      nextCursor: hasMore && last ? encodeCursor(getDate(last), last.id) : null,
      limit,
    },
  };
}
