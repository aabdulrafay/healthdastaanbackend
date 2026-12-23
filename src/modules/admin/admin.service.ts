import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  ForbiddenException,
  ServiceUnavailableException,
  Logger,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { S3Client } from '@aws-sdk/client-s3';
import { streamPrivateObject } from '../../common/utils/private-object-stream';
import * as bcrypt from 'bcrypt';
import { Readable } from 'stream';
import { ApprovalStatus, UserStatus, AdminRole, Prisma } from '@prisma/client';
import { AdminRepository } from './admin.repository';
import { AuditService } from '../audit/audit.service';
import { FeatureFlagsService } from '../feature-flags/feature-flags.service';
import { AuthenticatedUser } from 'src/common/decorators/current-user.decorator';
import { MailService } from '../mail/mail.service';
import {
  ListPractitionersQueryDto,
  ListUsersQueryDto,
  UpdateUserStatusDto,
  CreateAdminDto,
  UpdateAdminDto,
  UpdateFeatureFlagDto,
  ListAuditLogsQueryDto,
} from './dto';

@Injectable()
export class AdminService {
  private readonly logger = new Logger(AdminService.name);
  private s3Client: S3Client | null = null;
  private readonly bucketName: string;

  constructor(
    private readonly adminRepository: AdminRepository,
    private readonly auditService: AuditService,
    private readonly featureFlagsService: FeatureFlagsService,
    @Optional() private readonly mailService?: MailService,
    @Optional() private readonly configService?: ConfigService,
  ) {
    const storage = this.configService?.get('app.storage');
    this.bucketName = storage?.bucketName || process.env.S3_BUCKET_NAME || 'healthdastaan-docs';

    const isDummyTestStorage =
      process.env.NODE_ENV === 'test' &&
      (String(storage?.endpoint || '').includes('dummy-account') ||
        String(storage?.accessKeyId || '').startsWith('dummy_'));

    if (
      storage?.accessKeyId &&
      storage?.secretAccessKey &&
      storage?.endpoint &&
      !isDummyTestStorage
    ) {
      try {
        const rawEndpoint = storage.endpoint.startsWith('http')
          ? storage.endpoint
          : `https://${storage.endpoint}`;

        this.s3Client = new S3Client({
          region: storage.region || 'auto',
          endpoint: rawEndpoint,
          credentials: {
            accessKeyId: storage.accessKeyId,
            secretAccessKey: storage.secretAccessKey,
          },
          forcePathStyle: true,
        });
      } catch (err: any) {
        this.logger.warn(`Failed to initialize S3 storage client in AdminService: ${err?.message || err}`);
      }
    }
  }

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

