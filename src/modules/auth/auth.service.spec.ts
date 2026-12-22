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
import { generateSync } from 'otplib';
import { encryptCnic, encryptSecret } from 'src/common/utils/cnic-crypto.util';
import * as crypto from 'crypto';
import { IdentifierType, UserRole } from '@prisma/client';
import { SessionPolicy } from './session-policy';
import { SessionService } from './session.service';
import { AuthService } from './auth.service';
import { AuthRepository } from './auth.repository';
import { OtpPurpose, PractitionerCategoryDto } from './dto';
import { MailService } from '../mail/mail.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';

describe('AuthService', () => {
  let service: AuthService;
  let repository: jest.Mocked<AuthRepository>;
  let mailService: jest.Mocked<MailService>;
  let auditService: jest.Mocked<AuditService>;
  let notificationsService: jest.Mocked<NotificationsService>;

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

  let mockTx: any;

  beforeEach(async () => {
    mockTx = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      user: { findFirst: jest.fn().mockResolvedValue(null) },
      practitioner: { findFirst: jest.fn().mockResolvedValue(null) },
      organization: { create: jest.fn().mockResolvedValue({ id: 'org-id-123' }) },
      organizationMember: { create: jest.fn().mockResolvedValue({ id: 'mem-id-123' }) },
      practitionerRole: { create: jest.fn().mockResolvedValue({ id: 'role-id-123' }) },
    };

    const mockRepo: Partial<jest.Mocked<AuthRepository>> = {
      transaction: jest.fn().mockImplementation((cb) => cb(mockTx)),
      findUserByEmail: jest.fn(),
      findUserByPhone: jest.fn(),
      findUserById: jest.fn(),
      findUserByCnicHash: jest.fn(),
      findPractitionerByRegistrationNumber: jest.fn().mockResolvedValue(null),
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
      revokeAllUserTokens: jest.fn(),
      withSessionLock: jest.fn(),
      createVerificationCode: jest.fn(),
      findActiveVerificationCode: jest.fn(),
      incrementVerificationCodeAttempts: jest.fn(),
      consumeVerificationCode: jest.fn(),
      invalidateActiveVerificationCodes: jest.fn(),
      confirmExistingContactVerification: jest.fn(),
      findPendingContactChange: jest.fn().mockResolvedValue(null),
      cleanupExpiredPendingRegistrations: jest.fn().mockResolvedValue({ count: 0 }),
      consumeRegistrationRateLimit: jest.fn().mockResolvedValue({ attempts: 1 }),
      createPendingRegistration: jest.fn(),
      deleteStalePendingRegistrationsForIdentity: jest.fn().mockResolvedValue(undefined),
      findPendingRegistrationById: jest.fn(),
      findLatestPendingRegistrationByIdentifier: jest.fn(),
      incrementPendingRegistrationAttempts: jest.fn(),
      rotatePendingRegistrationOtp: jest.fn(),
      claimPendingRegistration: jest.fn().mockResolvedValue(true),
      findOrCreateSystemOrganization: jest
        .fn()
        .mockResolvedValue('00000000-0000-4000-8000-000000000001'),
      saveDeviceToken: jest.fn(),
      createMfaChallenge: jest.fn(),
      findMfaChallengeById: jest.fn(),
      setMfaChallengePendingSecret: jest.fn(),
      incrementMfaChallengeAttempts: jest.fn(),
      consumeMfaChallenge: jest.fn().mockResolvedValue(true),
      consumeMfaTotpStep: jest.fn().mockResolvedValue(false),
      replaceMfaRecoveryCodes: jest.fn(),
      consumeMfaRecoveryCode: jest.fn(),
      createApplicationSession: jest.fn().mockResolvedValue({ id: 'app-sess-1' } as any),
      findActiveApplicationSession: jest.fn(),
      revokeApplicationSession: jest.fn(),
      revokeAllUserApplicationSessions: jest.fn(),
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

    const mockAudit = {
      log: jest.fn().mockResolvedValue({}),
      logInTransaction: jest.fn().mockResolvedValue({}),
    };

    const mockNotifications = {
      sendSmsOtp: jest.fn().mockResolvedValue({ success: true, simulated: true }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        SessionPolicy,
        SessionService,
        { provide: AuthRepository, useValue: mockRepo },
        { provide: JwtService, useValue: mockJwt },
        { provide: ConfigService, useValue: mockConfig },
        { provide: MailService, useValue: mockMail },
        { provide: AuditService, useValue: mockAudit },
        { provide: NotificationsService, useValue: mockNotifications },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    repository = module.get(AuthRepository);
    mailService = module.get(MailService);
    auditService = module.get(AuditService);
    notificationsService = module.get(NotificationsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('getProfile identity masking', () => {
    it('returns a masked CNIC for the patient profile, never the full value', async () => {
      const identity = '3520212345671';
      repository.findUserById.mockResolvedValueOnce({
        ...mockUser,
        patient: {
          ...mockUser.patient,
          identifiers: [
            {
              idType: IdentifierType.cnic,
              verifiedStatus: 'verified',
              value: identity,
            },
          ],
        },
      } as any);

      const profile = await service.getProfile(mockUser.id, 'patient');

      expect(profile.identityNumberMasked).toBe('*****-*******-1');
      expect(JSON.stringify(profile)).not.toContain(identity);
    });

    it('returns a masked CNIC for the practitioner profile', async () => {
      const identity = '3520212345671';
      repository.findUserById.mockResolvedValueOnce({
        ...mockPractitionerUser,
        practitioner: {
          ...mockPractitionerUser.practitioner,
          nationalIdEncrypted: encryptCnic(
            identity,
            '12345678901234567890123456789012',
          ),
          nationalIdType: IdentifierType.cnic,
        },
      } as any);

      const profile = await service.getProfile(mockPractitionerUser.id, 'practitioner');

      expect(profile.identityNumberMasked).toBe('*****-*******-1');
      expect(JSON.stringify(profile)).not.toContain(identity);
    });

    it('shows only the last four passport characters in the patient profile', async () => {
      const identity = 'AB1234567';
      repository.findUserById.mockResolvedValueOnce({
        ...mockUser,
        patient: {
          ...mockUser.patient,
          identifiers: [
            {
              idType: IdentifierType.passport,
              verifiedStatus: 'verified',
              value: identity,
            },
          ],
        },
      } as any);

      const profile = await service.getProfile(mockUser.id, 'patient');

      expect(profile.identityNumberMasked).toBe('*****4567');
      expect(JSON.stringify(profile)).not.toContain(identity);
    });

    it('does not expose malformed short passport identifiers', async () => {
      repository.findUserById.mockResolvedValueOnce({
        ...mockUser,
        patient: {
          ...mockUser.patient,
          identifiers: [
            {
              idType: IdentifierType.passport,
              verifiedStatus: 'verified',
              value: 'AB12',
            },
          ],
        },
      } as any);

      const profile = await service.getProfile(mockUser.id, 'patient');

      expect(profile.identityNumberMasked).toBe('****');
      expect(JSON.stringify(profile)).not.toContain('AB12');
    });

    it('masks a verified foreign national ID without exposing its plain value', async () => {
      repository.findUserById.mockResolvedValueOnce({
        ...mockUser,
        patient: {
          ...mockUser.patient,
          identifiers: [
            {
              idType: IdentifierType.foreign_national_id,
              verifiedStatus: 'verified',
              value: encryptSecret('AB12CD34', '12345678901234567890123456789012'),
              issuingCountry: 'GB',
            },
          ],
        },
      } as any);

      const profile = await service.getProfile(mockUser.id, 'patient');

      expect(profile.identityNumberMasked).toBe('****CD34');
      expect(JSON.stringify(profile)).not.toContain('AB12CD34');
    });

    it('returns adminProfile.fullName and fullName for admin accounts and null when unset', async () => {
      repository.findUserById.mockResolvedValueOnce({
        id: 'admin-user-1',
        role: UserRole.admin,
        status: 'active',
        email: 'admin@test.local',
        phone: null,
        nationalityCode: 'PK',
        patient: null,
        practitioner: null,
        organizationMembers: [],
        adminProfile: {
          id: 'admin-prof-1',
          fullName: 'HealthDastaan Admin',
          department: 'Security',
          isSuperAdmin: true,
        },
      } as any);

      const profile = await service.getProfile('admin-user-1', 'admin');
      expect(profile.fullName).toBe('HealthDastaan Admin');
      expect((profile as any).adminProfile).toEqual({
        fullName: 'HealthDastaan Admin',
        department: 'Security',
        isSuperAdmin: true,
      });

      repository.findUserById.mockResolvedValueOnce({
        id: 'admin-user-2',
        role: UserRole.admin,
        status: 'active',
        email: 'legacy.admin@test.local',
        phone: null,
        nationalityCode: 'PK',
        patient: null,
        practitioner: null,
        organizationMembers: [],
        adminProfile: {
          id: 'admin-prof-2',
          fullName: null,
          department: null,
          isSuperAdmin: false,
        },
      } as any);

      const unsetProfile = await service.getProfile('admin-user-2', 'admin');
      expect(unsetProfile.fullName).toBeNull();
      expect((unsetProfile as any).adminProfile.fullName).toBeNull();
    });
  });

  describe('revealOwnIdentity', () => {
    it('requires the current password and audits a successful one-time reveal', async () => {
      const identity = '3520212345671';
      repository.findUserById.mockResolvedValueOnce({
        ...mockUser,
        patient: {
          ...mockUser.patient,
          identifiers: [
            {
              idType: IdentifierType.cnic,
              verifiedStatus: 'verified',
              value: encryptCnic(identity, '12345678901234567890123456789012'),
              issuingCountry: 'PK',
            },
          ],
        },
      } as any);

      await expect(
        service.revealOwnIdentity(mockUser.id, 'patient', {
          currentPassword: 'WrongPassword123!',
        }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          errorCode: 'IDENTITY_RECONFIRMATION_REQUIRED',
        }),
      });

      repository.findUserById.mockResolvedValueOnce({
        ...mockUser,
        patient: {
          ...mockUser.patient,
          identifiers: [
            {
              idType: IdentifierType.cnic,
              verifiedStatus: 'verified',
              value: encryptCnic(identity, '12345678901234567890123456789012'),
              issuingCountry: 'PK',
            },
          ],
        },
      } as any);

      await expect(
        service.revealOwnIdentity(mockUser.id, 'patient', {
          currentPassword: 'CorrectPassword123!',
        }),
      ).resolves.toEqual({
        identityType: IdentifierType.cnic,
        issuingCountry: 'PK',
        value: '35202-1234567-1',
      });
      expect(auditService.log).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: mockUser.id,
          actionCode: 'IDENTITY_REVEALED',
          resourceType: 'identity',
        }),
      );
      expect(JSON.stringify(auditService.log.mock.calls)).not.toContain(identity);
    });

    it('reveals a passport with its issuing country and never stores the number in the audit', async () => {
      repository.findUserById.mockResolvedValueOnce({
        ...mockUser,
        patient: {
          ...mockUser.patient,
          identifiers: [
            {
              idType: IdentifierType.passport,
              verifiedStatus: 'verified',
              value: encryptSecret('AB12CD34', '12345678901234567890123456789012'),
              issuingCountry: 'GB',
            },
          ],
        },
      } as any);

      await expect(
        service.revealOwnIdentity(mockUser.id, 'patient', {
          currentPassword: 'CorrectPassword123!',
        }),
      ).resolves.toEqual({
        identityType: IdentifierType.passport,
        issuingCountry: 'GB',
        value: 'AB12CD34',
      });
      expect(JSON.stringify(auditService.log.mock.calls)).not.toContain('AB12CD34');
    });

    it('denies reveal for a non-identity role', async () => {
      repository.findUserById.mockResolvedValueOnce({ ...mockUser } as any);
      await expect(
        service.revealOwnIdentity(mockUser.id, 'org_staff', {
          currentPassword: 'CorrectPassword123!',
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(auditService.log).not.toHaveBeenCalled();
    });

    it('fails closed when identity reveal auditing is unavailable', async () => {
      repository.findUserById.mockResolvedValueOnce({
        ...mockUser,
        patient: {
          ...mockUser.patient,
          identifiers: [
            {
              idType: IdentifierType.cnic,
              verifiedStatus: 'verified',
              value: encryptCnic('3520212345671', '12345678901234567890123456789012'),
              issuingCountry: 'PK',
            },
          ],
        },
      } as any);
      (auditService.log as jest.Mock).mockRejectedValueOnce(new Error('audit unavailable'));

      await expect(
        service.revealOwnIdentity(mockUser.id, 'patient', {
          currentPassword: 'CorrectPassword123!',
        }),
      ).rejects.toThrow();
    });
  });

  describe('registerPatient (OTP-first)', () => {
    it('should return a field-specific email conflict without exposing the existing account', async () => {
      repository.findUserByEmail.mockResolvedValueOnce(mockUser);

      await expect(
        service.registerPatient({
          email: 'test@example.com',
          phone: '03001234560',
          gender: 'male',
          dob: '1990-01-01',
          password: 'Password123!',
          nationality_code: 'PK',
          givenName: 'Test',
          familyName: 'User',
        }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          errorCode: 'EMAIL_ALREADY_REGISTERED',
          field: 'email',
          message: expect.stringContaining('Sign in or reset your password'),
        }),
      });
    });

    it('should identify a duplicate phone without exposing the existing account', async () => {
      repository.findUserByEmail.mockResolvedValueOnce(null);
      repository.findUserByPhone.mockResolvedValueOnce(mockUser);

      await expect(
        service.registerPatient({
          email: 'new@example.com',
          phone: '+923001234567',
          gender: 'male',
          dob: '1990-01-01',
          password: 'Password123!',
          nationality_code: 'PK',
          fullName: 'New User',
        }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          errorCode: 'PHONE_ALREADY_REGISTERED',
          field: 'phone',
          message: expect.stringContaining('Sign in or reset your password'),
        }),
      });
    });

    it('should throw BadRequestException if PK nationalId is not a valid CNIC format', async () => {
      await expect(
        service.registerPatient({
          email: 'invalid_cnic@example.com',
          phone: '03001234561',
          gender: 'male',
          dob: '1990-01-01',
          password: 'Password123!',
          nationality_code: 'PK',
          nationalId: '12345',
          fullName: 'Test User',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should stage pending_registrations challenge WITHOUT creating permanent User/Patient before OTP', async () => {
      repository.findUserByEmail.mockResolvedValueOnce(null);
      repository.createPendingRegistration.mockResolvedValueOnce({
        id: 'challenge-uuid-1',
        email: 'new@example.com',
        phone: '+923001234567',
      } as any);

      const result = await service.registerPatient({
        email: 'new@example.com',
        phone: '03001234567',
        gender: 'female',
        dob: '1995-05-15',
        password: 'Password123!',
        nationality_code: 'PK',
        fullName: 'Ayesha Khan',
        cnic: '42101-1234567-1',
      });

      expect(result.userId).toBe('challenge-uuid-1');
      expect(result.challengeId).toBe('challenge-uuid-1');
      expect(result.roles).toEqual(['patient']);
      expect(repository.cleanupExpiredPendingRegistrations).toHaveBeenCalled();
      expect(repository.createPendingRegistration).toHaveBeenCalledWith(
        expect.objectContaining({
          registrationType: UserRole.patient,
          phone: '+923001234567',
          cnicLookupHash: expect.stringMatching(/^[0-9a-f]{64}$/),
          payloadJson: expect.objectContaining({
            nationalityCode: 'PK',
            nationalId: expect.stringMatching(/^v1:[0-9a-f]{24}:[0-9a-f]{32}:[0-9a-f]+$/),
          }),
        }),
        expect.anything(),
      );
      expect(repository.createUser).not.toHaveBeenCalled();
      expect(repository.createPatient).not.toHaveBeenCalled();
      expect(repository.createPatientIdentifier).not.toHaveBeenCalled();
    });

    it('should return the national-ID duplicate message if CNIC belongs to an active patient', async () => {
      repository.findUserByEmail.mockResolvedValueOnce(null);
      repository.findPatientIdentifierByLookupHash.mockResolvedValueOnce({
        id: 'existing-ident-id',
        patientId: 'other-patient-id',
        patient: { id: 'other-patient-id', userId: 'other-user-id' },
      } as any);

      await expect(
        service.registerPatient({
          email: 'duplicate_cnic@example.com',
          phone: '03001234562',
          gender: 'male',
          dob: '1992-03-10',
          password: 'Password123!',
          nationality_code: 'PK',
          fullName: 'Duplicate User',
          cnic: '42101-1234567-1',
        }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          errorCode: 'NATIONAL_ID_ALREADY_REGISTERED',
          field: 'nationalId',
          message: expect.stringContaining(
            'This CNIC or passport is already registered. Sign in or reset your password.',
          ),
        }),
      });
    });

    it('should return the national-ID duplicate code for a matching passport hash', async () => {
      repository.findUserByEmail.mockResolvedValueOnce(null);
      repository.findPatientIdentifierByLookupHash.mockResolvedValueOnce({
        id: 'existing-passport-ident',
        patientId: 'other-patient-id',
        patient: { id: 'other-patient-id', userId: 'other-user-id' },
      } as any);

      await expect(
        service.registerPatient({
          email: 'passport@example.com',
          phone: '+923001234568',
          gender: 'female',
          dob: '1990-01-01',
          password: 'Password123!',
          nationality_code: 'US',
          fullName: 'Passport User',
          nationalId: 'AB1234567',
          nationalIdIssuingCountry: 'US',
        }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          errorCode: 'NATIONAL_ID_ALREADY_REGISTERED',
          field: 'nationalId',
          message: expect.stringContaining('CNIC or passport'),
        }),
      });
    });

    it('should allow an organization-created unclaimed patient record to continue to the claim flow', async () => {
      repository.findUserByEmail.mockResolvedValueOnce(null);
      repository.findPatientIdentifierByLookupHash.mockResolvedValueOnce({
        id: 'unclaimed-ident',
        patientId: 'unclaimed-patient',
        patient: { id: 'unclaimed-patient', userId: null },
      } as any);
      repository.createPendingRegistration.mockResolvedValueOnce({
        id: 'claim-challenge',
        email: 'claim@example.com',
        phone: '+923001234569',
      } as any);

      const result = await service.registerPatient({
        email: 'claim@example.com',
        phone: '+923001234569',
        gender: 'female',
        dob: '1990-01-01',
        password: 'Password123!',
        nationality_code: 'PK',
        fullName: 'Claim User',
        cnic: '42101-1234567-1',
      });

      expect(result.challengeId).toBe('claim-challenge');
      expect(repository.createPendingRegistration).toHaveBeenCalled();
      expect(repository.createUser).not.toHaveBeenCalled();
    });

    it('should rate-limit registration checks and audit the hit without raw identifiers', async () => {
      repository.consumeRegistrationRateLimit.mockResolvedValueOnce({ attempts: 6 } as any);

      await expect(
        service.registerPatient(
          {
            email: 'limited@example.com',
            phone: '+923001234570',
            gender: 'female',
            dob: '1990-01-01',
            password: 'Password123!',
            nationality_code: 'PK',
            fullName: 'Limited User',
          },
          '192.0.2.45',
        ),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ errorCode: 'RATE_LIMITED' }),
      });

      expect(auditService.log).toHaveBeenCalledWith(
        expect.objectContaining({
          actionCode: 'REGISTRATION_DUPLICATE_ATTEMPT',
          metadata: expect.not.objectContaining({
            email: 'limited@example.com',
            phone: '+923001234570',
          }),
        }),
      );
      expect(repository.createPendingRegistration).not.toHaveBeenCalled();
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
    });
  });

  describe('registerPractitioner & addPractitionerRole', () => {
    it('should stage practitioner challenge WITHOUT creating permanent User/Practitioner/Org before OTP', async () => {
      repository.findUserByEmail.mockResolvedValueOnce(null);
      repository.createPendingRegistration.mockResolvedValueOnce({
        id: 'prac-challenge-1',
        email: 'newdoc@example.com',
      } as any);

      const result = await service.registerPractitioner({
        email: 'newdoc@example.com',
        phone: '+923001112233',
        password: 'Password123!',
        nationality_code: 'PK',
        registrationCountry: 'PK',
        fullName: 'Dr. Sarah Ahmed',
        registrationNumber: 'PMDC-54321',
        category: PractitionerCategoryDto.clinical_psychologist,
      });

      expect(result.userId).toBe('prac-challenge-1');
      expect(result.roles).toEqual([]);
      expect(repository.createPendingRegistration).toHaveBeenCalledWith(
        expect.objectContaining({
          registrationType: UserRole.practitioner,
          registrationNumber: 'PMDC-54321',
        }),
        expect.anything(),
      );
      expect(repository.createUser).not.toHaveBeenCalled();
      expect(repository.createPractitioner).not.toHaveBeenCalled();
    });

    it('should reject duplicate PMDC registration number on practitioner registration', async () => {
      repository.findPractitionerByRegistrationNumber.mockResolvedValueOnce({
        id: 'existing-doc',
        registrationNumber: 'PMDC-12345',
      } as any);

      await expect(
        service.registerPractitioner({
          email: 'another@example.com',
          phone: '+923001112234',
          password: 'Password123!',
          nationality_code: 'PK',
          fullName: 'Dr. Another',
          registrationNumber: 'PMDC-12345',
          category: PractitionerCategoryDto.psychiatrist,
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('should reject public unauthenticated practitioner registration for existing account (require authorized workflow)', async () => {
      repository.findUserByEmail.mockResolvedValueOnce(mockUser);

      await expect(
        service.registerPractitioner({
          email: 'test@example.com',
          phone: '+923001112235',
          password: 'CorrectPassword123!',
          nationality_code: 'PK',
          registrationNumber: 'PMDC-99999',
          category: PractitionerCategoryDto.psychiatrist,
          fullName: 'Test User',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('should allow verified patient to add practitioner role via authorized workflow without activating practitioner role before admin approval', async () => {
      repository.findUserById
        .mockResolvedValueOnce(mockUser)
        .mockResolvedValueOnce({
          ...mockUser,
          practitioner: { id: 'new-doc-id', verificationStatus: 'pending' },
        });
      repository.createPractitioner.mockResolvedValueOnce({
        id: 'new-doc-id',
        verificationStatus: 'pending',
      } as any);

      const res = await service.addPractitionerRole(mockUser.id, {
        registrationNumber: 'PMDC-77777',
        category: PractitionerCategoryDto.general_physician,
      });

      expect(res.practitionerId).toBe('new-doc-id');
      expect(res.verificationStatus).toBe('pending');
      expect(res.roles).toEqual(['patient']);
      // Reference rows are RLS-protected; the role-addition transaction sets system context
      const contextCall = mockTx.$executeRaw.mock.calls[0];
      expect(contextCall[0].join('')).toContain("set_config('app.system_context', 'true', true)");
    });
  });

  describe('verifyOtp & resendOtp', () => {
    it('creates permanent patient records only after both registration channels verify', async () => {
      const code = '123456';
      const codeHash = crypto.createHash('sha256').update(code).digest('hex');
      const challengeId = '99999999-9999-4999-8999-999999999999';
      const expiresAt = new Date(Date.now() + 60000);
      const challenge = {
        id: challengeId,
        registrationType: UserRole.patient,
        email: 'two-channel@example.com',
        phone: '+923001112233',
        channel: 'phone',
        codeHash,
        cnicLookupHash: null,
        phoneCodeHash: codeHash,
        emailCodeHash: codeHash,
        phoneExpiresAt: expiresAt,
        emailExpiresAt: expiresAt,
        phoneAttempts: 0,
        emailAttempts: 0,
        phoneVerifiedAt: null,
        emailVerifiedAt: null,
        attempts: 0,
        expiresAt,
        consumedAt: null,
        payloadJson: {
          givenName: 'Sara',
          familyName: 'Khan',
          dob: '1990-01-01',
          gender: 'female',
          nationalityCode: 'PK',
          passwordHash: 'hashed_pw',
          nationalId: null,
          isPk: true,
        },
      } as any;
      const phoneVerified = { ...challenge, phoneVerifiedAt: new Date() };
      const bothVerified = {
        ...phoneVerified,
        emailVerifiedAt: new Date(),
      };
      const makeVerificationTransaction = (before: any, after: any) => ({
        $executeRaw: jest.fn().mockResolvedValue(1),
        pendingRegistration: {
          findUnique: jest.fn().mockResolvedValueOnce(before).mockResolvedValueOnce(after),
          update: jest.fn().mockResolvedValue({}),
        },
      });
      const finalizationTransaction = {
        $executeRaw: jest.fn().mockResolvedValue(1),
        pendingRegistration: { findUnique: jest.fn().mockResolvedValue(bothVerified) },
        user: { findFirst: jest.fn().mockResolvedValue(null) },
        patientIdentifier: { findFirst: jest.fn().mockResolvedValue(null) },
      };
      const transactions = [
        makeVerificationTransaction(challenge, phoneVerified),
        makeVerificationTransaction(phoneVerified, bothVerified),
        finalizationTransaction,
      ];

      repository.findPendingRegistrationById.mockResolvedValue(challenge);
      repository.transaction.mockImplementation((callback: any) => callback(transactions.shift()));
      repository.claimPendingRegistration.mockResolvedValue(true);
      repository.createUser.mockResolvedValue({
        id: challengeId,
        email: challenge.email,
        role: UserRole.patient,
      } as any);
      repository.createPatient.mockResolvedValue({ id: 'patient-id' } as any);
      repository.createPatientIdentifier.mockResolvedValue({ id: 'identifier-id' } as any);
      repository.findOrCreateSystemOrganization.mockResolvedValue('system-org-id');

      const phoneResult = await service.verifyOtp({
        challengeId,
        code,
        channel: 'phone',
        purpose: OtpPurpose.VERIFY_ACCOUNT,
      });

      expect(phoneResult.unverifiedChannels).toEqual(['email']);
      expect(repository.createUser).not.toHaveBeenCalled();

      const emailResult = await service.verifyOtp({
        challengeId,
        code,
        channel: 'email',
        purpose: OtpPurpose.VERIFY_ACCOUNT,
      });

      expect(emailResult.roles).toEqual(['patient']);
      expect(emailResult.message).toContain('activated successfully');
      expect(repository.createUser).toHaveBeenCalledTimes(1);
      expect(repository.createPatient).toHaveBeenCalledTimes(1);
      expect(repository.createPatientIdentifier).toHaveBeenCalledWith(
        expect.objectContaining({ idType: IdentifierType.phone, verifiedStatus: 'verified' }),
        finalizationTransaction,
      );
    });

    it('should leave the account uncreated after only one registration channel is verified', async () => {
      const code = '123456';
      const codeHash = crypto.createHash('sha256').update(code).digest('hex');
      const challengeId = '99999999-9999-4999-8999-999999999999';
      const challenge = {
        id: challengeId,
        registrationType: UserRole.patient,
        email: 'otp@example.com',
        phone: '+923001112233',
        cnicLookupHash: 'abc123hash',
        phoneCodeHash: codeHash,
        emailCodeHash: 'different-channel-hash',
        phoneExpiresAt: new Date(Date.now() + 60000),
        emailExpiresAt: new Date(Date.now() + 60000),
        phoneAttempts: 0,
        emailAttempts: 0,
        phoneVerifiedAt: null,
        emailVerifiedAt: null,
        attempts: 0,
        expiresAt: new Date(Date.now() + 60000),
        consumedAt: null,
        payloadJson: {
          givenName: 'Sara',
          familyName: 'Khan',
          dob: null,
          gender: 'female',
          nationalityCode: 'PK',
          passwordHash: 'hashed_pw',
          nationalId: 'v1:enc_cnic',
          isPk: true,
        },
      } as any;
      repository.findPendingRegistrationById.mockResolvedValueOnce(challenge);
      const transactionClient: any = {
        $executeRaw: jest.fn().mockResolvedValue(1),
        pendingRegistration: {
          findUnique: jest
            .fn()
            .mockResolvedValueOnce(challenge)
            .mockResolvedValueOnce({ ...challenge, phoneVerifiedAt: new Date() }),
          update: jest.fn().mockResolvedValue({}),
        },
      };
      repository.transaction.mockImplementationOnce((callback: any) => callback(transactionClient));

      const res = await service.verifyOtp({
        userId: challengeId,
        code,
        channel: 'phone',
        purpose: OtpPurpose.VERIFY_ACCOUNT,
      });

      expect(res.userId).toBe(challengeId);
      expect(res.unverifiedChannels).toEqual(['email']);
      expect(repository.claimPendingRegistration).not.toHaveBeenCalled();
      expect(repository.createUser).not.toHaveBeenCalled();
      expect(repository.createPatient).not.toHaveBeenCalled();
      expect(repository.createPatientIdentifier).not.toHaveBeenCalled();
    });

    it('should still verify legacy pending_verification user via VerificationCode', async () => {
      const testCode = '654321';
      const codeHash = crypto.createHash('sha256').update(testCode).digest('hex');

      repository.findPendingRegistrationById.mockResolvedValueOnce(null);
      repository.findActiveVerificationCode.mockResolvedValueOnce({
        id: 'code-123',
        userId: mockUser.id,
        channel: 'email',
        purpose: 'verify_account',
        codeHash,
        attempts: 0,
        expiresAt: new Date(Date.now() + 60000),
      } as any);
      repository.findUserById.mockResolvedValue(mockUser);

      const result = await service.verifyOtp({
        userId: mockUser.id,
        code: testCode,
        channel: 'email',
        purpose: OtpPurpose.VERIFY_ACCOUNT,
      });

      expect(result.message).toContain('Account verified successfully');
      expect(repository.consumeVerificationCode).toHaveBeenCalledWith('code-123');
      expect(mailService.sendWelcomeEmail).toHaveBeenCalled();
    });

    it('should return identical anti-enumeration response for resendOtp and rotate codeHash', async () => {
      repository.findLatestPendingRegistrationByIdentifier.mockResolvedValueOnce(null);
      repository.findUserByEmail.mockResolvedValueOnce(null);

      const unknownRes = await service.resendOtp({
        identifier: 'nobody@example.com',
        channel: 'email',
        purpose: OtpPurpose.VERIFY_ACCOUNT,
      });

      repository.findLatestPendingRegistrationByIdentifier.mockResolvedValueOnce({
        id: 'pending-1',
        email: 'pending@example.com',
        emailCodeHash: 'previous-email-hash',
        emailLastSentAt: new Date(Date.now() - 61000),
        payloadJson: { givenName: 'Pending' },
      } as any);

      const knownRes = await service.resendOtp({
        identifier: 'pending@example.com',
        channel: 'email',
        purpose: OtpPurpose.VERIFY_ACCOUNT,
      });

      expect(unknownRes).toEqual(knownRes);
      expect(repository.rotatePendingRegistrationOtp).toHaveBeenCalledWith(
        'pending-1',
        'email',
        expect.stringMatching(/^[0-9a-f]{64}$/),
        expect.any(Date),
      );
    });
  });

  describe('practitioner reference profile completion', () => {
    const category = {
      active: true,
      qualifications: [{ qualificationCode: 'approved-qualification' }],
      specializations: [{ specializationCode: 'approved-specialization' }],
    };
    const legacy = {
      ...mockPractitionerUser.practitioner,
      category: 'legacy-category',
      categoryReferenceCode: null,
      qualification: 'Legacy qualification',
      registrationAuthority: 'PMDC',
      registrationNumber: '1234-P',
      verificationStatus: 'approved',
      credentials: [{ id: 'credential-1' }],
      roles: [{ isActive: true, feeAmount: 0, specialtyCode: 'legacy-specialty', organization: { address: 'Clinic' } }],
    };
    const mapped = {
      ...legacy,
      category: null,
      qualification: null,
      categoryReferenceCode: 'mapped-category',
      categoryReference: category,
      qualifications: category.qualifications,
      specializations: category.specializations,
      roles: [{ ...legacy.roles[0], specialtyCode: null }],
    };

    it.each([
      ['unmapped legacy data', legacy, []],
      ['active and compatible reference data', mapped, []],
      ['an inactive category', { ...mapped, categoryReference: { ...category, active: false } }, ['category']],
      ['incompatible references despite valid legacy fields', {
        ...mapped,
        category: legacy.category,
        qualification: legacy.qualification,
        roles: legacy.roles,
        qualifications: [{ qualificationCode: 'different' }],
        specializations: [{ specializationCode: 'different' }],
      }, ['qualification', 'specialization']],
    ] as const)('checks %s without changing profile response fields', async (_label, practitioner, missingFields) => {
      repository.findUserById.mockResolvedValueOnce({
        ...mockPractitionerUser,
        phoneVerifiedAt: new Date(),
        emailVerifiedAt: new Date(),
        practitioner,
      } as any);
      const result = await service.getProfile(mockPractitionerUser.id, 'practitioner');
      expect(result.profile).toEqual({
        status: missingFields.length ? 'incomplete' : 'complete',
        missingFields,
      });
    });
  });

  describe('login & switchRole', () => {
    it('allows an active legacy account to sign in and verify its missing email', async () => {
      const legacyUser = {
        ...mockUser,
        phoneVerifiedAt: new Date(),
        emailVerifiedAt: null,
        patient: {
          ...mockUser.patient,
          dob: new Date('1998-05-15'),
          gender: 'female',
          identifiers: [{ idType: IdentifierType.cnic, verifiedStatus: 'verified' }],
        },
      };
      repository.findUserByEmail.mockResolvedValueOnce(legacyUser);
      repository.createRefreshToken.mockResolvedValueOnce({} as any);

      const loginResult = await service.login({
        identifier: legacyUser.email,
        password: 'CorrectPassword123!',
      });

      expect(loginResult.accessToken).toBe('mock_access_token');
      expect(loginResult.user?.unverifiedChannels).toEqual(['email']);
      expect(loginResult.user?.profile).toMatchObject({
        status: 'incomplete',
        missingFields: expect.arrayContaining(['verified_email']),
      });

      const updatedUser = { ...legacyUser, emailVerifiedAt: new Date() };
      repository.findUserById
        .mockResolvedValueOnce(legacyUser)
        .mockResolvedValueOnce(legacyUser)
        .mockResolvedValueOnce(updatedUser);
      repository.findActiveVerificationCode.mockResolvedValueOnce(null);

      await service.startContactVerification(legacyUser.id, { channel: 'email' });
      const emailOtp = mailService.sendOtpEmail.mock.calls[0][2];
      repository.findActiveVerificationCode.mockResolvedValueOnce({
        id: 'legacy-email-code',
        codeHash: crypto.createHash('sha256').update(emailOtp).digest('hex'),
        attempts: 0,
        expiresAt: new Date(Date.now() + 60000),
      } as any);
      repository.confirmExistingContactVerification.mockResolvedValueOnce({
        status: 'success',
      } as any);

      const verificationResult = await service.confirmContactVerification(legacyUser.id, {
        channel: 'email',
        code: emailOtp,
      });

      expect(verificationResult.unverifiedChannels).toEqual([]);
      expect(repository.confirmExistingContactVerification).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: legacyUser.id,
          codeId: 'legacy-email-code',
          channel: 'email',
          codeHash: crypto.createHash('sha256').update(emailOtp).digest('hex'),
        }),
      );
    });

    it('should throw ForbiddenException with errorCode PRACTITIONER_NOT_APPROVED and issue NO tokens for pending practitioner', async () => {
      repository.findUserByEmail.mockResolvedValueOnce(mockPractitionerUser);

      try {
        await service.login({
          identifier: 'doctor@example.com',
          password: 'CorrectPassword123!',
        });
        fail('Expected ForbiddenException');
      } catch (err: any) {
        expect(err).toBeInstanceOf(ForbiddenException);
        expect(err.getResponse()).toEqual(
          expect.objectContaining({
            errorCode: 'PRACTITIONER_NOT_APPROVED',
          }),
        );
      }
      expect(repository.createRefreshToken).not.toHaveBeenCalled();
    });

    it('should support login with CNIC identifier', async () => {
      repository.findUserByCnicHash.mockResolvedValueOnce(mockUser);
      repository.createRefreshToken.mockResolvedValueOnce({} as any);

      const res = await service.login({
        identifier: '42101-1234567-1',
        password: 'CorrectPassword123!',
      });

      expect(res.accessToken).toBe('mock_access_token');
      expect(repository.findUserByCnicHash).toHaveBeenCalled();
    });

    it('should allow approved practitioner to log in using verificationStatus without verified column', async () => {
      const approvedDoc = {
        ...mockPractitionerUser,
        practitioner: {
          ...mockPractitionerUser.practitioner,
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

      expect(result.user!.roles).toContain('practitioner');
      expect(result.user!.roles).toContain('org_owner');
      expect(result.user!.practitioner?.verificationStatus).toBe('approved');
      expect((result.user!.practitioner as any)?.verified).toBeUndefined();
    });

    it('should reject switchRole to practitioner before approval with PRACTITIONER_NOT_APPROVED', async () => {
      repository.findUserById.mockResolvedValueOnce({
        ...mockUser,
        practitioner: { id: 'p-1', verificationStatus: 'pending' },
      });

      await expect(
        service.switchRole(mockUser.id, { role: UserRole.practitioner }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('refreshTokens & logout', () => {
    it('revokes the session family when a rotated refresh credential is replayed', async () => {
      const rotated = { userId: 'user-123', familyId: 'family-123', revokedAt: new Date(), replacedById: 'replacement' };
      const tx = { refreshToken: { findFirst: jest.fn().mockResolvedValue(null), updateMany: jest.fn() } };
      repository.findRefreshTokenByHash.mockResolvedValue(rotated as any);
      repository.findUserById.mockResolvedValue({ id: 'user-123', role: 'patient', status: 'active', patient: {} } as any);
      repository.withSessionLock.mockImplementation(async (_id, callback) => callback(tx as any));

      await expect(service.refreshTokens({ refreshToken: 'any-token' })).rejects.toThrow(UnauthorizedException);
      expect(tx.refreshToken.updateMany).toHaveBeenCalledWith(expect.objectContaining({
        where: { userId: 'user-123', familyId: 'family-123', revokedAt: null },
      }));
    });

    it('should revoke session token family on logout', async () => {
      repository.findRefreshTokenByHash.mockResolvedValueOnce({
        id: 'token-1', familyId: 'family-xyz', userId: 'user-123', revokedAt: null,
      } as any);
      const tx = { refreshToken: {
        findMany: jest.fn().mockResolvedValue([{ id: 'token-1', familyId: 'family-xyz' }]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      } };
      repository.withSessionLock.mockImplementation(async (_id, callback) => callback(tx as any));

      const res = await service.logout('raw-refresh');
      expect(res.message).toBe('Logged out successfully');
      expect(tx.refreshToken.findMany).toHaveBeenCalledWith(expect.objectContaining({
        where: { userId: 'user-123', familyId: 'family-xyz', revokedAt: null },
      }));
      expect(auditService.logInTransaction).toHaveBeenCalledWith(tx, expect.objectContaining({
        actionCode: 'SESSION_REVOKED', resourceId: 'family-xyz',
      }));
    });
  });

  describe('S2-01 Admin MFA & S2-05 Practitioner Application Session', () => {
    it('returns mfaRequired=true and NO access/refresh tokens for admin password login', async () => {
      const adminUser: any = {
        ...mockUser,
        id: 'admin-user-1',
        email: 'admin@healthdastaan.pk',
        role: UserRole.admin,
        mfaEnabled: true,
        mfaSecretEncrypted: encryptSecret('JBSWY3DPEHPK3PXP', '12345678901234567890123456789012'),
        adminProfile: { id: 'admin-prof-1', adminRole: 'super_admin' },
      };
      repository.findUserByEmail.mockResolvedValueOnce(adminUser);
      (repository.createMfaChallenge as jest.Mock).mockResolvedValueOnce({
        id: 'mfa-chal-1',
        userId: 'admin-user-1',
        purpose: 'challenge',
      });

      const res: any = await service.login({
        identifier: 'admin@healthdastaan.pk',
        password: 'CorrectPassword123!',
      });

      expect(res.mfaRequired).toBe(true);
      expect(res.enrolled).toBe(true);
      expect(res.mfaToken).toBeDefined();
      expect(res.accessToken).toBeUndefined();
      expect(res.refreshToken).toBeUndefined();
      expect(repository.createRefreshToken).not.toHaveBeenCalled();
    });

    it('rejects TOTP code reuse in same step and allows single-use recovery code once', async () => {
      const secret = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
      const encrypted = encryptSecret(secret, '12345678901234567890123456789012');
      const currentStep = Math.floor(Date.now() / 30000);
      const validTotp = generateSync({ secret });

      const jwtMock = (service as any).jwtService;
      jwtMock.verify = jest.fn().mockReturnValue({
        sub: 'admin-user-1',
        jti: 'mfa-chal-2',
        purpose: 'challenge',
        type: 'mfa_challenge',
      });

      (repository.findMfaChallengeById as jest.Mock).mockResolvedValue({
        id: 'mfa-chal-2',
        userId: 'admin-user-1',
        purpose: 'challenge',
        consumedAt: null,
        expiresAt: new Date(Date.now() + 60000),
      });
      repository.findUserById.mockResolvedValue({
        ...mockUser,
        id: 'admin-user-1',
        role: UserRole.admin,
        mfaEnabled: true,
        mfaSecretEncrypted: encrypted,
        mfaLastUsedStep: currentStep,
        adminProfile: { id: 'ap-1', adminRole: 'super_admin' },
      } as any);

      // Reused step should be rejected
      await expect(
        service.verifyMfaChallenge({ mfaToken: 'mfa-jwt', code: validTotp }),
      ).rejects.toThrow(UnauthorizedException);
      expect(mailService.sendSecurityAlertEmail).not.toHaveBeenCalled();
      expect(repository.consumeMfaTotpStep).toHaveBeenCalledWith(
        'admin-user-1', encrypted, expect.any(Number), expect.anything(),
      );
      expect(repository.consumeMfaChallenge).not.toHaveBeenCalled();

      // Recovery code works once
      (repository.consumeMfaRecoveryCode as jest.Mock).mockResolvedValueOnce(true);
      repository.createRefreshToken.mockResolvedValueOnce({} as any);

      const res = await service.verifyMfaChallenge({
        mfaToken: 'mfa-jwt',
        recoveryCode: 'ABCD-EF12',
      });

      expect(mailService.sendSecurityAlertEmail).toHaveBeenCalledWith(
        expect.any(String),
        expect.any(String),
        'Administrator sign-in',
        expect.stringContaining('after MFA'),
      );
      expect(res.accessToken).toBeDefined();
      expect(res.refreshToken).toBeDefined();
      expect(repository.consumeMfaRecoveryCode).toHaveBeenCalledTimes(1);
    });

    it('replaces recovery codes in the step-claim transaction and rejects an unclaimed step', async () => {
      const secret = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
      const encrypted = encryptSecret(secret, '12345678901234567890123456789012');
      const userId = 'admin-user-1';
      repository.findUserById.mockResolvedValue({
        ...mockUser,
        id: userId,
        role: UserRole.admin,
        mfaEnabled: true,
        mfaSecretEncrypted: encrypted,
        adminProfile: { id: 'ap-1', adminRole: 'super_admin' },
      } as any);
      repository.consumeMfaTotpStep.mockResolvedValueOnce(true);
      const dto = { code: generateSync({ secret }) };

      const result = await service.regenerateMfaRecoveryCodes(userId, dto);
      expect(result.recoveryCodes).toHaveLength(10);
      const tx = repository.consumeMfaTotpStep.mock.calls[0][3];
      expect(repository.replaceMfaRecoveryCodes).toHaveBeenCalledWith(userId, expect.any(Array), tx);

      await expect(service.regenerateMfaRecoveryCodes(userId, dto)).rejects.toMatchObject({
        response: { errorCode: 'MFA_INVALID' },
      });
      expect(repository.replaceMfaRecoveryCodes).toHaveBeenCalledTimes(1);
    });

    it('issues limited applicationToken in 403 error when pending practitioner logs in with valid password', async () => {
      const pendingDoc: any = {
        ...mockPractitionerUser,
        practitioner: { id: 'prac-1', verificationStatus: 'pending' },
      };
      repository.findUserByEmail.mockResolvedValueOnce(pendingDoc);

      let caught: any;
      try {
        await service.login({
          identifier: 'doctor@example.com',
          password: 'CorrectPassword123!',
          portal: 'doctor',
        });
      } catch (err) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(ForbiddenException);
      const resp = caught.getResponse();
      expect(resp.errorCode).toBe('PRACTITIONER_NOT_APPROVED');
      expect(resp.applicationToken).toBeDefined();
      expect(repository.createApplicationSession).toHaveBeenCalled();
    });
  });

  describe('OTP Leakage & Storage Safety Checks', () => {
    it('never leaks OTP in registerPatient response, pending_registrations payload, or audit_log metadata', async () => {
      repository.findUserByEmail.mockResolvedValueOnce(null);
      repository.findUserByPhone.mockResolvedValueOnce(null);
      repository.createPendingRegistration.mockResolvedValueOnce({
        id: 'challenge-safety-patient',
        email: 'safety_pat@example.com',
        phone: '+923001234500',
      } as any);

      const res = await service.registerPatient({
        email: 'safety_pat@example.com',
        phone: '+923001234500',
        gender: 'female',
        dob: '1995-03-10',
        password: 'Password123!',
        nationality_code: 'PK',
        fullName: 'Safety Patient',
      });

      const sentCode = (notificationsService.sendSmsOtp as jest.Mock).mock.calls[0][1] as string;
      expect(sentCode).toMatch(/^\d{6}$/);
      expect(JSON.stringify(res)).not.toContain(sentCode);

      const stagedArg = repository.createPendingRegistration.mock.calls[0][0] as any;
      expect(stagedArg.codeHash).toBe(
        crypto.createHash('sha256').update(sentCode).digest('hex'),
      );
      expect(stagedArg.codeHash).not.toBe(sentCode);
      expect(JSON.stringify(stagedArg.payloadJson)).not.toContain(sentCode);

      const auditArg = (auditService.log as jest.Mock).mock.calls[0][0];
      expect(JSON.stringify(auditArg)).not.toContain(sentCode);
    });

    it('never leaks OTP in registerPractitioner, resendOtp, or forgotPassword responses, DB writes, or audit metadata', async () => {
      repository.findUserByEmail.mockResolvedValueOnce(null);
      repository.createPendingRegistration.mockResolvedValueOnce({
        id: 'challenge-safety-doc',
        email: 'safety_doc@example.com',
      } as any);

      const docRes = await service.registerPractitioner({
        email: 'safety_doc@example.com',
        phone: '+923001112236',
        password: 'Password123!',
        nationality_code: 'PK',
        registrationCountry: 'PK',
        fullName: 'Dr. Safety',
        registrationNumber: 'PMDC-SAFE-1',
        category: PractitionerCategoryDto.general_physician,
      });

      const docCode = (mailService.sendOtpEmail as jest.Mock).mock.calls[0][2] as string;
      expect(docCode).toMatch(/^\d{6}$/);
      expect(JSON.stringify(docRes)).not.toContain(docCode);
      const docStaged = repository.createPendingRegistration.mock.calls[0][0] as any;
      expect(docStaged.emailCodeHash).toBe(crypto.createHash('sha256').update(docCode).digest('hex'));
      expect(JSON.stringify(docStaged.payloadJson)).not.toContain(docCode);
      expect(JSON.stringify((auditService.log as jest.Mock).mock.calls)).not.toContain(docCode);

      repository.findLatestPendingRegistrationByIdentifier.mockResolvedValueOnce({
        id: 'challenge-safety-patient',
        phone: '+923001234500',
        phoneCodeHash: 'previous-phone-hash',
        phoneLastSentAt: new Date(Date.now() - 61000),
        payloadJson: { givenName: 'Safety' },
      } as any);

      const resendRes = await service.resendOtp({
        identifier: '+923001234500',
        channel: 'phone',
        purpose: OtpPurpose.VERIFY_ACCOUNT,
      });
      const resentCode = (notificationsService.sendSmsOtp as jest.Mock).mock.calls[1][1] as string;
      expect(JSON.stringify(resendRes)).not.toContain(resentCode);
      expect(repository.rotatePendingRegistrationOtp).toHaveBeenCalledWith(
        'challenge-safety-patient',
        'phone',
        crypto.createHash('sha256').update(resentCode).digest('hex'),
        expect.any(Date),
      );

      repository.findUserByEmail.mockResolvedValueOnce({ ...mockUser, adminProfile: null });
      const forgotRes = await service.forgotPassword({ identifier: mockUser.email });
      const resetCode = (mailService.sendOtpEmail as jest.Mock).mock.calls[1][2] as string;
      expect(JSON.stringify(forgotRes)).not.toContain(resetCode);
      expect(repository.createVerificationCode).toHaveBeenCalledWith(
        expect.objectContaining({
          codeHash: crypto.createHash('sha256').update(resetCode).digest('hex'),
        }),
        expect.anything(),
      );
      expect(JSON.stringify((auditService.log as jest.Mock).mock.calls)).not.toContain(resetCode);
    });

    it('never leaks OTP in verifyOtp or resetPassword error responses', async () => {
      const realCode = '246810';
      const realHash = crypto.createHash('sha256').update(realCode).digest('hex');

      const challenge = {
        id: 'challenge-err-1',
        registrationType: UserRole.patient,
        email: 'err@example.com',
        phone: '+923001112299',
        phoneCodeHash: realHash,
        emailCodeHash: 'unverified-email-hash',
        phoneExpiresAt: new Date(Date.now() + 60_000),
        phoneAttempts: 0,
        phoneVerifiedAt: null,
        emailVerifiedAt: null,
        attempts: 0,
        expiresAt: new Date(Date.now() + 60_000),
        consumedAt: null,
        payloadJson: {},
      } as any;
      repository.findPendingRegistrationById.mockResolvedValueOnce(challenge);
      repository.transaction.mockImplementationOnce((callback: any) =>
        callback({
          $executeRaw: jest.fn().mockResolvedValue(1),
          pendingRegistration: {
            findUnique: jest.fn().mockResolvedValue(challenge),
            update: jest.fn().mockResolvedValue({}),
          },
        }),
      );

      let verifyErr: any;
      try {
        await service.verifyOtp({
          userId: 'challenge-err-1',
          code: '000000',
          channel: 'phone',
          purpose: OtpPurpose.VERIFY_ACCOUNT,
        });
      } catch (err) {
        verifyErr = err;
      }

      expect(verifyErr).toBeInstanceOf(BadRequestException);
      expect(JSON.stringify(verifyErr.getResponse())).not.toContain(realCode);
      expect(JSON.stringify(verifyErr.getResponse())).not.toContain('000000');
      expect(JSON.stringify(verifyErr.getResponse())).not.toContain(realHash);

      repository.findActiveVerificationCode.mockResolvedValueOnce({
        id: 'vc-err-1',
        userId: mockUser.id,
        purpose: 'reset_password',
        codeHash: realHash,
        attempts: 0,
        expiresAt: new Date(Date.now() + 60_000),
      } as any);
      repository.findUserById.mockResolvedValueOnce({ ...mockUser, adminProfile: null });

      let resetErr: any;
      try {
        await service.resetPassword({
          userId: mockUser.id,
          code: '000000',
          newPassword: 'NewStrongPassword123!',
        });
      } catch (err) {
        resetErr = err;
      }

      expect(resetErr).toBeInstanceOf(BadRequestException);
      expect(JSON.stringify(resetErr.getResponse())).not.toContain(realCode);
      expect(JSON.stringify(resetErr.getResponse())).not.toContain('000000');
      expect(JSON.stringify(resetErr.getResponse())).not.toContain(realHash);
    });
  });
});
