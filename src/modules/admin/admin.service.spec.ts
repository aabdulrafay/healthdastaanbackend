import { NotFoundException, BadRequestException, ConflictException } from '@nestjs/common';
import { UserStatus, AdminRole } from '@prisma/client';
import { AdminService } from './admin.service';
import { AdminRepository } from './admin.repository';
import { AuditService } from '../audit/audit.service';
import { FeatureFlagsService } from '../feature-flags/feature-flags.service';

describe('AdminService', () => {
  let service: AdminService;
  let adminRepository: jest.Mocked<AdminRepository>;
  let auditService: jest.Mocked<AuditService>;
  let featureFlagsService: jest.Mocked<FeatureFlagsService>;

  beforeEach(() => {
    adminRepository = {
      findUserById: jest.fn(),
      findUsers: jest.fn(),
      updateUserStatus: jest.fn(),
      revokeUserTokens: jest.fn(),
      findAdmins: jest.fn(),
      countSuperAdmins: jest.fn(),
      findUserByEmail: jest.fn(),
      findUserByPhone: jest.fn(),
      createAdminUser: jest.fn(),
      updateAdminProfile: jest.fn(),
      deleteAdminUser: jest.fn(),
      findPractitioners: jest.fn(),
      findPractitionerById: jest.fn(),
      updatePractitionerVerification: jest.fn(),
    } as any;

    auditService = {
      log: jest.fn().mockResolvedValue({ id: 'audit-log-1' } as any),
      findAuditLogs: jest.fn(),
    } as any;

    featureFlagsService = {
      getAllFlags: jest.fn(),
      setFlagStatus: jest.fn(),
    } as any;

    service = new AdminService(adminRepository, auditService, featureFlagsService);
  });

  describe('updateUserStatus', () => {
    it('should throw NotFoundException if target user does not exist', async () => {
      adminRepository.findUserById.mockResolvedValue(null);

      await expect(
        service.updateUserStatus('non-existent-id', { status: 'blocked' as any }, 'admin-id'),
      ).rejects.toThrow(NotFoundException);
    });

    it('should block user, revoke tokens, and write to audit log', async () => {
      const mockUser = {
        id: 'user-123',
        email: 'patient@healthdastaan.com',
        phone: '+923001234567',
        status: UserStatus.active,
      };

      adminRepository.findUserById.mockResolvedValue(mockUser as any);
      adminRepository.updateUserStatus.mockResolvedValue({
        ...mockUser,
        status: UserStatus.blocked,
        blockedReason: 'Terms of service violation',
        blockedAt: new Date(),
        blockedBy: 'admin-1',
      } as any);
      adminRepository.revokeUserTokens.mockResolvedValue(3);

      const result = await service.updateUserStatus(
        'user-123',
        { status: 'blocked' as any, reason: 'Terms of service violation' },
        'admin-1',
        '127.0.0.1',
      );

      expect(result.message).toContain('blocked');
      expect(result.revokedTokensCount).toBe(3);
      expect(adminRepository.revokeUserTokens).toHaveBeenCalledWith('user-123');
      expect(auditService.log).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: 'admin-1',
          actionCode: 'USER_BLOCKED',
          resourceType: 'users',
          resourceId: 'user-123',
        }),
      );
    });

    it('should activate user and clear blocked fields', async () => {
      const mockUser = {
        id: 'user-123',
        email: 'patient@healthdastaan.com',
        status: UserStatus.blocked,
        blockedReason: 'Old reason',
      };

      adminRepository.findUserById.mockResolvedValue(mockUser as any);
      adminRepository.updateUserStatus.mockResolvedValue({
        ...mockUser,
        status: UserStatus.active,
        blockedReason: null,
      } as any);

      const result = await service.updateUserStatus(
        'user-123',
        { status: 'active' as any },
        'admin-1',
      );

      expect(result.message).toContain('active');
      expect(adminRepository.revokeUserTokens).not.toHaveBeenCalled();
      expect(auditService.log).toHaveBeenCalledWith(
        expect.objectContaining({
          actionCode: 'USER_ACTIVATED',
        }),
      );
    });
  });

  describe('deleteAdmin', () => {
    it('should prevent an admin from deleting their own account', async () => {
      await expect(service.deleteAdmin('same-admin-id', 'same-admin-id')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should prevent deleting the last active super admin', async () => {
      adminRepository.findUserById.mockResolvedValue({
        id: 'super-admin-id',
        role: 'admin',
        adminProfile: { isSuperAdmin: true },
      } as any);
      adminRepository.countSuperAdmins.mockResolvedValue(1);

      await expect(service.deleteAdmin('super-admin-id', 'other-admin-id')).rejects.toThrow(
        'Cannot delete the last active Super Admin',
      );
    });

    it('should delete admin and log to audit_log when conditions are met', async () => {
      adminRepository.findUserById.mockResolvedValue({
        id: 'admin-to-delete',
        email: 'staff@healthdastaan.com',
        role: 'admin',
        adminProfile: { isSuperAdmin: false },
      } as any);
      adminRepository.revokeUserTokens.mockResolvedValue(1);
      adminRepository.deleteAdminUser.mockResolvedValue({ id: 'admin-to-delete' } as any);

      const result = await service.deleteAdmin('admin-to-delete', 'super-admin-id');

      expect(result.message).toContain('successfully deleted');
      expect(adminRepository.deleteAdminUser).toHaveBeenCalledWith('admin-to-delete');
      expect(auditService.log).toHaveBeenCalledWith(
        expect.objectContaining({
          actionCode: 'ADMIN_DELETED',
          resourceType: 'users',
        }),
      );
    });
  });

  describe('createAdmin', () => {
    it('should throw ConflictException if admin email already exists', async () => {
      adminRepository.findUserByEmail.mockResolvedValue({ id: 'existing-id' } as any);

      await expect(
        service.createAdmin(
          {
            email: 'existing@healthdastaan.com',
            password: 'Password123!',
            fullName: 'Admin User',
            roles: [AdminRole.support_admin],
          },
          'super-admin-id',
        ),
      ).rejects.toThrow(ConflictException);
    });

    it('should create admin and write to audit log', async () => {
      adminRepository.findUserByEmail.mockResolvedValue(null);
      adminRepository.createAdminUser.mockResolvedValue({
        id: 'new-admin-id',
        email: 'newadmin@healthdastaan.com',
        role: 'admin',
        status: UserStatus.active,
        adminProfile: {
          id: 'profile-1',
          roles: [AdminRole.support_admin],
          isSuperAdmin: false,
        },
      } as any);

      const result = await service.createAdmin(
        {
          email: 'newadmin@healthdastaan.com',
          password: 'Password123!',
          fullName: 'New Admin',
          roles: [AdminRole.support_admin],
          isSuperAdmin: false,
        },
        'super-admin-id',
      );

      expect(result.email).toBe('newadmin@healthdastaan.com');
      expect(auditService.log).toHaveBeenCalledWith(
        expect.objectContaining({
          actionCode: 'ADMIN_CREATED',
        }),
      );
    });
  });

  describe('updateAdmin (Deactivation & Status Governance)', () => {
    it('should throw BadRequestException if administrator attempts to deactivate own account', async () => {
      const mockAdmin = {
        id: 'admin-1',
        email: 'admin1@healthdastaan.com',
        role: 'admin',
        adminProfile: { id: 'prof-1', isSuperAdmin: false, roles: [AdminRole.support_admin] },
      };
      adminRepository.findUserById.mockResolvedValue(mockAdmin as any);

      await expect(
        service.updateAdmin('admin-1', { status: 'deactivated' }, 'admin-1'),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if attempting to deactivate the last super admin', async () => {
      const mockAdmin = {
        id: 'super-admin-1',
        email: 'master@healthdastaan.com',
        role: 'admin',
        adminProfile: { id: 'prof-1', isSuperAdmin: true, roles: [AdminRole.super_admin] },
      };
      adminRepository.findUserById.mockResolvedValue(mockAdmin as any);
      adminRepository.countSuperAdmins.mockResolvedValue(1);

      await expect(
        service.updateAdmin('super-admin-1', { status: 'deactivated' }, 'super-admin-2'),
      ).rejects.toThrow(BadRequestException);
    });

    it('should suspend user account, revoke tokens, and log ADMIN_DEACTIVATED when deactivating an admin', async () => {
      const mockAdmin = {
        id: 'target-admin-id',
        email: 'staff@healthdastaan.com',
        role: 'admin',
        status: UserStatus.active,
        adminProfile: { id: 'prof-target', isSuperAdmin: false, roles: [AdminRole.support_admin] },
      };
      adminRepository.findUserById.mockResolvedValue(mockAdmin as any);
      adminRepository.updateAdminProfile.mockResolvedValue({ id: 'prof-target' } as any);
      adminRepository.updateUserStatus.mockResolvedValue({
        ...mockAdmin,
        status: UserStatus.suspended,
      } as any);
      adminRepository.revokeUserTokens.mockResolvedValue(2);

      const result = await service.updateAdmin(
        'target-admin-id',
        { status: 'deactivated' },
        'super-admin-id',
        '10.0.0.1',
      );

      expect(adminRepository.updateUserStatus).toHaveBeenCalledWith(
        'target-admin-id',
        expect.objectContaining({
          status: UserStatus.suspended,
          blockedReason: 'Deactivated by administrator',
          blockedBy: 'super-admin-id',
        }),
      );
      expect(adminRepository.revokeUserTokens).toHaveBeenCalledWith('target-admin-id');
      expect(auditService.log).toHaveBeenCalledWith(
        expect.objectContaining({
          actionCode: 'ADMIN_DEACTIVATED',
          resourceType: 'admin_profiles',
          resourceId: 'prof-target',
          actorUserId: 'super-admin-id',
        }),
      );
    });
  });

  describe('verification_admin Least-Privilege Enforcement', () => {
    const verificationAdminUser = {
      id: 'verification-admin-id',
      roles: ['verification_admin'],
      status: 'active',
    };

    it('should reject verification_admin querying non-practitioner users in listUsers', async () => {
      await expect(
        service.listUsers({ role: 'patient' as any } as any, verificationAdminUser as any),
      ).rejects.toThrow();
    });

    it('should reject verification_admin inspecting a patient user in getUserById', async () => {
      adminRepository.findUserById.mockResolvedValue({
        id: 'patient-id',
        role: 'patient',
        patient: { id: 'pat-1' },
      } as any);

      await expect(
        service.getUserById('patient-id', verificationAdminUser as any),
      ).rejects.toThrow();
    });

    it('should reject verification_admin updating a non-practitioner status in updateUserStatus', async () => {
      adminRepository.findUserById.mockResolvedValue({
        id: 'patient-id',
        role: 'patient',
        patient: { id: 'pat-1' },
      } as any);

      await expect(
        service.updateUserStatus(
          'patient-id',
          { status: 'active' as any },
          'verification-admin-id',
          '127.0.0.1',
          verificationAdminUser as any,
        ),
      ).rejects.toThrow();
    });
  });

  describe('updatePractitionerVerification', () => {
    it('should approve practitioner, sync verification fields, and log PRACTITIONER_APPROVED', async () => {
      adminRepository.findPractitionerById.mockResolvedValue({
        id: 'prac-1',
        userId: 'doc-user-1',
        givenName: 'Tariq',
        familyName: 'Mahmood',
        verificationStatus: 'pending',
        user: { id: 'doc-user-1', email: 'tariq@clinic.pk' },
      } as any);
      adminRepository.updatePractitionerVerification.mockResolvedValue({
        practitioner: {
          id: 'prac-1',
          userId: 'doc-user-1',
          verified: true,
          verificationStatus: 'approved',
          verifiedAt: new Date(),
        } as any,
        revokedTokensCount: 0,
      });

      const res = await service.updatePractitionerVerification(
        'prac-1',
        { status: 'approved' as any, reason: 'PMDC verified' },
        'admin-1',
        '127.0.0.1',
      );

      expect(res.verified).toBe(true);
      expect(res.verificationStatus).toBe('approved');
      expect(auditService.log).toHaveBeenCalledWith(
        expect.objectContaining({
          actionCode: 'PRACTITIONER_APPROVED',
          resourceType: 'practitioners',
          resourceId: 'prac-1',
        }),
      );
    });
  });
});
