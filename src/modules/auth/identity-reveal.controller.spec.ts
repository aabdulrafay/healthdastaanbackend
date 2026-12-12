import { Reflector } from '@nestjs/core';
import { AuthenticatedUser } from 'src/common/decorators/current-user.decorator';
import { ROLES_KEY } from 'src/common/decorators/roles.decorator';
import { AuthService } from './auth.service';
import { IdentityRevealController } from './identity-reveal.controller';

describe('IdentityRevealController', () => {
  const user: AuthenticatedUser = {
    id: '11111111-1111-4111-8111-111111111111',
    roles: ['patient'],
    activeRole: 'patient',
    status: 'active',
  };
  const request = {
    ip: '127.0.0.1',
    headers: { 'user-agent': 'synthetic-test-agent' },
  } as any;
  let authService: jest.Mocked<AuthService>;
  let controller: IdentityRevealController;

  beforeEach(() => {
    authService = {
      revealOwnIdentity: jest.fn().mockResolvedValue({
        identityType: 'cnic',
        issuingCountry: 'PK',
        value: '12345-1234567-1',
      }),
    } as unknown as jest.Mocked<AuthService>;
    controller = new IdentityRevealController(authService);
  });

  it('limits reveal to the authenticated patient or practitioner', () => {
    const reflector = new Reflector();
    expect(reflector.get<string[]>(ROLES_KEY, IdentityRevealController)).toEqual([
      'patient',
      'practitioner',
    ]);
  });

  it('throttles and marks the reveal response as non-cacheable', () => {
    const handler = IdentityRevealController.prototype.reveal;
    expect(Reflect.getMetadata('THROTTLER:LIMITdefault', handler)).toBe(3);
    expect(Reflect.getMetadata('THROTTLER:TTLdefault', handler)).toBe(900000);
    expect(Reflect.getMetadataKeys(handler)).toContain('__headers__');
  });

  it('reveals only the caller’s own identity from the verified token', async () => {
    const dto = { currentPassword: 'CorrectPassword123!' };
    await expect(controller.reveal(user, dto, request)).resolves.toEqual({
      identityType: 'cnic',
      issuingCountry: 'PK',
      value: '12345-1234567-1',
    });
    expect(authService.revealOwnIdentity).toHaveBeenCalledWith(
      user.id,
      'patient',
      dto,
      request.ip,
      request.headers['user-agent'],
    );
  });
});
