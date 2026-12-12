import { PrismaService } from 'src/database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { PhrRepository } from './phr.repository';

describe('PhrRepository correction lifecycle', () => {
  const current = {
    id: 'document-1', patientId: 'patient-1', organizationId: 'organization-1',
    title: 'Original title', fileKey: 'private-object-key', updatedAt: new Date('2026-12-09T00:00:00Z'),
  };
  const request = {
    id: 'request-1', recordId: current.id, recordType: 'document_reference', patientId: current.patientId,
    requestedByUserId: 'patient-user', authorUserId: 'author-user', reason: 'Wrong title',
  };
  const authorContext = { userId: request.authorUserId };
  let tx: {
    documentReference: { findUnique: jest.Mock; update: jest.Mock };
    recordVersion: { findFirst: jest.Mock; create: jest.Mock };
    recordCorrectionRequest: { create: jest.Mock; findMany: jest.Mock; updateMany: jest.Mock };
    $executeRaw: jest.Mock;
  };
  let audit: jest.Mock;
  let repository: PhrRepository;

  beforeEach(() => {
    tx = {
      documentReference: {
        findUnique: jest.fn().mockResolvedValue(current),
        update: jest.fn().mockResolvedValue({ ...current, title: 'Corrected title' }),
      },
      recordVersion: { findFirst: jest.fn().mockResolvedValue({ version: 2 }), create: jest.fn() },
      recordCorrectionRequest: {
        create: jest.fn().mockResolvedValue(request),
        findMany: jest.fn().mockResolvedValue([request]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      $executeRaw: jest.fn(),
    };
    audit = jest.fn();
    repository = new PhrRepository(
      { withContext: (_context: unknown, callback: (transaction: typeof tx) => unknown) => callback(tx) } as unknown as PrismaService,
      { logInTransaction: audit } as unknown as AuditService,
    );
  });

  it('persists the correction for the recorded author inbox and audits the request', async () => {
    const { id: _id, ...input } = request;
    await expect(repository.createCorrectionRequest({ userId: request.requestedByUserId }, input))
      .resolves.toEqual(request);
    expect(tx.recordCorrectionRequest.create).toHaveBeenCalledWith({ data: input });
    await expect(repository.findCorrectionRequests(authorContext, request.authorUserId)).resolves.toEqual([request]);
    expect(tx.recordCorrectionRequest.findMany).toHaveBeenCalledWith({
      where: { OR: [{ requestedByUserId: request.authorUserId }, { authorUserId: request.authorUserId }] },
      orderBy: { createdAt: 'desc' },
    });
    expect(audit).toHaveBeenCalledWith(tx, expect.objectContaining({
      actorUserId: request.requestedByUserId, actionCode: 'RECORD_CORRECTION_REQUESTED', resourceId: request.id,
    }));
  });

  it('preserves the original clinical version and queues FHIR before marking the correction approved', async () => {
    await repository.updateDocumentReference(current.id, { title: 'Corrected title' }, authorContext, {
      actorUserId: request.authorUserId,
      reason: 'Correct the document title', changeStatus: 'amended',
      correctionRequestId: request.id, expectedUpdatedAt: current.updatedAt,
    });
    expect(tx.recordVersion.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      version: 3, changeStatus: 'amended', changedByUserId: request.authorUserId,
      snapshot: expect.objectContaining({ title: current.title }),
    }) });
    expect(tx.recordVersion.create.mock.calls[0][0].data.snapshot).not.toHaveProperty('fileKey');
    expect(tx.$executeRaw).toHaveBeenCalledWith(
      expect.arrayContaining([expect.stringContaining('INSERT INTO "fhir_sync_outbox"')]),
      current.patientId, current.organizationId, 'DocumentReference', current.id, 'upsert',
    );
    expect(tx.$executeRaw.mock.invocationCallOrder[0])
      .toBeLessThan(tx.recordCorrectionRequest.updateMany.mock.invocationCallOrder[0]);
    expect(audit).toHaveBeenCalledWith(tx, expect.objectContaining({
      actorUserId: request.authorUserId, actionCode: 'RECORD_CORRECTION_AMENDED', resourceId: request.id,
    }));
  });

  it('audits a declined correction without writing a clinical version or enqueuing FHIR', async () => {
    await repository.declineCorrection(authorContext, request, 'The original title is accurate');
    expect(tx.recordCorrectionRequest.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: request.id, authorUserId: request.authorUserId, status: 'pending' }),
      data: expect.objectContaining({ status: 'rejected', reviewNote: 'The original title is accurate' }),
    }));
    expect(tx.recordVersion.create).not.toHaveBeenCalled();
    expect(tx.documentReference.update).not.toHaveBeenCalled();
    expect(tx.$executeRaw).not.toHaveBeenCalled();
    expect(audit).toHaveBeenCalledWith(tx, expect.objectContaining({
      actionCode: 'RECORD_CORRECTION_DECLINED', actorUserId: request.authorUserId,
    }));
  });
});
