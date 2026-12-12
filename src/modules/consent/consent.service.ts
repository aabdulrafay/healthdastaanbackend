import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  ConflictException,
  Logger,
  Optional,
} from '@nestjs/common';
import { ConsentRepository } from './consent.repository';
import { AuditService } from '../audit/audit.service';
import { MailService } from '../mail/mail.service';
import { AuthenticatedUser } from 'src/common/decorators/current-user.decorator';
import { DbContext } from 'src/database/db-context';
import {
  ConsentStatus,
  ConsentGranteeType,
  ConsentDataType,
  ConsentPurpose,
  ConsentAccessType,
  ActorType,
  AuditOutcome,
  OrganizationStatus,
} from '@prisma/client';
import {
  GrantConsentDto,
  WithdrawConsentDto,
  QueryConsentsDto,
  QueryReceivedConsentsDto,
  QueryAccessLogDto,
} from './dto';

@Injectable()
export class ConsentService {
  private readonly logger = new Logger(ConsentService.name);
  private readonly authorizationCache = new Map<
    string,
    { granted: boolean; consentId: string | null; expiresAt: number }
  >();
  private static readonly CACHE_TTL_MS = 30_000;

  constructor(
    private readonly consentRepository: ConsentRepository,
    private readonly auditService: AuditService,
    @Optional() private readonly mailService?: MailService,
  ) {}

  invalidateAuthorizationCache(
    patientId: string,
    granteeType?: ConsentGranteeType,
    granteeId?: string,
  ): void {
    const prefix =
      granteeType && granteeId ? `${patientId}:${granteeType}:${granteeId}:` : `${patientId}:`;
    for (const key of this.authorizationCache.keys()) {
      if (key.startsWith(prefix)) {
        this.authorizationCache.delete(key);
      }
    }
  }

  // ============================================================================
  // CONTEXT & IDENTITY RESOLUTION (Zero Client Trust)
  // ============================================================================

  /**
   * Resolves the authenticated user's patient profile and builds an RLS DbContext.
   * Never trusts client-supplied patient IDs.
   */
  async resolvePatientContext(
    user: AuthenticatedUser,
  ): Promise<{ patientId: string; ctx: DbContext }> {
    let patientId = user.patientId;

    if (!patientId) {
      const patient = await this.consentRepository.findPatientByUserId(user.id);
      if (!patient) {
        throw new NotFoundException(
          'Patient profile not found for this user account. Please complete patient registration or switch to patient role.',
        );
      }
      patientId = patient.id;
    }

    const ctx: DbContext = {
      patientId,
      userId: user.id,
    };

    return { patientId, ctx };
  }

  // ============================================================================
  // 1. GRANT CONSENT
  // ============================================================================

