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
  const obj = data as Record<string, unknown> | null;
  const isObject = obj !== null && typeof obj === 'object' && !Array.isArray(obj);
  const isPurePaginated =
    isObject &&
    'meta' in obj &&
    (Array.isArray(obj.items) || Array.isArray(obj.data)) &&
    Object.keys(obj).every((k) => k === 'data' || k === 'items' || k === 'meta');

  const requestId =
    (req as any)?.requestId ||
    (req?.headers?.['x-request-id'] as string) ||
    (req as any)?.id ||
    'unknown';

  if (isPurePaginated) {
    return {
      success: true,
      data: (Array.isArray(obj.items) ? obj.items : obj.data) as T,
      meta: obj.meta as EnvelopeMeta,
      requestId,
    };
  }

  return {
    success: true,
    data,
    requestId,
  };
}
