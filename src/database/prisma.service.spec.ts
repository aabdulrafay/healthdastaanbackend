import { PrismaService } from './prisma.service';

describe('PrismaService.withContext (Unit)', () => {
  let prismaService: PrismaService;

  beforeEach(() => {
    prismaService = new PrismaService();
  });

  const validUuid1 = '11111111-1111-4111-8111-111111111111';
  const validUuid2 = '22222222-2222-4222-8222-222222222222';
  const validUuid3 = '33333333-3333-4333-8333-333333333333';
  const validUuid4 = '44444444-4444-4444-8444-444444444444';

  it('rejects invalid UUID for userId', async () => {
    await expect(
      prismaService.withContext({ userId: 'invalid-uuid-format' }, async () => 'test'),
    ).rejects.toThrow('Invalid UUID format for userId: "invalid-uuid-format"');
  });

  it('rejects invalid UUID for organizationId', async () => {
    await expect(
      prismaService.withContext({ organizationId: 'bad-org' }, async () => 'test'),
    ).rejects.toThrow('Invalid UUID format for organizationId: "bad-org"');
  });

  it('rejects invalid UUID for patientId', async () => {
    await expect(
      prismaService.withContext({ patientId: 'bad-pat' }, async () => 'test'),
    ).rejects.toThrow('Invalid UUID format for patientId: "bad-pat"');
  });

  it('rejects invalid UUID in authorizedPatientIds', async () => {
    await expect(
      prismaService.withContext(
        { authorizedPatientIds: [validUuid1, 'not-a-valid-uuid'] },
        async () => 'test',
      ),
    ).rejects.toThrow('Invalid UUID format for authorizedPatientId: "not-a-valid-uuid"');
  });

  it('sets all context variables with parameterized queries and returns result', async () => {
    const executedQueries: any[] = [];
    const mockTx = {
      $executeRaw: jest
        .fn()
        .mockImplementation((strings: TemplateStringsArray, ...values: any[]) => {
          executedQueries.push({ strings: Array.from(strings), values });
          return Promise.resolve(1);
        }),
    };

    jest.spyOn(prismaService, '$transaction').mockImplementation(async (callback: any) => {
      return callback(mockTx);
    });

    const result = await prismaService.withContext(
      {
        userId: validUuid1,
        organizationId: validUuid2,
        patientId: validUuid3,
        authorizedPatientIds: [validUuid3, validUuid4],
        identityCorrection: true,
      },
      async (_tx) => {
        return 'operation-result';
      },
    );

    expect(result).toBe('operation-result');
    expect(mockTx.$executeRaw).toHaveBeenCalledTimes(5);
    expect(executedQueries[0].values).toContain(validUuid1);
    expect(executedQueries[1].values).toContain(validUuid2);
    expect(executedQueries[2].values).toContain(validUuid3);
    expect(executedQueries[3].values).toContain(`${validUuid3},${validUuid4}`);
    expect(executedQueries[4].values).toContain('true');
  });

  it('does not leak context across independent calls', async () => {
    const executedCalls: any[][] = [];

    jest.spyOn(prismaService, '$transaction').mockImplementation(async (callback: any) => {
      const callQueries: any[] = [];
      const mockTx = {
        $executeRaw: jest
          .fn()
          .mockImplementation((strings: TemplateStringsArray, ...values: any[]) => {
            callQueries.push({ strings: Array.from(strings), values });
            return Promise.resolve(1);
          }),
      };
      const res = await callback(mockTx);
      executedCalls.push(callQueries);
      return res;
    });

    // Call 1: only organizationId
    await prismaService.withContext({ organizationId: validUuid1 }, async () => 'call1');

    // Call 2: only patientId
    await prismaService.withContext({ patientId: validUuid2 }, async () => 'call2');

    expect(executedCalls.length).toBe(2);
    expect(executedCalls[0].length).toBe(1);
    expect(executedCalls[0][0].values).toContain(validUuid1);

    expect(executedCalls[1].length).toBe(1);
    expect(executedCalls[1][0].values).toContain(validUuid2);
  });

  describe('S2-08 Production RLS Role Enforcement', () => {
    const originalEnv = process.env.NODE_ENV;
    const originalAppUrl = process.env.DATABASE_URL_APP;

    afterEach(() => {
      process.env.NODE_ENV = originalEnv;
      if (originalAppUrl === undefined) {
        delete process.env.DATABASE_URL_APP;
      } else {
        process.env.DATABASE_URL_APP = originalAppUrl;
      }
      jest.restoreAllMocks();
    });

    it('refuses startup in production when DATABASE_URL_APP is missing', async () => {
      process.env.NODE_ENV = 'production';
      delete process.env.DATABASE_URL_APP;

      await expect(prismaService.onModuleInit()).rejects.toThrow('DATABASE_URL_APP must be configured');
    });

    it('refuses startup in production if connected DB role is superuser or has BYPASSRLS', async () => {
      process.env.NODE_ENV = 'production';
      process.env.DATABASE_URL_APP = 'postgresql://neondb_owner:pass@localhost/db';
      jest.spyOn(prismaService, '$connect').mockResolvedValue(undefined);
      jest
        .spyOn(prismaService, '$queryRaw')
        .mockResolvedValue([{ rolname: 'neondb_owner', rolsuper: false, rolbypassrls: true }] as any);

      await expect(prismaService.onModuleInit()).rejects.toThrow('BYPASSRLS');
    });

    it('allows startup in production when connected role has neither superuser nor BYPASSRLS', async () => {
      process.env.NODE_ENV = 'production';
      process.env.DATABASE_URL_APP = 'postgresql://healthdastaan_app:pass@localhost/db';
      jest.spyOn(prismaService, '$connect').mockResolvedValue(undefined);
      jest
        .spyOn(prismaService, '$queryRaw')
        .mockResolvedValue([{ rolname: 'healthdastaan_app', rolsuper: false, rolbypassrls: false }] as any);

      await expect(prismaService.onModuleInit()).resolves.toBeUndefined();
      const status = await prismaService.checkRlsRoleCompliance();
      expect(status).toEqual({
        enforced: true,
        role: 'healthdastaan_app',
        isSuperuser: false,
        bypassRls: false,
        appUrlConfigured: true,
      });
    });
  });
});