  async grantConsent(
    user: AuthenticatedUser,
    dto: GrantConsentDto,
    reqContext?: { ipAddress?: string; userAgent?: string; requestId?: string },
  ) {
    const { patientId, ctx } = await this.resolvePatientContext(user);

    const now = new Date();
    const periodEndDate = new Date(dto.periodEnd);

    // Business rule: periodEnd must be strictly in the future
    if (periodEndDate <= now) {
      throw new BadRequestException('periodEnd must be in the future');
    }

    let periodStartDate = now;
    if (dto.periodStart) {
      periodStartDate = new Date(dto.periodStart);
      if (periodEndDate <= periodStartDate) {
        throw new BadRequestException('periodEnd cannot be earlier than periodStart');
      }
    }

    // Verify polymorphic grantee existence and administrator approval
    let granteeName = dto.granteeId;
    if (dto.granteeType === ConsentGranteeType.practitioner) {
      const practitioner = await this.consentRepository.findPractitionerById(dto.granteeId);
      if (!practitioner) {
        throw new NotFoundException(`Practitioner grantee not found with ID ${dto.granteeId}`);
      }
      if (practitioner.verificationStatus !== 'approved') {
        throw new BadRequestException(
          'Cannot grant consent to an unverified or unapproved practitioner',
        );
      }
      granteeName = `Dr. ${practitioner.givenName} ${practitioner.familyName}`;
    } else if (dto.granteeType === ConsentGranteeType.organization) {
      const organization = await this.consentRepository.findOrganizationById(dto.granteeId);
      if (!organization) {
        throw new NotFoundException(`Organization grantee not found with ID ${dto.granteeId}`);
      }
      if (organization.status !== OrganizationStatus.verified) {
        throw new BadRequestException(
          'Cannot grant consent to an unverified, inactive, or suspended organization',
        );
      }
      granteeName = organization.name;
    }

    const accessType = dto.accessType ?? ConsentAccessType.read;

    // Duplicate active consent prevention (Finding S-06)
    const existingActiveConsent = await this.consentRepository.findActiveConsentMatch({
      patientId,
      granteeType: dto.granteeType,
      granteeId: dto.granteeId,
      dataType: dto.dataType,
      purpose: dto.purpose,
      accessType,
      now,
      ctx,
    });
    if (existingActiveConsent) {
      throw new ConflictException(
        `An active consent with the same scope already exists (ID: ${existingActiveConsent.id}). Withdraw it first if you need to modify.`,
      );
    }

    // Transactional consent record + audit log creation (Findings S-05, S-07, S-10)
    const createdConsent = await this.consentRepository.withTransaction(ctx, async (tx) => {
      const consent = await this.consentRepository.createConsentInTransaction(tx, {
        patientId,
        granteeType: dto.granteeType,
        granteeId: dto.granteeId,
        dataType: dto.dataType,
        purpose: dto.purpose,
        accessType,
        status: ConsentStatus.active,
        periodStart: periodStartDate,
        periodEnd: periodEndDate,
        grantedAt: now,
      });

      await this.auditService.logInTransaction(tx, {
        actorType: ActorType.user,
        actorUserId: user.id,
        patientId,
        actionCode: 'consent.grant',
        resourceType: 'Consent',
        resourceId: consent.id,
        outcome: AuditOutcome.granted,
        ipAddress: reqContext?.ipAddress,
        userAgent: reqContext?.userAgent,
        requestId: reqContext?.requestId,
        critical: true,
        metadata: {
          granteeType: dto.granteeType,
          granteeId: dto.granteeId,
          dataType: dto.dataType,
          purpose: dto.purpose,
          accessType,
          periodStart: consent.periodStart,
          periodEnd: consent.periodEnd,
          notes: dto.notes || null,
        },
      });

      return consent;
    });

    this.invalidateAuthorizationCache(patientId, dto.granteeType, dto.granteeId);

    if (user.email) {
      void this.mailService?.sendConsentNotification(user.email, user.fullName || 'Valued Patient', {
        event: 'granted',
        granteeName,
        granteeType: dto.granteeType,
        dataTypes: [dto.dataType],
        periodEnd: periodEndDate.toISOString().split('T')[0],
      });
    }

    return createdConsent;
  }

  // ============================================================================
  // 2. WITHDRAW CONSENT
  // ============================================================================

  async withdrawConsent(
    user: AuthenticatedUser,
    id: string,
    dto?: WithdrawConsentDto,
    reqContext?: { ipAddress?: string; userAgent?: string; requestId?: string },
  ) {
    const { patientId, ctx } = await this.resolvePatientContext(user);

    let consent = await this.consentRepository.findConsentById(id, ctx);
    if (!consent) {
      const unscoped = await this.consentRepository.findConsentByIdUnscoped(id);
      if (unscoped && unscoped.patientId !== patientId) {
        throw new ForbiddenException('You do not have permission to withdraw this consent record');
      }
      throw new NotFoundException(`Consent record not found with ID ${id}`);
    }

    // Universal Zero-Trust ownership check
    if (consent.patientId !== patientId) {
      throw new ForbiddenException('You do not have permission to withdraw this consent record');
    }

    if (consent.status !== ConsentStatus.active) {
      throw new BadRequestException(
        `Only active consents can be withdrawn. Current status is ${consent.status}`,
      );
    }

    const now = new Date();

    // Transactional withdraw + audit log write with optimistic concurrency check (Findings S-05, S-07, S-10, C-02)
    const updated = await this.consentRepository.withTransaction(ctx, async (tx) => {
      const current = await tx.consent.findUnique({
        where: { id },
        select: { status: true },
      });
      if (!current || current.status !== ConsentStatus.active) {
        throw new BadRequestException(
          `Only active consents can be withdrawn. Current status is ${current?.status || 'unknown'}`,
        );
      }

      const updatedRecord = await this.consentRepository.updateConsentInTransaction(tx, id, {
        status: ConsentStatus.withdrawn,
        withdrawnAt: now,
        withdrawnReason: dto?.withdrawnReason?.trim() || null,
      });

      await this.auditService.logInTransaction(tx, {
        actorType: ActorType.user,
        actorUserId: user.id,
        patientId,
        actionCode: 'CONSENT_WITHDRAWN',
        resourceType: 'Consent',
        resourceId: updatedRecord.id,
        outcome: AuditOutcome.success,
        ipAddress: reqContext?.ipAddress,
        userAgent: reqContext?.userAgent,
        requestId: reqContext?.requestId,
        critical: true,
        metadata: {
          withdrawnReason: dto?.withdrawnReason?.trim() || null,
        },
      });

      return updatedRecord;
    });

    this.invalidateAuthorizationCache(
      patientId,
      consent.granteeType,
      consent.granteeId,
    );

    // Deletion hook: Purge vector embeddings tied to this withdrawn consent
    const deletedEmbeddingsCount = await this.consentRepository.deletePatientEmbeddingsByConsentId(
      id,
      patientId,
      ctx,
    );

    if (deletedEmbeddingsCount > 0) {
      this.logger.log(
        `Purged ${deletedEmbeddingsCount} patient vector embeddings for withdrawn consent ${id}`,
      );
    }

    if (user.email) {
      void this.mailService?.sendConsentNotification(user.email, user.fullName || 'Valued Patient', {
        event: 'withdrawn',
        granteeName: `Grantee (${consent.granteeType})`,
        granteeType: consent.granteeType,
        withdrawnReason: dto?.withdrawnReason?.trim() || 'Revoked by patient',
      });
    }

    return updated;
  }

