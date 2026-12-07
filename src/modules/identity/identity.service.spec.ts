import { NotFoundException, BadRequestException, ConflictException } from '@nestjs/common';
import { IdentityReviewStatus, MergeAction } from '@prisma/client';
import { IdentityService } from './identity.service';
import { IdentityRepository } from './identity.repository';
import { PrismaService } from 'src/database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { MovableClinicalResourceType } from './dto';

// ---------------------------------------------------------------------------
// Test Fixtures
// ---------------------------------------------------------------------------

const makePatient = (overrides: Partial<any> = {}) => ({
  id: 'patient-aaa',
  givenName: 'Ali',
  familyName: 'Khan',
  dob: new Date('1990-05-15'),
  gender: 'male',
  bloodType: null,
  userId: null,
  createdAt: new Date(),
  identifiers: [],
  ...overrides,
});

const makeReviewTask = (overrides: Partial<any> = {}) => ({
  id: 'task-001',
  patientId: 'patient-aaa',
  candidatePatientId: 'patient-bbb',
  organizationId: null,
  matchScore: 75,
  matchReason: 'Matched on: cnic_hash_match (score: 75)',
  status: IdentityReviewStatus.open,
  resolvedByUserId: null,
  resolvedAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  patient: makePatient(),
  candidatePatient: makePatient({ id: 'patient-bbb', givenName: 'Ali', familyName: 'Khan' }),
  resolvedByUser: null,
  ...overrides,
});

const makeMergeHistoryRecord = (overrides: Partial<any> = {}) => ({
  id: 'merge-hist-001',
  patientId: 'patient-aaa',
  otherPatientId: 'patient-bbb',
  action: MergeAction.merge,
  recordRef: null,
  doneByUserId: 'admin-user-id',
  reason: 'Duplicate CNIC confirmed',
  snapshot: {
    sourcePatientSnapshot: {
      id: 'patient-bbb',
      givenName: 'Ali',
      familyName: 'Khan',
      userId: null,
    },
    targetPatientSnapshot: {
      id: 'patient-aaa',
      givenName: 'Ali',
      familyName: 'Khan',
      userId: null,
    },
    sourceIdentifiers: [],
    movedIdentifierIds: ['id-1'],
    deletedDuplicateIdentifiers: [],
    movedClinicalRecordIds: { encounters: ['enc-1'] },
    accountTransferred: false,
    mergedAt: new Date().toISOString(),
    mergedByUserId: 'admin-user-id',
  },
  doneAt: new Date(),
  createdAt: new Date(),
  patient: { id: 'patient-aaa', givenName: 'Ali', familyName: 'Khan' },
  otherPatient: { id: 'patient-bbb', givenName: 'Ali', familyName: 'Khan' },
  doneByUser: { id: 'admin-user-id', email: 'admin@healthdastaan.com', role: 'admin' },
  ...overrides,
});

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

function makeMockedRepository(): jest.Mocked<IdentityRepository> {
  return {
    findPatientById: jest.fn(),
    findPatientsForDetection: jest.fn(),
    isPatientMerged: jest.fn().mockResolvedValue({ isMerged: false }),
    findReviewTasks: jest.fn(),
    findReviewTaskById: jest.fn(),
    findOpenTaskForPair: jest.fn().mockResolvedValue(null),
    findPreviousReviewForPair: jest.fn().mockResolvedValue(null),
    createReviewTask: jest.fn(),
    updateReviewTask: jest.fn(),
    resolveReviewTaskAtomic: jest.fn(),
    dismissStaleTasksForPatient: jest.fn().mockResolvedValue(0),
    findMergeHistoryByPatient: jest.fn(),
    findMergeHistoryById: jest.fn(),
    findUndoForMerge: jest.fn().mockResolvedValue(null),
    createMergeHistoryRecord: jest.fn(),
    updatePatient: jest.fn(),
    reassignIdentifiersSafely: jest.fn().mockResolvedValue({
      movedCount: 2,
      movedIds: ['id-1', 'id-2'],
      deletedDuplicates: [],
    }),
    reassignClinicalRecords: jest.fn().mockResolvedValue({
      counts: { encounters: 3 },
      movedIds: { encounters: ['enc-1', 'enc-2', 'enc-3'] },
      supersededConsents: [],
    }),
    reverseClinicalRecords: jest.fn().mockResolvedValue({ encounters: 1 }),
    moveClinicalRecord: jest.fn().mockResolvedValue({
      primaryRecordMoved: true,
      childRecordIdsMoved: {},
    }),
  } as any;
}

