import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { AuditOutcome } from '@prisma/client';
import { FeatureFlagsService } from './feature-flags.service';

describe('FeatureFlagsService (DEF-MED-15 Safeguards)', () => {
  let service: FeatureFlagsService;
  let prisma: any;
  let auditService: any;

  beforeEach(() => {
    prisma = {
      systemFeatureFlag: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
    };
    auditService = {
      log: jest.fn().mockResolvedValue(undefined),
    };

    service = new FeatureFlagsService(prisma, auditService);
  });

  it('fails closed when checking unknown or unregistered feature flags', async () => {
    prisma.systemFeatureFlag.findUnique.mockResolvedValue({ isEnabled: true });

    const details = await service.getFlagDetails('unknown.experimental_flag');
    expect(details.isEnabled).toBe(false);
    expect(details.disabledReason).toContain('not registered');

    await expect(service.isFeatureEnabled('unknown.experimental_flag')).resolves.toBe(false);
    expect(prisma.systemFeatureFlag.findUnique).not.toHaveBeenCalled();
  });

  it('keeps protected safety/authentication flags active even if DB state were altered', async () => {
    await expect(service.getFlagDetails('consents.withdraw')).resolves.toEqual({
      isEnabled: true,
      disabledReason: null,
    });
    await expect(service.isFeatureEnabled('auth.login')).resolves.toBe(true);
    expect(prisma.systemFeatureFlag.findUnique).not.toHaveBeenCalled();
  });

  it('blocks disabling protected flags with ForbiddenException and writes denied audit log', async () => {
    prisma.systemFeatureFlag.findUnique.mockResolvedValueOnce({
      id: 'flag-withdraw-1',
      key: 'consents.withdraw',
      isEnabled: true,
    });

    await expect(
      service.setFlagStatus(
        'consents.withdraw',
        false,
        'Disable privacy withdrawals',
        'admin-user-1',
        '127.0.0.1',
      ),
    ).rejects.toThrow(ForbiddenException);

    expect(prisma.systemFeatureFlag.update).not.toHaveBeenCalled();
    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUserId: 'admin-user-1',
        actionCode: 'FEATURE_FLAG_CHANGE_DENIED',
        outcome: AuditOutcome.denied,
        metadata: expect.objectContaining({ flagKey: 'consents.withdraw' }),
      }),
    );
  });

  it('rejects unknown/unapproved feature flag keys on setFlagStatus with NotFoundException', async () => {
    prisma.systemFeatureFlag.findUnique.mockResolvedValueOnce({
      id: 'rogue-id',
      key: 'rogue.unapproved',
      isEnabled: true,
    });

    await expect(
      service.setFlagStatus('rogue.unapproved', false, 'Invalid', 'admin-user-1'),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.systemFeatureFlag.update).not.toHaveBeenCalled();
  });

  it('returns real catalogue metadata and null actor when never disabled', async () => {
    prisma.systemFeatureFlag.findMany.mockResolvedValueOnce([
      {
        id: 'flag-login-1',
        key: 'auth.login',
        isEnabled: true,
        disabledReason: null,
        disabledAt: null,
        disabledBy: null,
        disabledByUser: null,
      },
    ]);

    const flags = await service.getAllFlags();
    expect(flags).toHaveLength(1);
    expect(flags[0]).toMatchObject({
      key: 'auth.login',
      isProtected: true,
      category: 'auth',
      criticality: 'critical',
      lastToggledAt: null,
      lastToggledBy: null,
    });
  });
});
