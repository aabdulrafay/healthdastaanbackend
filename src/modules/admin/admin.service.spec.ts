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
      await expect(
        service.deleteAdmin('same-admin-id', 'same-admin-id'),
      ).rejects.toThrow(BadRequestException);
    });

    it('should prevent deleting the last active super admin', async () => {
      adminRepository.findUserById.mockResolvedValue({
        id: 'super-admin-id',
        role: 'admin',
        adminProfile: { isSuperAdmin: true },
      } as any);
      adminRepository.countSuperAdmins.mockResolvedValue(1);

      await expect(
        service.deleteAdmin('super-admin-id', 'other-admin-id'),
      ).rejects.toThrow('Cannot delete the last active Super Admin');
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
});

