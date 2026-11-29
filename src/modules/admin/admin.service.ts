import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  ForbiddenException,
  Logger,
  Optional,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { UserStatus, AdminRole, Prisma } from '@prisma/client';
import { AdminRepository } from './admin.repository';
import { AuditService } from '../audit/audit.service';
import { FeatureFlagsService } from '../feature-flags/feature-flags.service';
import { AuthenticatedUser } from 'src/common/decorators/current-user.decorator';
import { MailService } from '../mail/mail.service';
import {
  ListPractitionersQueryDto,
  ListUsersQueryDto,
  UpdatePractitionerVerificationDto,
  UpdateUserStatusDto,
  CreateAdminDto,
  UpdateAdminDto,
  UpdateFeatureFlagDto,
  ListAuditLogsQueryDto,
} from './dto';

@Injectable()
export class AdminService {
  private readonly logger = new Logger(AdminService.name);

  constructor(
    private readonly adminRepository: AdminRepository,
    private readonly auditService: AuditService,
    private readonly featureFlagsService: FeatureFlagsService,
    @Optional() private readonly mailService?: MailService,
  ) {}

  private isVerificationAdminOnly(user?: AuthenticatedUser): boolean {
    if (!user) return false;
    const userRoles = Array.isArray(user.roles) ? user.roles : user.role ? [user.role] : [];
    return (
      userRoles.includes('verification_admin') &&
      !userRoles.includes('super_admin') &&
      !userRoles.includes('support_admin')
    );
  }

  // ---------------------------------------------------------------------------
  // User Management
  // ---------------------------------------------------------------------------

  async listUsers(query: ListUsersQueryDto, callingUser?: AuthenticatedUser) {
    if (this.isVerificationAdminOnly(callingUser)) {
      if (query.role && query.role !== 'practitioner') {
        throw new ForbiddenException(
          'Verification administrators are only authorized to query practitioner records',
        );
      }
      query.role = 'practitioner';
    }
    const result = await this.adminRepository.findUsers(query);
    return {
      items: result.items.map((u) => this.sanitizeUser(u)),
      meta: result.meta,
    };
  }

  async getUserById(id: string, callingUser?: AuthenticatedUser) {
    const user = await this.adminRepository.findUserById(id);
    if (!user) {
      throw new NotFoundException(`User with ID '${id}' not found`);
    }
    if (this.isVerificationAdminOnly(callingUser)) {
      if (user.role !== 'practitioner' && !user.practitioner) {
        throw new ForbiddenException(
          'Verification administrators are only authorized to inspect practitioner records',
        );
      }
    }
    return this.sanitizeUser(user);
  }

  async updateUserStatus(
    userId: string,
    dto: UpdateUserStatusDto,
    adminUserId: string,
    ipAddress?: string,
    callingUser?: AuthenticatedUser,
  ) {
    const user = await this.adminRepository.findUserById(userId);
    if (!user) {
      throw new NotFoundException(`User with ID '${userId}' not found`);
    }

    if (this.isVerificationAdminOnly(callingUser)) {
      if (user.role !== 'practitioner' && !user.practitioner) {
        throw new ForbiddenException(
          'Verification administrators are only authorized to update practitioner verification status',
        );
      }
    }

    const previousStatus = user.status;
    const isBlockingOrSuspending = dto.status === 'blocked' || dto.status === 'suspended';

    const updateData: {
      status: UserStatus;
      blockedReason?: string | null;
      blockedAt?: Date | null;
      blockedBy?: string | null;
    } = {
      status: dto.status as unknown as UserStatus,
      blockedReason: isBlockingOrSuspending
        ? dto.reason || `${dto.status.toUpperCase()} by administrator`
        : null,
      blockedAt: isBlockingOrSuspending ? new Date() : null,
      blockedBy: isBlockingOrSuspending ? adminUserId : null,
    };

    const updatedUser = await this.adminRepository.updateUserStatus(userId, updateData);

    let revokedTokensCount = 0;
    if (isBlockingOrSuspending) {
      // Immediately revoke all active refresh tokens for the blocked/suspended user
      revokedTokensCount = await this.adminRepository.revokeUserTokens(userId);
    }

    // Record action in audit log
    const actionCode =
      dto.status === 'blocked'
        ? 'USER_BLOCKED'
        : dto.status === 'suspended'
          ? 'USER_SUSPENDED'
          : 'USER_ACTIVATED';

    await this.auditService.log({
      actorUserId: adminUserId,
      actionCode,
      resourceType: 'users',
      resourceId: userId,
      ipAddress,
      metadata: {
        targetUserId: userId,
        targetEmail: user.email,
        targetPhone: user.phone,
        previousStatus,
        newStatus: dto.status,
        reason: updateData.blockedReason,
        revokedTokensCount,
      },
    });

    this.logger.log(
      `[Admin] User ${userId} status changed from ${previousStatus} to ${dto.status} by admin ${adminUserId}`,
    );

    if (user.email) {
      void this.mailService?.sendSecurityAlertEmail(
        user.email,
        (user as any).patient?.givenName || (user as any).practitioner?.givenName || 'Valued User',
        `Account Status Updated: ${dto.status.toUpperCase()}`,
        `Your HealthDastaan account status has been changed from ${previousStatus} to ${dto.status}.${updateData.blockedReason ? ` Reason: ${updateData.blockedReason}` : ''}`,
      );
    }

    return {
      message: `User status successfully updated to ${dto.status}`,
      user: this.sanitizeUser(updatedUser),
      revokedTokensCount,
    };
  }

