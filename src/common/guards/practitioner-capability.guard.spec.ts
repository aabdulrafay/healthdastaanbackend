import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PrismaService } from 'src/database/prisma.service';
import { PRACTITIONER_CAPABILITY_KEY } from '../decorators/require-capability.decorator';
import { PractitionerCapabilityGuard } from './practitioner-capability.guard';

describe('PractitionerCapabilityGuard', () => {
  let guard: PractitionerCapabilityGuard;
  let withContext: jest.Mock;
  let capability: string;
  let user: Record<string, unknown>;
  let practitioner: Record<string, unknown> | null;

  beforeEach(() => {
    capability = 'prescribe';
    user = { id: '00000000-0000-4000-8000-000000000001' };
    practitioner = {
      verificationStatus: 'approved',
      categoryReference: {
        active: true,
        canPrescribeMedicines: true,
        canOrderLabTests: false,
        canRecordDiagnoses: false,
        canWriteClinicalNotes: false,
      },
    };
    const reflector = {
      getAllAndOverride: jest.fn((key: string) =>
        key === PRACTITIONER_CAPABILITY_KEY ? capability : undefined,
      ),
    } as unknown as Reflector;
    withContext = jest.fn((_context, callback) =>
      callback({
        practitioner: { findUnique: jest.fn().mockResolvedValue(practitioner) },
      }),
    );
    guard = new PractitionerCapabilityGuard(
      reflector,
      { withContext } as unknown as PrismaService,
    );
  });

  function executionContext(): ExecutionContext {
    return {
      getHandler: jest.fn(),
      getClass: jest.fn(),
      switchToHttp: () => ({ getRequest: () => ({ user }) }),
    } as unknown as ExecutionContext;
  }

  it('allows an approved practitioner whose active category grants the requested capability', async () => {
    await expect(guard.canActivate(executionContext())).resolves.toBe(true);
    expect(withContext).toHaveBeenCalled();
  });

  it('denies a practitioner whose category lacks the capability', async () => {
    capability = 'diagnose';
    await expect(guard.canActivate(executionContext())).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('denies prescribing by an approved clinical psychologist using a synthetic category', async () => {
    practitioner = {
      verificationStatus: 'approved',
      categoryReference: {
        active: true,
        canPrescribeMedicines: false,
        canOrderLabTests: false,
        canRecordDiagnoses: true,
        canWriteClinicalNotes: true,
      },
    };
    await expect(guard.canActivate(executionContext())).rejects.toMatchObject({
      response: { errorCode: 'PRACTITIONER_CAPABILITY_REQUIRED' },
    });
  });

  it('allows prescribing by an approved medical doctor using a synthetic category', async () => {
    practitioner = {
      verificationStatus: 'approved',
      categoryReference: {
        active: true,
        canPrescribeMedicines: true,
        canOrderLabTests: true,
        canRecordDiagnoses: true,
        canWriteClinicalNotes: true,
      },
    };
    await expect(guard.canActivate(executionContext())).resolves.toBe(true);
  });

  it('denies pending review and application-session identities', async () => {
    practitioner = { ...practitioner!, verificationStatus: 'pending' };
    await expect(guard.canActivate(executionContext())).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    user = { ...user, isApplicationSession: true };
    await expect(guard.canActivate(executionContext())).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});
