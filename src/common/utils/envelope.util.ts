import { Request } from 'express';

export interface EnvelopeMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface EnvelopeResponse<T = any> {
  success: boolean;
  data: T;
  meta?: EnvelopeMeta;
  requestId: string;
}

/**
 * Standard API response envelope helper.
 * Formats data and pagination metadata consistently across HTTP controllers.
 */
export function envelope<T>(data: T, req: Request): EnvelopeResponse<T> {
  const isPaginated =
    data !== null &&
    typeof data === 'object' &&
    'items' in (data as any) &&
    'meta' in (data as any);

  const requestId =
    (req as any)?.requestId ||
    (req?.headers?.['x-request-id'] as string) ||
    (req as any)?.id ||
    'unknown';

  if (isPaginated) {
    const p = data as any;
    return {
      success: true,
      data: p.items,
      meta: p.meta,
      requestId,
    };
  }

  return {
    success: true,
    data,
    requestId,
  };
}
