import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import {
  ConflictException,
  UnauthorizedException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service';
import { AuthRepository } from './auth.repository';
import { OtpPurpose } from './dto';

describe('AuthService', () => {
  let service: AuthService;
  let repository: jest.Mocked<AuthRepository>;
  let jwtService: jest.Mocked<JwtService>;

  const mockUser: any = {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'test@example.com',
    phone: '+923001234567',
    passwordHash: '',
    role: 'patient',
    status: 'active',
    failedLoginCount: 0,
    lockedUntil: null,
    patient: {
      id: '22222222-2222-4222-8222-222222222222',
      givenName: 'Test',
      familyName: 'User',
    },
    practitioner: null,
  };

  beforeAll(async () => {
    mockUser.passwordHash = await bcrypt.hash('CorrectPassword123!', 10);
  });

  beforeEach(async () => {
    const mockRepo: Partial<jest.Mocked<AuthRepository>> = {
      transaction: jest.fn().mockImplementation((cb) => cb({})),
      findUserByEmail: jest.fn(),
      findUserByPhone: jest.fn(),
      findUserById: jest.fn(),
      createUser: jest.fn(),
      createPatient: jest.fn(),
      createPatientIdentifier: jest.fn(),
      createPractitioner: jest.fn(),
      updateUser: jest.fn(),
      incrementFailedLogin: jest.fn(),
      resetFailedLogin: jest.fn(),
      createRefreshToken: jest.fn(),
      findRefreshTokenByHash: jest.fn(),
      revokeRefreshToken: jest.fn(),
      revokeTokenFamily: jest.fn(),
      revokeAllUserTokens: jest.fn(),
      createVerificationCode: jest.fn(),
      findActiveVerificationCode: jest.fn(),
      incrementVerificationCodeAttempts: jest.fn(),
      consumeVerificationCode: jest.fn(),
      findOrCreateSystemOrganization: jest.fn().mockResolvedValue('00000000-0000-4000-8000-000000000001'),
      saveDeviceToken: jest.fn(),
    };

    const mockJwt: Partial<jest.Mocked<JwtService>> = {
      sign: jest.fn().mockReturnValue('mock_access_token'),
    };

    const mockConfig = {
      get: jest.fn((key: string, defaultValue?: any) => {
        if (key === 'app.jwt.accessSecret') return 'test_jwt_secret_32_characters_long!';
        if (key === 'app.jwt.accessExpiration') return '15m';
        if (key === 'app.security.cnicHmacSecret') return 'test_cnic_secret_32_characters_long!';
        return defaultValue;
      }) as any,
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: AuthRepository, useValue: mockRepo },
        { provide: JwtService, useValue: mockJwt },
        { provide: ConfigService, useValue: mockConfig },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    repository = module.get(AuthRepository);
    jwtService = module.get(JwtService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('registerPatient', () => {
    it('should throw ConflictException if email is already registered', async () => {
      repository.findUserByEmail.mockResolvedValueOnce(mockUser);

      await expect(
        service.registerPatient({
          email: 'test@example.com',
          password: 'Password123!',
          givenName: 'Test',
          familyName: 'User',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('should successfully register a patient and return userId', async () => {
      repository.findUserByEmail.mockResolvedValueOnce(null);
      repository.createUser.mockResolvedValueOnce({
        id: 'new-user-id',
        email: 'new@example.com',
        phone: null,
      } as any);
      repository.createPatient.mockResolvedValueOnce({
        id: 'new-patient-id',
      } as any);

      const result = await service.registerPatient({
        email: 'new@example.com',
        password: 'Password123!',
        givenName: 'New',
        familyName: 'Patient',
        cnic: '42101-1234567-1',
      });

      expect(result.userId).toBe('new-user-id');
      expect(result.message).toContain('code sent');
      expect(repository.createPatientIdentifier).toHaveBeenCalled();
      expect(repository.createVerificationCode).toHaveBeenCalled();
    });
  });

  describe('login', () => {
    it('should throw UnauthorizedException for unknown identifier', async () => {
      repository.findUserByEmail.mockResolvedValueOnce(null);

      await expect(
        service.login({
          identifier: 'unknown@example.com',
          password: 'AnyPassword123!',
        }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('should throw ForbiddenException if account is locked', async () => {
      const lockedUser = {
        ...mockUser,
        lockedUntil: new Date(Date.now() + 10 * 60 * 1000),
      };
      repository.findUserByEmail.mockResolvedValueOnce(lockedUser);

      await expect(
        service.login({
          identifier: 'test@example.com',
          password: 'CorrectPassword123!',
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should throw UnauthorizedException and increment counter on wrong password', async () => {
      repository.findUserByEmail.mockResolvedValueOnce(mockUser);

      await expect(
        service.login({
          identifier: 'test@example.com',
          password: 'WrongPassword!',
        }),
      ).rejects.toThrow(UnauthorizedException);

      expect(repository.incrementFailedLogin).toHaveBeenCalledWith(mockUser.id);
    });

    it('should issue tokens on correct credentials', async () => {
      repository.findUserByEmail.mockResolvedValueOnce(mockUser);
      repository.resetFailedLogin.mockResolvedValueOnce(mockUser);
      repository.createRefreshToken.mockResolvedValueOnce({} as any);

      const result = await service.login({
        identifier: 'test@example.com',
        password: 'CorrectPassword123!',
      });

      expect(result.accessToken).toBe('mock_access_token');
      expect(result.refreshToken).toBeDefined();
      expect(result.user.id).toBe(mockUser.id);
      expect(repository.resetFailedLogin).toHaveBeenCalledWith(mockUser.id);
    });
  });

  describe('verifyOtp', () => {
    it('should throw BadRequestException if no active OTP code found', async () => {
      repository.findActiveVerificationCode.mockResolvedValueOnce(null);

      await expect(
        service.verifyOtp({
          userId: mockUser.id,
          code: '123456',
          purpose: OtpPurpose.VERIFY_ACCOUNT,
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('refreshTokens', () => {
    it('should detect token replay and revoke lineage if already revoked', async () => {
      const revokedToken: any = {
        id: 'token-1',
        tokenHash: 'some_hash',
        familyId: 'family-123',
        revokedAt: new Date(),
        expiresAt: new Date(Date.now() + 100000),
      };
      repository.findRefreshTokenByHash.mockResolvedValueOnce(revokedToken);

      await expect(
        service.refreshTokens({
          refreshToken: 'any-token',
        }),
      ).rejects.toThrow(UnauthorizedException);

      expect(repository.revokeTokenFamily).toHaveBeenCalledWith('family-123');
    });
  });
});
