import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { AuthService } from 'src/modules/auth/auth.service';
import { ProfileCompletionGuard } from './profile-completion.guard';

describe('ProfileCompletionGuard', () => {
  const reflector = { getAllAndOverride: jest.fn() };
  const authService = { assertProfileComplete: jest.fn() };
  let guard: ProfileCompletionGuard;
  const createContext = (user?: { id: string; roles: string[] }): ExecutionContext =>
    ({
      getHandler: jest.fn(),
      getClass: jest.fn(),
      switchToHttp: () => ({ getRequest: () => (user ? { user } : {}) }),
    }) as unknown as ExecutionContext;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        ProfileCompletionGuard,
        { provide: Reflector, useValue: reflector },
        { provide: AuthService, useValue: authService },
      ],
    }).compile();
    guard = module.get(ProfileCompletionGuard);
  });

  it('blocks an incomplete profile on a guarded action', async () => {
    reflector.getAllAndOverride.mockReturnValue(['patient']);
    authService.assertProfileComplete.mockRejectedValue(
      new ForbiddenException({
        errorCode: 'PROFILE_INCOMPLETE',
        missingFields: ['verified_email'],
      }),
    );
    await expect(guard.canActivate(createContext({ id: 'patient-id', roles: ['patient'] }))).rejects.toMatchObject({
      response: expect.objectContaining({
        errorCode: 'PROFILE_INCOMPLETE',
        missingFields: ['verified_email'],
      }),
    });
    expect(authService.assertProfileComplete).toHaveBeenCalledWith('patient-id', 'patient');
  });

  it('allows profile remediation routes without completion metadata', async () => {
    reflector.getAllAndOverride.mockReturnValue(undefined);
    await expect(guard.canActivate(createContext({ id: 'patient-id', roles: ['patient'] }))).resolves.toBe(true);
    expect(authService.assertProfileComplete).not.toHaveBeenCalled();
  });

  it('fails closed when a guarded action has no authenticated user', async () => {
    reflector.getAllAndOverride.mockReturnValue(['patient']);
    await expect(guard.canActivate(createContext())).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
