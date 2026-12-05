import { Injectable } from '@nestjs/common';
import {
  Prisma,
  IdentityReviewStatus,
  IdentityReviewTask,
  PatientMergeHistory,
} from '@prisma/client';
import { PrismaService } from 'src/database/prisma.service';
import { QueryReviewTasksDto, MovableClinicalResourceType } from './dto';

// ---------------------------------------------------------------------------
// Prisma select shapes (field projection — avoids N+1, minimizes payload)
// ---------------------------------------------------------------------------

/** Minimal patient profile embedded in review tasks and merge history */
const PATIENT_PROFILE_SELECT = {
  id: true,
  givenName: true,
  familyName: true,
  dob: true,
  gender: true,
  bloodType: true,
  createdAt: true,
  userId: true,
  identifiers: {
    select: {
      id: true,
      idType: true,
      system: true,
      value: true,
      lookupHash: true,
      verifiedStatus: true,
      organizationId: true,
    },
  },
} as const;

/** Full review task select with both patient profiles and resolver info */
const REVIEW_TASK_SELECT = {
  id: true,
  patientId: true,
  candidatePatientId: true,
  organizationId: true,
  matchScore: true,
  matchReason: true,
  status: true,
  resolvedByUserId: true,
  resolvedAt: true,
  createdAt: true,
  updatedAt: true,
  patient: { select: PATIENT_PROFILE_SELECT },
  candidatePatient: { select: PATIENT_PROFILE_SELECT },
  resolvedByUser: {
    select: { id: true, email: true, role: true },
  },
} as const;

/** Merge history select with patient summaries and actor */
const MERGE_HISTORY_SELECT = {
  id: true,
  patientId: true,
  otherPatientId: true,
  action: true,
  recordRef: true,
  doneByUserId: true,
  reason: true,
  snapshot: true,
  doneAt: true,
  createdAt: true,
  patient: {
    select: { id: true, givenName: true, familyName: true },
  },
  otherPatient: {
    select: { id: true, givenName: true, familyName: true },
  },
  doneByUser: {
    select: { id: true, email: true, role: true },
  },
} as const;

export interface ReassignClinicalRecordsResult {
  counts: Record<string, number>;
  movedIds: Record<string, string[]>;
  supersededConsents: Record<string, unknown>[];
}

@Injectable()
export class IdentityRepository {
  constructor(private readonly prisma: PrismaService) {}

  // -------------------------------------------------------------------------
  // Patient Lookup
  // -------------------------------------------------------------------------

  async findPatientById(id: string) {
    return this.prisma.withContext({ isAdmin: true, identityCorrection: true }, (tx) =>
      tx.patient.findUnique({
        where: { id },
        include: {
          identifiers: true,
        },
      }),
    );
  }

  /**
   * Fetch active patients for duplicate detection.
   * Excludes patients that have already been merged into another patient and not undone.
   */
  async findPatientsForDetection(patientId?: string) {
    // 1. Identify all active (non-undone) merges
    const allMerges = await this.prisma.patientMergeHistory.findMany({
      where: {
        action: 'merge',
        otherPatientId: { not: null },
      },
      select: { id: true, otherPatientId: true },
    });

    const undoneMergeRefs = new Set(
      (
        await this.prisma.patientMergeHistory.findMany({
          where: { action: 'undo' },
          select: { recordRef: true },
        })
      )
        .map((u) => u.recordRef)
        .filter(Boolean) as string[],
    );

    const mergedPatientIds = new Set(
      allMerges
        .filter((m) => !undoneMergeRefs.has(m.id))
        .map((m) => m.otherPatientId!)
        .filter(Boolean),
    );

    const where: Prisma.PatientWhereInput = {};
    if (patientId) {
      if (mergedPatientIds.has(patientId)) {
        return []; // Target patient is merged, skip detection
      }
      where.id = patientId;
    } else if (mergedPatientIds.size > 0) {
      where.id = { notIn: Array.from(mergedPatientIds) };
    }

    return this.prisma.withContext({ isAdmin: true, identityCorrection: true }, (tx) =>
      tx.patient.findMany({
        where,
        select: {
          id: true,
          givenName: true,
          familyName: true,
          dob: true,
          gender: true,
          updatedAt: true,
          identifiers: {
            select: {
              id: true,
              idType: true,
              system: true,
              value: true,
              lookupHash: true,
              organizationId: true,
            },
          },
        },
        orderBy: { createdAt: 'asc' },
      }),
    );
  }