  // ============================================================================
  // 3. LIST MY CONSENTS (Patient)
  // ============================================================================

  async listMyConsents(user: AuthenticatedUser, filters: QueryConsentsDto) {
    const { patientId, ctx } = await this.resolvePatientContext(user);
    const result = await this.consentRepository.findMyConsents(patientId, filters, ctx);

    // Batch enrich grantee details to eliminate N+1 queries (Finding A-02)
    const practitionerIds = Array.from(
      new Set(
        result.items
          .filter((i) => i.granteeType === ConsentGranteeType.practitioner)
          .map((i) => i.granteeId),
      ),
    );
    const organizationIds = Array.from(
      new Set(
        result.items
          .filter((i) => i.granteeType === ConsentGranteeType.organization)
          .map((i) => i.granteeId),
      ),
    );

    const [practitioners, organizations] = await Promise.all([
      this.consentRepository.findPractitionersByIds(practitionerIds),
      this.consentRepository.findOrganizationsByIds(organizationIds),
    ]);

    const practitionerMap = new Map(practitioners.map((p) => [p.id, p]));
    const organizationMap = new Map(organizations.map((o) => [o.id, o]));

    const enrichedItems = result.items.map((item) => {
      let granteeDetails: {
        name: string;
        registrationNumber?: string | null;
        typeCode?: string | null;
      } | null = null;

      if (item.granteeType === ConsentGranteeType.practitioner) {
        const practitioner = practitionerMap.get(item.granteeId);
        if (practitioner) {
          const category = practitioner.category?.toLowerCase();
          const isDoctor = category === 'doctor' || category === 'physician';
          const prefix = isDoctor ? 'Dr. ' : '';
          granteeDetails = {
            name: `${prefix}${practitioner.givenName} ${practitioner.familyName}`.trim(),
            registrationNumber: practitioner.registrationNumber,
          };
        }
      } else if (item.granteeType === ConsentGranteeType.organization) {
        const organization = organizationMap.get(item.granteeId);
        if (organization) {
          granteeDetails = {
            name: organization.name,
            typeCode: organization.typeCode,
          };
        }
      }

      return {
        ...item,
        grantee: granteeDetails,
      };
    });

    return {
      items: enrichedItems,
      meta: result.meta,
    };
  }

  /**
   * Transitions active consents past periodEnd to status 'expired'. (Findings S-12, C-01)
   */
  async expireStaleConsents(): Promise<number> {
    const now = new Date();
    const staleConsents = await this.consentRepository.findStaleActiveConsents(now, 100);
    let expiredCount = 0;

    for (const consent of staleConsents) {
      await this.consentRepository.updateConsentStatus(consent.id, ConsentStatus.expired);
      await this.auditService.log({
        actorType: ActorType.api_client,
        patientId: consent.patientId,
        actionCode: 'consent.expire',
        resourceType: 'Consent',
        resourceId: consent.id,
        outcome: AuditOutcome.success,
        metadata: {
          periodEnd: consent.periodEnd,
          expiredAt: now,
        },
      });
      expiredCount++;
    }

    if (expiredCount > 0) {
      this.logger.log(`Expired ${expiredCount} stale consent records`);
    }
    return expiredCount;
  }

  // ============================================================================
  // 4. LIST CONSENTS GIVEN TO ME (Practitioner / Organization)
  // ============================================================================

