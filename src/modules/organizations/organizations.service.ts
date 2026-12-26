import {
  Injectable,
  Inject,
  forwardRef,
  NotFoundException,
  ConflictException,
  ForbiddenException,
  BadRequestException,
  UnauthorizedException,
  Logger,
  Optional,
  ServiceUnavailableException,
  InternalServerErrorException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import {
  ApiClientStatus,
  ApprovalStatus,
  OrganizationStatus,
  OrgStaffRole,
  MemberStatus,
  PendingRegistrationType,
  VerificationChannel,
  AuditOutcome,
} from '@prisma/client';
import { OrganizationsRepository } from './organizations.repository';
import { AuthRepository } from '../auth/auth.repository';
import { AuditService } from '../audit/audit.service';
import { MailService } from '../mail/mail.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuthService } from '../auth/auth.service';
import {
  RegisterOrganizationDto,
  OrganizationRegistrationResponseDto,
  UpdateOrganizationStatusDto,
  CreateApiClientDto,
  ListOrganizationsQueryDto,
} from './dto';

@Injectable()
export class OrganizationsService {
  private readonly logger = new Logger(OrganizationsService.name);
  private readonly saltRounds = 12;

  constructor(
    private readonly orgRepository: OrganizationsRepository,
    private readonly auditService: AuditService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    @Optional() private readonly mailService?: MailService,
    @Optional() private readonly notificationsService?: NotificationsService,
    @Optional()
    @Inject(forwardRef(() => AuthRepository))
    private readonly authRepository?: AuthRepository,
    @Optional()
    @Inject(forwardRef(() => AuthService))
    private readonly authService?: AuthService,
  ) {}

  // ============================================================================
  // 1. Organization Registration (S2-06: OTP-First Staging)
  // ============================================================================

  async registerOrganization(
    dto: RegisterOrganizationDto,
    ipAddress?: string,
  ): Promise<OrganizationRegistrationResponseDto> {
    const adminEmail = dto.admin_email.trim().toLowerCase();
    const officialEmail = dto.official_email.trim().toLowerCase();
    const adminPhone = dto.admin_phone.trim();
    const phone = dto.phone.trim();
    const typeCode = dto.type_code.toLowerCase();
    const country = dto.nationality_code.toUpperCase().slice(0, 2);

    if (!this.authService) {
      throw new InternalServerErrorException('Registration security service is unavailable');
    }
    await this.authService.assertRegistrationContactsAvailable(
      'organization',
      ipAddress,
      adminEmail,
      adminPhone,
      [officialEmail],
    );
    const existingOrg = await this.orgRepository.findOrganizationByEmail(officialEmail);
    if (existingOrg) {
      void this.auditService.log({
        actionCode: 'REGISTRATION_DUPLICATE_ATTEMPT',
        resourceType: 'registration',
        outcome: AuditOutcome.failure,
        metadata: { role: 'organization', field: 'official_email' },
      });
      throw new ConflictException({
        errorCode: 'EMAIL_ALREADY_REGISTERED',
        field: 'official_email',
        message: 'This email is already registered. Sign in or reset your password.',
      });
    }

    const passwordHash = await bcrypt.hash(dto.admin_password, this.saltRounds);
    const phoneOtp = this.generateOtp();
    const emailOtp = this.generateOtp();
    const phoneExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
    const emailExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
    const expiresAt = new Date(Math.min(phoneExpiresAt.getTime(), emailExpiresAt.getTime()));
    const challengeTtlSeconds = 600;

    if (!this.authRepository) {
      throw new InternalServerErrorException('Pending registration repository is unavailable');
    }

    await this.authRepository.cleanupExpiredPendingRegistrations();
    await this.authRepository.deleteStalePendingRegistrationsForIdentity({
      email: adminEmail,
      phone: adminPhone,
    });

    const challenge = await this.authRepository.createPendingRegistration({
      registrationType: PendingRegistrationType.organization,
      email: adminEmail,
      phone: adminPhone,
      channel: VerificationChannel.phone,
      codeHash: phoneOtp.codeHash,
      phoneCodeHash: phoneOtp.codeHash,
      emailCodeHash: emailOtp.codeHash,
      phoneLastSentAt: new Date(),
      emailLastSentAt: new Date(),
      phoneExpiresAt,
      emailExpiresAt,
      expiresAt,
      payloadJson: {
        name: dto.name.trim(),
        typeCode,
        officialEmail,
        phone,
        address: dto.address?.trim() || null,
        registrationNumber: dto.registration_number?.trim() || null,
        country,
        nationalityCode: country,
        adminFullName: dto.admin_full_name?.trim() || 'Administrator',
        passwordHash,
      },
    });

    void this.auditService.log({
      actionCode: 'ORGANIZATION_REGISTRATION_INITIATED',
      resourceType: 'PendingRegistration',
      resourceId: challenge.id,
      ipAddress,
      metadata: {
        role: 'organization',
        typeCode,
      },
    });

    const [phoneDelivery, emailDelivery] = await Promise.all([
      this.notificationsService?.sendSmsOtp(adminPhone, phoneOtp.code, 'verify_account'),
      this.mailService?.sendOtpEmail(
        adminEmail,
        dto.admin_full_name || 'Administrator',
        emailOtp.code,
        'verify_account',
      ),
    ]);
    if (!phoneDelivery?.success || !emailDelivery?.success) {
      throw new ServiceUnavailableException({
        errorCode: 'SERVICE_UNAVAILABLE',
        message: 'We could not send all verification codes. Please try again shortly.',
      });
    }

    return {
      challengeId: challenge.id,
      userId: challenge.id,
      expiresIn: challengeTtlSeconds,
      retryAfterSeconds: 60,
      unverifiedChannels: ['phone', 'email'],
      organization: {
        name: dto.name.trim(),
        type_code: typeCode,
        status: OrganizationStatus.pending,
        official_email: officialEmail,
        phone,
      },
      admin: {
        email: adminEmail,
        full_name: dto.admin_full_name,
        role: 'owner',
      },
      message:
        'Verification codes sent. Verify both your phone number and email address to create your organization account. Platform Admin approval is required before activation.',
    };
  }

  // ============================================================================
  // 2. Admin Review & Approval
  // ============================================================================

  async listOrganizations(query: ListOrganizationsQueryDto) {
    return this.orgRepository.findOrganizations(query);
  }

  async getOrganizationById(id: string) {
    const org = await this.orgRepository.findOrganizationById(id);
    if (!org) {
      throw new NotFoundException(`Organization with ID '${id}' not found`);
    }
    return org;
  }

  async updateOrganizationStatus(
    id: string,
    dto: UpdateOrganizationStatusDto,
    adminUserId: string,
    ipAddress?: string,
  ) {
    const org = await this.orgRepository.findOrganizationById(id);
    if (!org) {
      throw new NotFoundException(`Organization with ID '${id}' not found`);
    }

    let targetStatus: OrganizationStatus;
    const lowerStatus = dto.status.toLowerCase();
    if (lowerStatus === 'approve' || lowerStatus === 'verified') {
      targetStatus = OrganizationStatus.verified;
    } else if (lowerStatus === 'reject' || lowerStatus === 'rejected') {
      targetStatus = OrganizationStatus.rejected;
    } else if (lowerStatus === 'suspend' || lowerStatus === 'suspended') {
      targetStatus = OrganizationStatus.suspended;
    } else if (lowerStatus === 'pending') {
      targetStatus = OrganizationStatus.pending;
    } else {
      throw new BadRequestException(`Invalid status value: ${dto.status}`);
    }

    const updated = await this.orgRepository.updateOrganizationStatus(id, targetStatus);

    // ADR-BE-002: Cascade Token Revocation & Kill-Switch on Suspension or Rejection
    if (
      targetStatus === OrganizationStatus.suspended ||
      targetStatus === OrganizationStatus.rejected
    ) {
      await this.orgRepository.revokeAllApiClientsForOrg(id);
      if (typeof this.orgRepository.revokeMemberTokensForOrg === 'function') {
        await this.orgRepository.revokeMemberTokensForOrg(id);
      }
      this.logger.warn(
        `[Organizations] Revoked active API clients and member refresh tokens for ${targetStatus} organization ${id}`,
      );
    }

    await this.auditService.log({
      actorUserId: adminUserId,
      actionCode: 'ORGANIZATION_STATUS_UPDATED',
      resourceType: 'organizations',
      resourceId: id,
      ipAddress,
      metadata: {
        organizationId: id,
        previousStatus: org.status,
        newStatus: targetStatus,
        reason: dto.reason || null,
        updatedBy: adminUserId,
      },
    });

    this.logger.log(
      `[Organizations] Status of ${org.name} (${id}) updated from ${org.status} to ${targetStatus} by admin ${adminUserId}`,
    );

    if (org.contactEmail) {
      void this.mailService?.sendOrganizationStatusEmail(
        org.contactEmail,
        org.name,
        org.name,
        targetStatus,
        dto.reason,
      );
    }

    return {
      id: updated.id,
      name: updated.name,
      status: updated.status,
      previousStatus: org.status,
      updatedAt: updated.updatedAt,
    };
  }

  // ============================================================================
  // 3. API Clients (OAuth2 Client Credentials)
  // ============================================================================

  async createApiClient(userId: string, dto: CreateApiClientDto, ipAddress?: string) {
    const membership = await this.resolveAdminMembership(userId, dto.organizationId);

    if (membership.organization.status !== OrganizationStatus.verified) {
      throw new BadRequestException(
        `Cannot create API clients: organization '${membership.organization.name}' is not in verified status (current status: ${membership.organization.status})`,
      );
    }

    const clientId = `hd_live_${crypto.randomBytes(12).toString('hex')}`;
    const rawSecret = `hd_sec_${crypto.randomBytes(24).toString('hex')}`;
    const secretHash = await bcrypt.hash(rawSecret, 10);

    const client = await this.orgRepository.createApiClient({
      organizationId: membership.organizationId,
      name: dto.name.trim(),
      clientId,
      secretHash,
      scopes: dto.scopes,
      status: 'active',
    });

    await this.auditService.log({
      actorUserId: userId,
      actionCode: 'API_CLIENT_CREATED',
      resourceType: 'api_clients',
      resourceId: client.id,
      ipAddress,
      metadata: {
        organizationId: membership.organizationId,
        clientId,
        name: client.name,
        scopes: client.scopes,
      },
    });

    return {
      id: client.id,
      organizationId: client.organizationId,
      name: client.name,
      clientId: client.clientId,
      clientSecret: rawSecret,
      scopes: client.scopes,
      status: client.status,
      createdAt: client.createdAt,
      warning: 'Store this clientSecret securely. It will never be shown again.',
    };
  }

  async listApiClients(
    userId: string,
    organizationId?: string,
    query?: { page?: number; limit?: number },
  ) {
    const membership = await this.resolveMemberMembership(userId, organizationId);
    if (membership.organization.status !== OrganizationStatus.verified) {
      throw new ForbiddenException(
        `Organization '${membership.organization.name}' is not verified (current status: ${membership.organization.status})`,
      );
    }
    return this.orgRepository.findApiClientsByOrg(membership.organizationId, query);
  }

  async deleteApiClient(userId: string, apiClientId: string, ipAddress?: string) {
    const client = await this.orgRepository.findApiClientById(apiClientId);
    if (!client) {
      throw new NotFoundException(`API Client with ID '${apiClientId}' not found`);
    }

    // Verify user is owner/admin of that client's organization
    const membership = await this.resolveAdminMembership(userId, client.organizationId);
    if (membership.organization.status !== OrganizationStatus.verified) {
      throw new ForbiddenException(
        `Organization '${membership.organization.name}' is not verified (current status: ${membership.organization.status})`,
      );
    }

    const updated = await this.orgRepository.revokeApiClient(apiClientId);

    await this.auditService.log({
      actorUserId: userId,
      actionCode: 'API_CLIENT_REVOKED',
      resourceType: 'api_clients',
      resourceId: client.id,
      ipAddress,
      metadata: {
        organizationId: client.organizationId,
        clientId: client.clientId,
      },
    });

    return {
      id: updated.id,
      clientId: updated.clientId,
      status: updated.status,
      revokedAt: updated.revokedAt,
      message: 'API Client credentials have been permanently revoked.',
    };
  }

  // ============================================================================
  // 4. Token Exchange (OAuth2 Client Credentials Grant)
  // ============================================================================

  async authenticateClientCredentials(clientId: string, clientSecret: string, ipAddress?: string) {
    const client = await this.orgRepository.findApiClientByClientId(clientId);
    if (!client) {
      throw new UnauthorizedException('Invalid client credentials');
    }

    const isMatch = await bcrypt.compare(clientSecret, client.secretHash);
    if (!isMatch) {
      throw new UnauthorizedException('Invalid client credentials');
    }

    if (client.status === 'suspended') {
      throw new ForbiddenException({
        errorCode: 'API_CLIENT_SUSPENDED',
        message: 'Your API client has been suspended by the platform. Contact support for assistance.',
      });
    }

    if (client.status !== 'active' || client.organization.status !== OrganizationStatus.verified) {
      throw new ForbiddenException({
        errorCode: 'API_CLIENT_DISABLED',
        message: 'Your API client is disabled. Contact support for assistance.',
      });
    }

    await this.orgRepository.updateApiClientLastUsed(client.id);

    const payload = {
      sub: client.id,
      organizationId: client.organizationId,
      role: 'api_client',
      roles: ['api_client'],
      scopes: client.scopes,
      type: 'client_credentials',
    };

    const secret =
      this.configService.get<string>('app.jwt.accessSecret') ||
      process.env.JWT_ACCESS_SECRET;

    if (!secret) {
      throw new Error('JWT_ACCESS_SECRET is not configured');
    }

    const expiresIn = 3600; // 1 hour token for machine-to-machine
    const accessToken = this.jwtService.sign(payload, {
      secret,
      expiresIn: `${expiresIn}s` as any,
    });

    await this.auditService.log({
      actorApiClientId: client.id,
      actionCode: 'CLIENT_CREDENTIALS_AUTH',
      resourceType: 'api_clients',
      resourceId: client.id,
      ipAddress,
      metadata: {
        organizationId: client.organizationId,
        clientId: client.clientId,
        scopes: client.scopes,
      },
    });

    return {
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: expiresIn,
      scope: client.scopes.join(' '),
    };
  }

  async rotateApiClient(userId: string, apiClientId: string, ipAddress?: string) {
    const client = await this.orgRepository.findApiClientById(apiClientId);
    if (!client) {
      throw new NotFoundException(`API Client with ID '${apiClientId}' not found`);
    }
    const membership = await this.resolveAdminMembership(userId, client.organizationId);
    if (membership.organization.status !== OrganizationStatus.verified) {
      throw new ForbiddenException(
        `Organization '${membership.organization.name}' is not verified (current status: ${membership.organization.status})`,
      );
    }
    if (client.status !== 'active') {
      throw new BadRequestException('Cannot rotate secret of a revoked API client');
    }

    const rawSecret = `hd_sec_${crypto.randomBytes(24).toString('hex')}`;
    const secretHash = await bcrypt.hash(rawSecret, 10);
    await this.orgRepository.rotateApiClientSecret(client.id, secretHash);

    await this.auditService.log({
      actorUserId: userId,
      actionCode: 'API_CLIENT_ROTATED',
      resourceType: 'api_clients',
      resourceId: client.id,
      ipAddress,
      metadata: {
        organizationId: client.organizationId,
        clientId: client.clientId,
      },
    });

    return {
      id: client.id,
      organizationId: client.organizationId,
      name: client.name,
      clientId: client.clientId,
      clientSecret: rawSecret,
      scopes: client.scopes,
      status: client.status,
      warning: 'Store this new clientSecret securely. It will never be shown again.',
    };
  }

  // ============================================================================
  // 5. Organization Staff, Practitioner Affiliations, Departments & Services (G1, G2)
  // ============================================================================

  async getMyOrganizationOverview(userId: string, organizationId?: string) {
    const membership = await this.resolveMemberMembership(userId, organizationId);
    return this.orgRepository.findOrganizationOverview(membership.organizationId);
  }

  async updateMyOrganizationProfile(
    userId: string,
    dto: {
      organizationId?: string;
      name?: string;
      typeCode?: string;
      contactEmail?: string;
      contactPhone?: string;
      address?: string;
      city?: string;
    },
    ipAddress?: string,
  ) {
    const membership = await this.resolveAdminMembership(userId, dto.organizationId);
    const org = membership.organization;

    if (org.status === OrganizationStatus.verified) {
      const nameChanged =
        dto.name !== undefined && org.name.trim().length > 0 && dto.name.trim() !== org.name.trim();
      const typeChanged =
        dto.typeCode !== undefined &&
        org.typeCode.trim().length > 0 &&
        dto.typeCode.trim() !== org.typeCode.trim();
      const emailChanged =
        dto.contactEmail !== undefined &&
        Boolean(org.contactEmail?.trim()) &&
        dto.contactEmail.trim() !== org.contactEmail?.trim();
      const phoneChanged =
        dto.contactPhone !== undefined &&
        Boolean(org.contactPhone?.trim()) &&
        dto.contactPhone.trim() !== org.contactPhone?.trim();
      if (nameChanged || typeChanged || emailChanged || phoneChanged) {
        throw new ConflictException({
          errorCode: 'FIELD_LOCKED',
          message:
            'Verified organization name, type, and contact details are locked. Submit a profile change request instead.',
        });
      }
    }

    const patchData: {
      name?: string;
      typeCode?: string;
      contactEmail?: string;
      contactPhone?: string;
      address?: string;
      city?: string;
    } = {
      ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
      ...(dto.typeCode !== undefined ? { typeCode: dto.typeCode.trim() } : {}),
      ...(dto.contactEmail !== undefined ? { contactEmail: dto.contactEmail.trim() } : {}),
      ...(dto.contactPhone !== undefined ? { contactPhone: dto.contactPhone.trim() } : {}),
      ...(dto.address !== undefined ? { address: dto.address.trim() } : {}),
      ...(dto.city !== undefined ? { city: dto.city.trim() } : {}),
    };

    const oldValues: Record<string, unknown> = {};
    const newValues: Record<string, unknown> = {};
    for (const key of Object.keys(patchData) as Array<keyof typeof patchData>) {
      oldValues[key] = (org as Record<string, unknown>)[key] ?? null;
      newValues[key] = patchData[key];
    }

    const updated = await this.orgRepository.updateOrganizationProfile(org.id, patchData);

    await this.auditService.log({
      actorUserId: userId,
      organizationId: org.id,
      actionCode: 'ORGANIZATION_PROFILE_UPDATED',
      resourceType: 'organizations',
      resourceId: org.id,
      ipAddress,
      metadata: { oldValues, newValues },
    });

    return updated;
  }

  async listMembers(
    userId: string,
    organizationId?: string,
    query?: { page?: number; limit?: number; search?: string },
  ) {
    const membership = await this.resolveMemberMembership(userId, organizationId);
    return this.orgRepository.listMembersByOrg(membership.organizationId, query);
  }

  async addMember(
    userId: string,
    dto: { organizationId?: string; email: string; staffRole: any; departmentId?: string },
    ipAddress?: string,
  ) {
    const membership = await this.resolveAdminMembership(userId, dto.organizationId);
    if (membership.organization.status !== OrganizationStatus.verified) {
      throw new BadRequestException('Organization must be verified to add members');
    }

    const targetUser = await this.orgRepository.findUserByEmail(dto.email);
    if (!targetUser) {
      throw new NotFoundException(`No registered user found with email '${dto.email}'`);
    }

    if (dto.departmentId) {
      const dept = await this.orgRepository.findDepartmentById(dto.departmentId);
      if (!dept || dept.organizationId !== membership.organizationId) {
        throw new BadRequestException('Department does not belong to this organization');
      }
    }

    if (dto.staffRole === 'practitioner') {
      if (!targetUser.practitioner || targetUser.practitioner.verificationStatus !== 'approved') {
        throw new BadRequestException('Only verified practitioners can be added with practitioner role');
      }
    }

    const member = await this.orgRepository.upsertOrgMember({
      userId: targetUser.id,
      organizationId: membership.organizationId,
      staffRole: dto.staffRole,
      status: 'active',
      departmentId: dto.departmentId ?? null,
      invitedByUserId: userId,
    });

    if (dto.staffRole === 'practitioner' && targetUser.practitioner) {
      await this.orgRepository.upsertPractitionerAffiliation({
        practitionerId: targetUser.practitioner.id,
        organizationId: membership.organizationId,
        specialtyCode: targetUser.practitioner.category || 'general',
        departmentId: dto.departmentId ?? null,
      });
    }

    await this.auditService.log({
      actorUserId: userId,
      actionCode: 'ORG_MEMBER_ADDED',
      resourceType: 'organization_members',
      resourceId: member.id,
      ipAddress,
      metadata: {
        organizationId: membership.organizationId,
        targetUserId: targetUser.id,
        staffRole: dto.staffRole,
        departmentId: dto.departmentId ?? null,
      },
    });

    return member;
  }

  async updateMember(
    userId: string,
    memberId: string,
    dto: { staffRole?: any; status?: any; departmentId?: string | null },
    ipAddress?: string,
  ) {
    const existing = await this.orgRepository.findMemberById(memberId);
    if (!existing) {
      throw new NotFoundException(`Organization member '${memberId}' not found`);
    }
    const adminMembership = await this.resolveAdminMembership(userId, existing.organizationId);

    if (dto.departmentId) {
      const dept = await this.orgRepository.findDepartmentById(dto.departmentId);
      if (!dept || dept.organizationId !== adminMembership.organizationId) {
        throw new BadRequestException('Department does not belong to this organization');
      }
    }

    // Prevent removing/deactivating the last active owner
    if (
      existing.staffRole === 'owner' &&
      existing.status === 'active' &&
      ((dto.staffRole && dto.staffRole !== 'owner') || (dto.status && dto.status !== 'active'))
    ) {
      const activeOwners = await this.orgRepository.countActiveOwners(existing.organizationId);
      if (activeOwners <= 1) {
        throw new BadRequestException('Cannot demote or deactivate the last active organization owner');
      }
    }

    const updated = await this.orgRepository.updateOrgMember(memberId, {
      ...(dto.staffRole ? { staffRole: dto.staffRole } : {}),
      ...(dto.status ? { status: dto.status } : {}),
      ...(dto.status === 'suspended' ? { deactivatedAt: new Date() } : {}),
      ...(dto.status === 'active' ? { deactivatedAt: null } : {}),
      ...(dto.departmentId !== undefined
        ? { departmentId: dto.departmentId === '' ? null : dto.departmentId }
        : {}),
    });

    const actionCode =
      dto.status === 'suspended'
        ? 'ORG_MEMBER_DEACTIVATED'
        : dto.status === 'active' && existing.status !== 'active'
          ? 'ORG_MEMBER_REACTIVATED'
          : 'ORG_MEMBER_UPDATED';

    await this.auditService.log({
      actorUserId: userId,
      actionCode,
      resourceType: 'organization_members',
      resourceId: memberId,
      ipAddress,
      metadata: {
        organizationId: existing.organizationId,
        previousRole: existing.staffRole,
        newRole: updated.staffRole,
        previousStatus: existing.status,
        newStatus: updated.status,
        departmentId: updated.departmentId,
      },
    });

    return updated;
  }

  async listPractitioners(userId: string, organizationId?: string, query?: { page?: number; limit?: number }) {
    const membership = await this.resolveMemberMembership(userId, organizationId);
    return this.orgRepository.listPractitionerRolesByOrg(membership.organizationId, query);
  }

  async affiliatePractitioner(
    userId: string,
    dto: {
      organizationId?: string;
      email: string;
      specialtyCode?: string;
      departmentId?: string;
      serviceMode?: any;
      feeAmount?: number;
      feeNightAmount?: number;
    },
    ipAddress?: string,
  ) {
    const membership = await this.resolveAdminMembership(userId, dto.organizationId);
    if (membership.organization.status !== OrganizationStatus.verified) {
      throw new BadRequestException('Organization must be verified to affiliate practitioners');
    }

    const targetUser = await this.orgRepository.findUserByEmail(dto.email);
    if (!targetUser || !targetUser.practitioner) {
      throw new NotFoundException(`No practitioner found for email '${dto.email}'`);
    }
    if (targetUser.practitioner.verificationStatus !== 'approved') {
      throw new BadRequestException('Practitioner must be verified/approved before affiliation');
    }

    if (dto.departmentId) {
      const dept = await this.orgRepository.findDepartmentById(dto.departmentId);
      if (!dept || dept.organizationId !== membership.organizationId) {
        throw new BadRequestException('Department does not belong to this organization');
      }
    }

    await this.orgRepository.upsertOrgMember({
      userId: targetUser.id,
      organizationId: membership.organizationId,
      staffRole: 'practitioner',
      status: 'active',
      departmentId: dto.departmentId ?? null,
      invitedByUserId: userId,
    });

    const role = await this.orgRepository.upsertPractitionerAffiliation({
      practitionerId: targetUser.practitioner.id,
      organizationId: membership.organizationId,
      specialtyCode: dto.specialtyCode?.trim() || targetUser.practitioner.category || 'general',
      departmentId: dto.departmentId ?? null,
      serviceMode: dto.serviceMode,
      feeAmount: dto.feeAmount,
      feeNightAmount: dto.feeNightAmount,
    });

    await this.auditService.log({
      actorUserId: userId,
      actionCode: 'ORG_PRACTITIONER_AFFILIATED',
      resourceType: 'practitioner_roles',
      resourceId: role.id,
      ipAddress,
      metadata: {
        organizationId: membership.organizationId,
        practitionerId: targetUser.practitioner.id,
        departmentId: dto.departmentId ?? null,
      },
    });

    return role;
  }

  async updatePractitionerAffiliation(
    userId: string,
    roleId: string,
    dto: { departmentId?: string | null; isActive?: boolean },
    ipAddress?: string,
  ) {
    const existing = await this.orgRepository.findPractitionerRoleById(roleId);
    if (!existing) {
      throw new NotFoundException(`Practitioner affiliation '${roleId}' not found`);
    }
    const adminMembership = await this.resolveAdminMembership(userId, existing.organizationId);

    if (dto.departmentId) {
      const dept = await this.orgRepository.findDepartmentById(dto.departmentId);
      if (!dept || dept.organizationId !== adminMembership.organizationId) {
        throw new BadRequestException('Department does not belong to this organization');
      }
    }

    const updated = await this.orgRepository.updatePractitionerRole(roleId, {
      ...(dto.departmentId !== undefined
        ? { departmentId: dto.departmentId === '' ? null : dto.departmentId }
        : {}),
      ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
    });

    await this.auditService.log({
      actorUserId: userId,
      actionCode: 'ORG_PRACTITIONER_AFFILIATION_UPDATED',
      resourceType: 'practitioner_roles',
      resourceId: roleId,
      ipAddress,
      metadata: {
        organizationId: existing.organizationId,
        departmentId: updated.departmentId,
        isActive: updated.isActive,
      },
    });

    return updated;
  }

  async listDepartments(userId: string, organizationId?: string, query?: { page?: number; limit?: number }) {
    const membership = await this.resolveMemberMembership(userId, organizationId);
    return this.orgRepository.listDepartmentsByOrg(membership.organizationId, query);
  }

  async createDepartment(
    userId: string,
    dto: { organizationId?: string; name: string; code?: string; description?: string },
    ipAddress?: string,
  ) {
    const membership = await this.resolveAdminMembership(userId, dto.organizationId);
    const dept = await this.orgRepository.createDepartment({
      organizationId: membership.organizationId,
      name: dto.name.trim(),
      code: dto.code?.trim() || null,
      description: dto.description?.trim() || null,
      isActive: true,
    });
    await this.auditService.log({
      actorUserId: userId,
      actionCode: 'ORG_DEPARTMENT_CREATED',
      resourceType: 'departments',
      resourceId: dept.id,
      ipAddress,
      metadata: { organizationId: membership.organizationId, name: dept.name },
    });
    return dept;
  }

  async updateDepartment(
    userId: string,
    departmentId: string,
    dto: { name?: string; code?: string; description?: string; isActive?: boolean },
    ipAddress?: string,
  ) {
    const existing = await this.orgRepository.findDepartmentById(departmentId);
    if (!existing) throw new NotFoundException(`Department '${departmentId}' not found`);
    await this.resolveAdminMembership(userId, existing.organizationId);
    const updated = await this.orgRepository.updateDepartment(departmentId, {
      ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
      ...(dto.code !== undefined ? { code: dto.code?.trim() || null } : {}),
      ...(dto.description !== undefined ? { description: dto.description?.trim() || null } : {}),
      ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
    });
    await this.auditService.log({
      actorUserId: userId,
      actionCode: 'ORG_DEPARTMENT_UPDATED',
      resourceType: 'departments',
      resourceId: departmentId,
      ipAddress,
      metadata: { organizationId: existing.organizationId, isActive: updated.isActive },
    });
    return updated;
  }

  async listServices(
    userId: string,
    organizationId?: string,
    query?: { page?: number; limit?: number; departmentId?: string },
  ) {
    const membership = await this.resolveMemberMembership(userId, organizationId);
    return this.orgRepository.listServicesByOrg(membership.organizationId, query);
  }

  async createService(
    userId: string,
    dto: {
      organizationId?: string;
      departmentId?: string;
      name: string;
      code?: string;
      description?: string;
      feeAmount?: number;
    },
    ipAddress?: string,
  ) {
    const membership = await this.resolveAdminMembership(userId, dto.organizationId);
    if (dto.departmentId) {
      const dept = await this.orgRepository.findDepartmentById(dto.departmentId);
      if (!dept || dept.organizationId !== membership.organizationId) {
        throw new BadRequestException('Department does not belong to this organization');
      }
    }
    const service = await this.orgRepository.createOrgService({
      organizationId: membership.organizationId,
      departmentId: dto.departmentId ?? null,
      name: dto.name.trim(),
      code: dto.code?.trim() || null,
      description: dto.description?.trim() || null,
      feeAmount: dto.feeAmount ?? null,
      isActive: true,
    });
    await this.auditService.log({
      actorUserId: userId,
      actionCode: 'ORG_SERVICE_CREATED',
      resourceType: 'organization_services',
      resourceId: service.id,
      ipAddress,
      metadata: { organizationId: membership.organizationId, name: service.name },
    });
    return service;
  }

  async updateService(
    userId: string,
    serviceId: string,
    dto: {
      departmentId?: string | null;
      name?: string;
      code?: string;
      description?: string;
      feeAmount?: number;
      isActive?: boolean;
    },
    ipAddress?: string,
  ) {
    const existing = await this.orgRepository.findServiceById(serviceId);
    if (!existing) throw new NotFoundException(`Service '${serviceId}' not found`);
    await this.resolveAdminMembership(userId, existing.organizationId);
    if (dto.departmentId) {
      const dept = await this.orgRepository.findDepartmentById(dto.departmentId);
      if (!dept || dept.organizationId !== existing.organizationId) {
        throw new BadRequestException('Department does not belong to this organization');
      }
    }
    const updated = await this.orgRepository.updateOrgService(serviceId, {
      ...(dto.departmentId !== undefined
        ? { departmentId: dto.departmentId === '' ? null : dto.departmentId }
        : {}),
      ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
      ...(dto.code !== undefined ? { code: dto.code?.trim() || null } : {}),
      ...(dto.description !== undefined ? { description: dto.description?.trim() || null } : {}),
      ...(dto.feeAmount !== undefined ? { feeAmount: dto.feeAmount } : {}),
      ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
    });
    await this.auditService.log({
      actorUserId: userId,
      actionCode: 'ORG_SERVICE_UPDATED',
      resourceType: 'organization_services',
      resourceId: serviceId,
      ipAddress,
      metadata: { organizationId: existing.organizationId, isActive: updated.isActive },
    });
    return updated;
  }

  // ============================================================================
  // Helpers
  // ============================================================================

  private async resolveAdminMembership(userId: string, organizationId?: string) {
    const membership = await this.orgRepository.findUserMembership(userId, organizationId);
    if (!membership) {
      throw new ForbiddenException('User does not belong to the specified organization');
    }

    if (
      membership.staffRole !== OrgStaffRole.owner &&
      membership.staffRole !== OrgStaffRole.admin
    ) {
      throw new ForbiddenException(
        `Insufficient privileges: requires organization 'owner' or 'admin' role (user has '${membership.staffRole}')`,
      );
    }

    return membership;
  }

  private async resolveMemberMembership(userId: string, organizationId?: string) {
    const membership = await this.orgRepository.findUserMembership(userId, organizationId);
    if (!membership) {
      throw new ForbiddenException('User does not belong to any active organization');
    }
    return membership;
  }

  private generateOtp(): { code: string; codeHash: string } {
    const code = crypto.randomInt(100000, 1000000).toString();
    const codeHash = crypto.createHash('sha256').update(code).digest('hex');
    return { code, codeHash };
  }

  // ============================================================================
  // 5. Practitioner Affiliation Requests (FR-044 / R3)
  // ============================================================================

  async listVerifiedOrganizationsDirectory(
    search?: string,
    query?: { page?: number; limit?: number },
  ) {
    const page = Math.max(1, query?.page ?? 1);
    const limit = Math.min(100, Math.max(1, query?.limit ?? 20));
    const skip = (page - 1) * limit;
    const prisma = this.orgRepository['prisma'];
    const where: any = {
      status: OrganizationStatus.verified,
      isIndividual: false,
      isSystem: false,
      ...(search?.trim()
        ? {
            OR: [
              { name: { contains: search.trim(), mode: 'insensitive' } },
              { city: { contains: search.trim(), mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [total, items] = await Promise.all([
      prisma.organization.count({ where }),
      prisma.organization.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        select: { id: true, name: true, typeCode: true, city: true, address: true },
      }),
    ]);
    return {
      data: items,
      meta: { page, limit, total, totalPages: total === 0 ? 0 : Math.ceil(total / limit) },
    };
  }

  async listPractitionerAffiliations(userId: string) {
    const prisma = this.orgRepository['prisma'];
    const practitioner = await prisma.practitioner.findUnique({ where: { userId } });
    if (!practitioner) {
      throw new ForbiddenException('Practitioner profile not found');
    }
    const roles = await prisma.practitionerRole.findMany({
      where: { practitionerId: practitioner.id },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      include: {
        organization: { select: { id: true, name: true, typeCode: true, city: true, isIndividual: true, status: true } },
        department: { select: { id: true, name: true } },
      },
    });
    return {
      data: roles.map((r: any) => ({
        id: r.id,
        organizationId: r.organizationId,
        organizationName: r.organization?.name ?? '',
        organizationType: r.organization?.typeCode ?? 'clinic',
        organizationCity: r.organization?.city ?? null,
        isIndividual: Boolean(r.organization?.isIndividual),
        specialtyCode: r.specialtyCode,
        affiliationStatus: r.affiliationStatus,
        isActive: r.isActive,
        departmentId: r.departmentId,
        departmentName: r.department?.name ?? null,
        requestedAt: r.requestedAt,
        respondedAt: r.respondedAt,
        leftAt: r.leftAt,
      })),
    };
  }

  async requestPractitionerAffiliation(
    userId: string,
    dto: { organizationId: string; specialtyCode?: string },
    ipAddress?: string,
  ) {
    const prisma = this.orgRepository['prisma'];
    const practitioner = await prisma.practitioner.findUnique({ where: { userId } });
    if (!practitioner || practitioner.verificationStatus !== ApprovalStatus.approved) {
      throw new ForbiddenException('Only approved practitioners can request organization affiliation');
    }
    const org = await prisma.organization.findUnique({ where: { id: dto.organizationId } });
    if (!org || org.status !== OrganizationStatus.verified || org.isIndividual) {
      throw new BadRequestException('Target verified healthcare organization not found');
    }
    const specialtyCode =
      dto.specialtyCode?.trim() ||
      practitioner.category ||
      'General Practice';
    const existing = await prisma.practitionerRole.findUnique({
      where: {
        practitionerId_organizationId_specialtyCode: {
          practitionerId: practitioner.id,
          organizationId: org.id,
          specialtyCode,
        },
      },
    });
    if (existing && (existing.affiliationStatus === 'active' || existing.affiliationStatus === 'pending')) {
      throw new ConflictException(
        existing.affiliationStatus === 'active'
          ? 'You are already affiliated with this organization'
          : 'An affiliation request is already pending for this organization',
      );
    }
    const now = new Date();
    const role = existing
      ? await prisma.practitionerRole.update({
          where: { id: existing.id },
          data: {
            affiliationStatus: 'pending',
            isActive: false,
            requestedAt: now,
            respondedAt: null,
            leftAt: null,
          },
        })
      : await prisma.practitionerRole.create({
          data: {
            practitionerId: practitioner.id,
            organizationId: org.id,
            specialtyCode,
            languages: ['Urdu', 'English'],
            affiliationStatus: 'pending',
            isActive: false,
            requestedAt: now,
          },
        });

    await this.auditService.log({
      actorUserId: userId,
      organizationId: org.id,
      actionCode: 'AFFILIATION_REQUESTED',
      resourceType: 'practitioner_roles',
      resourceId: role.id,
      ipAddress,
      metadata: { practitionerId: practitioner.id, organizationId: org.id, specialtyCode },
    });
    return role;
  }

  async leavePractitionerAffiliation(userId: string, roleId: string, ipAddress?: string) {
    const prisma = this.orgRepository['prisma'];
    const practitioner = await prisma.practitioner.findUnique({ where: { userId } });
    if (!practitioner) {
      throw new ForbiddenException('Practitioner profile not found');
    }
    const role = await prisma.practitionerRole.findUnique({
      where: { id: roleId },
      include: { organization: true },
    });
    if (!role || role.practitionerId !== practitioner.id) {
      throw new NotFoundException('Affiliation record not found');
    }
    if (role.organization?.isIndividual) {
      throw new BadRequestException('Cannot leave your own individual practice');
    }
    if (role.affiliationStatus === 'left') {
      return role;
    }
    const now = new Date();
    const updated = await prisma.practitionerRole.update({
      where: { id: role.id },
      data: { affiliationStatus: 'left', isActive: false, leftAt: now },
    });
    await prisma.organizationMember.updateMany({
      where: { userId, organizationId: role.organizationId, staffRole: OrgStaffRole.practitioner },
      data: { status: MemberStatus.left, deactivatedAt: now },
    });
    await this.auditService.log({
      actorUserId: userId,
      organizationId: role.organizationId,
      actionCode: 'AFFILIATION_LEFT',
      resourceType: 'practitioner_roles',
      resourceId: role.id,
      ipAddress,
      metadata: { practitionerId: practitioner.id, organizationId: role.organizationId },
    });
    return updated;
  }

  async listPractitionerAffiliationRequests(
    userId: string,
    organizationId?: string,
    status?: string,
    query?: { page?: number; limit?: number },
  ) {
    const membership = await this.resolveAdminMembership(userId, organizationId);
    const page = Math.max(1, query?.page ?? 1);
    const limit = Math.min(100, Math.max(1, query?.limit ?? 20));
    const skip = (page - 1) * limit;
    const prisma = this.orgRepository['prisma'];
    const where: any = {
      organizationId: membership.organizationId,
      ...(status ? { affiliationStatus: status } : {}),
    };
    const [total, rows] = await Promise.all([
      prisma.practitionerRole.count({ where }),
      prisma.practitionerRole.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ requestedAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
        include: {
          practitioner: {
            select: {
              id: true,
              givenName: true,
              familyName: true,
              category: true,
              specializations: true,
              registrationNumber: true,
              user: { select: { email: true } },
            },
          },
          department: { select: { id: true, name: true } },
        },
      }),
    ]);
    return {
      data: rows.map((r: any) => ({
        id: r.id,
        organizationId: r.organizationId,
        practitionerId: r.practitionerId,
        practitionerName: r.practitioner
          ? `${r.practitioner.givenName} ${r.practitioner.familyName}`.trim()
          : 'Doctor',
        practitionerEmail: r.practitioner?.user?.email ?? null,
        category: r.practitioner?.category ?? null,
        specialtyCode: r.specialtyCode,
        registrationNumber: r.practitioner?.registrationNumber ?? null,
        affiliationStatus: r.affiliationStatus,
        isActive: r.isActive,
        departmentId: r.departmentId,
        departmentName: r.department?.name ?? null,
        requestedAt: r.requestedAt,
        respondedAt: r.respondedAt,
        leftAt: r.leftAt,
      })),
      meta: { page, limit, total, totalPages: total === 0 ? 0 : Math.ceil(total / limit) },
    };
  }

  async respondToPractitionerAffiliationRequest(
    userId: string,
    roleId: string,
    action: 'accept' | 'decline',
    departmentId?: string,
    ipAddress?: string,
  ) {
    const prisma = this.orgRepository['prisma'];
    const role = await prisma.practitionerRole.findUnique({
      where: { id: roleId },
      include: { practitioner: true },
    });
    if (!role) {
      throw new NotFoundException('Affiliation request not found');
    }
    const adminMembership = await this.resolveAdminMembership(userId, role.organizationId);
    if (role.affiliationStatus !== 'pending') {
      throw new BadRequestException('Only pending affiliation requests can be accepted or declined');
    }
    if (departmentId) {
      const dept = await this.orgRepository.findDepartmentById(departmentId);
      if (!dept || dept.organizationId !== adminMembership.organizationId) {
        throw new BadRequestException('Department does not belong to this organization');
      }
    }
    const now = new Date();
    const nextStatus = action === 'accept' ? 'active' : 'declined';
    const updated = await prisma.practitionerRole.update({
      where: { id: role.id },
      data: {
        affiliationStatus: nextStatus,
        isActive: action === 'accept',
        respondedAt: now,
        ...(departmentId !== undefined ? { departmentId: departmentId || null } : {}),
      },
    });
    if (action === 'accept' && role.practitioner?.userId) {
      await prisma.organizationMember.upsert({
        where: {
          userId_organizationId: {
            userId: role.practitioner.userId,
            organizationId: role.organizationId,
          },
        },
        update: {
          status: MemberStatus.active,
          deactivatedAt: null,
          ...(departmentId ? { departmentId } : {}),
        },
        create: {
          userId: role.practitioner.userId,
          organizationId: role.organizationId,
          staffRole: OrgStaffRole.practitioner,
          status: MemberStatus.active,
          departmentId: departmentId || null,
          invitedByUserId: userId,
          invitedAt: now,
        },
      });
    }
    await this.auditService.log({
      actorUserId: userId,
      organizationId: role.organizationId,
      actionCode: action === 'accept' ? 'AFFILIATION_ACCEPTED' : 'AFFILIATION_DECLINED',
      resourceType: 'practitioner_roles',
      resourceId: role.id,
      ipAddress,
      metadata: {
        practitionerId: role.practitionerId,
        organizationId: role.organizationId,
        departmentId: updated.departmentId,
      },
    });
    return updated;
  }

  // ============================================================================
  // 6. Platform Admin API Client Control (FR-080 / R7)
  // ============================================================================

  async suspendApiClient(
    adminUserId: string,
    apiClientDbId: string,
    reason: string,
    ipAddress?: string,
  ) {
    const prisma = this.orgRepository['prisma'];
    const client = await prisma.apiClient.findUnique({ where: { id: apiClientDbId } });
    if (!client) {
      throw new NotFoundException(`API client '${apiClientDbId}' not found`);
    }
    if (client.status === ApiClientStatus.revoked) {
      throw new BadRequestException('Permanently revoked API clients cannot be suspended');
    }
    const cleanReason = reason?.trim();
    if (!cleanReason || cleanReason.length < 3) {
      throw new BadRequestException('A suspension reason of at least 3 characters is required');
    }
    const updated = await prisma.apiClient.update({
      where: { id: client.id },
      data: {
        status: ApiClientStatus.suspended,
        suspendedAt: new Date(),
        suspendedReason: cleanReason,
      },
      select: {
        id: true,
        organizationId: true,
        name: true,
        clientId: true,
        scopes: true,
        status: true,
        suspendedAt: true,
        suspendedReason: true,
      },
    });
    await this.auditService.log({
      actorUserId: adminUserId,
      organizationId: client.organizationId,
      actionCode: 'API_CLIENT_SUSPENDED',
      resourceType: 'api_clients',
      resourceId: client.id,
      ipAddress,
      metadata: { clientId: client.clientId, reason: cleanReason },
    });
    return updated;
  }

  async restoreApiClient(
    adminUserId: string,
    apiClientDbId: string,
    ipAddress?: string,
  ) {
    const prisma = this.orgRepository['prisma'];
    const client = await prisma.apiClient.findUnique({ where: { id: apiClientDbId } });
    if (!client) {
      throw new NotFoundException(`API client '${apiClientDbId}' not found`);
    }
    if (client.status === ApiClientStatus.revoked) {
      throw new BadRequestException('Permanently revoked API clients cannot be restored');
    }
    const updated = await prisma.apiClient.update({
      where: { id: client.id },
      data: {
        status: ApiClientStatus.active,
        suspendedAt: null,
        suspendedReason: null,
      },
      select: {
        id: true,
        organizationId: true,
        name: true,
        clientId: true,
        scopes: true,
        status: true,
        suspendedAt: true,
        suspendedReason: true,
      },
    });
    await this.auditService.log({
      actorUserId: adminUserId,
      organizationId: client.organizationId,
      actionCode: 'API_CLIENT_RESTORED',
      resourceType: 'api_clients',
      resourceId: client.id,
      ipAddress,
      metadata: { clientId: client.clientId },
    });
    return updated;
  }
}