    if (user.adminProfile || user.role === 'admin') {
      throw new ForbiddenException('Use administrator session revocation with a reason for this account.');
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

  private sanitizePractitionerRecord(practitioner: any) {
    if (!practitioner) return practitioner;
    const {
      credentials,
      nationalIdEncrypted,
      nationalIdLookupHash: _ignoredLookupHash,
      ...rest
    } = practitioner;
    return {
      ...rest,
      registrationNumber:
        rest.registrationAuthority?.toUpperCase() === 'NONE' ? null : rest.registrationNumber,
      requiresRegistrationNumber:
        rest.categoryReference?.requiresRegistrationNumber ??
        (rest.registrationAuthority?.toUpperCase() !== 'NONE'),
      credentialRequirements: Array.isArray(rest.categoryReference?.credentialRequirements)
        ? rest.categoryReference.credentialRequirements
        : [],
      hasNationalId: Boolean(nationalIdEncrypted),
      credentials: Array.isArray(credentials)
        ? credentials.map((c: any) => ({
            id: c.id,
            practitionerId: c.practitionerId,
            docType: c.docType,
            fileName: c.fileName,
            contentType: c.contentType,
            sizeBytes: c.sizeBytes,
            status: c.status,
            reviewedByUserId: c.reviewedByUserId,
            reviewedAt: c.reviewedAt,
            rejectReason: c.rejectReason,
            downloadUrl: `/v1/admin/practitioners/${practitioner.id}/credentials/${c.id}`,
            createdAt: c.createdAt,
            updatedAt: c.updatedAt,
          }))
        : undefined,
    };
  }

  async listPractitioners(query: ListPractitionersQueryDto) {
    const result = await this.adminRepository.findPractitioners(query);
    return {
      ...result,
      items: result.items.map((p: any) => this.sanitizePractitionerRecord(p)),
    };
  }

  async getPractitionerById(id: string) {
    const practitioner = await this.adminRepository.findPractitionerById(id);
    if (!practitioner) {
      throw new NotFoundException(`Practitioner with ID '${id}' not found`);
    }
    return this.sanitizePractitionerRecord(practitioner);
  }

  async getPractitionerCredentialStream(practitionerId: string, credentialId: string): Promise<{
    stream: Readable;
    contentType: string;
    fileName: string;
  }> {
    const credential = await this.adminRepository.findPractitionerCredentialById(
      practitionerId,
      credentialId,
    );
    if (!credential) {
      throw new NotFoundException('Practitioner credential document not found');
    }

    if (!this.s3Client) {
      throw new ServiceUnavailableException('Object storage is not configured in this environment');
    }

    const stream = await streamPrivateObject(this.s3Client, this.bucketName, credential.fileKey);
    return {
      stream,
      contentType: credential.contentType || 'application/octet-stream',
      fileName: credential.fileName || 'credential',
    };
  }

  async approvePractitioner(
    practitionerId: string,
    adminUserId: string,
    reason?: string,
    ipAddress?: string,
    acceptOtherQualification?: boolean,
  ) {
    return this.decidePractitionerVerification(practitionerId, {
      status: ApprovalStatus.approved,
      adminUserId,
      reason,
      ipAddress,
      requirePending: true,
      acceptOtherQualification,
    });
  }

  async recordPmdcRegisterCheck(
    practitionerId: string,
    adminUserId: string,
    reason: string,
    ipAddress?: string,
  ) {
    const practitioner = await this.adminRepository.findPractitionerById(practitionerId);
    if (!practitioner) {
      throw new NotFoundException(`Practitioner with ID '${practitionerId}' not found`);
    }
    if (
      practitioner.categoryReference?.requiresRegistrationNumber === false ||
      practitioner.registrationAuthority?.trim().toUpperCase() !== 'PMDC'
    ) {
      throw new BadRequestException({
        errorCode: 'PMDC_CHECK_NOT_APPLICABLE',
        message: 'This category or registration authority does not use the PMDC checklist.',
      });
    }
    if (!reason.trim()) {
      throw new BadRequestException({
        errorCode: 'REJECTION_REASON_REQUIRED',
        message: 'A reason for the manual PMDC check is required.',
      });
    }
    const result = await this.adminRepository.recordPmdcRegisterCheck(
      practitionerId,
      adminUserId,
    );
    await this.auditService.log({
      actorUserId: adminUserId,
      actionCode: 'PMDC_REGISTER_MANUALLY_CHECKED',
      resourceType: 'Practitioner',
      resourceId: practitionerId,
      ipAddress,
      metadata: { reason: reason.trim() },
      critical: true,
    });
    return result;
  }

  async rejectPractitioner(
    practitionerId: string,
    adminUserId: string,
    reason: string,
    ipAddress?: string,
  ) {
    if (!reason || !reason.trim()) {
      throw new BadRequestException({
        errorCode: 'REJECTION_REASON_REQUIRED',
        message: 'Rejection reason is required',
      });
    }
    return this.decidePractitionerVerification(practitionerId, {
      status: ApprovalStatus.rejected,
      adminUserId,
      reason: reason.trim(),
      ipAddress,
      requirePending: true,
    });
  }

  async revokePractitioner(
    practitionerId: string,
    adminUserId: string,
    reason: string,
    ipAddress?: string,
  ) {
    if (!reason || !reason.trim()) {
      throw new BadRequestException({
        errorCode: 'REJECTION_REASON_REQUIRED',
        message: 'Revocation reason is required',
      });
    }
    return this.decidePractitionerVerification(practitionerId, {
      status: ApprovalStatus.rejected,
      adminUserId,
      reason: reason.trim(),
      ipAddress,
      requirePending: false,
      requireApproved: true,
      actionCode: 'PRACTITIONER_REVOKED',
    });
  }

  private async decidePractitionerVerification(
    practitionerId: string,
    params: {
      status: ApprovalStatus;
      adminUserId: string;
      reason?: string;
      ipAddress?: string;
      requirePending: boolean;
      requireApproved?: boolean;
      actionCode?: string;
      acceptOtherQualification?: boolean;
    },
  ) {
    const existing = await this.adminRepository.findPractitionerById(practitionerId);
    if (!existing) {
      throw new NotFoundException(`Practitioner with ID '${practitionerId}' not found`);
    }

    if (params.requirePending && existing.verificationStatus !== ApprovalStatus.pending) {
      throw new ConflictException({
        errorCode: 'DECISION_ALREADY_RECORDED',
        message: `Practitioner application is already '${existing.verificationStatus}'`,
      });
    }

    if (params.requireApproved && existing.verificationStatus !== ApprovalStatus.approved) {
      throw new BadRequestException({
        errorCode: 'INVALID_STATUS_TRANSITION',
        message: `Only approved practitioners can be revoked (current status: '${existing.verificationStatus}')`,
      });
    }

    if (params.status === ApprovalStatus.approved && existing.user?.status !== UserStatus.active) {
      throw new BadRequestException({
        errorCode: 'USER_NOT_VERIFIED',
        message: 'Cannot approve practitioner before account OTP verification is completed',
      });
    }

    if (
      params.status === ApprovalStatus.approved &&
      (!Array.isArray(existing.credentials) || existing.credentials.length === 0)
    ) {
      throw new BadRequestException({
        errorCode: 'BAD_REQUEST',
        message: 'Cannot approve practitioner before credential evidence is submitted',
      });
    }

    if (params.status === ApprovalStatus.approved) {
      const requiresReg = existing.categoryReference?.requiresRegistrationNumber ?? true;
      const authority = existing.registrationAuthority?.trim().toUpperCase() || 'PMDC';
      if (requiresReg && authority === 'PMDC' &&
        (!existing.pmdcRegisterCheckedByUserId || !existing.pmdcRegisterCheckedAt)) {
        throw new BadRequestException({
          errorCode: 'PMDC_CHECK_REQUIRED',
          field: 'registrationNumber',
          message: 'Record a manual PMDC public-register check before approving this practitioner.',
        });
      }
      const category = existing.categoryReference;
      if (!category?.active) {
        throw new BadRequestException({
          errorCode: 'PRACTITIONER_REFERENCE_UNAVAILABLE',
          field: 'category',
          message: 'The practitioner category must be reviewed and active before approval.',
        });
      }
      const acceptedQualifications = new Set(
        category.qualifications.map((item) => item.qualificationCode),
      );
      const acceptedSpecializations = new Set(
        category.specializations.map((item) => item.specializationCode),
      );
      const qualificationCodes = existing.qualifications.map(
        (item) => item.qualificationCode,
      );
      const specializationCodes = existing.specializations.map(
        (item) => item.specializationCode,
      );
      if (qualificationCodes.some((code) => code.toUpperCase() === 'OTHER') &&
        (!existing.qualification?.trim() || params.acceptOtherQualification !== true)) {
        throw new BadRequestException({
          errorCode: 'PRACTITIONER_QUALIFICATION_MISMATCH',
          field: 'acceptOtherQualification',
          message: 'Review the submitted Other qualification and explicitly accept it before approval.',
        });
      }
      if (
        qualificationCodes.length === 0 ||
        qualificationCodes.some((code) => !acceptedQualifications.has(code)) ||
        specializationCodes.length === 0 ||
        specializationCodes.some((code) => !acceptedSpecializations.has(code))
      ) {
        throw new BadRequestException({
          errorCode: 'PRACTITIONER_QUALIFICATION_MISMATCH',
          field: 'qualifications',
          message: 'A matching category, qualification, and specialization are required for approval.',
        });
      }
      if (
        category.code === 'specialist_doctor' &&
        !qualificationCodes.some((code) =>
          ['FCPS', 'MCPS', 'MD', 'MS', 'MRCP', 'FRCS'].includes(code),
        )
      ) {
        throw new BadRequestException({
          errorCode: 'PRACTITIONER_QUALIFICATION_MISMATCH',
          field: 'qualifications',
          message: 'Specialist approval requires a reviewed postgraduate specialist qualification.',
        });
      }
      if (
        category.code === 'dental_surgeon' &&
        !qualificationCodes.some((code) => code === 'BDS' || code.startsWith('FCPS_'))
      ) {
        throw new BadRequestException({
          errorCode: 'PRACTITIONER_QUALIFICATION_MISMATCH',
          field: 'qualifications',
          message: 'Dental surgeon approval requires a reviewed dental qualification.',
        });
      }
    }

    if (params.status === ApprovalStatus.rejected && !params.reason?.trim()) {
      throw new BadRequestException({
        errorCode: 'REJECTION_REASON_REQUIRED',
        message: 'Rejection reason is required',
      });
    }

    const previousStatus = existing.verificationStatus;
    const txResult = await this.adminRepository.updatePractitionerVerification(practitionerId, {
      status: params.status,
      adminUserId: params.adminUserId,
      reason: params.reason,
      ipAddress: params.ipAddress,
      requirePending: params.requirePending,
      requireApproved: params.requireApproved,
      previousStatus,
      actionCode: params.actionCode,
      acceptOtherQualification: params.acceptOtherQualification,
    });

    if (txResult.conflict || !txResult.practitioner) {
      throw new ConflictException({
        errorCode: 'DECISION_ALREADY_RECORDED',
        message: 'Practitioner verification decision was already recorded',
      });
    }

    const updated = txResult.practitioner;
    const revokedTokensCount = txResult.revokedTokensCount;

    if (existing.user?.email) {
      const doctorName = `Dr. ${existing.givenName} ${existing.familyName}`.trim();
      void this.mailService?.sendSecurityAlertEmail(
        existing.user.email,
        doctorName,
        `Practitioner Verification Update: ${params.status.toUpperCase()}`,
        `Your HealthDastaan practitioner verification status has changed from ${previousStatus} to ${params.status}.${params.reason ? ` Notes: ${params.reason}` : ''}`,
      );
    }

    return {
      id: updated.id,
      userId: updated.userId,
      verificationStatus: updated.verificationStatus,
      previousStatus,
      verifiedByUserId: updated.verifiedByUserId,
      verifiedAt: updated.verifiedAt,
      revokedTokensCount,
      message: `Practitioner verification status updated to ${updated.verificationStatus}`,
    };
  }

  // ---------------------------------------------------------------------------
  // Admin Management (Master Admin / super_admin only)
  // ---------------------------------------------------------------------------

  async listAdmins(query?: { page?: number; limit?: number }) {
    const result = await this.adminRepository.findAdmins(query);
    return {
      data: result.data.map((admin) => this.sanitizeUser(admin)),
      meta: result.meta,
    };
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
        fullName: dto.fullName.trim(),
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
    if (dto.fullName !== undefined) {
      profileData.fullName = dto.fullName.trim();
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

  async updateOwnAdminName(
    adminUserId: string,
    fullName: string,
    ipAddress?: string,
  ) {
    const admin = await this.adminRepository.findUserById(adminUserId);
    if (!admin?.adminProfile) {
      throw new NotFoundException(`Admin with ID '${adminUserId}' not found`);
    }
    await this.adminRepository.updateAdminProfile(adminUserId, { fullName: fullName.trim() });
    await this.auditService.log({
      actorUserId: adminUserId,
      actionCode: 'ADMIN_NAME_UPDATED',
      resourceType: 'admin_profiles',
      resourceId: admin.adminProfile.id,
      ipAddress,
      metadata: { updatedFields: ['fullName'] },
      critical: true,
    });
    const refreshed = await this.adminRepository.findUserById(adminUserId);
    return this.sanitizeUser(refreshed);
  }

  async resetAdminMfa(targetAdminId: string, actorAdminUserId: string, ipAddress?: string) {
    const adminUser = await this.adminRepository.findUserById(targetAdminId);
    if (!adminUser || (!adminUser.adminProfile && adminUser.role !== 'admin')) {
      throw new NotFoundException(`Admin with ID '${targetAdminId}' not found`);
    }

    const revokedTokensCount = await this.adminRepository.resetAdminMfa(targetAdminId);

    await this.auditService.log({
      actorUserId: actorAdminUserId,
      actionCode: 'MFA_RESET',
      resourceType: 'users',
      resourceId: targetAdminId,
      ipAddress,
      metadata: {
        targetAdminId,
        revokedTokensCount,
      },
    });

    return {
      message: 'Admin MFA enrollment has been reset and existing sessions have been revoked',
      revokedTokensCount,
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
      cursor: query.cursor,
      page: query.page,
      limit: query.limit,
    });
  }

  // ---------------------------------------------------------------------------
  // Sanitization Helper
  // ---------------------------------------------------------------------------

  async listSettings() {
    return this.adminRepository.listSystemSettings();
  }

  async updateSetting(
    key: string,
    dto: { valueJson: Record<string, unknown>; reason: string },
    adminUserId: string,
    ipAddress?: string,
  ) {
    const reason = dto.reason?.trim();
    if (!reason || reason.length < 3) {
      throw new BadRequestException({
        errorCode: 'REJECTION_REASON_REQUIRED',
        field: 'reason',
        message: 'A reason is required to update system settings.',
      });
    }
    if (key === 'fee_schedule') {
      const dayStartHour = Number(dto.valueJson?.dayStartHour);
      const nightStartHour = Number(dto.valueJson?.nightStartHour);
      if (
        !Number.isInteger(dayStartHour) ||
        !Number.isInteger(nightStartHour) ||
        dayStartHour < 0 ||
        dayStartHour > 23 ||
        nightStartHour < 0 ||
        nightStartHour > 23 ||
        dayStartHour === nightStartHour
      ) {
        throw new BadRequestException({
          errorCode: 'VALIDATION_FAILED',
          field: 'valueJson',
          message: 'dayStartHour and nightStartHour must be distinct integers between 0 and 23.',
        });
      }
    }
    const valueJson =
      key === 'fee_schedule'
        ? {
            dayStartHour: Number(dto.valueJson.dayStartHour),
            nightStartHour: Number(dto.valueJson.nightStartHour),
            timezone:
              typeof dto.valueJson.timezone === 'string' && dto.valueJson.timezone.trim()
                ? dto.valueJson.timezone.trim()
                : 'Asia/Karachi',
          }
        : (dto.valueJson as any);
    return this.adminRepository.upsertSystemSettingWithAudit(
      key,
      valueJson,
      adminUserId,
      async (tx, before) => {
        await this.auditService.logInTransaction(tx, {
          actorUserId: adminUserId,
          actionCode: 'SYSTEM_SETTING_UPDATED',
          resourceType: 'system_settings',
          resourceId: key,
          ipAddress,
          metadata: { reason, before, after: valueJson },
        });
      },
    );
  }

  private sanitizeUser(user: any) {
    if (!user) return null;
    const { passwordHash, mfaSecretEncrypted, ...safe } = user;
    const activeSessionsCount =
      typeof user._count?.refreshTokens === 'number'
        ? user._count.refreshTokens
        : typeof user.activeSessionsCount === 'number'
          ? user.activeSessionsCount
          : 0;
    return {
      ...safe,
      ...(user.adminProfile || user.role === 'admin'
        ? { fullName: user.adminProfile?.fullName || 'Name not set' }
        : {}),
      activeSessionsCount,
    };
  }
}
