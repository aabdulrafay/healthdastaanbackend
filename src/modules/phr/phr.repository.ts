import { ConflictException, Injectable } from '@nestjs/common';
import {
  AllergyVerificationStatus,
  ConditionVerificationStatus,
  DocumentStatus,
  MedicationStatementStatus,
  Prisma,
  RecordCorrectionRequestStatus,
} from '@prisma/client';
import { PrismaService } from 'src/database/prisma.service';
import { DbContext } from 'src/database/db-context';
import { SYSTEM_ORGANIZATION_ID } from 'src/database/constants';
import { queueFhirSyncInTx } from '../fhir/outbox.util';
import { AuditService } from '../audit/audit.service';
import { CorrectableRecordType } from './dto/record-correction.dto';

export interface RecordVersionMetadata {
  actorUserId: string;
  reason?: string | null;
  changeStatus: 'edited' | 'amended' | 'entered-in-error';
  correctionRequestId?: string;
  expectedUpdatedAt?: Date;
}
import { TimelineItemDto, TimelineRecordType } from './dto/timeline.dto';
import {
  QueryEncountersDto,
  QueryObservationsDto,
  QueryConditionsDto,
  QueryMedicationRequestsDto,
  QueryMedicationStatementsDto,
  QueryAllergiesDto,
  QueryDocumentsDto,
} from './dto';

