import {
  Injectable,
  ForbiddenException,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import {
  ActorType,
  AuditOutcome,
  ConditionClinicalStatus,
  ConditionVerificationStatus,
  ConsentAccessType,
  ConsentDataType,
  ConsentGranteeType,
  ConsentPurpose,
  DocumentType,
  ObservationStatus,
} from '@prisma/client';
import { PrismaService } from 'src/database/prisma.service';
import { AuthenticatedUser } from 'src/common/decorators/current-user.decorator';
import { ConsentService } from '../consent/consent.service';
import { ConsentRepository } from '../consent/consent.repository';
import { PhrRepository } from '../phr/phr.repository';
import { PhrService } from '../phr/phr.service';
import { AuditService } from '../audit/audit.service';
import { queueFhirSyncInTx } from '../fhir/outbox.util';
import * as crypto from 'crypto';
import { normalizeVitalObservation } from 'src/common/validators/vital-observation.util';
import { FileUploadValidator } from 'src/common/validators/file-upload.validator';
import { SharedCreateConditionDto, SharedCreateObservationDto } from './dto/shared.dto';

@Injectable()
export class SharedService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly consentService: ConsentService,
    private readonly consentRepository: ConsentRepository,
    private readonly phrRepository: PhrRepository,
    private readonly phrService: PhrService,
    private readonly auditService: AuditService,
  ) {}

  private computeAge(dob?: Date | null): number | null {
    if (!dob) return null;
    const now = new Date();
    let age = now.getUTCFullYear() - dob.getUTCFullYear();
    const m = now.getUTCMonth() - dob.getUTCMonth();
    if (m < 0 || (m === 0 && now.getUTCDate() < dob.getUTCDate())) {
      age--;
    }
    return age;
  }

  private async resolveVerifiedCallerGrantees(user: AuthenticatedUser): Promise<{
    grantees: Array<{ granteeType: ConsentGranteeType; granteeId: string }>;
    verifiedOrgIds: string[];
    isApprovedPractitioner: boolean;
  }> {
    const grantees: Array<{ granteeType: ConsentGranteeType; granteeId: string }> = [];
    const verifiedOrgIds: string[] = [];
    let isApprovedPractitioner = false;

    const practitioner = await this.consentRepository.findPractitionerByUserId(user.id);
    if (practitioner && practitioner.verificationStatus === 'approved') {
      isApprovedPractitioner = true;
      grantees.push({
        granteeType: ConsentGranteeType.practitioner,
        granteeId: practitioner.id,
      });
    }

    const memberships = await this.consentRepository.findUserOrganizationMemberships(user.id);
    for (const m of memberships) {
      if (m.organization?.status !== 'verified' || m.staffRole === 'front_desk') continue;
      verifiedOrgIds.push(m.organizationId);
      grantees.push({
        granteeType: ConsentGranteeType.organization,
        granteeId: m.organizationId,
      });
    }

    if (grantees.length === 0) {
      throw new ForbiddenException(
        'Caller is neither an approved practitioner nor an active member of a verified organization',
      );
    }

    return { grantees, verifiedOrgIds, isApprovedPractitioner };
  }

  private async verifyReadConsent(
    user: AuthenticatedUser,
    patientId: string,
    dataType: ConsentDataType,
    options?: { audit?: boolean },
  ): Promise<{
    grantees: Array<{ granteeType: ConsentGranteeType; granteeId: string }>;
    matchedGrantee: { granteeType: ConsentGranteeType; granteeId: string } | null;
  }> {
    const { grantees } = await this.resolveVerifiedCallerGrantees(user);

    for (const g of grantees) {
      const ok = await this.consentService.hasActiveConsent({
        patientId,
        granteeType: g.granteeType,
        granteeId: g.granteeId,
        dataType,
        purpose: ConsentPurpose.treatment,
        accessType: ConsentAccessType.read,
        actorUserId: user.id,
        audit: options?.audit ?? false,
        bypassCache: true,
      });
      if (ok) {
        if (options?.audit !== false) {
          await this.consentService.hasActiveConsent({
            patientId,
            granteeType: g.granteeType,
            granteeId: g.granteeId,
            dataType,
            purpose: ConsentPurpose.treatment,
            accessType: ConsentAccessType.read,
            actorUserId: user.id,
            audit: true,
            bypassCache: true,
          });
        }
        return { grantees, matchedGrantee: g };
      }
    }

    if (options?.audit !== false) {
      await this.consentService.hasActiveConsent({
        patientId,
        granteeType: grantees[0].granteeType,
        granteeId: grantees[0].granteeId,
        dataType,
        purpose: ConsentPurpose.treatment,
        accessType: ConsentAccessType.read,
        actorUserId: user.id,
        audit: true,
        bypassCache: true,
      });
    }

    throw new ForbiddenException(
      `Access denied: Active read consent for '${dataType}' is required.`,
    );
  }

  async listSharedPatients(
    user: AuthenticatedUser,
    query?: { page?: number; limit?: number },
  ) {
    const { grantees } = await this.resolveVerifiedCallerGrantees(user);
    const consents = await this.consentService.getActiveConsentsForGrantees(grantees);

    const byPatient = new Map<
      string,
      {
        patientId: string;
        patientReference: string;
        givenName: string;
        familyName: string;
        age: number | null;
        gender: string;
        dataTypes: Set<ConsentDataType>;
        accessTypes: Set<ConsentAccessType>;
        purposes: Set<ConsentPurpose>;
        expiresAt: Date;
      }
    >();

    for (const c of consents) {
      if (!c.patient) continue;
      let entry = byPatient.get(c.patientId);
      if (!entry) {
        entry = {
          patientId: c.patient.id,
          patientReference: `Patient/${c.patient.id}`,
          givenName: c.patient.givenName,
          familyName: c.patient.familyName,
          age: this.computeAge(c.patient.dob),
          gender: c.patient.gender,
          dataTypes: new Set<ConsentDataType>(),
          accessTypes: new Set<ConsentAccessType>(),
          purposes: new Set<ConsentPurpose>(),
          expiresAt: c.periodEnd,
        };
        byPatient.set(c.patientId, entry);
      }
      entry.dataTypes.add(c.dataType);
      entry.accessTypes.add(c.accessType);
      entry.purposes.add(c.purpose);
      if (c.periodEnd > entry.expiresAt) {
        entry.expiresAt = c.periodEnd;
      }
    }

    const all = Array.from(byPatient.values()).map((p) => ({
      patientId: p.patientId,
      patientReference: p.patientReference,
      givenName: p.givenName,
      familyName: p.familyName,
      age: p.age,
      gender: p.gender,
      dataTypes: Array.from(p.dataTypes),
      accessTypes: Array.from(p.accessTypes),
      purposes: Array.from(p.purposes),
      expiresAt: p.expiresAt,
    }));
    const page = Math.max(1, query?.page ?? 1);
    const limit = Math.min(100, Math.max(1, query?.limit ?? 20));
    const skip = (page - 1) * limit;
    const total = all.length;
    return {
      data: all.slice(skip, skip + limit),
      meta: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  async getSharedSummary(user: AuthenticatedUser, patientId: string) {
    const { grantees } = await this.resolveVerifiedCallerGrantees(user);

    const checkType = async (dt: ConsentDataType) => {
      for (const g of grantees) {
        if (
          await this.consentService.hasActiveConsent({
            patientId,
            granteeType: g.granteeType,
            granteeId: g.granteeId,
            dataType: dt,
            purpose: ConsentPurpose.treatment,
            accessType: ConsentAccessType.read,
            actorUserId: user.id,
            audit: false,
            bypassCache: true,
          })
        ) {
          return true;
        }
      }
      return false;
    };

    const [canAllergies, canConditions, canMedications, canVitals] = await Promise.all([
      checkType(ConsentDataType.allergies),
      checkType(ConsentDataType.conditions),
      checkType(ConsentDataType.medications),
      checkType(ConsentDataType.vitals),
    ]);

    if (!canAllergies && !canConditions && !canMedications && !canVitals) {
      await this.consentService.hasActiveConsent({
        patientId,
        granteeType: grantees[0].granteeType,
        granteeId: grantees[0].granteeId,
        dataType: ConsentDataType.all,
        purpose: ConsentPurpose.treatment,
        accessType: ConsentAccessType.read,
        actorUserId: user.id,
        audit: true,
        bypassCache: true,
      });
      throw new ForbiddenException(
        'Access denied: Active read consent is required to view shared summary.',
      );
    }

    const ctx = {
      userId: user.id,
      authorizedPatientIds: [patientId],
    };

    const [allergies, conditions, medStatements, medRequests, vitals] = await Promise.all([
      canAllergies
        ? this.phrRepository.findAllergies(patientId, { page: 1, limit: 50 }, ctx)
        : Promise.resolve(null),
      canConditions
        ? this.phrRepository.findConditions(
            patientId,
            { page: 1, limit: 50, clinicalStatus: ConditionClinicalStatus.active },
            ctx,
          )
        : Promise.resolve(null),
      canMedications
        ? this.phrRepository.findMedicationStatements(patientId, { page: 1, limit: 50 }, ctx)
        : Promise.resolve(null),
      canMedications
        ? this.phrRepository.findMedicationRequests(patientId, { page: 1, limit: 50 }, ctx)
        : Promise.resolve(null),
      canVitals
        ? this.phrRepository.findObservations(patientId, { page: 1, limit: 20 }, ctx)
        : Promise.resolve(null),
    ]);

    // Pre-disclosure recheck to prevent disclosure if consent was withdrawn mid-request
    const [reAllergies, reConditions, reMedications, reVitals] = await Promise.all([
      canAllergies ? checkType(ConsentDataType.allergies) : Promise.resolve(false),
      canConditions ? checkType(ConsentDataType.conditions) : Promise.resolve(false),
      canMedications ? checkType(ConsentDataType.medications) : Promise.resolve(false),
      canVitals ? checkType(ConsentDataType.vitals) : Promise.resolve(false),
    ]);

    if (!reAllergies && !reConditions && !reMedications && !reVitals) {
      throw new ForbiddenException('Access denied: Consent was withdrawn before disclosure.');
    }

    // Audit granted summary view
    const grantedType = reVitals
      ? ConsentDataType.vitals
      : reConditions
        ? ConsentDataType.conditions
        : reAllergies
          ? ConsentDataType.allergies
          : ConsentDataType.medications;
    await this.consentService.hasActiveConsent({
      patientId,
      granteeType: grantees[0].granteeType,
      granteeId: grantees[0].granteeId,
      dataType: grantedType,
      purpose: ConsentPurpose.treatment,
      accessType: ConsentAccessType.read,
      actorUserId: user.id,
      audit: true,
      bypassCache: true,
    });

    return {
      patientId,
      allergies: reAllergies ? allergies?.items || [] : [],
      activeConditions: reConditions ? conditions?.items || [] : [],
      currentMedications: reMedications
        ? {
            statements: medStatements?.items || [],
            prescriptions: medRequests?.items || [],
          }
        : { statements: [], prescriptions: [] },
      latestVitals: reVitals ? vitals?.items || [] : [],
    };
  }

  async listSharedObservations(
    user: AuthenticatedUser,
    patientId: string,
    query?: { page?: number; limit?: number },
  ) {
    const { grantees } = await this.resolveVerifiedCallerGrantees(user);

    let canVitals = false;
    let canLabs = false;
    for (const g of grantees) {
      if (
        await this.consentService.hasActiveConsent({
          patientId,
          granteeType: g.granteeType,
          granteeId: g.granteeId,
          dataType: ConsentDataType.vitals,
          purpose: ConsentPurpose.treatment,
          accessType: ConsentAccessType.read,
          actorUserId: user.id,
          audit: false,
          bypassCache: true,
        })
      ) {
        canVitals = true;
      }
      if (
        await this.consentService.hasActiveConsent({
          patientId,
          granteeType: g.granteeType,
          granteeId: g.granteeId,
          dataType: ConsentDataType.labs,
          purpose: ConsentPurpose.treatment,
          accessType: ConsentAccessType.read,
          actorUserId: user.id,
          audit: false,
          bypassCache: true,
        })
      ) {
        canLabs = true;
      }
    }

    if (!canVitals && !canLabs) {
      await this.consentService.hasActiveConsent({
        patientId,
        granteeType: grantees[0].granteeType,
        granteeId: grantees[0].granteeId,
        dataType: ConsentDataType.vitals,
        purpose: ConsentPurpose.treatment,
        accessType: ConsentAccessType.read,
        actorUserId: user.id,
        audit: true,
        bypassCache: true,
      });
      throw new ForbiddenException('Access denied: Read consent for vitals or labs is required.');
    }

    const page = Math.max(1, query?.page ?? 1);
    const limit = Math.min(100, Math.max(1, query?.limit ?? 20));
    const result = await this.phrRepository.findObservations(
      patientId,
      { page, limit },
      { userId: user.id, authorizedPatientIds: [patientId] },
    );

    await this.consentService.hasActiveConsent({
      patientId,
      granteeType: grantees[0].granteeType,
      granteeId: grantees[0].granteeId,
      dataType: canVitals ? ConsentDataType.vitals : ConsentDataType.labs,
      purpose: ConsentPurpose.treatment,
      accessType: ConsentAccessType.read,
      actorUserId: user.id,
      audit: true,
      bypassCache: true,
    });

    const filtered = result.items.filter((o) =>
      o.category === 'laboratory' ? canLabs : canVitals,
    );
    return { items: filtered, meta: { ...result.meta, total: filtered.length } };
  }

  async listSharedConditions(
    user: AuthenticatedUser,
    patientId: string,
    query?: { page?: number; limit?: number },
  ) {
    await this.verifyReadConsent(user, patientId, ConsentDataType.conditions, { audit: true });
    return this.phrRepository.findConditions(
      patientId,
      {
        page: Math.max(1, query?.page ?? 1),
        limit: Math.min(100, Math.max(1, query?.limit ?? 20)),
      },
      { userId: user.id, authorizedPatientIds: [patientId] },
    );
  }

  async listSharedAllergies(
    user: AuthenticatedUser,
    patientId: string,
    query?: { page?: number; limit?: number },
  ) {
    await this.verifyReadConsent(user, patientId, ConsentDataType.allergies, { audit: true });
    return this.phrRepository.findAllergies(
      patientId,
      {
        page: Math.max(1, query?.page ?? 1),
        limit: Math.min(100, Math.max(1, query?.limit ?? 20)),
      },
      { userId: user.id, authorizedPatientIds: [patientId] },
    );
  }

  async listSharedMedications(
    user: AuthenticatedUser,
    patientId: string,
    query?: { page?: number; limit?: number },
  ) {
    await this.verifyReadConsent(user, patientId, ConsentDataType.medications, { audit: true });
    const page = Math.max(1, query?.page ?? 1);
    const limit = Math.min(100, Math.max(1, query?.limit ?? 20));
    const ctx = { userId: user.id, authorizedPatientIds: [patientId] };
    const [statements, prescriptions] = await Promise.all([
      this.phrRepository.findMedicationStatements(patientId, { page, limit }, ctx),
      this.phrRepository.findMedicationRequests(patientId, { page, limit }, ctx),
    ]);
    return {
      statements: statements.items,
      prescriptions: prescriptions.items,
      meta: statements.meta,
    };
  }

  async listSharedDocuments(
    user: AuthenticatedUser,
    patientId: string,
    query?: { page?: number; limit?: number },
  ) {
    await this.verifyReadConsent(user, patientId, ConsentDataType.documents, { audit: true });
    const result = await this.phrRepository.findDocumentReferences(
      patientId,
      {
        page: Math.max(1, query?.page ?? 1),
        limit: Math.min(100, Math.max(1, query?.limit ?? 20)),
      },
      { userId: user.id, authorizedPatientIds: [patientId] },
    );
    return {
      ...result,
      items: (result.items || []).map((doc: any) => {
        const { fileKey: _ignoredFileKey, ...rest } = doc;
        return {
          ...rest,
          downloadUrl: `/v1/shared/patients/${patientId}/documents/${doc.id}/download`,
        };
      }),
    };
  }

  async downloadSharedDocument(
    user: AuthenticatedUser,
    patientId: string,
    documentId: string,
    ipAddress?: string,
  ) {
    await this.verifyReadConsent(user, patientId, ConsentDataType.documents, { audit: false });

    const doc = await this.phrRepository.findDocumentReferenceById(documentId, {
      userId: user.id,
      authorizedPatientIds: [patientId],
    });
    if (!doc || doc.patientId !== patientId) {
      throw new NotFoundException(`Document reference with ID '${documentId}' not found`);
    }

    // Pre-disclosure consent check + audit right before binary streaming
    await this.verifyReadConsent(user, patientId, ConsentDataType.documents, { audit: true });

    return this.phrService.streamDocumentByVerifiedRecord(
      doc,
      user.id,
      'SHARED_DOCUMENT_DOWNLOAD',
      ipAddress,
    );
  }

  private async resolveWriteOrganizationAndConsent(
    user: AuthenticatedUser,
    patientId: string,
    dataType: ConsentDataType,
  ): Promise<{ organizationId: string; hasReadConsent: boolean }> {
    if (user.roles?.includes('org_front_desk')) {
      throw new ForbiddenException(
        'Front-desk staff cannot upload or author clinical records.',
      );
    }
    const { verifiedOrgIds } = await this.resolveVerifiedCallerGrantees(user);

    if (verifiedOrgIds.length === 0) {
      throw new ForbiddenException(
        'Only active members of a verified organization may submit clinical records under write consent.',
      );
    }

    for (const orgId of verifiedOrgIds) {
      const hasWrite = await this.consentService.hasActiveConsent({
        patientId,
        granteeType: ConsentGranteeType.organization,
        granteeId: orgId,
        dataType,
        purpose: ConsentPurpose.treatment,
        accessType: ConsentAccessType.write,
        actorUserId: user.id,
        audit: true,
        bypassCache: true,
      });
      if (hasWrite) {
        const hasReadConsent = await this.consentService.hasActiveConsent({
          patientId,
          granteeType: ConsentGranteeType.organization,
          granteeId: orgId,
          dataType,
          purpose: ConsentPurpose.treatment,
          accessType: ConsentAccessType.read,
          actorUserId: user.id,
          audit: false,
          bypassCache: true,
        });
        return { organizationId: orgId, hasReadConsent };
      }
    }

    await this.consentService.hasActiveConsent({
      patientId,
      granteeType: ConsentGranteeType.organization,
      granteeId: verifiedOrgIds[0],
      dataType,
      purpose: ConsentPurpose.treatment,
      accessType: ConsentAccessType.write,
      actorUserId: user.id,
      audit: true,
      bypassCache: true,
    });

    throw new ForbiddenException(
      `Access denied: Active organization write consent for '${dataType}' is required.`,
    );
  }

  async createSharedObservation(
    user: AuthenticatedUser,
    patientId: string,
    dto: SharedCreateObservationDto,
  ) {
    if (
      dto.valueNumeric === undefined &&
      dto.valueString === undefined &&
      dto.components === undefined
    ) {
      throw new BadRequestException(
        'Observation must specify at least one finding: valueNumeric, valueString, or components',
      );
    }

    const dataType =
      dto.category === 'laboratory' ? ConsentDataType.labs : ConsentDataType.vitals;
    const { organizationId, hasReadConsent } = await this.resolveWriteOrganizationAndConsent(
      user,
      patientId,
      dataType,
    );

    const created = await this.prisma.withContext(
      { userId: user.id, organizationId, authorizedPatientIds: [patientId] },
      async (tx) => {
        const patientExists = await tx.patient.findUnique({
          where: { id: patientId },
          select: { id: true, dob: true },
        });
        if (!patientExists) {
          throw new NotFoundException(`Patient with ID '${patientId}' not found`);
        }
        const normalized = normalizeVitalObservation(dto, patientExists.dob);

        const obs = await tx.observation.create({
          data: {
            patientId,
            organizationId,
            recordedByUserId: user.id,
            category: dto.category.trim(),
            code: dto.code.trim(),
            codeSystem: dto.codeSystem?.trim() || null,
            codeDisplay: dto.codeDisplay?.trim() || null,
            valueNumeric: normalized.valueNumeric,
            valueString: dto.valueString?.trim() || null,
            unit: normalized.unit,
            unitCode: normalized.unitCode,
            status: dto.status || ObservationStatus.final,
            components: normalized.components || undefined,
            referenceLow: dto.referenceLow ?? null,
            referenceHigh: dto.referenceHigh ?? null,
            effectiveTime: normalized.effectiveTime,
            isActive: true,
          },
        });

        await queueFhirSyncInTx(tx, {
          patientId,
          organizationId,
          resourceType: 'Observation',
          resourceId: obs.id,
        });

        await this.auditService.logInTransaction(tx, {
          actorType: ActorType.user,
          actorUserId: user.id,
          patientId,
          organizationId,
          actionCode: 'RECORD_CREATED_BY_ORG',
          resourceType: 'Observation',
          resourceId: obs.id,
          outcome: AuditOutcome.success,
          metadata: {
            category: obs.category,
            code: obs.code,
          },
        });

        return obs;
      },
    );

    if (!hasReadConsent) {
      return { id: created.id, status: created.status };
    }
    return created;
  }

  async createSharedCondition(
    user: AuthenticatedUser,
    patientId: string,
    dto: SharedCreateConditionDto,
  ) {
    const { organizationId, hasReadConsent } = await this.resolveWriteOrganizationAndConsent(
      user,
      patientId,
      ConsentDataType.conditions,
    );

    const created = await this.prisma.withContext(
      { userId: user.id, organizationId, authorizedPatientIds: [patientId] },
      async (tx) => {
        const patientExists = await tx.patient.findUnique({
          where: { id: patientId },
          select: { id: true },
        });
        if (!patientExists) {
          throw new NotFoundException(`Patient with ID '${patientId}' not found`);
        }

        const cond = await tx.condition.create({
          data: {
            patientId,
            organizationId,
            recordedByUserId: user.id,
            code: dto.code.trim(),
            codeSystem: dto.codeSystem?.trim() || null,
            codeDisplay: dto.codeDisplay?.trim() || null,
            clinicalStatus: dto.clinicalStatus || ConditionClinicalStatus.active,
            verificationStatus: ConditionVerificationStatus.confirmed,
            onsetDate: dto.onsetDate ? new Date(dto.onsetDate) : null,
          },
        });

        await queueFhirSyncInTx(tx, {
          patientId,
          organizationId,
          resourceType: 'Condition',
          resourceId: cond.id,
        });

        await this.auditService.logInTransaction(tx, {
          actorType: ActorType.user,
          actorUserId: user.id,
          patientId,
          organizationId,
          actionCode: 'RECORD_CREATED_BY_ORG',
          resourceType: 'Condition',
          resourceId: cond.id,
          outcome: AuditOutcome.success,
          metadata: {
            code: cond.code,
            verificationStatus: cond.verificationStatus,
          },
        });

        return cond;
      },
    );

    if (!hasReadConsent) {
      return { id: created.id, status: created.clinicalStatus };
    }
    return created;
  }

  async createSharedDocument(
    user: AuthenticatedUser,
    patientId: string,
    file: {
      originalname?: string;
      mimetype?: string;
      size?: number;
      buffer?: Buffer;
    },
    body: {
      docType?: string;
      title?: string;
      description?: string;
    },
  ) {
    if (!file || !file.buffer) {
      throw new BadRequestException(
        'A valid clinical document file (PDF, JPEG, or PNG) is required',
      );
    }
    FileUploadValidator.validate(file);

    const { organizationId, hasReadConsent } = await this.resolveWriteOrganizationAndConsent(
      user,
      patientId,
      ConsentDataType.documents,
    );

    const allowedDocTypes = new Set<DocumentType>([
      DocumentType.lab_report,
      DocumentType.prescription,
      DocumentType.imaging,
      DocumentType.discharge_summary,
      DocumentType.other,
    ]);
    const docType: DocumentType =
      body.docType && allowedDocTypes.has(body.docType as DocumentType)
        ? (body.docType as DocumentType)
        : DocumentType.other;
    const checksumSha256 = crypto.createHash('sha256').update(file.buffer).digest('hex');
    const safeOriginalName = (file.originalname || 'document.pdf').replace(
      /[^a-zA-Z0-9._-]/g,
      '_',
    );
    const fileKey = `clinical-documents/${patientId}/${Date.now()}-${crypto.randomUUID()}`;

    await this.phrService.uploadPrivateDocumentObject(
      fileKey,
      file.buffer,
      file.mimetype || 'application/octet-stream',
    );

    const created = await this.prisma.withContext(
      { userId: user.id, organizationId, authorizedPatientIds: [patientId] },
      async (tx) => {
        const patientExists = await tx.patient.findUnique({
          where: { id: patientId },
          select: { id: true },
        });
        if (!patientExists) {
          throw new NotFoundException(`Patient with ID '${patientId}' not found`);
        }

        const doc = await tx.documentReference.create({
          data: {
            patientId,
            organizationId,
            docType,
            status: 'current',
            fileKey,
            fileName: safeOriginalName,
            contentType: file.mimetype || 'application/octet-stream',
            sizeBytes: file.size || file.buffer!.length,
            checksumSha256,
            description: body.description?.trim() || null,
            title: body.title?.trim() || safeOriginalName,
            uploadedByUserId: user.id,
          },
        });

        await queueFhirSyncInTx(tx, {
          patientId,
          organizationId,
          resourceType: 'DocumentReference',
          resourceId: doc.id,
        });

        await this.auditService.logInTransaction(tx, {
          actorType: ActorType.user,
          actorUserId: user.id,
          patientId,
          organizationId,
          actionCode: 'RECORD_CREATED_BY_ORG',
          resourceType: 'DocumentReference',
          resourceId: doc.id,
          outcome: AuditOutcome.success,
          metadata: {
            docType: doc.docType,
            contentType: doc.contentType,
            sizeBytes: doc.sizeBytes,
          },
        });

        return doc;
      },
    );

    const { fileKey: _ignored, ...safeDoc } = created;
    if (!hasReadConsent) {
      return { id: safeDoc.id, status: safeDoc.status, docType: safeDoc.docType };
    }
    return {
      ...safeDoc,
      downloadUrl: `/v1/shared/patients/${patientId}/documents/${safeDoc.id}/download`,
    };
  }
}
