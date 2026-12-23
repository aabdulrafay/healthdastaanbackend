import { PaginationQueryDto, buildCursorPage, buildPageMeta, decodeCursor, encodeCursor, normalizePageParams } from './pagination.dto';

describe('Pagination helpers & DTO (shared)', () => {
  it('normalizes default page=1 and limit=20', () => {
    expect(normalizePageParams()).toEqual({ page: 1, limit: 20, skip: 0 });
    expect(normalizePageParams({ page: 3, limit: 50 })).toEqual({ page: 3, limit: 50, skip: 100 });
  });

  it('rejects limit > 100 with PAGINATION_LIMIT_EXCEEDED', () => {
    expect(() => normalizePageParams({ limit: 101 })).toThrow();
  });

  it('computes totalPages accurately including empty results', () => {
    expect(buildPageMeta(1, 20, 0)).toEqual({ page: 1, limit: 20, total: 0, totalPages: 0 });
    expect(buildPageMeta(2, 20, 45)).toEqual({ page: 2, limit: 20, total: 45, totalPages: 3 });
  });

  it('encodes and decodes opaque cursor stably without duplicates across pages', () => {
    const t = new Date('2026-12-23T12:00:00.000Z');
    const c = encodeCursor(t, 'id-20');
    const decoded = decodeCursor(c);
    expect(decoded?.createdAt.toISOString()).toBe('2026-12-23T12:00:00.000Z');
    expect(decoded?.id).toBe('id-20');

    const rows = [
      { id: '3', createdAt: new Date('2026-12-23T12:03:00Z') },
      { id: '2', createdAt: new Date('2026-12-23T12:02:00Z') },
      { id: '1', createdAt: new Date('2026-12-23T12:01:00Z') },
    ];
    const page1 = buildCursorPage(rows, 2, (r) => r.createdAt);
    expect(page1.data.map((r) => r.id)).toEqual(['3', '2']);
    expect(page1.meta.nextCursor).toBeTruthy();

    const lastPage = buildCursorPage([rows[2]], 2, (r) => r.createdAt);
    expect(lastPage.data.map((r) => r.id)).toEqual(['1']);
    expect(lastPage.meta.nextCursor).toBeNull();
  });

  it('rejects malformed cursor', () => {
    expect(() => decodeCursor('not-valid-base64-json')).toThrow();
  });

  it('constructs PaginationQueryDto with defaults', () => {
    const dto = new PaginationQueryDto();
    expect(dto.page).toBe(1);
    expect(dto.limit).toBe(20);
  });
});
