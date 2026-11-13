import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { ConsentRepository } from './consent.repository';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser } from 'src/common/decorators/current-user.decorator';
import { DbContext } from 'src/database/db-context';
import {
  ConsentStatus,
  ConsentGranteeType,
  ConsentDataType,
  ConsentPurpose,
  ActorType,
  AuditOutcome,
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

  constructor(
    private readonly consentRepository: ConsentRepository,
    private readonly auditService: AuditService,
  ) {}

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

  async grantConsent(user: AuthenticatedUser, dto: GrantConsentDto) {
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

    // Verify polymorphic grantee existence
    if (dto.granteeType === ConsentGranteeType.practitioner) {
      const practitioner = await this.consentRepository.findPractitionerById(dto.granteeId);
      if (!practitioner) {
        throw new NotFoundException(`Practitioner grantee not found with ID ${dto.granteeId}`);
      }
    } else if (dto.granteeType === ConsentGranteeType.organization) {
      const organization = await this.consentRepository.findOrganizationById(dto.granteeId);
      if (!organization) {
        throw new NotFoundException(`Organization grantee not found with ID ${dto.granteeId}`);
      }
    }

    // Create consent record
    const consent = await this.consentRepository.createConsent(
      {
        patientId,
        granteeType: dto.granteeType,
        granteeId: dto.granteeId,
        dataType: dto.dataType,
        purpose: dto.purpose,
        status: ConsentStatus.active,
        periodStart: periodStartDate,
        periodEnd: periodEndDate,
        grantedAt: now,
      },
      ctx,
    );

    // Forensic immutable audit log record
    await this.auditService.log({
      actorType: ActorType.user,
      actorUserId: user.id,
      patientId,
      actionCode: 'consent.grant',
      resourceType: 'Consent',
      resourceId: consent.id,
      outcome: AuditOutcome.granted,
      metadata: {
        granteeType: dto.granteeType,
        granteeId: dto.granteeId,
        dataType: dto.dataType,
        purpose: dto.purpose,
        periodStart: consent.periodStart,
        periodEnd: consent.periodEnd,
        notes: dto.notes || null,
      },
    });

    return consent;
  }

  // ============================================================================
  // 2. WITHDRAW CONSENT
  // ============================================================================

  async withdrawConsent(
    user: AuthenticatedUser,
    id: string,
    dto: WithdrawConsentDto,
  ) {
    const { patientId, ctx } = await this.resolvePatientContext(user);

    const consent = await this.consentRepository.findConsentById(id, ctx);
    if (!consent) {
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

    const updated = await this.consentRepository.updateConsent(
      id,
      {
        status: ConsentStatus.withdrawn,
        withdrawnAt: now,
        withdrawnReason: dto.withdrawnReason?.trim() || null,
      },
      ctx,
    );

    // Deletion hook: Purge vector embeddings tied to this withdrawn consent
    const deletedEmbeddingsCount =
      await this.consentRepository.deletePatientEmbeddingsByConsentId(
        id,
        patientId,
        ctx,
      );

    if (deletedEmbeddingsCount > 0) {
      this.logger.log(
        `Purged ${deletedEmbeddingsCount} patient vector embeddings for withdrawn consent ${id}`,
      );
    }

    // Forensic audit log
    await this.auditService.log({
      actorType: ActorType.user,
      actorUserId: user.id,
      patientId,
      actionCode: 'consent.withdraw',
      resourceType: 'Consent',
      resourceId: updated.id,
      outcome: AuditOutcome.success,
      metadata: {
        withdrawnReason: dto.withdrawnReason?.trim() || null,
        purgedEmbeddingsCount: deletedEmbeddingsCount,
      },
    });

    return updated;
  }

  // ============================================================================
  // 3. LIST MY CONSENTS (Patient)
  // ============================================================================

  async listMyConsents(user: AuthenticatedUser, filters: QueryConsentsDto) {
    const { patientId, ctx } = await this.resolvePatientContext(user);
    const result = await this.consentRepository.findMyConsents(patientId, filters, ctx);

    // Enrich grantee details
    const enrichedItems = await Promise.all(
      result.items.map(async (item) => {
        let granteeDetails: any = null;
        if (item.granteeType === ConsentGranteeType.practitioner) {
          const practitioner = await this.consentRepository.findPractitionerById(item.granteeId);
          if (practitioner) {
            granteeDetails = {
              name: `Dr. ${practitioner.givenName} ${practitioner.familyName}`.trim(),
              registrationNumber: practitioner.registrationNumber,
            };
          }
        } else if (item.granteeType === ConsentGranteeType.organization) {
          const organization = await this.consentRepository.findOrganizationById(item.granteeId);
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
      }),
    );

    return {
      items: enrichedItems,
      meta: result.meta,
    };
  }

  // ============================================================================
  // 4. LIST CONSENTS GIVEN TO ME (Practitioner / Organization)
  // ============================================================================

  async listReceivedConsents(
    user: AuthenticatedUser,
    filters: QueryReceivedConsentsDto,
  ) {
    // 1. Check if caller is a Practitioner
    let practitionerId = user.practitionerId;
    if (!practitionerId) {
      const practitioner = await this.consentRepository.findPractitionerByUserId(user.id);
      if (practitioner) {
        practitionerId = practitioner.id;
      }
    }

    // 2. Check if caller belongs to any organizations
    const memberships = await this.consentRepository.findUserOrganizationMemberships(user.id);
    const memberOrgIds = memberships.map((m) => m.organizationId);

    // Specific organization requested
    if (filters.organizationId) {
      if (!memberOrgIds.includes(filters.organizationId)) {
        throw new ForbiddenException(
          'You are not an active member of the specified organization',
        );
      }
      return this.consentRepository.findReceivedConsents(
        ConsentGranteeType.organization,
        [filters.organizationId],
        filters,
      );
    }

    // Practitioner queries their direct consents
    if (practitionerId) {
      return this.consentRepository.findReceivedConsents(
        ConsentGranteeType.practitioner,
        [practitionerId],
        filters,
      );
    }

    // Organization staff queries facility consents
    if (memberOrgIds.length > 0) {
      return this.consentRepository.findReceivedConsents(
        ConsentGranteeType.organization,
        memberOrgIds,
        filters,
      );
    }

    throw new ForbiddenException(
      'Caller is neither a verified practitioner nor an active organization staff member',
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
    actorUserId?: string;
    audit?: boolean;
  }): Promise<boolean> {
    const match = await this.consentRepository.findActiveConsentMatch({
      patientId: params.patientId,
      granteeType: params.granteeType,
      granteeId: params.granteeId,
      dataType: params.dataType,
      purpose: params.purpose,
    });

    const isGranted = !!match;

    // Optional audit log recording (defaults to true)
    if (params.audit !== false) {
      await this.auditService.log({
        actorType: ActorType.user,
        actorUserId: params.actorUserId || null,
        patientId: params.patientId,
        actionCode: 'consent.check',
        resourceType: 'Consent',
        resourceId: match?.id || null,
        outcome: isGranted ? AuditOutcome.granted : AuditOutcome.denied,
        metadata: {
          granteeType: params.granteeType,
          granteeId: params.granteeId,
          requestedDataType: params.dataType,
          purpose: params.purpose,
          matchedConsentId: match?.id || null,
        },
      });
    }

    return isGranted;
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
  ): Promise<string[]> {
    return this.consentRepository.findAuthorizedPatientIds({
      granteeType,
      granteeId,
      dataType,
      purpose,
    });
  }

  // ============================================================================
  // 6. PATIENT ACCESS LOGS (Who viewed my data)
  // ============================================================================

  async getPatientAccessLogs(
    user: AuthenticatedUser,
    filters: QueryAccessLogDto,
  ) {
    const { patientId, ctx } = await this.resolvePatientContext(user);
    return this.consentRepository.findPatientAccessLogs(patientId, filters, ctx);
  }
}