  async listReceivedConsents(user: AuthenticatedUser, filters: QueryReceivedConsentsDto) {
    // 1. Check if caller is an administrator-verified Practitioner
    let approvedPractitionerId: string | null = null;
    const practitioner = await this.consentRepository.findPractitionerByUserId(user.id);
    if (practitioner) {
      if (practitioner.verificationStatus === 'approved') {
        approvedPractitionerId = practitioner.id;
      }
    } else if (user.practitionerId && user.practitionerVerificationStatus === 'approved') {
      approvedPractitionerId = user.practitionerId;
    }

    // 2. Check if caller belongs to any verified organizations
    const memberships = await this.consentRepository.findUserOrganizationMemberships(user.id);
    const verifiedMemberships = memberships.filter(
      (m: any) => !m.organization?.status || m.organization.status === OrganizationStatus.verified,
    );
    const memberOrgIds = verifiedMemberships.map((m) => m.organizationId);

    // Specific organization requested
    if (filters.organizationId) {
      if (!memberOrgIds.includes(filters.organizationId)) {
        throw new ForbiddenException(
          'You are not an active member of the specified verified organization',
        );
      }
      return this.consentRepository.findReceivedConsents(
        ConsentGranteeType.organization,
        [filters.organizationId],
        filters,
      );
    }

    // Approved practitioner queries their direct consents
    if (approvedPractitionerId) {
      return this.consentRepository.findReceivedConsents(
        ConsentGranteeType.practitioner,
        [approvedPractitionerId],
        filters,
      );
    }

    // Verified organization staff queries facility consents
    if (memberOrgIds.length > 0) {
      return this.consentRepository.findReceivedConsents(
        ConsentGranteeType.organization,
        memberOrgIds,
        filters,
      );
    }

    throw new ForbiddenException(
      'Caller is neither a verified practitioner nor an active staff member of a verified organization',
    );
  }

  // ============================================================================
  // 5. CENTRAL CONSENT CHECK (Internal Reusable Service)
  // ============================================================================

  /**
   * Reusable central consent evaluation engine.
   * Checks whether a valid, unexpired active consent exists for the specified data type and purpose.
   * Treats dataType 'all' as covering all clinical sub-types.
   */
  async hasActiveConsent(params: {
    patientId: string;
    granteeType: ConsentGranteeType;
    granteeId: string;
    dataType: ConsentDataType;
    purpose: ConsentPurpose;
    accessType?: ConsentAccessType;
    actorUserId?: string;
    audit?: boolean;
    bypassCache?: boolean;
  }): Promise<boolean> {
    const accessType = params.accessType ?? ConsentAccessType.read;
    const cacheKey = `${params.patientId}:${params.granteeType}:${params.granteeId}:${params.dataType}:${params.purpose}:${accessType}`;
    const nowMs = Date.now();
    const cached = !params.bypassCache ? this.authorizationCache.get(cacheKey) : undefined;

    let isGranted: boolean;
    let matchedConsentId: string | null = null;

    if (cached && cached.expiresAt > nowMs) {
      isGranted = cached.granted;
      matchedConsentId = cached.consentId;
    } else {
      const match = await this.consentRepository.findActiveConsentMatch({
        patientId: params.patientId,
        granteeType: params.granteeType,
        granteeId: params.granteeId,
        dataType: params.dataType,
        purpose: params.purpose,
        accessType,
      });
      isGranted = !!match;
      matchedConsentId = match?.id || null;
      this.authorizationCache.set(cacheKey, {
        granted: isGranted,
        consentId: matchedConsentId,
        expiresAt: nowMs + ConsentService.CACHE_TTL_MS,
      });
    }

    // Optional audit log recording (defaults to true)
    if (params.audit !== false) {
      await this.auditService.log({
        actorType: ActorType.user,
        actorUserId: params.actorUserId || null,
        patientId: params.patientId,
        actionCode: 'consent.check',
        resourceType: 'Consent',
        resourceId: matchedConsentId,
        outcome: isGranted ? AuditOutcome.granted : AuditOutcome.denied,
        metadata: {
          granteeType: params.granteeType,
          granteeId: params.granteeId,
          requestedDataType: params.dataType,
          purpose: params.purpose,
          accessType,
          matchedConsentId,
        },
      });
    }

    return isGranted;
  }

  async getActiveConsentsForGrantees(
    grantees: Array<{ granteeType: ConsentGranteeType; granteeId: string }>,
    patientId?: string,
  ) {
    return this.consentRepository.findActiveConsentsForGrantees(grantees, patientId);
  }

  /**
   * Retrieves array of patient IDs who have granted active consent to this grantee.
   * Directly feeds RLS session variable `app.authorized_patient_ids`.
   */
  async getAuthorizedPatientIds(
    granteeType: ConsentGranteeType,
    granteeId: string,
    dataType?: ConsentDataType,
    purpose?: ConsentPurpose,
    accessType?: ConsentAccessType,
  ): Promise<string[]> {
    return this.consentRepository.findAuthorizedPatientIds({
      granteeType,
      granteeId,
      dataType,
      purpose,
      accessType: accessType ?? ConsentAccessType.read,
    });
  }

  // ============================================================================
  // 6. PATIENT ACCESS LOGS (Who viewed my data)
  // ============================================================================

  async getPatientAccessLogs(user: AuthenticatedUser, filters: QueryAccessLogDto) {
    const { patientId, ctx } = await this.resolvePatientContext(user);
    return this.consentRepository.findPatientAccessLogs(patientId, filters, ctx);
  }
}