  async revokeUserTokens(userId: string, adminUserId: string, ipAddress?: string) {
    const user = await this.adminRepository.findUserById(userId);
    if (!user) {
      throw new NotFoundException(`User with ID '${userId}' not found`);
    }

    const revokedCount = await this.adminRepository.revokeUserTokens(userId);

    await this.auditService.log({
      actorUserId: adminUserId,
      actionCode: 'USER_TOKENS_REVOKED',
      resourceType: 'users',
      resourceId: userId,
      ipAddress,
      metadata: {
        targetUserId: userId,
        revokedCount,
      },
    });

    return {
      message: `Successfully revoked ${revokedCount} active refresh token(s) for user`,
      revokedCount,
    };
  }

  // ---------------------------------------------------------------------------
  // Practitioner Credential Review & Verification (super_admin, verification_admin)
  // ---------------------------------------------------------------------------

  async listPractitioners(query: ListPractitionersQueryDto) {
    return this.adminRepository.findPractitioners(query);
  }

  async getPractitionerById(id: string) {
    const practitioner = await this.adminRepository.findPractitionerById(id);
    if (!practitioner) {
      throw new NotFoundException(`Practitioner with ID '${id}' not found`);
    }
    return practitioner;
  }

  async updatePractitionerVerification(
    practitionerId: string,
    dto: UpdatePractitionerVerificationDto,
    adminUserId: string,
    ipAddress?: string,
  ) {
    const existing = await this.adminRepository.findPractitionerById(practitionerId);
    if (!existing) {
      throw new NotFoundException(`Practitioner with ID '${practitionerId}' not found`);
    }

    const previousStatus = existing.verificationStatus;
    const { practitioner: updated, revokedTokensCount } =
      await this.adminRepository.updatePractitionerVerification(practitionerId, {
        status: dto.status,
        adminUserId,
        reason: dto.reason,
      });

    const actionCode =
      dto.status === 'approved'
        ? 'PRACTITIONER_APPROVED'
        : dto.status === 'rejected'
          ? 'PRACTITIONER_REJECTED'
          : 'PRACTITIONER_VERIFICATION_RESET';

    await this.auditService.log({
      actorUserId: adminUserId,
      actionCode,
      resourceType: 'practitioners',
      resourceId: practitionerId,
      ipAddress,
      metadata: {
        practitionerId,
        userId: existing.userId,
        previousStatus,
        newStatus: dto.status,
        reason: dto.reason || null,
        revokedTokensCount,
      },
    });

    if (existing.user?.email) {
      const doctorName = `Dr. ${existing.givenName} ${existing.familyName}`.trim();
      void this.mailService?.sendSecurityAlertEmail(
        existing.user.email,
        doctorName,
        `Practitioner Verification Update: ${dto.status.toUpperCase()}`,
        `Your HealthDastaan practitioner verification status has changed from ${previousStatus} to ${dto.status}.${dto.reason ? ` Notes: ${dto.reason}` : ''}`,
      );
    }

    return {
      id: updated.id,
      userId: updated.userId,
      verified: updated.verified,
      verificationStatus: updated.verificationStatus,
      previousStatus,
      verifiedAt: updated.verifiedAt,
      revokedTokensCount,
      message: `Practitioner verification status updated to ${updated.verificationStatus}`,
    };
  }