function makeMockedPrisma(): jest.Mocked<PrismaService> {
  return {
    withContext: jest.fn(),
    $transaction: jest.fn(),
  } as any;
}

function makeMockedAudit(): jest.Mocked<AuditService> {
  return {
    log: jest.fn().mockResolvedValue({ id: 'audit-1' }),
    logInTransaction: jest.fn(),
    findAuditLogs: jest.fn(),
  } as any;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('IdentityService', () => {
  let service: IdentityService;
  let repo: jest.Mocked<IdentityRepository>;
  let prisma: jest.Mocked<PrismaService>;
  let audit: jest.Mocked<AuditService>;

  beforeEach(() => {
    repo = makeMockedRepository();
    prisma = makeMockedPrisma();
    audit = makeMockedAudit();
    service = new IdentityService(repo, prisma, audit);
  });

  // =========================================================================
  // scorePatientPair
  // =========================================================================

  describe('scorePatientPair', () => {
    it('should return score 0 when no signals match', () => {
      const a = makePatient({
        id: 'a',
        givenName: 'Ahmed',
        familyName: 'Raza',
        gender: 'male',
        dob: new Date('1990-01-01'),
        identifiers: [],
      });
      const b = makePatient({
        id: 'b',
        givenName: 'Sara',
        familyName: 'Ahmed',
        gender: 'female',
        dob: new Date('1985-06-10'),
        identifiers: [],
      });
      const result = service.scorePatientPair(a, b);
      expect(result.matchScore).toBe(0);
      expect(result.signals.every((s) => !s.matched)).toBe(true);
    });

    it('should score 50 for matching cnic_hash', () => {
      const ident = { idType: 'cnic_hash', value: 'hash_abc123' };
      const a = makePatient({ id: 'a', identifiers: [ident] });
      const b = makePatient({
        id: 'b',
        givenName: 'Sara',
        familyName: 'Ahmed',
        identifiers: [ident],
      });
      const result = service.scorePatientPair(a, b);
      expect(result.matchScore).toBe(50);
      expect(result.signals.find((s) => s.signal === 'cnic_hash_match')?.matched).toBe(true);
    });

    it('should score 50 for matching encrypted CNIC records via lookupHash', () => {
      const identA = {
        idType: 'cnic',
        value: 'v1:0123456789abcdef01234567:0123456789abcdef0123456789abcdef:ciphertext1',
        lookupHash: 'hash_abc123',
      };
      const identB = {
        idType: 'cnic',
        value: 'v1:abcdef0123456789abcdef01:abcdef0123456789abcdef0123456789:ciphertext2',
        lookupHash: 'hash_abc123',
      };
      const a = makePatient({ id: 'a', identifiers: [identA] });
      const b = makePatient({ id: 'b', givenName: 'Sara', familyName: 'Ahmed', identifiers: [identB] });
      const result = service.scorePatientPair(a, b);
      expect(result.matchScore).toBe(50);
      expect(result.signals.find((s) => s.signal === 'cnic_hash_match')?.matched).toBe(true);
    });

    it('should score 50 for matching new encrypted CNIC record with legacy hashed CNIC record', () => {
      const identEncrypted = {
        idType: 'cnic',
        value: 'v1:0123456789abcdef01234567:0123456789abcdef0123456789abcdef:ciphertext',
        lookupHash: 'hash_shared_999',
      };
      const identLegacy = {
        idType: 'cnic_hash',
        value: 'hash_shared_999',
      };
      const a = makePatient({ id: 'a', identifiers: [identEncrypted] });
      const b = makePatient({ id: 'b', givenName: 'Sara', familyName: 'Ahmed', identifiers: [identLegacy] });
      const result = service.scorePatientPair(a, b);
      expect(result.matchScore).toBe(50);
      expect(result.signals.find((s) => s.signal === 'cnic_hash_match')?.matched).toBe(true);
    });

    it('should score 25 for matching phone with Pakistani format normalization', () => {
      const a = makePatient({ id: 'a', identifiers: [{ idType: 'phone', value: '03001234567' }] });
      const b = makePatient({
        id: 'b',
        givenName: 'Sara',
        familyName: 'Ahmed',
        identifiers: [{ idType: 'phone', value: '+92 300 1234567' }],
      });
      const result = service.scorePatientPair(a, b);
      expect(result.matchScore).toBe(25);
      expect(result.signals.find((s) => s.signal === 'phone_match')?.matched).toBe(true);
    });

    it('should penalize conflicting CNIC hashes when both have different CNICs', () => {
      const a = makePatient({
        id: 'a',
        givenName: 'Ali',
        familyName: 'Khan',
        dob: new Date('1990-05-15'),
        gender: 'male',
        identifiers: [
          { idType: 'cnic_hash', value: 'cnic_hash_aaa' },
          { idType: 'phone', value: '+923001234567' },
        ],
      });
      const b = makePatient({
        id: 'b',
        givenName: 'Ali',
        familyName: 'Khan',
        dob: new Date('1990-05-15'),
        gender: 'male',
        identifiers: [
          { idType: 'cnic_hash', value: 'cnic_hash_bbb' }, // Conflicting CNIC
          { idType: 'phone', value: '+923001234567' }, // Shared phone (+25) + Demographics (+25)
        ],
      });
      const result = service.scorePatientPair(a, b);
      // Phone (25) + Demographics (25) = 50, but conflicting CNIC (-50) brings score to 0
      expect(result.matchScore).toBe(0);
      expect(result.signals.find((s) => s.signal === 'cnic_conflict')?.matched).toBe(true);
    });

    it('should score 30 for matching passport', () => {
      const ident = { idType: 'passport', value: 'PK-12345678' };
      const a = makePatient({ id: 'a', identifiers: [ident] });
      const b = makePatient({
        id: 'b',
        givenName: 'Sara',
        familyName: 'Ahmed',
        identifiers: [ident],
      });
      const result = service.scorePatientPair(a, b);
      expect(result.matchScore).toBe(30);
    });

    it('should score 25 for strong demographic match (name + DOB + gender)', () => {
      const a = makePatient({
        id: 'a',
        givenName: 'Ali',
        familyName: 'Khan',
        dob: new Date('1990-05-15'),
        gender: 'male',
        identifiers: [],
      });
      const b = makePatient({
        id: 'b',
        givenName: 'Ali',
        familyName: 'Khan',
        dob: new Date('1990-05-15'),
        gender: 'male',
        identifiers: [],
      });
      const result = service.scorePatientPair(a, b);
      expect(result.matchScore).toBe(25);
      expect(result.signals.find((s) => s.signal === 'demographic_name_dob_gender')?.matched).toBe(
        true,
      );
    });

    it('should not score demographic if DOB is null on either patient', () => {
      const a = makePatient({
        id: 'a',
        givenName: 'Ali',
        familyName: 'Khan',
        dob: null,
        gender: 'male',
        identifiers: [],
      });
      const b = makePatient({
        id: 'b',
        givenName: 'Ali',
        familyName: 'Khan',
        dob: new Date('1990-05-15'),
        gender: 'male',
        identifiers: [],
      });
      const result = service.scorePatientPair(a, b);
      expect(result.signals.find((s) => s.signal === 'demographic_name_dob_gender')?.matched).toBe(
        false,
      );
    });

    it('should cap score at 100 when multiple signals fire', () => {
      const ident = { idType: 'cnic_hash', value: 'hash_abc123' };
      const identPhone = { idType: 'phone', value: '+923001234567' };
      const identPassport = { idType: 'passport', value: 'PK-12345678' };
      const a = makePatient({
        id: 'a',
        givenName: 'Ali',
        familyName: 'Khan',
        dob: new Date('1990-05-15'),
        gender: 'male',
        identifiers: [ident, identPhone, identPassport],
      });
      const b = makePatient({
        id: 'b',
        givenName: 'Ali',
        familyName: 'Khan',
        dob: new Date('1990-05-15'),
        gender: 'male',
        identifiers: [ident, identPhone, identPassport],
      });
      const result = service.scorePatientPair(a, b);
      expect(result.matchScore).toBeLessThanOrEqual(100);
    });

    it('should match names case-insensitively with extra whitespace', () => {
      const a = makePatient({
        id: 'a',
        givenName: '  ALI  ',
        familyName: 'KHAN',
        dob: new Date('1990-05-15'),
        gender: 'male',
        identifiers: [],
      });
      const b = makePatient({
        id: 'b',
        givenName: 'ali',
        familyName: 'khan',
        dob: new Date('1990-05-15'),
        gender: 'male',
        identifiers: [],
      });
      const result = service.scorePatientPair(a, b);
      expect(result.signals.find((s) => s.signal === 'demographic_name_dob_gender')?.matched).toBe(
        true,
      );
    });
  });

  // =========================================================================
  // listReviewTasks
  // =========================================================================

  describe('listReviewTasks', () => {
    it('should return paginated review tasks from repository', async () => {
      const paginatedResult = {
        items: [makeReviewTask()],
        meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
      };
      repo.findReviewTasks.mockResolvedValue(paginatedResult as any);

      const result = await service.listReviewTasks({ page: 1, limit: 20 });

      expect(result.items).toHaveLength(1);
      expect(result.meta.total).toBe(1);
      expect(repo.findReviewTasks).toHaveBeenCalledWith({ page: 1, limit: 20 });
    });
  });

  // =========================================================================
  // getReviewTaskById
  // =========================================================================

  describe('getReviewTaskById', () => {
    it('should return the task when found', async () => {
      repo.findReviewTaskById.mockResolvedValue(makeReviewTask() as any);
      const result = await service.getReviewTaskById('task-001');
      expect(result.id).toBe('task-001');
    });

    it('should throw NotFoundException when task does not exist', async () => {
      repo.findReviewTaskById.mockResolvedValue(null);
      await expect(service.getReviewTaskById('non-existent')).rejects.toThrow(NotFoundException);
    });
  });

  // =========================================================================
  // resolveReviewTask
  // =========================================================================

  describe('resolveReviewTask', () => {
    it('should throw NotFoundException if task does not exist', async () => {
      repo.findReviewTaskById.mockResolvedValue(null);
      await expect(
        service.resolveReviewTask('bad-id', { resolution: 'dismissed' }, 'admin-id'),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw BadRequestException if task is already resolved', async () => {
      repo.findReviewTaskById.mockResolvedValue(
        makeReviewTask({ status: IdentityReviewStatus.confirmed_different }) as any,
      );
      await expect(
        service.resolveReviewTask('task-001', { resolution: 'dismissed' }, 'admin-id'),
      ).rejects.toThrow(BadRequestException);
    });

    it('should resolve as "dismissed" without triggering a merge', async () => {
      repo.findReviewTaskById.mockResolvedValue(makeReviewTask() as any);
      repo.resolveReviewTaskAtomic.mockResolvedValue({
        ...makeReviewTask(),
        status: IdentityReviewStatus.dismissed,
      } as any);

      const result = await service.resolveReviewTask(
        'task-001',
        { resolution: 'dismissed', reason: 'Different patients confirmed' },
        'admin-id',
      );

      expect(result.message).toContain('dismissed');
      expect(prisma.withContext).not.toHaveBeenCalled();
    });

    it('should resolve as "confirmed_different" without triggering a merge', async () => {
      repo.findReviewTaskById.mockResolvedValue(makeReviewTask() as any);
      repo.resolveReviewTaskAtomic.mockResolvedValue({
        ...makeReviewTask(),
        status: IdentityReviewStatus.confirmed_different,
      } as any);

      await service.resolveReviewTask(
        'task-001',
        { resolution: 'confirmed_different' },
        'admin-id',
      );

      expect(prisma.withContext).not.toHaveBeenCalled();
    });

    it('should trigger merge when resolved as "confirmed_same"', async () => {
      repo.findReviewTaskById.mockResolvedValue(makeReviewTask() as any);
      repo.findPatientById.mockResolvedValueOnce(
        makePatient({ id: 'patient-aaa', identifiers: [] }) as any,
      );
      repo.findPatientById.mockResolvedValueOnce(
        makePatient({ id: 'patient-bbb', identifiers: [] }) as any,
      );
      prisma.withContext.mockResolvedValue({
        historyRecord: { id: 'merge-hist-001' },
        identifiersMoved: 0,
        clinicalMoves: {},
      } as any);
      repo.resolveReviewTaskAtomic.mockResolvedValue({
        ...makeReviewTask(),
        status: IdentityReviewStatus.confirmed_same,
      } as any);

      await service.resolveReviewTask('task-001', { resolution: 'confirmed_same' }, 'admin-id');

      expect(prisma.withContext).toHaveBeenCalledWith(
        expect.objectContaining({ identityCorrection: true }),
        expect.any(Function),
      );
    });
  });

  // =========================================================================
  // mergePatients
  // =========================================================================

  describe('mergePatients', () => {
    it('should throw BadRequestException when target === source', async () => {
      await expect(
        service.mergePatients(
          { targetPatientId: 'same-id', sourcePatientId: 'same-id', reason: 'test' },
          'admin-id',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw NotFoundException when target patient not found', async () => {
      repo.findPatientById.mockResolvedValueOnce(null);
      await expect(
        service.mergePatients(
          { targetPatientId: 'target-id', sourcePatientId: 'source-id', reason: 'test' },
          'admin-id',
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw NotFoundException when source patient not found', async () => {
      repo.findPatientById.mockResolvedValueOnce(makePatient({ id: 'target-id' }) as any);
      repo.findPatientById.mockResolvedValueOnce(null);
      await expect(
        service.mergePatients(
          { targetPatientId: 'target-id', sourcePatientId: 'source-id', reason: 'test' },
          'admin-id',
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw BadRequestException when source patient is already merged', async () => {
      repo.findPatientById.mockResolvedValueOnce(makePatient({ id: 'target-id' }) as any);
      repo.findPatientById.mockResolvedValueOnce(makePatient({ id: 'source-id' }) as any);
      repo.isPatientMerged.mockResolvedValueOnce({ isMerged: false });
      repo.isPatientMerged.mockResolvedValueOnce({
        isMerged: true,
        mergedIntoPatientId: 'other-pat',
      });

      await expect(
        service.mergePatients(
          { targetPatientId: 'target-id', sourcePatientId: 'source-id', reason: 'test' },
          'admin-id',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw ConflictException when both patients have active user accounts', async () => {
      repo.findPatientById.mockResolvedValueOnce(
        makePatient({ id: 'target-id', userId: 'user-1' }) as any,
      );
      repo.findPatientById.mockResolvedValueOnce(
        makePatient({ id: 'source-id', userId: 'user-2' }) as any,
      );
      repo.isPatientMerged.mockResolvedValue({ isMerged: false });

      await expect(
        service.mergePatients(
          { targetPatientId: 'target-id', sourcePatientId: 'source-id', reason: 'test' },
          'admin-id',
        ),
      ).rejects.toThrow(ConflictException);
    });

    it('should call withContext with identityCorrection=true and write merge history', async () => {
      repo.findPatientById.mockResolvedValueOnce(
        makePatient({ id: 'target-id', identifiers: [] }) as any,
      );
      repo.findPatientById.mockResolvedValueOnce(
        makePatient({ id: 'source-id', identifiers: [] }) as any,
      );
      repo.findPatientById.mockResolvedValueOnce(
        makePatient({ id: 'target-id', identifiers: [] }) as any,
      );
      repo.findPatientById.mockResolvedValueOnce(
        makePatient({ id: 'source-id', identifiers: [] }) as any,
      );

      prisma.withContext.mockResolvedValue({
        historyRecord: { id: 'merge-hist-001' },
        identifiersMoved: 2,
        clinicalMoves: { encounters: 3 },
      } as any);

      const result = await service.mergePatients(
        { targetPatientId: 'target-id', sourcePatientId: 'source-id', reason: 'Duplicate record' },
        'admin-id',
        '127.0.0.1',
      );

      expect(result.mergeHistoryId).toBe('merge-hist-001');
      expect(result.identifiersMoved).toBe(2);
      expect(prisma.withContext).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'admin-id', identityCorrection: true }),
        expect.any(Function),
      );
      expect(audit.log).toHaveBeenCalledWith(
        expect.objectContaining({
          actionCode: 'PATIENT_MERGE',
          critical: true,
        }),
      );
    });
  });

  // =========================================================================
  // getMergeHistory
  // =========================================================================

  describe('getMergeHistory', () => {
    it('should throw NotFoundException when patient does not exist', async () => {
      repo.findPatientById.mockResolvedValue(null);
      await expect(service.getMergeHistory('non-existent')).rejects.toThrow(NotFoundException);
    });

    it('should return paginated merge history when patient exists', async () => {
      repo.findPatientById.mockResolvedValue(makePatient() as any);
      repo.findMergeHistoryByPatient.mockResolvedValue({
        items: [makeMergeHistoryRecord()],
        meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
      } as any);

      const result = await service.getMergeHistory('patient-aaa', 1, 20);
      expect(result.items).toHaveLength(1);
      expect(result.meta.total).toBe(1);
    });
  });

  // =========================================================================
  // undoMerge
  // =========================================================================

  describe('undoMerge', () => {
    it('should throw NotFoundException when history record does not exist', async () => {
      repo.findMergeHistoryById.mockResolvedValue(null);
      await expect(service.undoMerge('bad-id', 'admin-id')).rejects.toThrow(NotFoundException);
    });

    it('should throw BadRequestException when action is not "merge"', async () => {
      repo.findMergeHistoryById.mockResolvedValue(
        makeMergeHistoryRecord({ action: MergeAction.undo }) as any,
      );
      await expect(service.undoMerge('merge-hist-001', 'admin-id')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should throw ConflictException if merge was already undone', async () => {
      repo.findMergeHistoryById.mockResolvedValue(makeMergeHistoryRecord() as any);
      repo.findUndoForMerge.mockResolvedValue({ id: 'previous-undo-id' } as any);

      await expect(service.undoMerge('merge-hist-001', 'admin-id')).rejects.toThrow(
        ConflictException,
      );
    });

    it('should throw BadRequestException if target patient was subsequently merged', async () => {
      repo.findMergeHistoryById.mockResolvedValue(makeMergeHistoryRecord() as any);
      repo.findUndoForMerge.mockResolvedValue(null);
      repo.isPatientMerged.mockResolvedValue({ isMerged: true, mergedIntoPatientId: 'other-pat' });

      await expect(service.undoMerge('merge-hist-001', 'admin-id')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should call withContext with identityCorrection=true and reverse data', async () => {
      repo.findMergeHistoryById.mockResolvedValue(makeMergeHistoryRecord() as any);
      repo.findUndoForMerge.mockResolvedValue(null);
      repo.isPatientMerged.mockResolvedValue({ isMerged: false });
      prisma.withContext.mockResolvedValue(undefined as any);

      const result = await service.undoMerge('merge-hist-001', 'admin-id', '127.0.0.1');

      expect(prisma.withContext).toHaveBeenCalledWith(
        expect.objectContaining({ identityCorrection: true }),
        expect.any(Function),
      );
      expect(audit.log).toHaveBeenCalledWith(
        expect.objectContaining({
          actionCode: 'PATIENT_MERGE_UNDO',
          critical: true,
        }),
      );
      expect(result.message).toContain('undo completed successfully');
    });

    it('should clear target userId before restoring source userId when accountTransferred is true', async () => {
      repo.findMergeHistoryById.mockResolvedValue(
        makeMergeHistoryRecord({
          snapshot: {
            sourcePatientSnapshot: { id: 'patient-bbb', givenName: 'Ali', userId: 'user-bbb' },
            targetPatientSnapshot: { id: 'patient-aaa', givenName: 'Ali', userId: null },
            sourceIdentifiers: [],
            movedIdentifierIds: [],
            deletedDuplicateIdentifiers: [],
            movedClinicalRecordIds: {},
            accountTransferred: true,
            mergedAt: new Date().toISOString(),
            mergedByUserId: 'admin-user-id',
          },
        }) as any,
      );
      repo.findUndoForMerge.mockResolvedValue(null);
      repo.isPatientMerged.mockResolvedValue({ isMerged: false });

      const patientUpdates: Array<{ where: { id: string }; data: Record<string, unknown> }> = [];
      const mockTx = {
        $executeRaw: jest.fn().mockResolvedValue(1),
        patientMergeHistory: {
          findFirst: jest.fn().mockResolvedValue(null),
          create: jest.fn().mockResolvedValue({ id: 'undo-hist-1' }),
        },
        patient: {
          update: jest.fn().mockImplementation(async (args) => {
            patientUpdates.push(args);
            return {};
          }),
        },
      };
      prisma.withContext.mockImplementation(async (_ctx, fn) => fn(mockTx as any));

      await service.undoMerge('merge-hist-001', 'admin-id', '127.0.0.1');

      expect(patientUpdates).toEqual([
        { where: { id: 'patient-aaa' }, data: { userId: null } },
        { where: { id: 'patient-bbb' }, data: { givenName: 'Ali', userId: 'user-bbb' } },
      ]);
    });
  });

  // =========================================================================
  // getPatientRecords & moveRecord (M3-AUD-004)
  // =========================================================================

  describe('getPatientRecords', () => {
    it('should throw NotFoundException when patient does not exist', async () => {
      repo.findPatientById.mockResolvedValueOnce(null);
      await expect(service.getPatientRecords('unknown-pat')).rejects.toThrow(NotFoundException);
    });

    it('should throw BadRequestException when patient is already merged', async () => {
      repo.findPatientById.mockResolvedValueOnce(makePatient({ id: 'pat-merged' }) as any);
      repo.isPatientMerged.mockResolvedValueOnce({
        isMerged: true,
        mergedIntoPatientId: 'pat-primary',
      });
      await expect(service.getPatientRecords('pat-merged')).rejects.toThrow(BadRequestException);
    });

    it('should return minimal non-sensitive records when patient exists and is active', async () => {
      repo.findPatientById.mockResolvedValueOnce(
        makePatient({ id: 'pat-1', givenName: 'Ahmed', familyName: 'Khan' }) as any,
      );
      repo.isPatientMerged.mockResolvedValueOnce({ isMerged: false });
      (repo as any).getMovableRecordsByPatientId = jest.fn().mockResolvedValueOnce([
        {
          id: 'rec-1',
          resourceType: MovableClinicalResourceType.encounter,
          display: 'Encounter: General Checkup',
          date: '2026-11-15T10:00:00.000Z',
          status: 'finished',
        },
      ]);

      const res = await service.getPatientRecords('pat-1', MovableClinicalResourceType.encounter);
      expect(res.patientId).toBe('pat-1');
      expect(res.patientName).toBe('Ahmed Khan');
      expect(res.totalRecords).toBe(1);
      expect(res.records[0].id).toBe('rec-1');
    });
  });

  describe('moveRecord', () => {
    it('should throw BadRequestException when source equals target', async () => {
      await expect(
        service.moveRecord(
          {
            sourcePatientId: 'pat-1',
            targetPatientId: 'pat-1',
            resourceType: MovableClinicalResourceType.encounter,
            recordId: 'rec-1',
            reason: 'Wrong patient linked at hospital',
          },
          'admin-id',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw NotFoundException when source patient does not exist', async () => {
      repo.findPatientById.mockResolvedValueOnce(null);
      repo.findPatientById.mockResolvedValueOnce(makePatient({ id: 'pat-2' }) as any);

      await expect(
        service.moveRecord(
          {
            sourcePatientId: 'pat-1',
            targetPatientId: 'pat-2',
            resourceType: MovableClinicalResourceType.encounter,
            recordId: 'rec-1',
            reason: 'Wrong patient linked at hospital',
          },
          'admin-id',
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('should move clinical record, write history with action "move", and log audit', async () => {
      repo.findPatientById.mockResolvedValueOnce(makePatient({ id: 'pat-1' }) as any);
      repo.findPatientById.mockResolvedValueOnce(makePatient({ id: 'pat-2' }) as any);
      repo.isPatientMerged.mockResolvedValue({ isMerged: false });

      prisma.withContext.mockResolvedValue({
        historyRecord: { id: 'hist-move-001' },
        childRecordIdsMoved: {},
      } as any);

      const result = await service.moveRecord(
        {
          sourcePatientId: 'pat-1',
          targetPatientId: 'pat-2',
          resourceType: MovableClinicalResourceType.encounter,
          recordId: 'enc-1',
          reason: 'Erroneous clinical linkage corrected by physician',
        },
        'admin-id',
        '127.0.0.1',
      );

      expect(result.historyId).toBe('hist-move-001');
      expect(prisma.withContext).toHaveBeenCalledWith(
        expect.objectContaining({ identityCorrection: true }),
        expect.any(Function),
      );
      expect(audit.log).toHaveBeenCalledWith(
        expect.objectContaining({
          actionCode: 'CLINICAL_RECORD_MOVED',
          critical: true,
        }),
      );
    });
  });

  // =========================================================================
  // detectDuplicates
  // =========================================================================

  describe('detectDuplicates', () => {
    it('should create review tasks for pairs scoring >= 50', async () => {
      const ident = { idType: 'cnic_hash', value: 'hash_match' };
      const patientA = makePatient({ id: 'pat-a', identifiers: [ident] });
      const patientB = makePatient({ id: 'pat-b', identifiers: [ident] });

      repo.findPatientsForDetection.mockResolvedValue([patientA, patientB] as any);
      repo.findOpenTaskForPair.mockResolvedValue(null);
      repo.findPreviousReviewForPair.mockResolvedValue(null);
      repo.createReviewTask.mockResolvedValue({ id: 'new-task' } as any);

      const result = await service.detectDuplicates({}, 'admin-id');

      expect(result.tasksCreated).toBe(1);
      expect(repo.createReviewTask).toHaveBeenCalledTimes(1);
    });

    it('should skip pairs below score threshold (< 50)', async () => {
      const patientA = makePatient({ id: 'pat-a', identifiers: [] });
      const patientB = makePatient({
        id: 'pat-b',
        givenName: 'Sara',
        familyName: 'Ahmed',
        identifiers: [],
      });

      repo.findPatientsForDetection.mockResolvedValue([patientA, patientB] as any);

      const result = await service.detectDuplicates({}, 'admin-id');

      expect(result.tasksCreated).toBe(0);
      expect(repo.createReviewTask).not.toHaveBeenCalled();
    });

    it('should skip pair if open task already exists', async () => {
      const ident = { idType: 'cnic_hash', value: 'hash_match' };
      const patientA = makePatient({ id: 'pat-a', identifiers: [ident] });
      const patientB = makePatient({ id: 'pat-b', identifiers: [ident] });

      repo.findPatientsForDetection.mockResolvedValue([patientA, patientB] as any);
      repo.findOpenTaskForPair.mockResolvedValue({ id: 'existing-task' } as any);

      const result = await service.detectDuplicates({}, 'admin-id');

      expect(result.tasksCreated).toBe(0);
      expect(result.tasksSkipped).toBe(1);
    });

    it('should skip pair if previously reviewed as confirmed_different or confirmed_same', async () => {
      const ident = { idType: 'cnic_hash', value: 'hash_match' };
      const patientA = makePatient({ id: 'pat-a', identifiers: [ident] });
      const patientB = makePatient({ id: 'pat-b', identifiers: [ident] });

      repo.findPatientsForDetection.mockResolvedValue([patientA, patientB] as any);
      repo.findOpenTaskForPair.mockResolvedValue(null);
      repo.findPreviousReviewForPair.mockResolvedValue({
        id: 'previous-task',
        status: 'confirmed_different',
      } as any);

      const result = await service.detectDuplicates({}, 'admin-id');

      expect(result.tasksCreated).toBe(0);
      expect(result.tasksSkipped).toBe(1);
      expect(repo.createReviewTask).not.toHaveBeenCalled();
    });

    it('should reconsider previously reviewed pair if patient was updated with new evidence after resolution', async () => {
      const ident = { idType: 'cnic_hash', value: 'hash_match' };
      const resolvedAt = new Date('2026-01-01');
      const updatedAtLater = new Date('2026-06-01');

      const patientA = makePatient({
        id: 'pat-a',
        identifiers: [ident],
        updatedAt: updatedAtLater,
      });
      const patientB = makePatient({ id: 'pat-b', identifiers: [ident], updatedAt: resolvedAt });

      repo.findPatientsForDetection.mockResolvedValue([patientA, patientB] as any);
      repo.findOpenTaskForPair.mockResolvedValue(null);
      repo.findPreviousReviewForPair.mockResolvedValue({
        id: 'prev-task',
        status: 'confirmed_different',
        resolvedAt,
      } as any);
      repo.createReviewTask.mockResolvedValue({ id: 'reopened-task' } as any);

      const result = await service.detectDuplicates({}, 'admin-id');

      expect(result.tasksCreated).toBe(1);
      expect(repo.createReviewTask).toHaveBeenCalledTimes(1);
    });
  });
});
