import {
  Injectable,
  NotFoundException,
  ConflictException,
  ForbiddenException,
  BadRequestException,
  UnauthorizedException,
  Logger,
  Optional,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { OrganizationStatus, OrgStaffRole, MemberStatus, UserStatus } from '@prisma/client';
import { OrganizationsRepository } from './organizations.repository';
import { AuditService } from '../audit/audit.service';
import { MailService } from '../mail/mail.service';
import {
  RegisterOrganizationDto,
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
  ) {}

  // ============================================================================
  // 1. Organization Registration
  // ============================================================================

  async registerOrganization(dto: RegisterOrganizationDto, ipAddress?: string) {
    const adminEmail = dto.admin_email.trim().toLowerCase();
    const officialEmail = dto.official_email.trim().toLowerCase();
    const adminPhone = dto.admin_phone ? dto.admin_phone.trim() : null;
    const phone = dto.phone.trim();

    // Check if organization with official email exists
    const existingOrg = await this.orgRepository.findOrganizationByEmail(officialEmail);
    if (existingOrg) {
      throw new ConflictException('An organization with this official email already exists');
    }

    // Check if user exists by admin email
    const existingUser = await (this.orgRepository as any).prisma.user.findFirst({
      where: {
        OR: [
          { email: { equals: adminEmail, mode: 'insensitive' } },
          ...(adminPhone ? [{ phone: adminPhone }] : []),
        ],
      },
    });

    if (existingUser) {
      throw new ConflictException('A user with this admin email or phone number already exists');
    }

    const passwordHash = await bcrypt.hash(dto.admin_password, this.saltRounds);

    const { code, codeHash } = this.generateOtp();
    const channel = 'email';

    const result = await this.orgRepository.createOrganizationWithAdmin(
      {
        name: dto.name.trim(),
        typeCode: dto.type_code.toLowerCase(),
        status: OrganizationStatus.pending,
        contactEmail: officialEmail,
        contactPhone: phone,
        address: dto.address?.trim() || null,
        registrationNumber: dto.registration_number?.trim() || null,
        country: dto.nationality_code.toUpperCase().slice(0, 2),
        isIndividual: false,
      },
      {
        email: adminEmail,
        phone: adminPhone,
        passwordHash,
        role: 'org_staff',
        status: UserStatus.pending_verification,
        nationalityCode: dto.nationality_code.toUpperCase().slice(0, 2),
      },
      OrgStaffRole.owner,
      {
        channel,
        purpose: 'verify_account',
        codeHash,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000), // 10 minutes
      },
    );

    const nodeEnv =
      this.configService.get<string>('app.nodeEnv') || process.env.NODE_ENV || 'development';
    if (nodeEnv !== 'production') {
      this.logger.log(
        `[DEV OTP] Organization Admin verification code for ${adminEmail} (${result.adminUser.id}): ${code}`,
      );
    }

    await this.auditService.log({
      actorUserId: result.adminUser.id,
      actionCode: 'ORGANIZATION_REGISTERED',
      resourceType: 'organizations',
      resourceId: result.organization.id,
      ipAddress,
      metadata: {
        organizationName: result.organization.name,
        typeCode: result.organization.typeCode,
        officialEmail,
        adminUserId: result.adminUser.id,
        adminEmail,
      },
    });

    // Non-blocking email dispatch to admin and official contact
    void this.mailService?.sendOtpEmail(
      adminEmail,
      dto.admin_full_name || 'Administrator',
      code,
      'verify_account',
    );
    void this.mailService?.sendOrganizationStatusEmail(
      officialEmail,
      dto.admin_full_name || 'Administrator',
      result.organization.name,
      'pending',
    );

    return {
      organization: {
        id: result.organization.id,
        name: result.organization.name,
        type_code: result.organization.typeCode,
        status: result.organization.status,
        official_email: result.organization.contactEmail,
        phone: result.organization.contactPhone,
      },
      admin: {
        id: result.adminUser.id,
        email: result.adminUser.email,
        full_name: dto.admin_full_name,
        role: 'owner',
      },
      message:
        'Organization registered successfully. Please verify your OTP. Platform Admin approval is required before the organization can fully use the system.',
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

  async listApiClients(userId: string, organizationId?: string) {
    const membership = await this.resolveMemberMembership(userId, organizationId);
    if (membership.organization.status !== OrganizationStatus.verified) {
      throw new ForbiddenException(
        `Organization '${membership.organization.name}' is not verified (current status: ${membership.organization.status})`,
      );
    }
    return this.orgRepository.findApiClientsByOrg(membership.organizationId);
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
    if (!client || client.status !== 'active') {
      throw new UnauthorizedException('Invalid client credentials or inactive API client');
    }

    const isMatch = await bcrypt.compare(clientSecret, client.secretHash);
    if (!isMatch) {
      throw new UnauthorizedException('Invalid client credentials');
    }

    if (client.organization.status !== OrganizationStatus.verified) {
      throw new ForbiddenException(
        `Organization '${client.organization.name}' is not in verified status (current status: ${client.organization.status})`,
      );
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
}
