import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { IdentityReviewStatus, MergeAction, Prisma } from '@prisma/client';
import { PrismaService } from 'src/database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { IdentityRepository } from './identity.repository';
import {
  QueryReviewTasksDto,
  ResolveReviewTaskDto,
  MergePatientsDto,
  DetectDuplicatesDto,
  MoveRecordDto,
  MovableClinicalResourceType,
} from './dto';
import {
  DuplicatePairResult,
  MatchSignal,
  MergeSnapshotData,
  MoveRecordSnapshotData,
} from './interfaces';

// ---------------------------------------------------------------------------
// Match Score Weights & Constants
// ---------------------------------------------------------------------------
const WEIGHT_CNIC_HASH = 50;
const WEIGHT_PHONE = 25;
const WEIGHT_PASSPORT = 30;
const WEIGHT_NAME_DOB_GENDER = 25; // applied when name + DOB + gender all match
const PENALTY_CNIC_CONFLICT = 50; // penalty when both have different CNICs

@Injectable()
export class IdentityService {
  private readonly logger = new Logger(IdentityService.name);

  constructor(
    private readonly identityRepository: IdentityRepository,
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  // ===========================================================================
  // 1. Duplicate Detection Engine
  // ===========================================================================

  /**
   * Runs a deterministic duplicate-detection pass across all active patients (or a
   * single patient when patientId is supplied). For each candidate pair that
   * scores >= 50, a review task is created unless one already exists or has been resolved.
   */
  async detectDuplicates(dto: DetectDuplicatesDto, triggeredByUserId: string) {
    const targetPatients = await this.identityRepository.findPatientsForDetection(dto.patientId);
    const allPatients = dto.patientId
      ? await this.identityRepository.findPatientsForDetection()
      : targetPatients;

    const tasksCreated: string[] = [];
    const tasksSkipped: string[] = [];
    const seen = new Set<string>();

    for (const patient of targetPatients) {
      for (const candidate of allPatients) {
        if (patient.id === candidate.id) continue;

        const pairKey = [patient.id, candidate.id].sort().join('|');
        if (seen.has(pairKey)) continue;
        seen.add(pairKey);

        const result = this.scorePatientPair(patient, candidate);
        if (result.matchScore < 50) continue;

        // Skip if an open task already exists for this pair
        const openTask = await this.identityRepository.findOpenTaskForPair(
          patient.id,
          candidate.id,
        );
        if (openTask) {
          tasksSkipped.push(pairKey);
          continue;
        }

        // Skip if pair was previously reviewed (confirmed_different or confirmed_same)
        const previousReview = await this.identityRepository.findPreviousReviewForPair(
          patient.id,
          candidate.id,
        );
        if (previousReview) {
          // Re-evaluate if either patient has new evidence updated after previous review resolution
          const pUpdated = (patient as any).updatedAt ? new Date((patient as any).updatedAt) : null;
          const cUpdated = (candidate as any).updatedAt
            ? new Date((candidate as any).updatedAt)
            : null;
          const resolvedAt = previousReview.resolvedAt ? new Date(previousReview.resolvedAt) : null;

          const hasNewEvidence =
            resolvedAt != null &&
            ((pUpdated != null && pUpdated.getTime() > resolvedAt.getTime()) ||
              (cUpdated != null && cUpdated.getTime() > resolvedAt.getTime()));

          if (!hasNewEvidence) {
            tasksSkipped.push(pairKey);
            continue;
          }
        }

        await this.identityRepository.createReviewTask({
          patientId: patient.id,
          candidatePatientId: candidate.id,
          matchScore: result.matchScore,
          matchReason: result.matchReason,
          status: IdentityReviewStatus.open,
        });

        tasksCreated.push(pairKey);
        this.logger.log(
          `[Identity] Review task created for pair ${patient.id} ↔ ${candidate.id} (score: ${result.matchScore})`,
        );
      }
    }

    await this.auditService.log({
      actorUserId: triggeredByUserId,
      actionCode: 'IDENTITY_DETECT_DUPLICATES',
      resourceType: 'identity_review_tasks',
      metadata: {
        scopedToPatientId: dto.patientId ?? null,
        patientsScanned: targetPatients.length,
        tasksCreated: tasksCreated.length,
        tasksSkipped: tasksSkipped.length,
      },
    });

    return {
      message: `Duplicate detection complete. ${tasksCreated.length} new review task(s) created, ${tasksSkipped.length} existing task(s) skipped.`,
      tasksCreated: tasksCreated.length,
      tasksSkipped: tasksSkipped.length,
    };
  }

  // ---------------------------------------------------------------------------
  // Scoring Engine — deterministic, explainable, no fuzzy matching
  // ---------------------------------------------------------------------------

  /**
   * Scores a patient pair on exact identifier matches and strong demographic match.
   * Returns a 0–100 score and a human-readable matchReason string.
   *
   * Rules:
   *  +50  shared cnic_hash value
   *  +30  shared passport value
   *  +25  shared phone value (normalized to Pakistani E.164)
   *  +25  normalized name match AND same DOB AND same gender
   *  -50  conflicting CNIC hashes (both possess CNICs but zero match)
   */
  scorePatientPair(
    a: {
      id: string;
      givenName: string;
      familyName: string;
      dob: Date | null;
      gender: string;
      identifiers: { idType: string; value: string; lookupHash?: string | null }[];
    },
    b: {
      id: string;
      givenName: string;
      familyName: string;
      dob: Date | null;
      gender: string;
      identifiers: { idType: string; value: string; lookupHash?: string | null }[];
    },
  ): DuplicatePairResult {
    const signals: MatchSignal[] = [];
    let rawScore = 0;

    const aIdentifiers = this.buildIdentifierMap(a.identifiers);
    const bIdentifiers = this.buildIdentifierMap(b.identifiers);

    // --- Signal: CNIC hash match ---
    const aCnics = aIdentifiers.get('cnic_hash') ?? new Set();
    const bCnics = bIdentifiers.get('cnic_hash') ?? new Set();
    const cnicMatch = this.setsIntersect(aCnics, bCnics);

    signals.push({
      signal: 'cnic_hash_match',
      weight: WEIGHT_CNIC_HASH,
      matched: cnicMatch,
      detail: cnicMatch ? 'CNIC hash values are identical' : undefined,
    });
    if (cnicMatch) rawScore += WEIGHT_CNIC_HASH;

    // --- Signal: Passport match ---
    const passportMatch = this.setsIntersect(
      aIdentifiers.get('passport') ?? new Set(),
      bIdentifiers.get('passport') ?? new Set(),
    );
    signals.push({
      signal: 'passport_match',
      weight: WEIGHT_PASSPORT,
      matched: passportMatch,
      detail: passportMatch ? 'Passport values are identical' : undefined,
    });
    if (passportMatch) rawScore += WEIGHT_PASSPORT;

    // --- Signal: Phone match (normalized) ---
    const phoneMatch = this.setsIntersect(
      aIdentifiers.get('phone') ?? new Set(),
      bIdentifiers.get('phone') ?? new Set(),
    );
    signals.push({
      signal: 'phone_match',
      weight: WEIGHT_PHONE,
      matched: phoneMatch,
      detail: phoneMatch ? 'Phone number values are identical' : undefined,
    });
    if (phoneMatch) rawScore += WEIGHT_PHONE;

    // --- Signal: Strong demographic match (name + DOB + gender) ---
    const nameMatch = this.normalizedNamesMatch(
      a.givenName,
      a.familyName,
      b.givenName,
      b.familyName,
    );
    const dobMatch = a.dob != null && b.dob != null && this.dobsMatch(a.dob, b.dob);
    const genderMatch = a.gender === b.gender && a.gender !== 'unknown';
    const demographicMatch = nameMatch && dobMatch && genderMatch;

    signals.push({
      signal: 'demographic_name_dob_gender',
      weight: WEIGHT_NAME_DOB_GENDER,
      matched: demographicMatch,
      detail: demographicMatch
        ? `Name, DOB, and gender match`
        : `name=${nameMatch}, dob=${dobMatch}, gender=${genderMatch}`,
    });
    if (demographicMatch) rawScore += WEIGHT_NAME_DOB_GENDER;

    // --- Penalty: Conflicting CNIC hashes ---
    // If both records have registered CNICs and they do NOT match, they are distinct individuals.
    const hasConflictingCnic = aCnics.size > 0 && bCnics.size > 0 && !cnicMatch;
    if (hasConflictingCnic) {
      signals.push({
        signal: 'cnic_conflict',
        weight: -PENALTY_CNIC_CONFLICT,
        matched: true,
        detail: 'Both patients possess registered CNIC hashes that do not match',
      });
      rawScore = Math.max(0, rawScore - PENALTY_CNIC_CONFLICT);
    }

    const matchScore = Math.min(100, Math.max(0, rawScore));
    const matchedSignals = signals.filter((s) => s.matched).map((s) => s.signal);
    const matchReason =
      matchedSignals.length > 0
        ? `Matched on: ${matchedSignals.join(', ')} (score: ${matchScore})`
        : `No strong match signals (score: ${matchScore})`;

    return {
      patientId: a.id,
      candidatePatientId: b.id,
      matchScore,
      matchReason,
      signals,
    };
  }

  // ===========================================================================
  // 2. Identity Review Tasks
  // ===========================================================================

  async listReviewTasks(query: QueryReviewTasksDto) {
    return this.identityRepository.findReviewTasks(query);
  }

  async getReviewTaskById(id: string) {
    const task = await this.identityRepository.findReviewTaskById(id);
    if (!task) {
      throw new NotFoundException(`Identity review task with ID '${id}' not found`);
    }
    return task;
  }

  /**
   * Resolve a review task atomically.
   * - confirmed_same   → triggers patient merge
   * - confirmed_different | dismissed → marks resolved without merge
   */
  async resolveReviewTask(
    id: string,
    dto: ResolveReviewTaskDto,
    resolvedByUserId: string,
    ipAddress?: string,
  ) {
    const task = await this.identityRepository.findReviewTaskById(id);
    if (!task) {
      throw new NotFoundException(`Identity review task with ID '${id}' not found`);
    }

    if (task.status !== IdentityReviewStatus.open) {
      throw new BadRequestException(
        `Review task '${id}' is already resolved (status: ${task.status}). Cannot re-resolve.`,
      );
    }

    let updatedTask: any;
    if (dto.resolution === 'confirmed_same') {
      // Trigger merge: patient (primary/target) ← candidatePatient (source)
      // The task is atomically verified & transitioned to confirmed_same within the merge transaction
      await this.mergePatientsInternal(
        {
          targetPatientId: task.patientId,
          sourcePatientId: task.candidatePatientId,
          reason: dto.reason ?? `Resolved via identity review task ${id}`,
          reviewTaskId: id,
        },
        resolvedByUserId,
        ipAddress,
      );
      updatedTask = await this.identityRepository.findReviewTaskById(id);
    } else {
      // Atomic update to avoid race conditions on non-merge resolutions
      updatedTask = await this.identityRepository.resolveReviewTaskAtomic(
        id,
        IdentityReviewStatus.open,
        {
          status: dto.resolution as IdentityReviewStatus,
          resolvedByUserId,
          resolvedAt: new Date(),
        },
      );

      if (!updatedTask) {
        throw new ConflictException(`Review task '${id}' was modified by a concurrent request.`);
      }
    }

    await this.auditService.log({
      actorUserId: resolvedByUserId,
      actionCode: 'IDENTITY_REVIEW_TASK_RESOLVED',
      resourceType: 'identity_review_tasks',
      resourceId: id,
      ipAddress,
      metadata: {
        resolution: dto.resolution,
        reason: dto.reason ?? null,
        patientId: task.patientId,
        candidatePatientId: task.candidatePatientId,
        matchScore: task.matchScore,
      },
    });

    this.logger.log(
      `[Identity] Review task ${id} resolved as '${dto.resolution}' by user ${resolvedByUserId}`,
    );

    return {
      message: `Review task resolved as '${dto.resolution}'`,
      task: updatedTask,
    };
  }

  // ===========================================================================
  // 3. Patient Merge
  // ===========================================================================

  /**
   * Public API entry-point for manual merges.
   * Validates inputs, active merge states, dual user accounts, and delegates to mergePatientsInternal.
   */
  async mergePatients(dto: MergePatientsDto, doneByUserId: string, ipAddress?: string) {
    if (dto.targetPatientId === dto.sourcePatientId) {
      throw new BadRequestException('Cannot merge a patient into themselves');
    }

    const [target, source] = await Promise.all([
      this.identityRepository.findPatientById(dto.targetPatientId),
      this.identityRepository.findPatientById(dto.sourcePatientId),
    ]);

    if (!target) {
      throw new NotFoundException(`Target patient '${dto.targetPatientId}' not found`);
    }
    if (!source) {
      throw new NotFoundException(`Source patient '${dto.sourcePatientId}' not found`);
    }

    // Check if either patient is already merged
    const [targetMerged, sourceMerged] = await Promise.all([
      this.identityRepository.isPatientMerged(dto.targetPatientId),
      this.identityRepository.isPatientMerged(dto.sourcePatientId),
    ]);

    if (targetMerged.isMerged) {
      throw new BadRequestException(
        `Cannot merge into target patient '${dto.targetPatientId}': record is already merged into patient '${targetMerged.mergedIntoPatientId}'`,
      );
    }
    if (sourceMerged.isMerged) {
      throw new BadRequestException(
        `Cannot merge source patient '${dto.sourcePatientId}': record is already merged into patient '${sourceMerged.mergedIntoPatientId}'`,
      );
    }

    // Check dual active user accounts (M3-AUD-005)
    if (target.userId && source.userId && target.userId !== source.userId) {
      throw new ConflictException(
        'Cannot merge two patients who both have active user accounts. Resolve account ownership first.',
      );
    }

    return this.mergePatientsInternal(dto, doneByUserId, ipAddress);
  }

  /**
   * Core transactional merge logic.
   *
   * Merge contract (single transaction with identity_correction=true):
   * 1. Snapshot both patient records before changes
   * 2. Reassign identifiers: source → target (safely deduplicating without constraint aborts)
   * 3. Reassign all clinical records: source → target across all 18 clinical models
   * 4. Soft-deprecate the source patient and transfer user account if target has none
   * 5. Dismiss any open review tasks referencing the source patient
   * 6. Write append-only entry to patient_merge_history
   * 7. Log critical audit entry
   */
  private async mergePatientsInternal(
    dto: {
      targetPatientId: string;
      sourcePatientId: string;
      reason: string;
      reviewTaskId?: string;
    },
    doneByUserId: string,
    ipAddress?: string,
  ) {
    const [targetBefore, sourceBefore] = await Promise.all([
      this.identityRepository.findPatientById(dto.targetPatientId),
      this.identityRepository.findPatientById(dto.sourcePatientId),
    ]);

    if (!targetBefore)
      throw new NotFoundException(`Target patient '${dto.targetPatientId}' not found`);
    if (!sourceBefore)
      throw new NotFoundException(`Source patient '${dto.sourcePatientId}' not found`);

    // Verify mergeability
    const [targetMerged, sourceMerged] = await Promise.all([
      this.identityRepository.isPatientMerged(dto.targetPatientId),
      this.identityRepository.isPatientMerged(dto.sourcePatientId),
    ]);
    if (targetMerged.isMerged) {
      throw new BadRequestException(`Target patient '${dto.targetPatientId}' is already merged`);
    }
    if (sourceMerged.isMerged) {
      throw new BadRequestException(`Source patient '${dto.sourcePatientId}' is already merged`);
    }

    // Determine account transfer
    const accountTransferred = !targetBefore.userId && !!sourceBefore.userId;

    const mergeResult = await this.prisma.withContext(
      { userId: doneByUserId, isAdmin: true, identityCorrection: true },
      async (tx) => {
        // Step 0: Acquire deterministic row-level locks on both patients to prevent deadlocks and serialize concurrent merges
        const [firstLockId, secondLockId] = [dto.sourcePatientId, dto.targetPatientId].sort();
        await tx.$queryRaw`SELECT id FROM patients WHERE id = ${firstLockId}::uuid FOR UPDATE`;
        await tx.$queryRaw`SELECT id FROM patients WHERE id = ${secondLockId}::uuid FOR UPDATE`;

        // Concurrency check: verify neither patient was merged while waiting for the lock
        const isSourceMergedInTx = await tx.patientMergeHistory.findFirst({
          where: { otherPatientId: dto.sourcePatientId, action: 'merge' },
        });
        if (isSourceMergedInTx) {
          const undo = await tx.patientMergeHistory.findFirst({
            where: { action: 'undo', recordRef: isSourceMergedInTx.id },
          });
          if (!undo) {
            throw new ConflictException(
              `Source patient '${dto.sourcePatientId}' is already merged into patient '${isSourceMergedInTx.patientId}'`,
            );
          }
        }

        const isTargetMergedInTx = await tx.patientMergeHistory.findFirst({
          where: { otherPatientId: dto.targetPatientId, action: 'merge' },
        });
        if (isTargetMergedInTx) {
          const undo = await tx.patientMergeHistory.findFirst({
            where: { action: 'undo', recordRef: isTargetMergedInTx.id },
          });
          if (!undo) {
            throw new ConflictException(
              `Target patient '${dto.targetPatientId}' is already merged into patient '${isTargetMergedInTx.patientId}'`,
            );
          }
        }

        // If triggered via review task, atomically resolve it inside this transaction
        if (dto.reviewTaskId) {
          const taskResolved = await tx.identityReviewTask.updateMany({
            where: { id: dto.reviewTaskId, status: IdentityReviewStatus.open },
            data: {
              status: IdentityReviewStatus.confirmed_same,
              resolvedByUserId: doneByUserId,
              resolvedAt: new Date(),
            },
          });
          if (taskResolved.count === 0) {
            throw new ConflictException(
              `Review task '${dto.reviewTaskId}' was already resolved by another administrator.`,
            );
          }
        }

        // Step 1: Reassign identifiers safely (zero P2002 aborts)
        const identResult = await this.identityRepository.reassignIdentifiersSafely(
          dto.sourcePatientId,
          dto.targetPatientId,
          tx,
        );

        // Step 2: Reassign clinical records across all models
        const clinicalResult = await this.identityRepository.reassignClinicalRecords(
          dto.sourcePatientId,
          dto.targetPatientId,
          tx,
        );

        // Step 3: Soft-deprecate source patient (ADR-028: no hard deletion)
        await tx.patient.update({
          where: { id: dto.sourcePatientId },
          data: {
            givenName: `[MERGED_INTO_${dto.targetPatientId.slice(0, 8)}] ${sourceBefore.givenName}`,
            userId: null,
          },
        });

        // If target had no user account, transfer ownership from source
        if (accountTransferred) {
          await tx.patient.update({
            where: { id: dto.targetPatientId },
            data: { userId: sourceBefore.userId },
          });
        }

        // Step 4: Dismiss stale review tasks for the merged patient
        await this.identityRepository.dismissStaleTasksForPatient(
          dto.sourcePatientId,
          dto.targetPatientId,
          tx,
        );

        // Step 5: Full snapshot for complete undo capability
        const snapshot: MergeSnapshotData = {
          targetPatientSnapshot: targetBefore as unknown as Record<string, unknown>,
          sourcePatientSnapshot: sourceBefore as unknown as Record<string, unknown>,
          sourceIdentifiers: (sourceBefore.identifiers ?? []) as unknown as Record<
            string,
            unknown
          >[],
          movedIdentifierIds: identResult.movedIds,
          deletedDuplicateIdentifiers: identResult.deletedDuplicates,
          movedClinicalRecordIds: clinicalResult.movedIds,
          supersededConsents: clinicalResult.supersededConsents,
          supersededFhirPatientResourceIds: clinicalResult.supersededFhirPatientResourceIds,
          accountTransferred,
          mergedAt: new Date().toISOString(),
          mergedByUserId: doneByUserId,
          reviewTaskId: dto.reviewTaskId,
        };

        // Step 6: Write append-only merge history record
        const historyRecord = await tx.patientMergeHistory.create({
          data: {
            patientId: dto.targetPatientId,
            otherPatientId: dto.sourcePatientId,
            action: MergeAction.merge,
            recordRef: dto.reviewTaskId ?? null,
            doneByUserId,
            reason: dto.reason,
            snapshot: snapshot as unknown as Prisma.InputJsonValue,
          },
        });

        return {
          historyRecord,
          identifiersMoved: identResult.movedCount,
          clinicalMoves: clinicalResult.counts,
        };
      },
    );

    // Audit log (outside tx)
    await this.auditService.log({
      actorUserId: doneByUserId,
      actionCode: 'PATIENT_MERGE',
      resourceType: 'patients',
      resourceId: dto.targetPatientId,
      ipAddress,
      metadata: {
        targetPatientId: dto.targetPatientId,
        sourcePatientId: dto.sourcePatientId,
        reviewTaskId: dto.reviewTaskId ?? null,
        reason: dto.reason,
        identifiersMoved: mergeResult.identifiersMoved,
        clinicalRecordsMoved: mergeResult.clinicalMoves,
        mergeHistoryId: mergeResult.historyRecord.id,
      },
      critical: true,
    });

    this.logger.log(
      `[Identity] Merge complete: ${dto.sourcePatientId} → ${dto.targetPatientId} by user ${doneByUserId}. ` +
        `Identifiers: ${mergeResult.identifiersMoved}, HistoryID: ${mergeResult.historyRecord.id}`,
    );

    return {
      message: 'Patient merge completed successfully',
      mergeHistoryId: mergeResult.historyRecord.id,
      targetPatientId: dto.targetPatientId,
      sourcePatientId: dto.sourcePatientId,
      identifiersMoved: mergeResult.identifiersMoved,
      clinicalRecordsMoved: mergeResult.clinicalMoves,
    };
  }

  // ===========================================================================
  // 4. Merge History
  // ===========================================================================

  async getMergeHistory(patientId: string, page = 1, limit = 20) {
    const patient = await this.identityRepository.findPatientById(patientId);
    if (!patient) {
      throw new NotFoundException(`Patient with ID '${patientId}' not found`);
    }

    return this.identityRepository.findMergeHistoryByPatient(patientId, page, limit);
  }

  // ===========================================================================
  // 5. Complete Undo Merge (Reverses Identifiers, Clinical Records & State)
  // ===========================================================================

  /**
   * Reverses a previous patient merge using the exact snapshot data captured during merge:
   * 1. Reverses clinical records back to source patient using exact moved IDs
   * 2. Re-assigns moved identifiers back to source patient
   * 3. Re-creates deleted duplicate identifiers on source patient
   * 4. Restores original patient names and transfers user account back if applicable
   * 5. Appends an immutable 'undo' entry into patient_merge_history
   */
  async undoMerge(historyId: string, doneByUserId: string, ipAddress?: string) {
    const historyRecord = await this.identityRepository.findMergeHistoryById(historyId);
    if (!historyRecord) {
      throw new NotFoundException(`Merge history record '${historyId}' not found`);
    }

    if (historyRecord.action !== 'merge') {
      throw new BadRequestException(
        `Cannot undo a history record with action '${historyRecord.action}'. Only 'merge' actions can be undone.`,
      );
    }

    // Check if already undone
    const existingUndo = await this.identityRepository.findUndoForMerge(historyId);
    if (existingUndo) {
      throw new ConflictException(`Merge history record '${historyId}' has already been undone`);
    }

    // Check if target patient was subsequently merged
    const targetMerged = await this.identityRepository.isPatientMerged(historyRecord.patientId);
    if (targetMerged.isMerged) {
      throw new BadRequestException(
        `Cannot undo merge: target patient '${historyRecord.patientId}' has subsequently been merged into patient '${targetMerged.mergedIntoPatientId}'`,
      );
    }

    const snapshot = historyRecord.snapshot as unknown as MergeSnapshotData;
    if (!snapshot?.sourcePatientSnapshot) {
      throw new BadRequestException(
        'Merge history record does not contain the snapshot required for undo',
      );
    }

    const sourceSnapshot = snapshot.sourcePatientSnapshot as any;

    await this.prisma.withContext(
      { userId: doneByUserId, isAdmin: true, identityCorrection: true },
      async (tx) => {
        // Acquire transaction-scoped advisory lock on historyId to serialize concurrent undos
        // (patient_merge_history is append-only and healthdastaan_app has no UPDATE privilege for FOR UPDATE)
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${historyId}))`;

        // Atomic concurrency check inside transaction against duplicate undos
        const existingUndoInTx = await tx.patientMergeHistory.findFirst({
          where: { action: 'undo', recordRef: historyId },
        });
        if (existingUndoInTx) {
          throw new ConflictException(
            `Merge history record '${historyId}' has already been undone`,
          );
        }

        // Step 1: Reverse clinical records using exact moved IDs + restore superseded consents
        if (snapshot.movedClinicalRecordIds) {
          await this.identityRepository.reverseClinicalRecords(
            historyRecord.patientId,
            historyRecord.otherPatientId!,
            snapshot.movedClinicalRecordIds,
            tx,
            snapshot.supersededConsents,
            snapshot.supersededFhirPatientResourceIds,
          );
        }

        // Step 2: Reassign moved identifiers back to source
        if (snapshot.movedIdentifierIds && snapshot.movedIdentifierIds.length > 0) {
          await tx.patientIdentifier.updateMany({
            where: { id: { in: snapshot.movedIdentifierIds } },
            data: { patientId: historyRecord.otherPatientId! },
          });
        }

        // Step 3: Re-create deleted duplicate identifiers on source
        if (
          snapshot.deletedDuplicateIdentifiers &&
          snapshot.deletedDuplicateIdentifiers.length > 0
        ) {
          for (const dIdent of snapshot.deletedDuplicateIdentifiers as any[]) {
            await tx.patientIdentifier.create({
              data: {
                id: dIdent.id,
                patientId: historyRecord.otherPatientId!,
                idType: dIdent.idType,
                system: dIdent.system,
                value: dIdent.value,
                lookupHash: dIdent.lookupHash ?? null,
                verifiedStatus: dIdent.verifiedStatus ?? 'unverified',
                organizationId: dIdent.organizationId ?? null,
              },
            });
          }
        }

        // Step 4: Revert target's transferred userId FIRST so restoring source.userId does not violate @unique
        if (snapshot.accountTransferred) {
          await tx.patient.update({
            where: { id: historyRecord.patientId },
            data: { userId: null },
          });
        }

        // Restore source patient givenName and user account
        await tx.patient.update({
          where: { id: historyRecord.otherPatientId! },
          data: {
            givenName: sourceSnapshot.givenName,
            userId: snapshot.accountTransferred ? sourceSnapshot.userId : undefined,
          },
        });

        // Step 5: Append undo record (append-only table)
        await tx.patientMergeHistory.create({
          data: {
            patientId: historyRecord.patientId,
            otherPatientId: historyRecord.otherPatientId,
            action: MergeAction.undo,
            recordRef: historyId,
            doneByUserId,
            reason: `Undo of merge history ${historyId}`,
            snapshot: {
              originalMergeHistoryId: historyId,
              undoneAt: new Date().toISOString(),
              undoneByUserId: doneByUserId,
              clinicalRecordsReversed: true,
              identifiersRestored: true,
            } as Prisma.InputJsonValue,
          },
        });
      },
    );

    await this.auditService.log({
      actorUserId: doneByUserId,
      actionCode: 'PATIENT_MERGE_UNDO',
      resourceType: 'patient_merge_history',
      resourceId: historyId,
      ipAddress,
      metadata: {
        originalMergeHistoryId: historyId,
        targetPatientId: historyRecord.patientId,
        sourcePatientId: historyRecord.otherPatientId,
      },
      critical: true,
    });

    this.logger.log(
      `[Identity] Complete undo recorded for merge history ${historyId} by user ${doneByUserId}`,
    );

    return {
      message: `Merge undo completed successfully for history ID '${historyId}'. Clinical records and identifiers restored.`,
      historyId,
    };
  }

  // ===========================================================================
  // 6. Move Mislinked Clinical Record (M3-AUD-004)
  // ===========================================================================

  /**
   * Retrieves existing movable clinical records for a patient for selection during record reassignment.
   * Minimal projection prevents exposing sensitive clinical content.
   */
  async getPatientRecords(patientId: string, resourceType?: MovableClinicalResourceType) {
    const patient = await this.identityRepository.findPatientById(patientId);
    if (!patient) {
      throw new NotFoundException(`Patient with ID '${patientId}' not found`);
    }

    const { isMerged } = await this.identityRepository.isPatientMerged(patientId);
    if (isMerged) {
      throw new BadRequestException(`Patient '${patientId}' has been merged into another identity`);
    }

    const records = await this.identityRepository.getMovableRecordsByPatientId(
      patientId,
      resourceType,
    );
    return {
      patientId,
      patientName: `${patient.givenName} ${patient.familyName}`.trim(),
      totalRecords: records.length,
      records,
    };
  }

  /**
   * Reassigns a single erroneously linked clinical record to the correct patient identity.
   * If moving an encounter, automatically cascades to all attached encounter children.
   * Records an immutable entry in patient_merge_history with action: 'move'.
   */
  async moveRecord(dto: MoveRecordDto, adminUserId: string, ipAddress?: string) {
    if (dto.sourcePatientId === dto.targetPatientId) {
      throw new BadRequestException('Source and target patient cannot be the same');
    }

    const [source, target] = await Promise.all([
      this.identityRepository.findPatientById(dto.sourcePatientId),
      this.identityRepository.findPatientById(dto.targetPatientId),
    ]);

    if (!source) throw new NotFoundException(`Source patient '${dto.sourcePatientId}' not found`);
    if (!target) throw new NotFoundException(`Target patient '${dto.targetPatientId}' not found`);

    // Verify neither patient is merged
    const [sourceMerged, targetMerged] = await Promise.all([
      this.identityRepository.isPatientMerged(dto.sourcePatientId),
      this.identityRepository.isPatientMerged(dto.targetPatientId),
    ]);

    if (sourceMerged.isMerged) {
      throw new BadRequestException(
        `Cannot move record from merged source patient '${dto.sourcePatientId}'`,
      );
    }
    if (targetMerged.isMerged) {
      throw new BadRequestException(
        `Cannot move record to merged target patient '${dto.targetPatientId}'`,
      );
    }

    const moveResult = await this.prisma.withContext(
      { userId: adminUserId, isAdmin: true, identityCorrection: true },
      async (tx) => {
        // Step 0: Acquire deterministic row-level locks on both patients
        const [firstLockId, secondLockId] = [dto.sourcePatientId, dto.targetPatientId].sort();
        await tx.$queryRaw`SELECT id FROM patients WHERE id = ${firstLockId}::uuid FOR UPDATE`;
        await tx.$queryRaw`SELECT id FROM patients WHERE id = ${secondLockId}::uuid FOR UPDATE`;

        // Atomic concurrency check against moving records from or to merged patient
        const isSourceMergedInTx = await tx.patientMergeHistory.findFirst({
          where: { otherPatientId: dto.sourcePatientId, action: 'merge' },
        });
        if (isSourceMergedInTx) {
          const undo = await tx.patientMergeHistory.findFirst({
            where: { action: 'undo', recordRef: isSourceMergedInTx.id },
          });
          if (!undo) {
            throw new ConflictException(
              `Cannot move record: source patient '${dto.sourcePatientId}' is already merged`,
            );
          }
        }

        const isTargetMergedInTx = await tx.patientMergeHistory.findFirst({
          where: { otherPatientId: dto.targetPatientId, action: 'merge' },
        });
        if (isTargetMergedInTx) {
          const undo = await tx.patientMergeHistory.findFirst({
            where: { action: 'undo', recordRef: isTargetMergedInTx.id },
          });
          if (!undo) {
            throw new ConflictException(
              `Cannot move record: target patient '${dto.targetPatientId}' is already merged`,
            );
          }
        }

        const result = await this.identityRepository.moveClinicalRecord(
          dto.sourcePatientId,
          dto.targetPatientId,
          dto.resourceType,
          dto.recordId,
          tx,
        );

        if (!result.primaryRecordMoved) {
          throw new NotFoundException(
            `Record of type '${dto.resourceType}' with ID '${dto.recordId}' not found for source patient '${dto.sourcePatientId}'`,
          );
        }

        const snapshot: MoveRecordSnapshotData = {
          resourceType: dto.resourceType,
          recordId: dto.recordId,
          previousPatientId: dto.sourcePatientId,
          newPatientId: dto.targetPatientId,
          childRecordIdsMoved: result.childRecordIdsMoved,
          movedAt: new Date().toISOString(),
          movedByUserId: adminUserId,
        };

        const historyRecord = await tx.patientMergeHistory.create({
          data: {
            patientId: dto.targetPatientId,
            otherPatientId: dto.sourcePatientId,
            action: MergeAction.move,
            recordRef: `${dto.resourceType}:${dto.recordId}`,
            doneByUserId: adminUserId,
            reason: dto.reason,
            snapshot: snapshot as unknown as Prisma.InputJsonValue,
          },
        });

        return { historyRecord, childRecordIdsMoved: result.childRecordIdsMoved };
      },
    );

    await this.auditService.log({
      actorUserId: adminUserId,
      actionCode: 'CLINICAL_RECORD_MOVED',
      resourceType: dto.resourceType,
      resourceId: dto.recordId,
      ipAddress,
      metadata: {
        sourcePatientId: dto.sourcePatientId,
        targetPatientId: dto.targetPatientId,
        resourceType: dto.resourceType,
        recordId: dto.recordId,
        reason: dto.reason,
        childRecordsMoved: moveResult.childRecordIdsMoved,
        mergeHistoryId: moveResult.historyRecord.id,
      },
      critical: true,
    });

    this.logger.log(
      `[Identity] Clinical record ${dto.resourceType}:${dto.recordId} moved from ${dto.sourcePatientId} to ${dto.targetPatientId} by user ${adminUserId}`,
    );

    return {
      message: `Clinical record '${dto.resourceType}:${dto.recordId}' successfully moved`,
      historyId: moveResult.historyRecord.id,
      sourcePatientId: dto.sourcePatientId,
      targetPatientId: dto.targetPatientId,
      resourceType: dto.resourceType,
      recordId: dto.recordId,
      childRecordsMoved: moveResult.childRecordIdsMoved,
    };
  }

  // ===========================================================================
  // Private Helpers
  // ===========================================================================

  /**
   * Normalizes Pakistani phone numbers to standard format (+923xxxxxxxxx)
   * Handles formats: 03001234567, +923001234567, 923001234567, 0300-1234567
   */
  private normalizePhone(raw: string): string {
    const cleaned = raw.trim().replace(/[\s\-\(\)]/g, '');
    if (cleaned.startsWith('03') && cleaned.length === 11) {
      return `+923${cleaned.slice(2)}`;
    }
    if (cleaned.startsWith('923') && cleaned.length === 12) {
      return `+${cleaned}`;
    }
    return cleaned;
  }

  /**
   * Normalizes identifier values (trims, handles Pakistani phone format, and extracts CNIC lookup hashes)
   */
  private normalizeIdentifierValue(
    idType: string,
    value: string,
    lookupHash?: string | null,
  ): { keyType: string; normalizedValue: string } | null {
    const trimmed = (value || '').trim();
    if (idType === 'phone') {
      const norm = this.normalizePhone(trimmed);
      return norm ? { keyType: 'phone', normalizedValue: norm } : null;
    }
    if (idType === 'cnic' || idType === 'cnic_hash') {
      const token = (lookupHash || trimmed).trim();
      if (!token || token.startsWith('v1:')) {
        return null;
      }
      return {
        keyType: 'cnic_hash',
        normalizedValue: token.replace(/-/g, '').toLowerCase(),
      };
    }
    return trimmed ? { keyType: idType, normalizedValue: trimmed.toLowerCase() } : null;
  }

  /** Build a Map<idType, Set<value>> for O(1) intersection checks */
  private buildIdentifierMap(
    identifiers: { idType: string; value: string; lookupHash?: string | null }[],
  ): Map<string, Set<string>> {
    const map = new Map<string, Set<string>>();
    for (const ident of identifiers) {
      const normalized = this.normalizeIdentifierValue(
        ident.idType,
        ident.value,
        ident.lookupHash,
      );
      if (!normalized || !normalized.normalizedValue) continue;
      if (!map.has(normalized.keyType)) map.set(normalized.keyType, new Set());
      map.get(normalized.keyType)!.add(normalized.normalizedValue);
    }
    return map;
  }

  /** O(n) set intersection check — returns true if any element is shared */
  private setsIntersect(a: Set<string>, b: Set<string>): boolean {
    if (a.size === 0 || b.size === 0) return false;
    const [smaller, larger] = a.size <= b.size ? [a, b] : [b, a];
    for (const val of smaller) {
      if (larger.has(val)) return true;
    }
    return false;
  }

  /**
   * Normalize and compare names: lowercase, trim, strip extra whitespace.
   * Checks both forward (givenName familyName) and reversed (familyName givenName).
   */
  private normalizedNamesMatch(
    aGiven: string,
    aFamily: string,
    bGiven: string,
    bFamily: string,
  ): boolean {
    const normalize = (s: string) => (s ?? '').toLowerCase().trim().replace(/\s+/g, ' ');
    const aFull = `${normalize(aGiven)} ${normalize(aFamily)}`;
    const bFull = `${normalize(bGiven)} ${normalize(bFamily)}`;
    const bReversed = `${normalize(bFamily)} ${normalize(bGiven)}`;
    return aFull.length > 0 && (aFull === bFull || aFull === bReversed);
  }

  /** Compare DOBs by year-month-day only (timezone-safe) */
  private dobsMatch(a: Date, b: Date): boolean {
    return (
      a.getUTCFullYear() === b.getUTCFullYear() &&
      a.getUTCMonth() === b.getUTCMonth() &&
      a.getUTCDate() === b.getUTCDate()
    );
  }
}