  // ---------------------------------------------------------------------------
  // Admin Management (Master Admin / super_admin only)
  // ---------------------------------------------------------------------------

  async listAdmins() {
    const admins = await this.adminRepository.findAdmins();
    return admins.map((admin) => this.sanitizeUser(admin));
  }

  async createAdmin(dto: CreateAdminDto, adminUserId: string, ipAddress?: string) {
    // Check if email already exists
    const existingByEmail = await this.adminRepository.findUserByEmail(dto.email);
    if (existingByEmail) {
      throw new ConflictException('A user with this email address already exists');
    }

    if (dto.phone) {
      const existingByPhone = await this.adminRepository.findUserByPhone(dto.phone);
      if (existingByPhone) {
        throw new ConflictException('A user with this phone number already exists');
      }
    }

    const roles = Array.from(new Set(dto.roles || []));
    if (dto.isSuperAdmin && !roles.includes(AdminRole.super_admin)) {
      roles.push(AdminRole.super_admin);
    }

    const saltRounds = 10;
    const passwordHash = await bcrypt.hash(dto.password, saltRounds);

    const createdAdmin = await this.adminRepository.createAdminUser(
      {
        email: dto.email.trim().toLowerCase(),
        phone: dto.phone ? dto.phone.trim() : null,
        passwordHash,
        role: 'admin',
        status: UserStatus.active,
        nationalityCode: 'PK',
      },
      {
        roles,
        isSuperAdmin: dto.isSuperAdmin ?? false,
        department: dto.department || null,
        assignedBy: adminUserId,
      },
    );

    await this.auditService.log({
      actorUserId: adminUserId,
      actionCode: 'ADMIN_CREATED',
      resourceType: 'admin_profiles',
      resourceId: createdAdmin.adminProfile?.id || createdAdmin.id,
      ipAddress,
      metadata: {
        newAdminUserId: createdAdmin.id,
        email: createdAdmin.email,
        roles,
        isSuperAdmin: dto.isSuperAdmin ?? false,
        department: dto.department || null,
      },
    });

    this.logger.log(
      `[Admin] New admin user created (ID: ${createdAdmin.id}, Roles: ${roles.join(', ')}) by ${adminUserId}`,
    );

    return this.sanitizeUser(createdAdmin);
  }

  async updateAdmin(adminId: string, dto: UpdateAdminDto, adminUserId: string, ipAddress?: string) {
    const adminUser = await this.adminRepository.findUserById(adminId);
    if (!adminUser || (!adminUser.adminProfile && adminUser.role !== 'admin')) {
      throw new NotFoundException(`Admin with ID '${adminId}' not found`);
    }

    // Safety check: Cannot demote the last active super admin
    if (dto.isSuperAdmin === false || (dto.roles && !dto.roles.includes(AdminRole.super_admin))) {
      if (adminUser.adminProfile?.isSuperAdmin) {
        const activeSuperAdminCount = await this.adminRepository.countSuperAdmins();
        if (activeSuperAdminCount <= 1) {
          throw new BadRequestException(
            'Cannot remove Master Admin privilege from the last active Super Admin',
          );
        }
      }
    }

    const profileData: Prisma.AdminProfileUpdateInput = {};
    if (dto.roles !== undefined) {
      profileData.roles = dto.roles;
    }
    if (dto.isSuperAdmin !== undefined) {
      profileData.isSuperAdmin = dto.isSuperAdmin;
    }
    if (dto.department !== undefined) {
      profileData.department = dto.department;
    }

    const updatedProfile = await this.adminRepository.updateAdminProfile(adminId, profileData);

    // Handle account status update (deactivate / activate)
    let statusUpdated = false;
    if (dto.status) {
      if (dto.status === 'deactivated' || dto.status === 'suspended') {
        if (adminId === adminUserId) {
          throw new BadRequestException('Administrators cannot deactivate their own accounts');
        }
        if (adminUser.adminProfile?.isSuperAdmin) {
          const activeSuperAdminCount = await this.adminRepository.countSuperAdmins();
          if (activeSuperAdminCount <= 1) {
            throw new BadRequestException(
              'Cannot deactivate the last active Super Admin of the system',
            );
          }
        }
        await this.adminRepository.updateUserStatus(adminId, {
          status: UserStatus.suspended,
          blockedReason: 'Deactivated by administrator',
          blockedAt: new Date(),
          blockedBy: adminUserId,
        });
        await this.adminRepository.revokeUserTokens(adminId);
        statusUpdated = true;
      } else if (dto.status === 'active') {
        await this.adminRepository.updateUserStatus(adminId, {
          status: UserStatus.active,
          blockedReason: null,
          blockedAt: null,
          blockedBy: null,
        });
        statusUpdated = true;
      }
    }

    const actionCode =
      dto.status === 'deactivated' || dto.status === 'suspended'
        ? 'ADMIN_DEACTIVATED'
        : 'ADMIN_UPDATED';

    await this.auditService.log({
      actorUserId: adminUserId,
      actionCode,
      resourceType: 'admin_profiles',
      resourceId: updatedProfile.id,
      ipAddress,
      metadata: {
        targetAdminId: adminId,
        updatedFields: dto,
        statusUpdated,
      },
    });

    const refreshed = await this.adminRepository.findUserById(adminId);
    return this.sanitizeUser(refreshed);
  }

