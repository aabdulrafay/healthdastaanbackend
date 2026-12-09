import { AuditRepository } from './audit.repository';
import { AuditService } from './audit.service';

describe('AuditService', () => {
  it('includes the current administrator name on audit entries without rewriting stored rows', async () => {
    const repository = {
      count: jest.fn().mockResolvedValue(1),
      findMany: jest.fn().mockResolvedValue([
        {
          id: 'audit-1',
          actorUserId: 'admin-1',
          actorUser: {
            id: 'admin-1',
            email: 'admin@example.test',
            phone: null,
            role: 'admin',
            adminProfile: { fullName: 'Amina Khan' },
          },
        },
      ]),
    };
    const service = new AuditService(repository as unknown as AuditRepository);

    const result = await service.findAuditLogs({ actorUserId: 'admin-1' });

    expect(result.items[0].actorName).toBe('Amina Khan');
    expect(result.items[0].actorUser?.fullName).toBe('Amina Khan');
    expect(repository.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        include: expect.objectContaining({
          actorUser: expect.objectContaining({
            select: expect.objectContaining({
              adminProfile: { select: { fullName: true } },
            }),
          }),
        }),
      }),
    );
  });

  it('labels legacy administrator audit entries when no name is stored', async () => {
    const repository = {
      count: jest.fn().mockResolvedValue(1),
      findMany: jest.fn().mockResolvedValue([
        {
          id: 'audit-legacy',
          actorUser: {
            id: 'admin-legacy',
            email: 'legacy@example.test',
            phone: null,
            role: 'admin',
            adminProfile: { fullName: null },
          },
        },
      ]),
    };
    const service = new AuditService(repository as unknown as AuditRepository);

    const result = await service.findAuditLogs({});

    expect(result.items[0].actorName).toBe('Name not set');
    expect(result.items[0].actorUser?.fullName).toBe('Name not set');
  });
});
