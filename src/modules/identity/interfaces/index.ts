/**
 * M3 Identity Matching & Merge Module — Internal Interfaces
 * These types define match results, scoring payloads, and merge/move snapshots.
 */

export interface MatchSignal {
  signal: string;
  weight: number;
  matched: boolean;
  detail?: string;
}

export interface DuplicatePairResult {
  patientId: string;
  candidatePatientId: string;
  matchScore: number;
  matchReason: string;
  signals: MatchSignal[];
}

export interface MergeSnapshotData {
  targetPatientSnapshot: Record<string, unknown>;
  sourcePatientSnapshot: Record<string, unknown>;
  sourceIdentifiers: Record<string, unknown>[];
  movedIdentifierIds: string[];
  deletedDuplicateIdentifiers: Record<string, unknown>[];
  movedClinicalRecordIds: Record<string, string[]>;
  supersededConsents?: Record<string, unknown>[];
  supersededFhirPatientResourceIds?: string[];
  accountTransferred?: boolean;
  mergedAt: string;
  mergedByUserId: string;
  reviewTaskId?: string;
}

export interface MoveRecordSnapshotData {
  resourceType: string;
  recordId: string;
  previousPatientId: string;
  newPatientId: string;
  childRecordIdsMoved?: Record<string, string[]>;
  movedAt: string;
  movedByUserId: string;
}
