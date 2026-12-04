import {
  ExecutionContext,
  ForbiddenException,
  InternalServerErrorException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from './roles.guard';

describe('RolesGuard', () => {
  let guard: RolesGuard;
  let reflector: jest.Mocked<Reflector>;

  const createContext = (user: any): ExecutionContext =>
    ({
      getHandler: jest.fn(() => ({ name: 'testHandler' })),
      getClass: jest.fn(() => ({ name: 'TestController' })),
      switchToHttp: () => ({
        getRequest: () => ({ user }),
      }),
    }) as unknown as ExecutionContext;

  beforeEach(() => {
    reflector = {
      getAllAndOverride: jest.fn(),
    } as unknown as jest.Mocked<Reflector>;
    guard = new RolesGuard(reflector);
  });

  it('allows valid system roles when user holds a matching role', () => {
    reflector.getAllAndOverride.mockReturnValue(['practitioner', 'org_staff']);
    const ctx = createContext({ id: 'u-1', roles: ['practitioner'] });
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('rejects authenticated user missing the required role with 403', () => {
    reflector.getAllAndOverride.mockReturnValue(['practitioner', 'org_staff']);
    const ctx = createContext({ id: 'u-1', roles: ['patient'] });
    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it('rejects unknown/non-existent role strings such as doctor, nurse, or facility_admin', () => {
    reflector.getAllAndOverride.mockReturnValue(['practitioner', 'doctor']);
    const ctx = createContext({ id: 'u-1', roles: ['practitioner'] });
    expect(() => guard.canActivate(ctx)).toThrow(InternalServerErrorException);
  });

  it('rejects unknown role strings in static assertValidRoles startup validator', () => {
    expect(() => RolesGuard.assertValidRoles(['nurse', 'facility_admin'], 'ConsentController')).toThrow(
      InternalServerErrorException,
    );
    expect(() =>
      RolesGuard.assertValidRoles(['patient', 'practitioner', 'org_staff', 'super_admin', 'verification_admin']),
    ).not.toThrow();
  });
});
