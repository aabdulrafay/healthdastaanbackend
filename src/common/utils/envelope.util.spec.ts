import { envelope } from './envelope.util';
import { Request } from 'express';

describe('Envelope Utility', () => {
  it('should wrap a single item payload with requestId', () => {
    const req = { requestId: 'req-123' } as unknown as Request;
    const payload = { id: 'consent-1', status: 'active' };

    const result = envelope(payload, req);

    expect(result).toEqual({
      success: true,
      data: payload,
      requestId: 'req-123',
    });
  });

  it('should unwrap paginated items and hoist meta', () => {
    const req = { headers: { 'x-request-id': 'req-header-456' } } as unknown as Request;
    const paginatedPayload = {
      items: [{ id: '1' }, { id: '2' }],
      meta: { page: 1, limit: 10, total: 2, totalPages: 1 },
    };

    const result = envelope(paginatedPayload, req);

    expect(result).toEqual({
      success: true,
      data: [{ id: '1' }, { id: '2' }],
      meta: { page: 1, limit: 10, total: 2, totalPages: 1 },
      requestId: 'req-header-456',
    });
  });

  it('should fallback to unknown requestId if not present', () => {
    const req = {} as Request;
    const result = envelope('data', req);

    expect(result).toEqual({
      success: true,
      data: 'data',
      requestId: 'unknown',
    });
  });
});