  async deleteAdmin(adminId: string, adminUserId: string, ipAddress?: string) {
    if (adminId === adminUserId) {
      throw new BadRequestException('Administrators cannot delete their own accounts');
    }

    const adminUser = await this.adminRepository.findUserById(adminId);
    if (!adminUser || (!adminUser.adminProfile && adminUser.role !== 'admin')) {
      throw new NotFoundException(`Admin with ID '${adminId}' not found`);
    }

    // Safety check: Cannot delete the last active super admin
    if (adminUser.adminProfile?.isSuperAdmin) {
      const activeSuperAdminCount = await this.adminRepository.countSuperAdmins();
      if (activeSuperAdminCount <= 1) {
        throw new BadRequestException('Cannot delete the last active Super Admin of the system');
      }
    }

    // Revoke all tokens before deletion
    await this.adminRepository.revokeUserTokens(adminId);
    await this.adminRepository.deleteAdminUser(adminId);

    await this.auditService.log({
      actorUserId: adminUserId,
      actionCode: 'ADMIN_DELETED',
      resourceType: 'users',
      resourceId: adminId,
      ipAddress,
      metadata: {
        deletedAdminId: adminId,
        email: adminUser.email,
        phone: adminUser.phone,
      },
    });

    return {
      message: `Admin account '${adminUser.email || adminId}' successfully deleted`,
    };
  }

  // ---------------------------------------------------------------------------
  // Feature Flags Management
  // ---------------------------------------------------------------------------

  async listFeatureFlags() {
    return this.featureFlagsService.getAllFlags();
  }

  async updateFeatureFlag(
    key: string,
    dto: UpdateFeatureFlagDto,
    adminUserId: string,
    ipAddress?: string,
  ) {
    return this.featureFlagsService.setFlagStatus(
      key,
      dto.isEnabled,
      dto.reason,
      adminUserId,
      ipAddress,
    );
  }

  // ---------------------------------------------------------------------------
  // Audit Logs
  // ---------------------------------------------------------------------------

  async listAuditLogs(query: ListAuditLogsQueryDto) {
    return this.auditService.findAuditLogs({
      actorUserId: query.actorUserId,
      actionCode: query.actionCode,
      resourceType: query.resourceType,
      startDate: query.startDate ? new Date(query.startDate) : undefined,
      endDate: query.endDate ? new Date(query.endDate) : undefined,
      page: query.page,
      limit: query.limit,
    });
  }

  // ---------------------------------------------------------------------------
  // Sanitization Helper
  // ---------------------------------------------------------------------------

  private sanitizeUser(user: any) {
    if (!user) return null;
    const { passwordHash, ...safe } = user;
    const activeSessionsCount =
      typeof user._count?.refreshTokens === 'number'
        ? user._count.refreshTokens
        : typeof user.activeSessionsCount === 'number'
          ? user.activeSessionsCount
          : 0;
    return {
      ...safe,
      activeSessionsCount,
    };
  }
}
