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
import { IdentifierType } from '@prisma/client';
import { AuthService } from './auth.service';
import { AuthRepository } from './auth.repository';
import { OtpPurpose, PractitionerCategoryDto } from './dto';
import { MailService } from '../mail/mail.service';

describe('AuthService', () => {
  let service: AuthService;
  let repository: jest.Mocked<AuthRepository>;
  let jwtService: jest.Mocked<JwtService>;
  let mailService: jest.Mocked<MailService>;

  const mockUser: any = {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'test@example.com',
    phone: '+923001234567',
    nationalityCode: 'PK',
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

  const mockPractitionerUser: any = {
    id: '33333333-3333-4333-8333-333333333333',
    email: 'doctor@example.com',
    phone: '+923009876543',
    nationalityCode: 'PK',
    passwordHash: '',
    role: 'practitioner',
    status: 'active',
    failedLoginCount: 0,
    lockedUntil: null,
    patient: null,
    practitioner: {
      id: '44444444-4444-4444-8444-444444444444',
      givenName: 'Dr. Tariq',
      familyName: 'Mahmood',
      registrationNumber: 'PMDC-12345',
      category: 'psychiatrist',
      registrationCountry: 'PK',
      verified: false,
      verificationStatus: 'pending',
    },
    organizationMembers: [
      {
        organizationId: 'org-doc-1',
        staffRole: 'owner',
        status: 'active',
        organization: {
          id: 'org-doc-1',
          name: 'Dr. Tariq Mahmood Practice',
          typeCode: 'clinic',
          status: 'pending',
          isIndividual: true,
        },
      },
    ],
  };

  beforeAll(async () => {
    const hash = await bcrypt.hash('CorrectPassword123!', 10);
    mockUser.passwordHash = hash;
    mockPractitionerUser.passwordHash = hash;
  });

  beforeEach(async () => {
    const mockRepo: Partial<jest.Mocked<AuthRepository>> = {
      transaction: jest.fn().mockImplementation((cb) =>
        cb({
          organization: {
            create: jest.fn().mockResolvedValue({ id: 'org-id-123' }),
          },
          organizationMember: {
            create: jest.fn().mockResolvedValue({ id: 'mem-id-123' }),
          },
          practitionerRole: {
            create: jest.fn().mockResolvedValue({ id: 'role-id-123' }),
          },
        }),
      ),
      findUserByEmail: jest.fn(),
      findUserByPhone: jest.fn(),
      findUserById: jest.fn(),
      createUser: jest.fn(),
      createPatient: jest.fn(),
      createPatientIdentifier: jest.fn(),
      findPatientIdentifierByLookupHash: jest.fn().mockResolvedValue(null),
      findPatientCnicIdentifier: jest.fn().mockResolvedValue(null),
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
      findOrCreateSystemOrganization: jest
        .fn()
        .mockResolvedValue('00000000-0000-4000-8000-000000000001'),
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
        if (key === 'app.security.cnicEncryptionKey') return '12345678901234567890123456789012';
        return defaultValue;
      }) as any,
    };

    const mockMail = {
      sendOtpEmail: jest.fn().mockResolvedValue({ success: true }),
      sendWelcomeEmail: jest.fn().mockResolvedValue({ success: true }),
      sendConsentNotification: jest.fn().mockResolvedValue({ success: true }),
      sendOrganizationStatusEmail: jest.fn().mockResolvedValue({ success: true }),
      sendSecurityAlertEmail: jest.fn().mockResolvedValue({ success: true }),
      sendPasswordChangedEmail: jest.fn().mockResolvedValue({ success: true }),
      sendEmail: jest.fn().mockResolvedValue({ success: true }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: AuthRepository, useValue: mockRepo },
        { provide: JwtService, useValue: mockJwt },
        { provide: ConfigService, useValue: mockConfig },
        { provide: MailService, useValue: mockMail },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    repository = module.get(AuthRepository);
    jwtService = module.get(JwtService);
    mailService = module.get(MailService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('registerPatient', () => {
    it('should throw ConflictException if user is already registered as a patient', async () => {
      repository.findUserByEmail.mockResolvedValueOnce(mockUser);

      await expect(
        service.registerPatient({
          email: 'test@example.com',
          password: 'Password123!',
          nationality_code: 'PK',
          givenName: 'Test',
          familyName: 'User',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('should throw BadRequestException if PK nationalId is not a valid CNIC format', async () => {
      await expect(
        service.registerPatient({
          email: 'invalid_cnic@example.com',
          password: 'Password123!',
          nationality_code: 'PK',
          nationalId: '12345',
          fullName: 'Test User',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should link patient profile when approved practitioner registers with valid password (Dual Role)', async () => {
      repository.findUserByEmail.mockResolvedValueOnce(mockPractitionerUser);
      repository.createPatient.mockResolvedValueOnce({ id: 'new-patient-id' } as any);
      repository.findUserById.mockResolvedValueOnce({
        ...mockPractitionerUser,
        practitioner: {
          ...mockPractitionerUser.practitioner,
          verified: true,
          verificationStatus: 'approved',
        },
        patient: { id: 'new-patient-id', givenName: 'Dr. Tariq', familyName: 'Mahmood' },
      });

      const result = await service.registerPatient({
        email: 'doctor@example.com',
        password: 'CorrectPassword123!',
        nationality_code: 'PK',
        fullName: 'Dr. Tariq Mahmood',
        cnic: '42101-1234567-1',
      });

      expect(result.userId).toBe(mockPractitionerUser.id);
      expect(result.roles).toContain('practitioner');
      expect(result.roles).toContain('patient');
      expect(result.message).toContain('linked successfully');
      expect(repository.createPatient).toHaveBeenCalled();
      expect(repository.createPatientIdentifier).toHaveBeenCalled();
    });

    it('should NOT grant practitioner role when pending practitioner links a patient profile', async () => {
      repository.findUserByEmail.mockResolvedValueOnce(mockPractitionerUser);
      repository.createPatient.mockResolvedValueOnce({ id: 'new-patient-id' } as any);
      repository.findUserById.mockResolvedValueOnce({
        ...mockPractitionerUser,
        patient: { id: 'new-patient-id', givenName: 'Dr. Tariq', familyName: 'Mahmood' },
      });

      const result = await service.registerPatient({
        email: 'doctor@example.com',
        password: 'CorrectPassword123!',
        nationality_code: 'PK',
        fullName: 'Dr. Tariq Mahmood',
      });

      expect(result.userId).toBe(mockPractitionerUser.id);
      expect(result.roles).toEqual(['patient']);
      expect(result.roles).not.toContain('practitioner');
    });

    it('should reject linking patient profile when existing practitioner provides wrong password', async () => {
      repository.findUserByEmail.mockResolvedValueOnce(mockPractitionerUser);

      await expect(
        service.registerPatient({
          email: 'doctor@example.com',
          password: 'WrongPassword!',
          nationality_code: 'PK',
          fullName: 'Dr. Tariq Mahmood',
        }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('should successfully register a new patient with PK CNIC and phone normalization', async () => {
      repository.findUserByEmail.mockResolvedValueOnce(null);
      repository.createUser.mockResolvedValueOnce({
        id: 'new-user-id',
        email: 'new@example.com',
        phone: '+923001234567',
        nationalityCode: 'PK',
      } as any);
      repository.createPatient.mockResolvedValueOnce({
        id: 'new-patient-id',
      } as any);

      const result = await service.registerPatient({
        email: 'new@example.com',
        phone: '03001234567',
        password: 'Password123!',
        nationality_code: 'PK',
        fullName: 'Ayesha Khan',
        cnic: '42101-1234567-1',
      });

      expect(result.userId).toBe('new-user-id');
      expect(result.roles).toEqual(['patient']);
      expect(result.message).toContain('code sent');
      expect(repository.createUser).toHaveBeenCalledWith(
        expect.objectContaining({
          phone: '+923001234567',
          nationalityCode: 'PK',
        }),
        expect.anything(),
      );
      expect(repository.createPatientIdentifier).toHaveBeenCalledTimes(2); // CNIC + Phone
      expect(repository.createPatientIdentifier).toHaveBeenCalledWith(
        expect.objectContaining({
          idType: IdentifierType.cnic,
          system: 'PK-CNIC',
          value: expect.stringMatching(/^v1:[0-9a-f]{24}:[0-9a-f]{32}:[0-9a-f]+$/),
          lookupHash: expect.any(String),
        }),
        expect.anything(),
      );
      expect(repository.createVerificationCode).toHaveBeenCalled();
    });

    it('should throw ConflictException if duplicate CNIC is already registered', async () => {
      repository.findUserByEmail.mockResolvedValueOnce(null);
      repository.findPatientIdentifierByLookupHash.mockResolvedValueOnce({
        id: 'existing-ident-id',
        patientId: 'other-patient-id',
      } as any);

      await expect(
        service.registerPatient({
          email: 'duplicate_cnic@example.com',
          password: 'Password123!',
          nationality_code: 'PK',
          fullName: 'Duplicate User',
          cnic: '42101-1234567-1',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('should securely decrypt patient CNIC when requested and authorized', async () => {
      const plainCnic = '4210112345671';
      const encKey = '12345678901234567890123456789012';
      const { encryptCnic } = await import('../../common/utils/cnic-crypto.util');
      const validEncrypted = encryptCnic(plainCnic, encKey);

      repository.findPatientCnicIdentifier.mockResolvedValueOnce({
        id: 'ident-id',
        patientId: 'patient-uuid',
        idType: IdentifierType.cnic,
        system: 'PK-CNIC',
        value: validEncrypted,
      } as any);

      const decrypted = await service.decryptPatientCnic('patient-uuid');
      expect(decrypted).toBe(plainCnic);

      // Legacy records cannot be decrypted and return null safely
      repository.findPatientCnicIdentifier.mockResolvedValueOnce({
        id: 'ident-legacy',
        patientId: 'patient-legacy',
        idType: IdentifierType.cnic_hash,
        system: 'PK-CNIC',
        value: '7276553b16bed447ada19d2d357b7b72a87524ec2e72d57bb387f8d80df77b06',
      } as any);

      const legacyResult = await service.decryptPatientCnic('patient-legacy');
      expect(legacyResult).toBeNull();
    });

    it('should successfully register foreign national with PASSPORT identifier', async () => {
      repository.findUserByEmail.mockResolvedValueOnce(null);
      repository.createUser.mockResolvedValueOnce({
        id: 'us-user-id',
        email: 'john@example.us',
        nationalityCode: 'US',
      } as any);
      repository.createPatient.mockResolvedValueOnce({
        id: 'us-patient-id',
      } as any);

      const result = await service.registerPatient({
        email: 'john@example.us',
        password: 'Password123!',
        nationality_code: 'US',
        fullName: 'John Doe',
        nationalId: 'P12345678',
      });

      expect(result.userId).toBe('us-user-id');
      expect(result.roles).toEqual(['patient']);
      expect(repository.createPatientIdentifier).toHaveBeenCalledWith(
        expect.objectContaining({
          system: 'PASSPORT',
          idType: 'passport',
        }),
        expect.anything(),
      );
    });
  });

  describe('registerPractitioner', () => {
    it('should throw ConflictException if user is already registered as a practitioner', async () => {
      repository.findUserByEmail.mockResolvedValueOnce(mockPractitionerUser);

      await expect(
        service.registerPractitioner({
          email: 'doctor@example.com',
          password: 'Password123!',
          nationality_code: 'PK',
          fullName: 'Dr. Tariq Mahmood',
          registrationNumber: 'PMDC-12345',
          category: PractitionerCategoryDto.psychiatrist,
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('should link practitioner profile when existing patient registers with valid password (Dual Role)', async () => {
      repository.findUserByEmail.mockResolvedValueOnce(mockUser);
      repository.createPractitioner.mockResolvedValueOnce({ id: 'new-doc-id' } as any);
      repository.findUserById.mockResolvedValueOnce({
        ...mockUser,
        practitioner: {
          id: 'new-doc-id',
          givenName: 'Test',
          familyName: 'User',
          registrationNumber: 'PMDC-99999',
          category: 'psychiatrist',
        },
      });

      const result = await service.registerPractitioner({
        email: 'test@example.com',
        password: 'CorrectPassword123!',
        nationality_code: 'PK',
        registrationNumber: 'PMDC-99999',
        category: PractitionerCategoryDto.psychiatrist,
        fullName: 'Test User',
      });

      expect(result.userId).toBe(mockUser.id);
      expect(result.roles).toEqual(['patient']);
      expect(result.roles).not.toContain('practitioner');
      expect(result.message).toContain('linked');
      expect(repository.createPractitioner).toHaveBeenCalled();
    });

    it('should successfully register a new practitioner without granting professional roles before admin approval', async () => {
      repository.findUserByEmail.mockResolvedValueOnce(null);
      repository.createUser.mockResolvedValueOnce({
        id: 'new-doc-id',
        email: 'newdoc@example.com',
        nationalityCode: 'PK',
      } as any);
      repository.createPractitioner.mockResolvedValueOnce({
        id: 'doc-profile-id',
      } as any);

      const result = await service.registerPractitioner({
        email: 'newdoc@example.com',
        password: 'Password123!',
        nationality_code: 'PK',
        registrationCountry: 'PK',
        fullName: 'Dr. Sarah Ahmed',
        registrationNumber: 'PMDC-54321',
        category: PractitionerCategoryDto.clinical_psychologist,
      });

      expect(result.userId).toBe('new-doc-id');
      expect(result.roles).toEqual([]);
      expect(repository.createPractitioner).toHaveBeenCalledWith(
        expect.objectContaining({
          registrationCountry: 'PK',
          verified: false,
          verificationStatus: 'pending',
        }),
        expect.anything(),
      );
    });
  });

  describe('login', () => {
    it('should throw UnauthorizedException for unknown identifier', async () => {
      repository.findUserByEmail.mockResolvedValueOnce(null);
      repository.findUserByPhone.mockResolvedValue(null);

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

    it('should issue tokens on correct credentials and return roles, nationality_code, fullName', async () => {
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
      expect(result.user.roles).toEqual(['patient']);
      expect(result.user.nationality_code).toBe('PK');
      expect(result.user.fullName).toBe('Test User');
      expect(repository.resetFailedLogin).toHaveBeenCalledWith(mockUser.id);
    });

    it('should block OTP-verified but unapproved practitioner from logging in', async () => {
      repository.findUserByEmail.mockResolvedValueOnce(mockPractitionerUser);

      await expect(
        service.login({
          identifier: 'doctor@example.com',
          password: 'CorrectPassword123!',
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should allow approved practitioner to log in with practitioner role and verification summary', async () => {
      const approvedDoc = {
        ...mockPractitionerUser,
        practitioner: {
          ...mockPractitionerUser.practitioner,
          verified: true,
          verificationStatus: 'approved',
        },
        organizationMembers: [
          {
            ...mockPractitionerUser.organizationMembers[0],
            organization: {
              ...mockPractitionerUser.organizationMembers[0].organization,
              status: 'verified',
            },
          },
        ],
      };
      repository.findUserByEmail.mockResolvedValueOnce(approvedDoc);
      repository.createRefreshToken.mockResolvedValueOnce({} as any);

      const result = await service.login({
        identifier: 'doctor@example.com',
        password: 'CorrectPassword123!',
      });

      expect(result.user.roles).toContain('practitioner');
      expect(result.user.roles).toContain('org_owner');
      expect(result.user.practitioner?.verified).toBe(true);
      expect(result.user.practitioner?.verificationStatus).toBe('approved');
    });

    it('should allow dual-role patient+pending practitioner to log in ONLY with patient role', async () => {
      const dualPending = {
        ...mockUser,
        practitioner: {
          id: 'doc-pending',
          givenName: 'Test',
          familyName: 'User',
          registrationNumber: 'PMDC-99999',
          category: 'psychiatrist',
          verified: false,
          verificationStatus: 'pending',
        },
      };
      repository.findUserByEmail.mockResolvedValueOnce(dualPending);
      repository.createRefreshToken.mockResolvedValueOnce({} as any);

      const result = await service.login({
        identifier: 'test@example.com',
        password: 'CorrectPassword123!',
      });

      expect(result.user.roles).toEqual(['patient']);
      expect(result.user.roles).not.toContain('practitioner');
      expect(result.user.practitioner?.verificationStatus).toBe('pending');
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

    it('should verify account and dispatch welcome email when code is valid', async () => {
      const crypto = require('crypto');
      const testCode = '654321';
      const codeHash = crypto.createHash('sha256').update(testCode).digest('hex');

      repository.findActiveVerificationCode.mockResolvedValueOnce({
        id: 'code-123',
        userId: mockUser.id,
        channel: 'email',
        purpose: 'verify_account',
        codeHash,
        attempts: 0,
        expiresAt: new Date(Date.now() + 60000),
      } as any);

      repository.findUserById.mockResolvedValueOnce(mockUser);

      const result = await service.verifyOtp({
        userId: mockUser.id,
        code: testCode,
        purpose: OtpPurpose.VERIFY_ACCOUNT,
      });

      expect(result.message).toContain('Account verified successfully');
      expect(repository.consumeVerificationCode).toHaveBeenCalledWith('code-123');
      expect(repository.updateUser).toHaveBeenCalledWith(mockUser.id, expect.objectContaining({ status: 'active' }));
      expect(mailService.sendWelcomeEmail).toHaveBeenCalledWith(
        mockUser.email,
        mockUser.patient.givenName,
        mockUser.role,
      );
    });
  });

  describe('forgotPassword', () => {
    it('should dispatch password reset OTP email when user exists with email', async () => {
      repository.findUserByEmail.mockResolvedValueOnce(mockUser);
      repository.createVerificationCode.mockResolvedValueOnce({ id: 'reset-code-1' } as any);

      const result = await service.forgotPassword({
        identifier: 'test@example.com',
      });

      expect(result.message).toContain('a password reset code has been sent');
      expect(repository.createVerificationCode).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: mockUser.id,
          purpose: 'reset_password',
          channel: 'email',
        }),
      );
      expect(mailService.sendOtpEmail).toHaveBeenCalledWith(
        mockUser.email,
        mockUser.patient.givenName,
        expect.any(String),
        'reset_password',
      );
    });

    it('should return anti-enumeration message without sending email when user does not exist', async () => {
      repository.findUserByEmail.mockResolvedValueOnce(null);

      const result = await service.forgotPassword({
        identifier: 'nonexistent@example.com',
      });

      expect(result.message).toContain('If an account exists with this email or phone');
      expect(repository.createVerificationCode).not.toHaveBeenCalled();
      expect(mailService.sendOtpEmail).not.toHaveBeenCalled();
    });
  });

  describe('resetPassword', () => {
    it('should reset password and dispatch password changed confirmation email', async () => {
      const crypto = require('crypto');
      const resetCode = '654321';
      const codeHash = crypto.createHash('sha256').update(resetCode).digest('hex');

      repository.findUserByEmail.mockResolvedValueOnce(mockUser);
      repository.findActiveVerificationCode.mockResolvedValueOnce({
        id: 'code-1',
        userId: mockUser.id,
        codeHash,
        attempts: 0,
        purpose: 'reset_password',
      } as any);
      repository.findUserById.mockResolvedValueOnce(mockUser);

      const result = await service.resetPassword({
        identifier: mockUser.email,
        code: resetCode,
        newPassword: 'NewPassword123!',
      });

      expect(result.message).toContain('Password reset successful');
      expect(repository.updateUser).toHaveBeenCalled();
      expect(repository.revokeAllUserTokens).toHaveBeenCalledWith(mockUser.id, expect.anything());
      expect(mailService.sendPasswordChangedEmail).toHaveBeenCalledWith(
        mockUser.email,
        'Test User',
      );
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
