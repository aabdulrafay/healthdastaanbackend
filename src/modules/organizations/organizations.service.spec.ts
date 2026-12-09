import { Test, TestingModule } from '@nestjs/testing';
import {
  ConflictException,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { OrganizationsService } from './organizations.service';
import { OrganizationsRepository } from './organizations.repository';
import { AuditService } from '../audit/audit.service';
import { OrganizationStatus, OrgStaffRole, PendingRegistrationType } from '@prisma/client';
import * as crypto from 'crypto';
import { AuthRepository } from '../auth/auth.repository';
import { AuthService } from '../auth/auth.service';
import { MailService } from '../mail/mail.service';
import { NotificationsService } from '../notifications/notifications.service';

describe('OrganizationsService', () => {
  let service: OrganizationsService;
  let repo: jest.Mocked<OrganizationsRepository>;
  let authRepo: any;
  let auditService: jest.Mocked<AuditService>;
  let jwtService: jest.Mocked<JwtService>;
  let mailService: { sendOtpEmail: jest.Mock };
  let registrationSecurity: { assertRegistrationContactsAvailable: jest.Mock };

  const mockOrg = {
    id: 'org-uuid-1',
    name: 'National Hospital Islamabad',
    typeCode: 'hospital',
    status: OrganizationStatus.pending,
    contactEmail: 'info@nationalhospital.pk',
    contactPhone: '+92518463000',
    address: 'Sector F-8, Islamabad',
    registrationNumber: 'REG-12345',
    isIndividual: false,
    country: 'PK',
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockAdminUser = {
    id: 'user-uuid-1',
    email: 'admin@nationalhospital.pk',
    phone: '+923001234567',
    role: 'org_staff',
    status: 'pending_verification',
    nationalityCode: 'PK',
  };

  beforeEach(async () => {
    const mockRepo: any = {
      findOrganizationByEmail: jest.fn(),
      findOrganizationById: jest.fn(),
      findOrganizations: jest.fn(),
      createOrganizationWithAdmin: jest.fn(),
      updateOrganizationStatus: jest.fn(),
      findUserMembership: jest.fn(),
      createApiClient: jest.fn(),
      findApiClientsByOrg: jest.fn(),
      findApiClientById: jest.fn(),
      findApiClientByClientId: jest.fn(),
      revokeApiClient: jest.fn(),
      updateApiClientLastUsed: jest.fn(),
      revokeAllApiClientsForOrg: jest.fn().mockResolvedValue({ count: 1 }),
      prisma: {
        user: {
          findFirst: jest.fn(),
        },
      },
    };

    const mockAudit: Partial<jest.Mocked<AuditService>> = {
      log: jest.fn().mockResolvedValue({} as any),
    };

    const mockJwt: Partial<jest.Mocked<JwtService>> = {
      sign: jest.fn().mockReturnValue('mock_jwt_token'),
    };

    const mockConfig: Partial<jest.Mocked<ConfigService>> = {
      get: jest.fn().mockReturnValue('mock_secret'),
    };

    const mockAuthRepo = {
      cleanupExpiredPendingRegistrations: jest.fn().mockResolvedValue({ count: 0 }),
      deleteStalePendingRegistrationsForIdentity: jest.fn().mockResolvedValue(undefined),
      createPendingRegistration: jest.fn().mockResolvedValue({ id: 'org-challenge-1' }),
    };
    registrationSecurity = {
      assertRegistrationContactsAvailable: jest.fn().mockResolvedValue(undefined),
    };

    const mockMail = {
      sendOtpEmail: jest.fn().mockResolvedValue({ success: true }),
      sendOrganizationStatusEmail: jest.fn().mockResolvedValue({ success: true }),
    };
    const mockNotifications = {
      sendSmsOtp: jest.fn().mockResolvedValue({ success: true, simulated: true }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OrganizationsService,
        { provide: OrganizationsRepository, useValue: mockRepo },
        { provide: AuthRepository, useValue: mockAuthRepo },
        { provide: AuthService, useValue: registrationSecurity },
        { provide: AuditService, useValue: mockAudit },
        { provide: JwtService, useValue: mockJwt },
        { provide: ConfigService, useValue: mockConfig },
        { provide: MailService, useValue: mockMail },
        { provide: NotificationsService, useValue: mockNotifications },
      ],
    }).compile();

    service = module.get<OrganizationsService>(OrganizationsService);
    repo = module.get(OrganizationsRepository);
    authRepo = module.get(AuthRepository);
    auditService = module.get(AuditService);
    jwtService = module.get(JwtService);
    mailService = module.get(MailService);
  });

  describe('registerOrganization', () => {
    const dto = {
      name: 'National Hospital Islamabad',
      type_code: 'hospital',
      official_email: 'info@nationalhospital.pk',
      phone: '+92518463000',
      address: 'Sector F-8, Islamabad',
      registration_number: 'REG-12345',
      admin_full_name: 'Dr. Zeeshan Haider',
      admin_email: 'admin@nationalhospital.pk',
      admin_phone: '+923001234567',
      admin_password: 'Password123!',
      nationality_code: 'PK',
    };

    it('should stage pending organization registration via PendingRegistration WITHOUT creating User/Organization before OTP (S2-06)', async () => {
      repo.findOrganizationByEmail.mockResolvedValue(null);
      (repo as any).prisma.user.findFirst.mockResolvedValue(null);

      const result = await service.registerOrganization(dto);

      expect(result.challengeId).toBe('org-challenge-1');
      expect(result.userId).toBe('org-challenge-1');
      expect(result.unverifiedChannels).toEqual(['phone', 'email']);
      expect(result.organization.status).toBe(OrganizationStatus.pending);
      expect(result.organization.official_email).toBe('info@nationalhospital.pk');
      expect(result.admin.email).toBe('admin@nationalhospital.pk');
      expect(repo.createOrganizationWithAdmin).not.toHaveBeenCalled();
      expect(authRepo.createPendingRegistration).toHaveBeenCalledWith(
        expect.objectContaining({
          registrationType: PendingRegistrationType.organization,
          email: 'admin@nationalhospital.pk',
        }),
      );
      expect(auditService.log).toHaveBeenCalledWith(
        expect.objectContaining({
          actionCode: 'ORGANIZATION_REGISTRATION_INITIATED',
          resourceId: 'org-challenge-1',
        }),
      );

      const sentOtp = mailService.sendOtpEmail.mock.calls[0][2] as string;
      expect(sentOtp).toMatch(/^\d{6}$/);
      expect(JSON.stringify(result)).not.toContain(sentOtp);
      const pendingArg = authRepo.createPendingRegistration.mock.calls[0][0];
      expect(pendingArg.emailCodeHash).toBe(
        crypto.createHash('sha256').update(sentOtp).digest('hex'),
      );
      expect(JSON.stringify(pendingArg.payloadJson)).not.toContain(sentOtp);
      expect(JSON.stringify(auditService.log.mock.calls)).not.toContain(sentOtp);
    });

    it('should throw ConflictException if organization official email already exists', async () => {
      repo.findOrganizationByEmail.mockResolvedValue(mockOrg as any);

      await expect(service.registerOrganization(dto)).rejects.toThrow(ConflictException);
    });

    it('should throw ConflictException if admin user email already exists', async () => {
      repo.findOrganizationByEmail.mockResolvedValue(null);
      registrationSecurity.assertRegistrationContactsAvailable.mockRejectedValueOnce(
        new ConflictException({
          errorCode: 'EMAIL_ALREADY_REGISTERED',
          field: 'email',
          message: 'This email is already registered. Sign in or reset your password.',
        }),
      );

      await expect(service.registerOrganization(dto)).rejects.toThrow(ConflictException);
    });
  });

  describe('updateOrganizationStatus', () => {
    it('should approve organization (verified) and write to audit log', async () => {
      repo.findOrganizationById.mockResolvedValue(mockOrg as any);
      repo.updateOrganizationStatus.mockResolvedValue({
        ...mockOrg,
        status: OrganizationStatus.verified,
      } as any);

      const result = await service.updateOrganizationStatus(
        mockOrg.id,
        { status: 'approve', reason: 'License verified' },
        'admin-uuid-1',
      );

      expect(result.status).toBe(OrganizationStatus.verified);
      expect(auditService.log).toHaveBeenCalledWith(
        expect.objectContaining({
          actionCode: 'ORGANIZATION_STATUS_UPDATED',
          metadata: expect.objectContaining({
            newStatus: OrganizationStatus.verified,
          }),
        }),
      );
    });

    it('should suspend organization and write to audit log', async () => {
      repo.findOrganizationById.mockResolvedValue({
        ...mockOrg,
        status: OrganizationStatus.verified,
      } as any);
      repo.updateOrganizationStatus.mockResolvedValue({
        ...mockOrg,
        status: OrganizationStatus.suspended,
      } as any);

      const result = await service.updateOrganizationStatus(
        mockOrg.id,
        { status: 'suspend', reason: 'Investigation pending' },
        'admin-uuid-1',
      );

      expect(result.status).toBe(OrganizationStatus.suspended);
      expect(repo.revokeAllApiClientsForOrg).toHaveBeenCalledWith(mockOrg.id);
    });

    it('should throw NotFoundException if organization does not exist', async () => {
      repo.findOrganizationById.mockResolvedValue(null);

      await expect(
        service.updateOrganizationStatus(
          'non-existent-id',
          { status: 'verified', reason: 'Administrative review' },
          'admin-1',
        ),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('createApiClient', () => {
    it('should create API client and return secret when user is owner of verified org', async () => {
      repo.findUserMembership.mockResolvedValue({
        userId: 'user-uuid-1',
        organizationId: mockOrg.id,
        staffRole: OrgStaffRole.owner,
        organization: { ...mockOrg, status: OrganizationStatus.verified },
      } as any);

      repo.createApiClient.mockImplementation(async (data: any) => ({
        id: 'client-1',
        createdAt: new Date(),
        updatedAt: new Date(),
        ...data,
      }));

      const result = await service.createApiClient('user-uuid-1', {
        name: 'Main EHR System',
        scopes: ['fhir:read', 'fhir:write'],
      });

      expect(result.clientId).toMatch(/^hd_live_/);
      expect(result.clientSecret).toMatch(/^hd_sec_/);
      expect(result.warning).toBeDefined();
      expect(auditService.log).toHaveBeenCalledWith(
        expect.objectContaining({
          actionCode: 'API_CLIENT_CREATED',
        }),
      );
    });

    it('should throw BadRequestException if organization is not verified', async () => {
      repo.findUserMembership.mockResolvedValue({
        userId: 'user-uuid-1',
        organizationId: mockOrg.id,
        staffRole: OrgStaffRole.owner,
        organization: { ...mockOrg, status: OrganizationStatus.pending },
      } as any);

      await expect(
        service.createApiClient('user-uuid-1', {
          name: 'Main EHR System',
          scopes: ['fhir:read'],
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw ForbiddenException if user is only staff (not owner/admin)', async () => {
      repo.findUserMembership.mockResolvedValue({
        userId: 'user-uuid-1',
        organizationId: mockOrg.id,
        staffRole: OrgStaffRole.staff,
        organization: { ...mockOrg, status: OrganizationStatus.verified },
      } as any);

      await expect(
        service.createApiClient('user-uuid-1', {
          name: 'Main EHR System',
          scopes: ['fhir:read'],
        }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('authenticateClientCredentials', () => {
    it('should return OAuth2 token for valid client credentials and verified org', async () => {
      const plainSecret = 'hd_sec_plain_12345';
      const secretHash = await bcrypt.hash(plainSecret, 10);

      repo.findApiClientByClientId.mockResolvedValue({
        id: 'client-1',
        organizationId: mockOrg.id,
        name: 'Main EHR System',
        clientId: 'hd_live_12345',
        secretHash,
        scopes: ['fhir:read'],
        status: 'active',
        organization: { ...mockOrg, status: OrganizationStatus.verified },
      } as any);

      repo.updateApiClientLastUsed.mockResolvedValue({} as any);

      const result = await service.authenticateClientCredentials('hd_live_12345', plainSecret);

      expect(result.access_token).toBe('mock_jwt_token');
      expect(result.token_type).toBe('Bearer');
      expect(result.scope).toBe('fhir:read');
      expect(auditService.log).toHaveBeenCalledWith(
        expect.objectContaining({
          actionCode: 'CLIENT_CREDENTIALS_AUTH',
        }),
      );
    });

    it('should throw UnauthorizedException if secret does not match', async () => {
      const secretHash = await bcrypt.hash('different_secret', 10);

      repo.findApiClientByClientId.mockResolvedValue({
        id: 'client-1',
        clientId: 'hd_live_12345',
        secretHash,
        status: 'active',
        organization: { ...mockOrg, status: OrganizationStatus.verified },
      } as any);

      await expect(
        service.authenticateClientCredentials('hd_live_12345', 'wrong_secret'),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('should throw ForbiddenException if client organization is suspended', async () => {
      const plainSecret = 'hd_sec_plain_12345';
      const secretHash = await bcrypt.hash(plainSecret, 10);

      repo.findApiClientByClientId.mockResolvedValue({
        id: 'client-1',
        clientId: 'hd_live_12345',
        secretHash,
        status: 'active',
        organization: { ...mockOrg, status: OrganizationStatus.suspended },
      } as any);

      await expect(
        service.authenticateClientCredentials('hd_live_12345', plainSecret),
      ).rejects.toThrow(ForbiddenException);
    });
  });
});