  /**
   * Check whether a patient record is currently merged into another record.
   */
  async isPatientMerged(
    patientId: string,
  ): Promise<{ isMerged: boolean; mergedIntoPatientId?: string; mergeHistoryId?: string }> {
    const merges = await this.prisma.patientMergeHistory.findMany({
      where: {
        otherPatientId: patientId,
        action: 'merge',
      },
      orderBy: { doneAt: 'desc' },
      select: { id: true, patientId: true },
    });

    for (const merge of merges) {
      const undo = await this.prisma.patientMergeHistory.findFirst({
        where: { action: 'undo', recordRef: merge.id },
      });
      if (!undo) {
        return { isMerged: true, mergedIntoPatientId: merge.patientId, mergeHistoryId: merge.id };
      }
    }

    return { isMerged: false };
  }

  // -------------------------------------------------------------------------
  // Identity Review Tasks
  // -------------------------------------------------------------------------

  async findReviewTasks(query: QueryReviewTasksDto) {
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(100, Math.max(1, query.limit ?? 20));
    const skip = (page - 1) * limit;

    const where: Prisma.IdentityReviewTaskWhereInput = {};
    if (query.status) where.status = query.status;
    if (query.patientId) {
      where.OR = [{ patientId: query.patientId }, { candidatePatientId: query.patientId }];
    }

    const [total, items] = await this.prisma.withContext(
      { isAdmin: true, identityCorrection: true },
      (tx) =>
        Promise.all([
          tx.identityReviewTask.count({ where }),
          tx.identityReviewTask.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            skip,
            take: limit,
            select: REVIEW_TASK_SELECT,
          }),
        ]),
    );

    return {
      items,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findReviewTaskById(id: string) {
    return this.prisma.withContext({ isAdmin: true, identityCorrection: true }, (tx) =>
      tx.identityReviewTask.findUnique({
        where: { id },
        select: REVIEW_TASK_SELECT,
      }),
    );
  }

  /**
   * Check whether an open task already exists for this pair (bidirectional).
   */
  async findOpenTaskForPair(patientId: string, candidatePatientId: string) {
    return this.prisma.identityReviewTask.findFirst({
      where: {
        status: IdentityReviewStatus.open,
        OR: [
          { patientId, candidatePatientId },
          { patientId: candidatePatientId, candidatePatientId: patientId },
        ],
      },
    });
  }

  /**
   * Check whether an existing reviewed task (confirmed_same, confirmed_different) exists.
   */
  async findPreviousReviewForPair(patientId: string, candidatePatientId: string) {
    return this.prisma.identityReviewTask.findFirst({
      where: {
        OR: [
          { patientId, candidatePatientId },
          { patientId: candidatePatientId, candidatePatientId: patientId },
        ],
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createReviewTask(
    data: Prisma.IdentityReviewTaskUncheckedCreateInput,
    tx?: Prisma.TransactionClient,
  ): Promise<IdentityReviewTask> {
    const client = tx ?? this.prisma;
    return client.identityReviewTask.create({ data });
  }

  async updateReviewTask(
    id: string,
    data: Prisma.IdentityReviewTaskUncheckedUpdateInput,
    tx?: Prisma.TransactionClient,
  ): Promise<IdentityReviewTask> {
    const client = tx ?? this.prisma;
    return client.identityReviewTask.update({ where: { id }, data });
  }

  /**
   * Atomically transition a review task only if it is currently in expectedStatus.
   * Prevents race conditions during concurrent resolutions.
   */
  async resolveReviewTaskAtomic(
    id: string,
    expectedStatus: IdentityReviewStatus,
    updateData: {
      status: IdentityReviewStatus;
      resolvedByUserId: string;
      resolvedAt: Date;
    },
    tx?: Prisma.TransactionClient,
  ): Promise<IdentityReviewTask | null> {
    const run = async (client: Prisma.TransactionClient) => {
      const result = await client.identityReviewTask.updateMany({
        where: { id, status: expectedStatus },
        data: updateData,
      });
      if (result.count === 0) {
        return null;
      }
      return client.identityReviewTask.findUnique({
        where: { id },
        select: REVIEW_TASK_SELECT,
      }) as any;
    };

    if (tx) {
      return run(tx);
    }
    return this.prisma.withContext({ isAdmin: true, identityCorrection: true }, run);
  }

  /**
   * Automatically dismisses open review tasks involving a patient who has been merged.
   */
  async dismissStaleTasksForPatient(
    deprecatedPatientId: string,
    mergedIntoPatientId: string,
    tx: Prisma.TransactionClient,
  ): Promise<number> {
    const result = await tx.identityReviewTask.updateMany({
      where: {
        status: IdentityReviewStatus.open,
        OR: [{ patientId: deprecatedPatientId }, { candidatePatientId: deprecatedPatientId }],
      },
      data: {
        status: IdentityReviewStatus.dismissed,
        resolvedAt: new Date(),
        matchReason: `Automatically dismissed: patient ${deprecatedPatientId} was merged into ${mergedIntoPatientId}`,
      },
    });
    return result.count;
  }

  // -------------------------------------------------------------------------
  // Patient Merge History (append-only)
  // -------------------------------------------------------------------------

  async findMergeHistoryByPatient(patientId: string, page = 1, limit = 20) {
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(100, Math.max(1, limit));
    const skip = (safePage - 1) * safeLimit;

    const where: Prisma.PatientMergeHistoryWhereInput = {
      OR: [{ patientId }, { otherPatientId: patientId }],
    };

    const [total, items] = await this.prisma.withContext(
      { isAdmin: true, identityCorrection: true },
      (tx) =>
        Promise.all([
          tx.patientMergeHistory.count({ where }),
          tx.patientMergeHistory.findMany({
            where,
            orderBy: { doneAt: 'desc' },
            skip,
            take: safeLimit,
            select: MERGE_HISTORY_SELECT,
          }),
        ]),
    );

    return {
      items,
      meta: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: Math.ceil(total / safeLimit),
      },
    };
  }

  async findMergeHistoryById(id: string) {
    return this.prisma.withContext({ isAdmin: true, identityCorrection: true }, (tx) =>
      tx.patientMergeHistory.findUnique({
        where: { id },
        select: MERGE_HISTORY_SELECT,
      }),
    );
  }

  /**
   * Check whether an undo record already exists for a given merge history ID.
   */
  async findUndoForMerge(historyId: string) {
    return this.prisma.patientMergeHistory.findFirst({
      where: {
        action: 'undo',
        recordRef: historyId,
      },
    });
  }

  async createMergeHistoryRecord(
    data: Prisma.PatientMergeHistoryUncheckedCreateInput,
    tx: Prisma.TransactionClient,
  ): Promise<PatientMergeHistory> {
    return tx.patientMergeHistory.create({ data });
  }

  // -------------------------------------------------------------------------
  // Patient Update
  // -------------------------------------------------------------------------

  async updatePatient(
    id: string,
    data: Prisma.PatientUncheckedUpdateInput,
    tx: Prisma.TransactionClient,
  ) {
    return tx.patient.update({ where: { id }, data });
  }

  // -------------------------------------------------------------------------
  // Transaction-Safe Identifier Reassignment (Zero P2002 Aborts)
  // -------------------------------------------------------------------------

  /**
   * Safely reassigns identifiers from source to target.
   * Pre-checks target identifiers to avoid triggering PostgreSQL P2002 constraint aborts.
   * Deletes redundant duplicates from source while preserving their snapshot for undo.
   */
  async reassignIdentifiersSafely(
    sourcePatientId: string,
    targetPatientId: string,
    tx: Prisma.TransactionClient,
  ): Promise<{
    movedCount: number;
    movedIds: string[];
    deletedDuplicates: Record<string, unknown>[];
  }> {
    const [sourceIdentifiers, targetIdentifiers] = await Promise.all([
      tx.patientIdentifier.findMany({ where: { patientId: sourcePatientId } }),
      tx.patientIdentifier.findMany({ where: { patientId: targetPatientId } }),
    ]);

    const targetKeySet = new Set(
      targetIdentifiers.map((ti) => `${ti.idType}|${ti.system}|${ti.value}`),
    );

    const movedIds: string[] = [];
    const deletedDuplicates: Record<string, unknown>[] = [];

    for (const sIdent of sourceIdentifiers) {
      const key = `${sIdent.idType}|${sIdent.system}|${sIdent.value}`;
      if (targetKeySet.has(key)) {
        // Redundant duplicate: already exists on target.
        // Delete from source without constraint violation and preserve in snapshot.
        await tx.patientIdentifier.delete({ where: { id: sIdent.id } });
        deletedDuplicates.push(sIdent as unknown as Record<string, unknown>);
      } else {
        // Unique identifier: reassign ownership to target.
        await tx.patientIdentifier.update({
          where: { id: sIdent.id },
          data: { patientId: targetPatientId },
        });
        movedIds.push(sIdent.id);
        targetKeySet.add(key);
      }
    }

    return {
      movedCount: movedIds.length,
      movedIds,
      deletedDuplicates,
    };
  }

  // -------------------------------------------------------------------------
  // Multi-Table Clinical Records Reassignment (Optimized & ID-Tracked)
  // -------------------------------------------------------------------------

  /**
   * Reassigns clinical records from source to target across all 18 clinical models.
   * Tracks exact moved IDs for complete reversibility during undo.
   */
  async reassignClinicalRecords(
    sourcePatientId: string,
    targetPatientId: string,
    tx: Prisma.TransactionClient,
  ): Promise<ReassignClinicalRecordsResult> {
    const counts: Record<string, number> = {};
    const movedIds: Record<string, string[]> = {};

    const moveModel = async (model: keyof Prisma.TransactionClient, label: string) => {
      try {
        const repo = (tx as any)[model];
        if (!repo || typeof repo.findMany !== 'function' || typeof repo.updateMany !== 'function') {
          counts[label] = 0;
          movedIds[label] = [];
          return;
        }

        const existing = await repo.findMany({
          where: { patientId: sourcePatientId },
          select: { id: true },
        });

        if (existing.length === 0) {
          counts[label] = 0;
          movedIds[label] = [];
          return;
        }

        const ids = existing.map((r: any) => r.id);
        const updateResult = await repo.updateMany({
          where: { id: { in: ids } },
          data: { patientId: targetPatientId },
        });

        counts[label] = updateResult.count;
        movedIds[label] = ids;
      } catch {
        counts[label] = 0;
        movedIds[label] = [];
      }
    };

    // Reassign core clinical entities
    await moveModel('patientContact', 'patientContacts');
    await moveModel('medicationDoseLog', 'medicationDoseLogs');
    await moveModel('encounter', 'encounters');
    await moveModel('observation', 'observations');
    await moveModel('condition', 'conditions');
    await moveModel('medicationRequest', 'medicationRequests');
    await moveModel('medicationStatement', 'medicationStatements');
    await moveModel('allergyIntolerance', 'allergyIntolerances');
    await moveModel('documentReference', 'documentReferences');
    await moveModel('appointment', 'appointments');
    await moveModel('moodEntry', 'moodEntries');
    await moveModel('assessment', 'assessments');
    await moveModel('aiConversation', 'aiConversations');
    await moveModel('carePlan', 'carePlans');
    await moveModel('recommendation', 'recommendations');
    await moveModel('immunization', 'immunizations');
    await moveModel('procedure', 'procedures');
    await moveModel('reminder', 'reminders');
    await moveModel('lifestyleLog', 'lifestyleLogs');

    // Consents: Handle partial unique constraint (consents_active_unique_idx)
    try {
      const sourceConsents = await tx.consent.findMany({ where: { patientId: sourcePatientId } });
      const targetConsents = await tx.consent.findMany({
        where: { patientId: targetPatientId, status: 'active' },
      });

      const activeTargetConsentKeys = new Set(
        targetConsents.map(
          (c) => `${c.granteeType}|${c.granteeId}|${c.dataType}|${c.purpose}|${c.accessType}`,
        ),
      );

      const movedConsentIds: string[] = [];
      const supersededConsents: Record<string, unknown>[] = [];
      for (const sc of sourceConsents) {
        const key = `${sc.granteeType}|${sc.granteeId}|${sc.dataType}|${sc.purpose}|${sc.accessType}`;
        if (sc.status === 'active' && activeTargetConsentKeys.has(key)) {
          // Supersede duplicate active grant to avoid constraint violation
          await tx.consent.update({
            where: { id: sc.id },
            data: {
              status: 'withdrawn',
              withdrawnAt: new Date(),
              withdrawnReason: 'Superseded by existing active consent on merged target patient',
            },
          });
          supersededConsents.push({
            id: sc.id,
            previousStatus: sc.status,
            previousWithdrawnAt: sc.withdrawnAt,
            previousWithdrawnReason: sc.withdrawnReason,
          });
        } else {
          await tx.consent.update({
            where: { id: sc.id },
            data: { patientId: targetPatientId },
          });
          movedConsentIds.push(sc.id);
        }
      }
      counts['consents'] = movedConsentIds.length;
      movedIds['consents'] = movedConsentIds;
      return { counts, movedIds, supersededConsents };
    } catch {
      counts['consents'] = 0;
      movedIds['consents'] = [];
      return { counts, movedIds, supersededConsents: [] };
    }
  }

  /**
   * Reverses clinical records ownership using the exact moved IDs captured during merge.
   * Also restores superseded consents if recorded in snapshot.
   */
  async reverseClinicalRecords(
    targetPatientId: string,
    sourcePatientId: string,
    movedIds: Record<string, string[]>,
    tx: Prisma.TransactionClient,
    supersededConsents?: Record<string, unknown>[],
  ): Promise<Record<string, number>> {
    const reversedCounts: Record<string, number> = {};

    const labelToModel: Record<string, keyof Prisma.TransactionClient> = {
      patientContacts: 'patientContact',
      medicationDoseLogs: 'medicationDoseLog',
      encounters: 'encounter',
      observations: 'observation',
      conditions: 'condition',
      medicationRequests: 'medicationRequest',
      medicationStatements: 'medicationStatement',
      allergyIntolerances: 'allergyIntolerance',
      documentReferences: 'documentReference',
      consents: 'consent',
      appointments: 'appointment',
      moodEntries: 'moodEntry',
      assessments: 'assessment',
      aiConversations: 'aiConversation',
      carePlans: 'carePlan',
      recommendations: 'recommendation',
      immunizations: 'immunization',
      procedures: 'procedure',
      reminders: 'reminder',
      lifestyleLogs: 'lifestyleLog',
    };

    for (const [label, ids] of Object.entries(movedIds)) {
      if (!Array.isArray(ids) || ids.length === 0) {
        reversedCounts[label] = 0;
        continue;
      }
      const model = labelToModel[label];
      const repo = (tx as any)[model];
      if (repo && typeof repo.updateMany === 'function') {
        const res = await repo.updateMany({
          where: {
            id: { in: ids },
            patientId: targetPatientId,
          },
          data: { patientId: sourcePatientId },
        });
        reversedCounts[label] = res.count;
      }
    }

    // Restore superseded consents back to their original status
    if (supersededConsents && supersededConsents.length > 0) {
      for (const sc of supersededConsents as any[]) {
        try {
          await tx.consent.update({
            where: { id: sc.id },
            data: {
              status: sc.previousStatus,
              withdrawnAt: sc.previousWithdrawnAt ? new Date(sc.previousWithdrawnAt) : null,
              withdrawnReason: sc.previousWithdrawnReason ?? null,
              patientId: sourcePatientId,
            },
          });
        } catch {
          // Ignore if consent record was removed
        }
      }
    }

    return reversedCounts;
  }

  // -------------------------------------------------------------------------
  // Move Individual Mislinked Clinical Record (M3-AUD-004)
  // -------------------------------------------------------------------------

  /**
   * Moves a single mislinked clinical record from source to target patient.
   * If an encounter is moved, its attached observations, conditions, and medication requests are also moved.
   */
  async moveClinicalRecord(
    sourcePatientId: string,
    targetPatientId: string,
    resourceType: MovableClinicalResourceType,
    recordId: string,
    tx: Prisma.TransactionClient,
  ): Promise<{
    primaryRecordMoved: boolean;
    childRecordIdsMoved: Record<string, string[]>;
  }> {
    const modelMap: Record<MovableClinicalResourceType, keyof Prisma.TransactionClient> = {
      [MovableClinicalResourceType.encounter]: 'encounter',
      [MovableClinicalResourceType.observation]: 'observation',
      [MovableClinicalResourceType.condition]: 'condition',
      [MovableClinicalResourceType.medication_request]: 'medicationRequest',
      [MovableClinicalResourceType.medication_statement]: 'medicationStatement',
      [MovableClinicalResourceType.allergy_intolerance]: 'allergyIntolerance',
      [MovableClinicalResourceType.document_reference]: 'documentReference',
      [MovableClinicalResourceType.appointment]: 'appointment',
      [MovableClinicalResourceType.care_plan]: 'carePlan',
      [MovableClinicalResourceType.immunization]: 'immunization',
      [MovableClinicalResourceType.procedure]: 'procedure',
    };

    const modelName = modelMap[resourceType];
    const repo = (tx as any)[modelName];

    // Verify record exists and belongs to source patient
    const record = await repo.findUnique({ where: { id: recordId } });
    if (!record || record.patientId !== sourcePatientId) {
      return { primaryRecordMoved: false, childRecordIdsMoved: {} };
    }

    // Move primary record
    await repo.update({
      where: { id: recordId },
      data: { patientId: targetPatientId },
    });

    const childRecordIdsMoved: Record<string, string[]> = {};

    // If moving an encounter, cascade reassignment to child records
    if (resourceType === MovableClinicalResourceType.encounter) {
      const cascadeModels: Array<[keyof Prisma.TransactionClient, string]> = [
        ['observation', 'observations'],
        ['condition', 'conditions'],
        ['medicationRequest', 'medicationRequests'],
        ['documentReference', 'documentReferences'],
      ];

      for (const [childModel, childLabel] of cascadeModels) {
        const childRepo = (tx as any)[childModel];
        if (childRepo && typeof childRepo.findMany === 'function') {
          const children = await childRepo.findMany({
            where: { encounterId: recordId, patientId: sourcePatientId },
            select: { id: true },
          });
          if (children.length > 0) {
            const cIds = children.map((c: any) => c.id);
            await childRepo.updateMany({
              where: { id: { in: cIds } },
              data: { patientId: targetPatientId },
            });
            childRecordIdsMoved[childLabel] = cIds;
          }
        }
      }
    }

    return {
      primaryRecordMoved: true,
      childRecordIdsMoved,
    };
  }

  /**
   * Fetch movable clinical records for a patient with minimal non-sensitive summary projections.
   */
  async getMovableRecordsByPatientId(
    patientId: string,
    resourceType?: MovableClinicalResourceType,
  ): Promise<
    Array<{
      id: string;
      resourceType: MovableClinicalResourceType;
      display: string;
      date: string | null;
      status: string | null;
    }>
  > {
    const results: Array<{
      id: string;
      resourceType: MovableClinicalResourceType;
      display: string;
      date: string | null;
      status: string | null;
    }> = [];

    const typesToFetch = resourceType ? [resourceType] : Object.values(MovableClinicalResourceType);

    for (const type of typesToFetch) {
      switch (type) {
        case MovableClinicalResourceType.encounter: {
          const items = await this.prisma.encounter.findMany({
            where: { patientId },
            select: {
              id: true,
              encounterClass: true,
              reason: true,
              periodStart: true,
              status: true,
            },
            orderBy: { periodStart: 'desc' },
            take: 50,
          });
          for (const item of items) {
            results.push({
              id: item.id,
              resourceType: type,
              display: `Encounter: ${item.reason || item.encounterClass || 'Clinical Visit'}`,
              date: item.periodStart?.toISOString() ?? null,
              status: item.status,
            });
          }
          break;
        }
        case MovableClinicalResourceType.observation: {
          const items = await this.prisma.observation.findMany({
            where: { patientId },
            select: {
              id: true,
              code: true,
              codeDisplay: true,
              category: true,
              status: true,
              createdAt: true,
            },
            orderBy: { createdAt: 'desc' },
            take: 50,
          });
          for (const item of items) {
            results.push({
              id: item.id,
              resourceType: type,
              display: `Observation: ${item.codeDisplay || item.code || item.category}`,
              date: item.createdAt?.toISOString() ?? null,
              status: item.status,
            });
          }
          break;
        }
        case MovableClinicalResourceType.condition: {
          const items = await this.prisma.condition.findMany({
            where: { patientId },
            select: {
              id: true,
              code: true,
              codeDisplay: true,
              clinicalStatus: true,
              createdAt: true,
            },
            orderBy: { createdAt: 'desc' },
            take: 50,
          });
          for (const item of items) {
            results.push({
              id: item.id,
              resourceType: type,
              display: `Condition: ${item.codeDisplay || item.code}`,
              date: item.createdAt?.toISOString() ?? null,
              status: item.clinicalStatus,
            });
          }
          break;
        }
        case MovableClinicalResourceType.medication_request: {
          const items = await this.prisma.medicationRequest.findMany({
            where: { patientId },
            select: { id: true, code: true, codeDisplay: true, status: true, authoredOn: true },
            orderBy: { authoredOn: 'desc' },
            take: 50,
          });
          for (const item of items) {
            results.push({
              id: item.id,
              resourceType: type,
              display: `Prescription: ${item.codeDisplay || item.code}`,
              date: item.authoredOn?.toISOString() ?? null,
              status: item.status,
            });
          }
          break;
        }
        case MovableClinicalResourceType.medication_statement: {
          const items = await this.prisma.medicationStatement.findMany({
            where: { patientId },
            select: { id: true, code: true, codeDisplay: true, status: true, createdAt: true },
            orderBy: { createdAt: 'desc' },
            take: 50,
          });
          for (const item of items) {
            results.push({
              id: item.id,
              resourceType: type,
              display: `Medication Statement: ${item.codeDisplay || item.code}`,
              date: item.createdAt?.toISOString() ?? null,
              status: item.status,
            });
          }
          break;
        }
        case MovableClinicalResourceType.allergy_intolerance: {
          const items = await this.prisma.allergyIntolerance.findMany({
            where: { patientId },
            select: {
              id: true,
              substanceCode: true,
              substanceDisplay: true,
              clinicalStatus: true,
              recordedDate: true,
            },
            orderBy: { recordedDate: 'desc' },
            take: 50,
          });
          for (const item of items) {
            results.push({
              id: item.id,
              resourceType: type,
              display: `Allergy: ${item.substanceDisplay || item.substanceCode}`,
              date: item.recordedDate?.toISOString() ?? null,
              status: item.clinicalStatus,
            });
          }
          break;
        }
        case MovableClinicalResourceType.document_reference: {
          const items = await this.prisma.documentReference.findMany({
            where: { patientId },
            select: { id: true, docType: true, fileName: true, status: true, createdAt: true },
            orderBy: { createdAt: 'desc' },
            take: 50,
          });
          for (const item of items) {
            results.push({
              id: item.id,
              resourceType: type,
              display: `Document: ${item.fileName || item.docType}`,
              date: item.createdAt?.toISOString() ?? null,
              status: item.status,
            });
          }
          break;
        }
        case MovableClinicalResourceType.appointment: {
          const items = await this.prisma.appointment.findMany({
            where: { patientId },
            select: {
              id: true,
              appointmentType: true,
              reason: true,
              status: true,
              startTime: true,
            },
            orderBy: { startTime: 'desc' },
            take: 50,
          });
          for (const item of items) {
            results.push({
              id: item.id,
              resourceType: type,
              display: `Appointment: ${item.reason || item.appointmentType}`,
              date: item.startTime?.toISOString() ?? null,
              status: item.status,
            });
          }
          break;
        }
        case MovableClinicalResourceType.care_plan: {
          const items = await this.prisma.carePlan.findMany({
            where: { patientId },
            select: { id: true, title: true, status: true, createdAt: true },
            orderBy: { createdAt: 'desc' },
            take: 50,
          });
          for (const item of items) {
            results.push({
              id: item.id,
              resourceType: type,
              display: `Care Plan: ${item.title}`,
              date: item.createdAt?.toISOString() ?? null,
              status: item.status,
            });
          }
          break;
        }
        case MovableClinicalResourceType.immunization: {
          const items = await this.prisma.immunization.findMany({
            where: { patientId },
            select: {
              id: true,
              vaccineCode: true,
              vaccineDisplay: true,
              status: true,
              occurrenceDate: true,
            },
            orderBy: { occurrenceDate: 'desc' },
            take: 50,
          });
          for (const item of items) {
            results.push({
              id: item.id,
              resourceType: type,
              display: `Immunization: ${item.vaccineDisplay || item.vaccineCode}`,
              date: item.occurrenceDate?.toISOString() ?? null,
              status: item.status,
            });
          }
          break;
        }
        case MovableClinicalResourceType.procedure: {
          const items = await this.prisma.procedure.findMany({
            where: { patientId },
            select: { id: true, code: true, codeDisplay: true, status: true, performedStart: true },
            orderBy: { performedStart: 'desc' },
            take: 50,
          });
          for (const item of items) {
            results.push({
              id: item.id,
              resourceType: type,
              display: `Procedure: ${item.codeDisplay || item.code}`,
              date: item.performedStart?.toISOString() ?? null,
              status: item.status,
            });
          }
          break;
        }
      }
    }

    return results;
  }
}