@Injectable()
export class PhrRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  private async saveRecordVersion(
    tx: Prisma.TransactionClient,
    recordType: string,
    record: { id: string; patientId: string; updatedAt: Date },
    snapshot: object,
    metadata: RecordVersionMetadata,
  ) {
    if (
      metadata.expectedUpdatedAt &&
      record.updatedAt.getTime() !== metadata.expectedUpdatedAt.getTime()
    ) {
      throw new ConflictException({
        errorCode: 'RECORD_CHANGED',
        message: 'The record changed while you were editing it. Reload and try again.',
      });
    }
    const safeSnapshot = { ...snapshot };
    if (recordType === CorrectableRecordType.document_reference) {
      Reflect.deleteProperty(safeSnapshot, 'fileKey');
    }
    const latest = await tx.recordVersion.findFirst({
      where: { recordType, recordId: record.id },
      orderBy: { version: 'desc' },
      select: { version: true },
    });
    await tx.recordVersion.create({
      data: {
        patientId: record.patientId,
        recordType,
        recordId: record.id,
        version: (latest?.version || 0) + 1,
        snapshot: JSON.parse(JSON.stringify(safeSnapshot)),
        reason: metadata.reason?.trim() || null,
        changeStatus: metadata.changeStatus,
        changedByUserId: metadata.actorUserId,
      },
    });
  }

  // ============================================================================
  // 1. PATIENT PROFILE & IDENTIFIERS
  // ============================================================================

  async findTimeline(
    patientId: string, types: TimelineRecordType[] | undefined, from: Date | null,
    to: Date | null, page: number, limit: number, ctx: DbContext,
  ) {
    const filters = [
      types ? Prisma.sql`record_type IN (${Prisma.join(types)})` : Prisma.sql`TRUE`,
      from ? Prisma.sql`event_time >= ${from}` : Prisma.sql`TRUE`,
      to ? Prisma.sql`event_time <= ${to}` : Prisma.sql`TRUE`,
    ];

    const [result] = await this.prisma.withContext(ctx, (tx) =>
      tx.$queryRaw<Array<{ items: TimelineItemDto[]; total: number }>>`
        WITH records AS (
          SELECT id, organization_id, 'encounter' AS record_type, period_start AS event_time,
                 reason AS title, encounter_class::text AS summary, status::text AS status,
                 NULL::text AS verification_status
          FROM encounters WHERE patient_id = ${patientId}::uuid AND status <> 'entered_in_error'
          UNION ALL
          SELECT id, organization_id, 'observation', effective_time, COALESCE(code_display, code),
                 NULLIF(CONCAT_WS(' ', COALESCE(value_string, trim_scale(value_numeric)::text),
                   CASE WHEN value_string IS NOT NULL OR value_numeric IS NOT NULL THEN unit END), ''),
                 status::text, NULL
          FROM observations WHERE patient_id = ${patientId}::uuid AND is_active AND status <> 'entered_in_error'
          UNION ALL
          SELECT id, organization_id, 'condition', COALESCE(onset_date::timestamp AT TIME ZONE 'UTC', created_at),
                 COALESCE(code_display, code), NULL, clinical_status::text, verification_status::text
          FROM conditions WHERE patient_id = ${patientId}::uuid AND verification_status <> 'entered_in_error'
          UNION ALL
          SELECT id, organization_id, 'medication_request', authored_on, code_display,
                 dosage_text, status::text, NULL
          FROM medication_requests WHERE patient_id = ${patientId}::uuid AND status <> 'entered_in_error'
          UNION ALL
          SELECT id, organization_id, 'medication_statement', COALESCE(effective_start, created_at),
                 code_display, dosage_text, status::text, NULL
          FROM medication_statements WHERE patient_id = ${patientId}::uuid AND status <> 'entered_in_error'
          UNION ALL
          SELECT id, organization_id, 'allergy', recorded_date, substance_display, reaction,
                 clinical_status::text, verification_status::text
          FROM allergy_intolerances WHERE patient_id = ${patientId}::uuid
            AND verification_status IS DISTINCT FROM 'entered_in_error'
          UNION ALL
          SELECT id, organization_id, 'document', uploaded_at, file_name, description, status::text, NULL
          FROM document_references WHERE patient_id = ${patientId}::uuid AND status = 'current'
        ), filtered AS (
          SELECT * FROM records WHERE ${Prisma.join(filters, ' AND ')}
        ), page_items AS (
          SELECT filtered.id AS "recordId", record_type AS "recordType", event_time AS "timestamp",
                 title, NULLIF(summary, '') AS summary, filtered.organization_id AS "organizationId",
                 CASE WHEN filtered.organization_id = ${SYSTEM_ORGANIZATION_ID}::uuid THEN NULL ELSE organizations.name END AS "sourceLabel",
                 filtered.organization_id = ${SYSTEM_ORGANIZATION_ID}::uuid AS "isSelfReported",
                 verification_status AS "verificationStatus", filtered.status
          FROM filtered
          LEFT JOIN organizations ON organizations.id = filtered.organization_id
          ORDER BY event_time DESC, filtered.id ASC, record_type ASC
          LIMIT ${limit} OFFSET ${(page - 1) * limit}
        )
        SELECT COALESCE((SELECT jsonb_agg(to_jsonb(p) ORDER BY "timestamp" DESC, "recordId", "recordType") FROM page_items p), '[]'::jsonb) AS items,
               (SELECT count(*)::int FROM filtered) AS total
      `,
    );
    return {
      items: result.items.map((item) => ({ ...item, timestamp: new Date(item.timestamp).toISOString() })),
      meta: { page, limit, total: result.total, totalPages: Math.ceil(result.total / limit) },
    };
  }

  async findPatientByUserId(userId: string) {
    return this.prisma.withContext({ userId }, (tx) =>
      tx.patient.findUnique({
        where: { userId },
        include: {
          identifiers: {
            orderBy: { createdAt: 'desc' },
          },
          contacts: {
            orderBy: { createdAt: 'asc' },
          },
          createdByOrganization: {
            select: {
              id: true,
              name: true,
              typeCode: true,
            },
          },
        },
      }),
    );
  }

  async findPatientById(id: string, ctx?: DbContext) {
    const query = (tx: Prisma.TransactionClient | PrismaService) =>
      tx.patient.findUnique({
        where: { id },
        include: {
          identifiers: {
            orderBy: { createdAt: 'desc' },
          },
          contacts: {
            orderBy: { createdAt: 'asc' },
          },
          createdByOrganization: {
            select: {
              id: true,
              name: true,
              typeCode: true,
            },
          },
        },
      });

    return ctx ? this.prisma.withContext(ctx, (tx) => query(tx)) : query(this.prisma);
  }

  async isPatientIdentityLocked(patientId: string, ctx: DbContext): Promise<boolean> {
    return this.prisma.withContext(ctx, async (tx) => {
      const [
        consentCount,
        appointmentCount,
        verifiedIdentifierCount,
        resolvedIdentityReviewCount,
        mergeHistoryCount,
        encounterCount,
        observationCount,
        conditionCount,
      ] = await Promise.all([
        tx.consent.count({ where: { patientId } }),
        tx.appointment.count({ where: { patientId } }),
        tx.patientIdentifier.count({
          where: { patientId, verifiedStatus: 'verified' },
        }),
        tx.identityReviewTask.count({
          where: {
            OR: [{ patientId }, { candidatePatientId: patientId }],
            status: { not: 'open' },
          },
        }),
        tx.patientMergeHistory.count({
          where: { OR: [{ patientId }, { otherPatientId: patientId }] },
        }),
        tx.encounter.count({ where: { patientId } }),
        tx.observation.count({ where: { patientId } }),
        tx.condition.count({ where: { patientId } }),
      ]);
      return [
        consentCount,
        appointmentCount,
        verifiedIdentifierCount,
        resolvedIdentityReviewCount,
        mergeHistoryCount,
        encounterCount,
        observationCount,
        conditionCount,
      ].some((count) => count > 0);
    });
  }

  async updatePatient(patientId: string, data: Prisma.PatientUpdateInput, ctx?: DbContext) {
    const op = async (tx: Prisma.TransactionClient) => {
      const updated = await tx.patient.update({
        where: { id: patientId },
        data,
        include: {
          identifiers: true,
        },
      });
      await queueFhirSyncInTx(tx, {
        patientId: updated.id,
        organizationId: updated.createdByOrganizationId || SYSTEM_ORGANIZATION_ID,
        resourceType: 'Patient',
        resourceId: updated.id,
      });
      return updated;
    };

    return ctx ? this.prisma.withContext(ctx, (tx) => op(tx)) : this.prisma.$transaction(op);
  }

  async updateUserNationality(userId: string, nationalityCode: string, ctx?: DbContext) {
    return this.prisma.withContext(
      { ...(ctx ?? {}), systemContext: true, userId },
      (tx) =>
        tx.user.update({
          where: { id: userId },
          data: { nationalityCode },
        }),
    );
  }

  async createPatientIdentifier(
    data: Prisma.PatientIdentifierUncheckedCreateInput,
    ctx?: DbContext,
  ) {
    const op = (tx: Prisma.TransactionClient | PrismaService) =>
      tx.patientIdentifier.create({
        data,
      });

    return ctx ? this.prisma.withContext(ctx, (tx) => op(tx)) : op(this.prisma);
  }

  async updatePatientIdentifier(
    id: string,
    data: Prisma.PatientIdentifierUncheckedUpdateInput,
    ctx?: DbContext,
  ) {
    const op = (tx: Prisma.TransactionClient | PrismaService) =>
      tx.patientIdentifier.update({
        where: { id },
        data,
      });

    return ctx ? this.prisma.withContext(ctx, (tx) => op(tx)) : op(this.prisma);
  }

  async findPatientIdentifiers(patientId: string, ctx?: DbContext) {
    return this.prisma.withContext(ctx ?? { patientId }, (tx) =>
      tx.patientIdentifier.findMany({
        where: { patientId },
        orderBy: { createdAt: 'desc' },
        include: {
          organization: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      }),
    );
  }

  async findPatientIdentifierByLookupHash(lookupHash: string) {
    return this.prisma.withContext({ systemContext: true }, (tx) =>
      tx.patientIdentifier.findFirst({
        where: {
          OR: [{ lookupHash }, { value: lookupHash }],
        },
      }),
    );
  }

  async findOrganizationById(id: string) {
    return this.prisma.withContext({ systemContext: true }, (tx) =>
      tx.organization.findUnique({
        where: { id },
        select: {
          id: true,
          name: true,
          status: true,
        },
      }),
    );
  }

  // ============================================================================
  // 2. ENCOUNTERS
  // ============================================================================

  async createEncounter(data: Prisma.EncounterUncheckedCreateInput, ctx: DbContext) {
    return this.prisma.withContext(ctx, (tx) =>
      tx.encounter.create({
        data,
        include: {
          organization: { select: { id: true, name: true, typeCode: true } },
          practitionerRole: {
            include: {
              practitioner: {
                select: { id: true, givenName: true, familyName: true, category: true },
              },
            },
          },
        },
      }),
    );
  }

  async findEncounters(patientId: string, query: QueryEncountersDto, ctx: DbContext) {
    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 20));
    const skip = (page - 1) * limit;

    const where: Prisma.EncounterWhereInput = {
      patientId,
    };

    if (query.status) {
      where.status = query.status;
    }

    if (query.from || query.to) {
      where.periodStart = {};
      if (query.from) where.periodStart.gte = new Date(query.from);
      if (query.to) where.periodStart.lte = new Date(query.to);
    }

    return this.prisma.withContext(ctx, async (tx) => {
      const [total, items] = await Promise.all([
        tx.encounter.count({ where }),
        tx.encounter.findMany({
          where,
          skip,
          take: limit,
          orderBy: { periodStart: 'desc' },
          include: {
            organization: { select: { id: true, name: true, typeCode: true } },
            practitionerRole: {
              include: {
                practitioner: {
                  select: { id: true, givenName: true, familyName: true, category: true },
                },
              },
            },
            _count: {
              select: {
                observations: true,
                conditions: true,
                medicationRequests: true,
                documentReferences: true,
              },
            },
          },
        }),
      ]);

      return {
        items,
        meta: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      };
    });
  }

  async findEncounterById(id: string, ctx: DbContext) {
    return this.prisma.withContext(ctx, (tx) =>
      tx.encounter.findFirst({
        where: { id },
        include: {
          organization: { select: { id: true, name: true, typeCode: true } },
          practitionerRole: {
            include: {
              practitioner: {
                select: { id: true, givenName: true, familyName: true, category: true },
              },
            },
          },
          observations: {
            where: { isActive: true },
            take: 10,
            orderBy: { effectiveTime: 'desc' },
          },
          conditions: {
            take: 10,
            orderBy: { onsetDate: 'desc' },
          },
          medicationRequests: {
            take: 10,
            orderBy: { authoredOn: 'desc' },
          },
          documentReferences: {
            where: { status: 'current' },
            take: 10,
            orderBy: { uploadedAt: 'desc' },
          },
        },
      }),
    );
  }

  async updateEncounter(id: string, data: Prisma.EncounterUpdateInput, ctx: DbContext) {
    return this.prisma.withContext(ctx, (tx) =>
      tx.encounter.update({
        where: { id },
        data,
        include: {
          organization: { select: { id: true, name: true } },
        },
      }),
    );
  }

  // ============================================================================
  // 3. OBSERVATIONS (Vitals & Labs)
  // ============================================================================

  async createObservation(data: Prisma.ObservationUncheckedCreateInput, ctx: DbContext) {
    return this.prisma.withContext(ctx, async (tx) => {
      const created = await tx.observation.create({
        data,
        include: {
          organization: { select: { id: true, name: true } },
          encounter: { select: { id: true, status: true, periodStart: true } },
        },
      });
      await queueFhirSyncInTx(tx, {
        patientId: created.patientId,
        organizationId: created.organizationId,
        resourceType: 'Observation',
        resourceId: created.id,
      });
      return created;
    });
  }

  async findObservations(patientId: string, query: QueryObservationsDto, ctx: DbContext) {
    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 20));
    const skip = (page - 1) * limit;

    const where: Prisma.ObservationWhereInput = {
      patientId,
      isActive: true,
    };

    if (query.category) {
      where.category = query.category;
    }

    if (query.code) {
      where.code = query.code;
    }

    if (query.from || query.to) {
      where.effectiveTime = {};
      if (query.from) where.effectiveTime.gte = new Date(query.from);
      if (query.to) where.effectiveTime.lte = new Date(query.to);
    }

    return this.prisma.withContext(ctx, async (tx) => {
      const [total, items] = await Promise.all([
        tx.observation.count({ where }),
        tx.observation.findMany({
          where,
          skip,
          take: limit,
          orderBy: { effectiveTime: 'desc' },
          include: {
            organization: { select: { id: true, name: true } },
            encounter: { select: { id: true, status: true } },
          },
        }),
      ]);

      return {
        items,
        meta: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      };
    });
  }

  async findLatestVitals(patientId: string, codes: string[], ctx: DbContext) {
    return this.prisma.withContext(ctx, (tx) =>
      tx.observation.findMany({
        where: {
          patientId,
          isActive: true,
          status: { not: 'entered_in_error' },
          code: { in: codes },
        },
        distinct: ['code'],
        orderBy: [{ effectiveTime: 'desc' }, { createdAt: 'desc' }],
        include: {
          organization: { select: { id: true, name: true } },
          encounter: { select: { id: true, status: true } },
        },
      }),
    );
  }

  async findObservationById(id: string, ctx: DbContext) {
    return this.prisma.withContext(ctx, (tx) =>
      tx.observation.findFirst({
        where: { id },
        include: {
          organization: { select: { id: true, name: true } },
          encounter: { select: { id: true, status: true, periodStart: true } },
          recordedByUser: { select: { id: true, email: true, role: true } },
        },
      }),
    );
  }

  async updateObservation(
    id: string,
    data: Prisma.ObservationUpdateInput,
    ctx: DbContext,
    version?: RecordVersionMetadata,
  ) {
    return this.prisma.withContext(ctx, async (tx) => {
      if (version) {
        const current = await tx.observation.findUnique({ where: { id } });
        if (!current) throw new Error('Observation disappeared before update');
        await this.saveRecordVersion(tx, 'observation', current, current, version);
      }
      const updated = await tx.observation.update({
        where: { id },
        data,
      });
      await queueFhirSyncInTx(tx, {
        patientId: updated.patientId,
        organizationId: updated.organizationId,
        resourceType: 'Observation',
        resourceId: updated.id,
      });
      if (version?.correctionRequestId) {
        await this.resolveCorrectionInTransaction(tx, {
          id: version.correctionRequestId,
          authorUserId: version.actorUserId,
          patientId: updated.patientId,
          recordType: CorrectableRecordType.observation,
          recordId: updated.id,
        }, RecordCorrectionRequestStatus.approved, version.reason || '');
      }
      return updated;
    });
  }

  // ============================================================================
  // 4. CONDITIONS (Diagnoses & Problems)
  // ============================================================================

  async createCondition(data: Prisma.ConditionUncheckedCreateInput, ctx: DbContext) {
    return this.prisma.withContext(ctx, async (tx) => {
      const created = await tx.condition.create({
        data,
        include: {
          organization: { select: { id: true, name: true } },
          encounter: { select: { id: true, status: true } },
        },
      });
      await queueFhirSyncInTx(tx, {
        patientId: created.patientId,
        organizationId: created.organizationId,
        resourceType: 'Condition',
        resourceId: created.id,
      });
      return created;
    });
  }

  async findConditions(patientId: string, query: QueryConditionsDto, ctx: DbContext) {
    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 20));
    const skip = (page - 1) * limit;

    const where: Prisma.ConditionWhereInput = {
      patientId,
      verificationStatus: { not: ConditionVerificationStatus.entered_in_error },
    };

    if (query.clinicalStatus) {
      where.clinicalStatus = query.clinicalStatus;
    }

    return this.prisma.withContext(ctx, async (tx) => {
      const [total, items] = await Promise.all([
        tx.condition.count({ where }),
        tx.condition.findMany({
          where,
          skip,
          take: limit,
          orderBy: { onsetDate: 'desc' },
          include: {
            organization: { select: { id: true, name: true } },
            encounter: { select: { id: true, status: true } },
          },
        }),
      ]);

      return {
        items,
        meta: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      };
    });
  }

  async findConditionById(id: string, ctx: DbContext) {
    return this.prisma.withContext(ctx, (tx) =>
      tx.condition.findFirst({
        where: { id },
        include: {
          organization: { select: { id: true, name: true } },
          encounter: { select: { id: true, status: true } },
          recordedByUser: { select: { id: true, email: true, role: true } },
        },
      }),
    );
  }

  async updateCondition(
    id: string,
    data: Prisma.ConditionUpdateInput,
    ctx: DbContext,
    version?: RecordVersionMetadata,
  ) {
    return this.prisma.withContext(ctx, async (tx) => {
      if (version) {
        const current = await tx.condition.findUnique({ where: { id } });
        if (!current) throw new Error('Condition disappeared before update');
        await this.saveRecordVersion(tx, 'condition', current, current, version);
      }
      const updated = await tx.condition.update({
        where: { id },
        data,
      });
      await queueFhirSyncInTx(tx, {
        patientId: updated.patientId,
        organizationId: updated.organizationId,
        resourceType: 'Condition',
        resourceId: updated.id,
      });
      if (version?.correctionRequestId) {
        await this.resolveCorrectionInTransaction(tx, {
          id: version.correctionRequestId,
          authorUserId: version.actorUserId,
          patientId: updated.patientId,
          recordType: CorrectableRecordType.condition,
          recordId: updated.id,
        }, RecordCorrectionRequestStatus.approved, version.reason || '');
      }
      return updated;
    });
  }

  // ============================================================================
  // 5. MEDICATION REQUESTS (Prescribed)
  // ============================================================================

  async createMedicationRequest(
    data: Prisma.MedicationRequestUncheckedCreateInput,
    ctx: DbContext,
  ) {
    return this.prisma.withContext(ctx, (tx) =>
      tx.medicationRequest.create({
        data,
        include: {
          organization: { select: { id: true, name: true } },
          encounter: { select: { id: true, status: true } },
        },
      }),
    );
  }

  async findMedicationRequests(
    patientId: string,
    query: QueryMedicationRequestsDto,
    ctx: DbContext,
  ) {
    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 20));
    const skip = (page - 1) * limit;

    const where: Prisma.MedicationRequestWhereInput = {
      patientId,
    };

    if (query.status) {
      where.status = query.status;
    }

    return this.prisma.withContext(ctx, async (tx) => {
      const [total, items] = await Promise.all([
        tx.medicationRequest.count({ where }),
        tx.medicationRequest.findMany({
          where,
          skip,
          take: limit,
          orderBy: { authoredOn: 'desc' },
          include: {
            organization: { select: { id: true, name: true } },
            encounter: { select: { id: true, status: true } },
            requesterRole: {
              include: {
                practitioner: { select: { id: true, givenName: true, familyName: true } },
              },
            },
          },
        }),
      ]);

      return {
        items,
        meta: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      };
    });
  }

  async findMedicationRequestById(id: string, ctx: DbContext) {
    return this.prisma.withContext(ctx, (tx) =>
      tx.medicationRequest.findFirst({
        where: { id },
        include: {
          organization: { select: { id: true, name: true } },
          encounter: { select: { id: true, status: true } },
          requesterRole: {
            include: {
              practitioner: { select: { id: true, givenName: true, familyName: true } },
            },
          },
        },
      }),
    );
  }

  async updateMedicationRequest(
    id: string,
    data: Prisma.MedicationRequestUpdateInput,
    ctx: DbContext,
  ) {
    return this.prisma.withContext(ctx, (tx) =>
      tx.medicationRequest.update({
        where: { id },
        data,
      }),
    );
  }

  // ============================================================================
  // 6. MEDICATION STATEMENTS (Patient-Reported)
  // ============================================================================

  async createMedicationStatement(
    data: Prisma.MedicationStatementUncheckedCreateInput,
    ctx: DbContext,
  ) {
    return this.prisma.withContext(ctx, async (tx) => {
      const created = await tx.medicationStatement.create({
        data,
        include: {
          organization: { select: { id: true, name: true } },
        },
      });
      await queueFhirSyncInTx(tx, {
        patientId: created.patientId,
        organizationId: created.organizationId,
        resourceType: 'MedicationStatement',
        resourceId: created.id,
      });
      return created;
    });
  }

  async findMedicationStatements(
    patientId: string,
    query: QueryMedicationStatementsDto,
    ctx: DbContext,
  ) {
    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 20));
    const skip = (page - 1) * limit;

    const where: Prisma.MedicationStatementWhereInput = { patientId };

    if (query.status) {
      where.AND = [
        { status: { not: MedicationStatementStatus.entered_in_error } },
        { status: query.status },
      ];
    } else {
      where.status = { not: MedicationStatementStatus.entered_in_error };
    }

    return this.prisma.withContext(ctx, async (tx) => {
      const [total, items] = await Promise.all([
        tx.medicationStatement.count({ where }),
        tx.medicationStatement.findMany({
          where,
          skip,
          take: limit,
          orderBy: { effectiveStart: 'desc' },
          include: {
            organization: { select: { id: true, name: true } },
          },
        }),
      ]);

      return {
        items,
        meta: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      };
    });
  }

  async findMedicationStatementById(id: string, ctx: DbContext) {
    return this.prisma.withContext(ctx, (tx) =>
      tx.medicationStatement.findFirst({
        where: { id },
        include: {
          organization: { select: { id: true, name: true } },
        },
      }),
    );
  }

  async updateMedicationStatement(
    id: string,
    data: Prisma.MedicationStatementUpdateInput,
    ctx: DbContext,
    version?: RecordVersionMetadata,
  ) {
    return this.prisma.withContext(ctx, async (tx) => {
      if (version) {
        const current = await tx.medicationStatement.findUnique({ where: { id } });
        if (!current) throw new Error('Medication statement disappeared before update');
        await this.saveRecordVersion(tx, 'medication_statement', current, current, version);
      }
      const updated = await tx.medicationStatement.update({
        where: { id },
        data,
      });
      await queueFhirSyncInTx(tx, {
        patientId: updated.patientId,
        organizationId: updated.organizationId,
        resourceType: 'MedicationStatement',
        resourceId: updated.id,
      });
      if (version?.correctionRequestId) {
        await this.resolveCorrectionInTransaction(tx, {
          id: version.correctionRequestId,
          authorUserId: version.actorUserId,
          patientId: updated.patientId,
          recordType: CorrectableRecordType.medication_statement,
          recordId: updated.id,
        }, RecordCorrectionRequestStatus.approved, version.reason || '');
      }
      return updated;
    });
  }

  // ============================================================================
  // 7. ALLERGY INTOLERANCES
  // ============================================================================

  async createAllergy(data: Prisma.AllergyIntoleranceUncheckedCreateInput, ctx: DbContext) {
    return this.prisma.withContext(ctx, async (tx) => {
      const created = await tx.allergyIntolerance.create({
        data,
        include: {
          organization: { select: { id: true, name: true } },
        },
      });
      await queueFhirSyncInTx(tx, {
        patientId: created.patientId,
        organizationId: created.organizationId,
        resourceType: 'AllergyIntolerance',
        resourceId: created.id,
      });
      return created;
    });
  }

  async findAllergies(patientId: string, query: QueryAllergiesDto, ctx: DbContext) {
    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 20));
    const skip = (page - 1) * limit;

    const where: Prisma.AllergyIntoleranceWhereInput = {
      patientId,
      verificationStatus: { not: AllergyVerificationStatus.entered_in_error },
    };

    if (query.clinicalStatus) {
      where.clinicalStatus = query.clinicalStatus;
    }

    return this.prisma.withContext(ctx, async (tx) => {
      const [total, items] = await Promise.all([
        tx.allergyIntolerance.count({ where }),
        tx.allergyIntolerance.findMany({
          where,
          skip,
          take: limit,
          orderBy: { recordedDate: 'desc' },
          include: {
            organization: { select: { id: true, name: true } },
          },
        }),
      ]);

      return {
        items,
        meta: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      };
    });
  }

  async findAllergyById(id: string, ctx: DbContext) {
    return this.prisma.withContext(ctx, (tx) =>
      tx.allergyIntolerance.findFirst({
        where: { id },
        include: {
          organization: { select: { id: true, name: true } },
        },
      }),
    );
  }

  async updateAllergy(
    id: string,
    data: Prisma.AllergyIntoleranceUpdateInput,
    ctx: DbContext,
    version?: RecordVersionMetadata,
  ) {
    return this.prisma.withContext(ctx, async (tx) => {
      if (version) {
        const current = await tx.allergyIntolerance.findUnique({ where: { id } });
        if (!current) throw new Error('Allergy record disappeared before update');
        await this.saveRecordVersion(tx, 'allergy', current, current, version);
      }
      const updated = await tx.allergyIntolerance.update({
        where: { id },
        data,
      });
      await queueFhirSyncInTx(tx, {
        patientId: updated.patientId,
        organizationId: updated.organizationId,
        resourceType: 'AllergyIntolerance',
        resourceId: updated.id,
      });
      if (version?.correctionRequestId) {
        await this.resolveCorrectionInTransaction(tx, {
          id: version.correctionRequestId,
          authorUserId: version.actorUserId,
          patientId: updated.patientId,
          recordType: CorrectableRecordType.allergy,
          recordId: updated.id,
        }, RecordCorrectionRequestStatus.approved, version.reason || '');
      }
      return updated;
    });
  }

  // ============================================================================
  // 8. DOCUMENT REFERENCES
  // ============================================================================

  async createDocumentReference(
    data: Prisma.DocumentReferenceUncheckedCreateInput,
    ctx: DbContext,
  ) {
    return this.prisma.withContext(ctx, async (tx) => {
      const created = await tx.documentReference.create({
        data,
        include: {
          organization: { select: { id: true, name: true } },
          encounter: { select: { id: true, status: true } },
        },
      });
      await queueFhirSyncInTx(tx, {
        patientId: created.patientId,
        organizationId: created.organizationId,
        resourceType: 'DocumentReference',
        resourceId: created.id,
      });
      return created;
    });
  }

  async findDocumentReferences(patientId: string, query: QueryDocumentsDto, ctx: DbContext) {
    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 20));
    const skip = (page - 1) * limit;

    const where: Prisma.DocumentReferenceWhereInput = { patientId };

    if (query.docType) {
      where.docType = query.docType;
    }

    if (query.status === DocumentStatus.entered_in_error) {
      where.AND = [
        { status: { not: DocumentStatus.entered_in_error } },
        { status: query.status },
      ];
    } else if (query.status) {
      where.status = query.status;
    } else {
      where.status = DocumentStatus.current;
    }

    return this.prisma.withContext(ctx, async (tx) => {
      const [total, items] = await Promise.all([
        tx.documentReference.count({ where }),
        tx.documentReference.findMany({
          where,
          skip,
          take: limit,
          orderBy: { uploadedAt: 'desc' },
          include: {
            organization: { select: { id: true, name: true } },
            encounter: { select: { id: true, status: true } },
            uploadedByUser: { select: { id: true, email: true, role: true } },
          },
        }),
      ]);

      return {
        items,
        meta: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      };
    });
  }

  async findDocumentReferenceById(id: string, ctx: DbContext) {
    return this.prisma.withContext(ctx, (tx) =>
      tx.documentReference.findFirst({
        where: { id },
        include: {
          organization: { select: { id: true, name: true } },
          encounter: { select: { id: true, status: true } },
          uploadedByUser: { select: { id: true, email: true, role: true } },
        },
      }),
    );
  }

  async updateDocumentReference(
    id: string,
    data: Prisma.DocumentReferenceUpdateInput,
    ctx: DbContext,
    version?: RecordVersionMetadata,
  ) {
    return this.prisma.withContext(ctx, async (tx) => {
      if (version) {
        const current = await tx.documentReference.findUnique({ where: { id } });
        if (!current) throw new Error('Document reference disappeared before update');
        await this.saveRecordVersion(tx, 'document_reference', current, current, version);
      }
      const updated = await tx.documentReference.update({
        where: { id },
        data,
      });
      await queueFhirSyncInTx(tx, {
        patientId: updated.patientId,
        organizationId: updated.organizationId,
        resourceType: 'DocumentReference',
        resourceId: updated.id,
      });
      if (version?.correctionRequestId) {
        await this.resolveCorrectionInTransaction(tx, {
          id: version.correctionRequestId,
          authorUserId: version.actorUserId,
          patientId: updated.patientId,
          recordType: CorrectableRecordType.document_reference,
          recordId: updated.id,
        }, RecordCorrectionRequestStatus.approved, version.reason || '');
      }
      return updated;
    });
  }

  async createCorrectionRequest(
    ctx: DbContext,
    data: Prisma.RecordCorrectionRequestUncheckedCreateInput,
  ) {
    return this.prisma.withContext(ctx, async (tx) => {
      const request = await tx.recordCorrectionRequest.create({ data });
      await this.auditService.logInTransaction(tx, {
        actorUserId: data.requestedByUserId,
        patientId: data.patientId,
        actionCode: 'RECORD_CORRECTION_REQUESTED',
        resourceType: 'record_correction_requests',
        resourceId: request.id,
        metadata: { recordType: data.recordType, recordId: data.recordId },
      });
      return request;
    });
  }

  async findCorrectionRequests(ctx: DbContext, userId: string) {
    return this.prisma.withContext(ctx, (tx) =>
      tx.recordCorrectionRequest.findMany({
        where: { OR: [{ requestedByUserId: userId }, { authorUserId: userId }] },
        orderBy: { createdAt: 'desc' },
      }),
    );
  }

  async findAuthoredCorrection(ctx: DbContext, id: string, authorUserId: string) {
    return this.prisma.withContext(ctx, (tx) =>
      tx.recordCorrectionRequest.findFirst({ where: { id, authorUserId } }),
    );
  }

  async declineCorrection(
    ctx: DbContext,
    request: {
      id: string;
      authorUserId: string;
      patientId: string;
      recordType: string;
      recordId: string;
    },
    note: string,
  ) {
    return this.prisma.withContext(ctx, (tx) =>
      this.resolveCorrectionInTransaction(tx, request, RecordCorrectionRequestStatus.rejected, note),
    );
  }

  private async resolveCorrectionInTransaction(
    tx: Prisma.TransactionClient,
    request: {
      id: string;
      authorUserId: string;
      patientId: string;
      recordType: string;
      recordId: string;
    },
    status: 'approved' | 'rejected',
    note: string,
  ) {
    const reviewedAt = new Date();
    const result = await tx.recordCorrectionRequest.updateMany({
      where: {
        id: request.id,
        authorUserId: request.authorUserId,
        patientId: request.patientId,
        recordType: request.recordType,
        recordId: request.recordId,
        status: RecordCorrectionRequestStatus.pending,
      },
      data: { status, reviewNote: note, reviewedByUserId: request.authorUserId, reviewedAt },
    });
    if (result.count !== 1) {
      throw new ConflictException({
        errorCode: 'RECORD_CORRECTION_ALREADY_REVIEWED',
        message: 'The correction request is no longer pending.',
      });
    }
    await this.auditService.logInTransaction(tx, {
      actorUserId: request.authorUserId,
      patientId: request.patientId,
      actionCode: status === 'approved' ? 'RECORD_CORRECTION_AMENDED' : 'RECORD_CORRECTION_DECLINED',
      resourceType: 'record_correction_requests',
      resourceId: request.id,
      metadata: { recordType: request.recordType, recordId: request.recordId },
    });
    return { id: request.id, status, reviewedAt };
  }

  async findRecordVersions(
    patientId: string,
    recordType: string,
    recordId: string,
    ctx: DbContext,
  ) {
    return this.prisma.withContext(ctx, (tx) =>
      tx.recordVersion.findMany({
        where: { patientId, recordType, recordId },
        orderBy: { version: 'desc' },
      }),
    );
  }

  // ============================================================================
  // 9. EMERGENCY CONTACTS (patient_contacts — UC-12)
  // ============================================================================

  async findContacts(patientId: string, ctx: DbContext) {
    return this.prisma.withContext(ctx, (tx) =>
      tx.patientContact.findMany({
        where: { patientId },
        orderBy: [{ isEmergency: 'desc' }, { createdAt: 'asc' }],
      }),
    );
  }

  async findContactById(id: string, ctx: DbContext) {
    return this.prisma.withContext(ctx, (tx) =>
      tx.patientContact.findFirst({
        where: { id },
      }),
    );
  }

  async createContact(data: Prisma.PatientContactUncheckedCreateInput, ctx: DbContext) {
    return this.prisma.withContext(ctx, async (tx) => {
      const created = await tx.patientContact.create({ data });
      await queueFhirSyncInTx(tx, {
        patientId: created.patientId,
        organizationId: SYSTEM_ORGANIZATION_ID,
        resourceType: 'Patient',
        resourceId: created.patientId,
      });
      return created;
    });
  }

  async updateContact(id: string, data: Prisma.PatientContactUpdateInput, ctx: DbContext) {
    return this.prisma.withContext(ctx, async (tx) => {
      const updated = await tx.patientContact.update({
        where: { id },
        data,
      });
      await queueFhirSyncInTx(tx, {
        patientId: updated.patientId,
        organizationId: SYSTEM_ORGANIZATION_ID,
        resourceType: 'Patient',
        resourceId: updated.patientId,
      });
      return updated;
    });
  }

  async deleteContact(id: string, patientId: string, ctx: DbContext) {
    return this.prisma.withContext(ctx, async (tx) => {
      const deleted = await tx.patientContact.delete({
        where: { id },
      });
      await queueFhirSyncInTx(tx, {
        patientId,
        organizationId: SYSTEM_ORGANIZATION_ID,
        resourceType: 'Patient',
        resourceId: patientId,
      });
      return deleted;
    });
  }

  // ============================================================================
  // 10. MEDICATION DOSE LOGS (medication_dose_logs — FR-022)
  // ============================================================================

  async createMedicationDoseLog(
    data: Prisma.MedicationDoseLogUncheckedCreateInput,
    ctx: DbContext,
  ) {
    return this.prisma.withContext(ctx, (tx) => tx.medicationDoseLog.create({ data }));
  }

  async findMedicationDoseLogs(
    patientId: string,
    medicationStatementId: string,
    ctx: DbContext,
  ) {
    return this.prisma.withContext(ctx, (tx) =>
      tx.medicationDoseLog.findMany({
        where: { patientId, medicationStatementId },
        orderBy: { scheduledAt: 'desc' },
      }),
    );
  }
}
