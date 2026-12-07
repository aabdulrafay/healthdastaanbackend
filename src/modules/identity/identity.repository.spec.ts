import { Prisma } from '@prisma/client';
import { IdentityRepository } from './identity.repository';
import { PrismaService } from 'src/database/prisma.service';
import { MovableClinicalResourceType } from './dto';
import { queueFhirSyncInTx } from '../fhir/outbox.util';

const SRC_PATIENT = '11111111-1111-4111-8111-111111111111';
const TGT_PATIENT = '22222222-2222-4222-8222-222222222222';
const ORG_ID = '00000000-0000-4000-8000-000000000001';

function createMockModel(rows: Array<Record<string, any>> = []) {
  return {
    findMany: jest.fn().mockResolvedValue(rows),
    updateMany: jest.fn().mockResolvedValue({ count: rows.length }),
    findUnique: jest.fn().mockResolvedValue(rows[0] ?? null),
    update: jest.fn().mockResolvedValue(rows[0] ?? {}),
  };
}

describe('IdentityRepository (DEF-HIGH-25)', () => {
  let repo: IdentityRepository;

  beforeEach(() => {
    repo = new IdentityRepository({} as PrismaService);
  });

  it('transfers omitted patient tables, preserves Patient FHIR resource separately, and queues FHIR outbox', async () => {
    const mockTx: Record<string, any> = {
      patientContact: createMockModel(),
      medicationDoseLog: createMockModel(),
      encounter: createMockModel([{ id: 'enc-1', organizationId: ORG_ID }]),
      observation: createMockModel(),
      condition: createMockModel(),
      medicationRequest: createMockModel(),
      medicationStatement: createMockModel(),
      allergyIntolerance: createMockModel(),
      documentReference: createMockModel([{ id: 'doc-1', organizationId: ORG_ID }]),
      appointment: createMockModel([{ id: 'appt-1' }]),
      moodEntry: createMockModel(),
      assessment: createMockModel(),
      aiConversation: createMockModel(),
      carePlan: createMockModel(),
      recommendation: createMockModel([{ id: 'rec-1' }]),
      recommendationFeedback: createMockModel([{ id: 'rf-1' }]),
      patientEmbedding: createMockModel([{ id: 'emb-1' }]),
      immunization: createMockModel([{ id: 'imm-1' }]),
      procedure: createMockModel([{ id: 'proc-1' }]),
      extractionQueue: createMockModel([{ id: 'eq-1' }]),
      rating: createMockModel([{ id: 'rat-1' }]),
      reminder: createMockModel(),
      lifestyleLog: createMockModel(),
      fhirResource: {
        findMany: jest
          .fn()
          .mockResolvedValueOnce([{ id: 'fhir-obs-1' }])
          .mockResolvedValueOnce([{ id: 'fhir-pat-src-1' }]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      consent: {
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn(),
      },
      patient: {
        findMany: jest.fn().mockResolvedValue([
          { id: SRC_PATIENT, createdByOrganizationId: ORG_ID },
          { id: TGT_PATIENT, createdByOrganizationId: ORG_ID },
        ]),
      },
      $executeRaw: jest.fn().mockResolvedValue(1),
    };

    const res = await repo.reassignClinicalRecords(
      SRC_PATIENT,
      TGT_PATIENT,
      mockTx as unknown as Prisma.TransactionClient,
    );

    expect(res.counts.recommendationFeedbacks).toBe(1);
    expect(res.counts.patientEmbeddings).toBe(1);
    expect(res.counts.extractionQueueItems).toBe(1);
    expect(res.counts.ratings).toBe(1);
    expect(res.counts.fhirResources).toBe(1);
    expect(res.movedIds.recommendationFeedbacks).toEqual(['rf-1']);
    expect(res.movedIds.patientEmbeddings).toEqual(['emb-1']);
    expect(res.movedIds.extractionQueueItems).toEqual(['eq-1']);
    expect(res.movedIds.ratings).toEqual(['rat-1']);
    expect(res.movedIds.fhirResources).toEqual(['fhir-obs-1']);
    expect(res.supersededFhirPatientResourceIds).toEqual(['fhir-pat-src-1']);

    // Historical Patient FHIR snapshot is marked deleted on source rather than reassigned to target
    expect(mockTx.fhirResource.findMany).toHaveBeenNthCalledWith(1, {
      where: { patientId: SRC_PATIENT, resourceType: { not: 'Patient' } },
      select: { id: true },
    });
    expect(mockTx.fhirResource.updateMany).toHaveBeenNthCalledWith(2, {
      where: { id: { in: ['fhir-pat-src-1'] } },
      data: { isDeleted: true },
    });

    // Patient (2) + Encounter (1) + DocumentReference (1) outbox jobs enqueued
    expect(mockTx.$executeRaw).toHaveBeenCalledTimes(4);
  });

  it('reverses all reassigned tables, restores superseded Patient FHIR snapshot, and requeues outbox on undo', async () => {
    const mockTx: Record<string, any> = {
      encounter: createMockModel([{ id: 'enc-1', organizationId: ORG_ID }]),
      recommendationFeedback: createMockModel([{ id: 'rf-1' }]),
      patientEmbedding: createMockModel([{ id: 'emb-1' }]),
      extractionQueue: createMockModel([{ id: 'eq-1' }]),
      rating: createMockModel([{ id: 'rat-1' }]),
      fhirResource: createMockModel([{ id: 'fhir-obs-1' }]),
      patient: {
        findMany: jest.fn().mockResolvedValue([
          { id: SRC_PATIENT, createdByOrganizationId: ORG_ID },
          { id: TGT_PATIENT, createdByOrganizationId: ORG_ID },
        ]),
      },
      $executeRaw: jest.fn().mockResolvedValue(1),
    };

    const reversed = await repo.reverseClinicalRecords(
      TGT_PATIENT,
      SRC_PATIENT,
      {
        encounters: ['enc-1'],
        recommendationFeedbacks: ['rf-1'],
        patientEmbeddings: ['emb-1'],
        extractionQueueItems: ['eq-1'],
        ratings: ['rat-1'],
        fhirResources: ['fhir-obs-1'],
      },
      mockTx as unknown as Prisma.TransactionClient,
      [],
      ['fhir-pat-src-1'],
    );

    expect(reversed.recommendationFeedbacks).toBe(1);
    expect(reversed.patientEmbeddings).toBe(1);
    expect(reversed.extractionQueueItems).toBe(1);
    expect(reversed.ratings).toBe(1);
    expect(reversed.fhirResources).toBe(1);
    expect(mockTx.fhirResource.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['fhir-pat-src-1'] }, patientId: SRC_PATIENT },
      data: { isDeleted: false },
    });
    // 2 Patient resources + 1 Encounter restored
    expect(mockTx.$executeRaw).toHaveBeenCalledTimes(3);
  });

  it('propagates database errors cleanly instead of silently ignoring partial failures', async () => {
    const mockTx: Record<string, any> = {
      patientContact: createMockModel(),
      medicationDoseLog: createMockModel(),
      encounter: createMockModel(),
      observation: createMockModel(),
      condition: createMockModel(),
      medicationRequest: createMockModel(),
      medicationStatement: createMockModel(),
      allergyIntolerance: createMockModel(),
      documentReference: createMockModel(),
      appointment: createMockModel(),
      moodEntry: createMockModel(),
      assessment: createMockModel(),
      aiConversation: createMockModel(),
      carePlan: createMockModel(),
      recommendation: createMockModel(),
      recommendationFeedback: createMockModel(),
      patientEmbedding: createMockModel(),
      immunization: createMockModel(),
      procedure: createMockModel(),
      extractionQueue: {
        findMany: jest.fn().mockResolvedValue([{ id: 'eq-1' }]),
        updateMany: jest.fn().mockRejectedValue(new Error('DB write conflict on extraction_queue')),
      },
      rating: createMockModel(),
      reminder: createMockModel(),
      lifestyleLog: createMockModel(),
    };

    await expect(
      repo.reassignClinicalRecords(
        SRC_PATIENT,
        TGT_PATIENT,
        mockTx as unknown as Prisma.TransactionClient,
      ),
    ).rejects.toThrow('DB write conflict on extraction_queue');
  });

  it('cascades encounter move to immunizations, procedures, extractionQueue, fhirResource, and outbox', async () => {
    const encId = '33333333-3333-4333-8333-333333333333';
    const docId = '44444444-4444-4444-8444-444444444444';
    const mockTx: Record<string, any> = {
      encounter: {
        findUnique: jest.fn().mockResolvedValue({
          id: encId,
          patientId: SRC_PATIENT,
          organizationId: ORG_ID,
        }),
        update: jest.fn().mockResolvedValue({ id: encId, patientId: TGT_PATIENT }),
      },
      observation: createMockModel([]),
      condition: createMockModel([]),
      medicationRequest: createMockModel([]),
      documentReference: createMockModel([{ id: docId, organizationId: ORG_ID }]),
      immunization: createMockModel([{ id: 'imm-1' }]),
      procedure: createMockModel([{ id: 'proc-1' }]),
      extractionQueue: createMockModel([{ id: 'eq-doc-1' }]),
      fhirResource: createMockModel([]),
      $executeRaw: jest.fn().mockResolvedValue(1),
    };

    const res = await repo.moveClinicalRecord(
      SRC_PATIENT,
      TGT_PATIENT,
      MovableClinicalResourceType.encounter,
      encId,
      mockTx as unknown as Prisma.TransactionClient,
    );

    expect(res.primaryRecordMoved).toBe(true);
    expect(res.childRecordIdsMoved).toEqual({
      documentReferences: [docId],
      immunizations: ['imm-1'],
      procedures: ['proc-1'],
      extractionQueueItems: ['eq-doc-1'],
    });
    expect(mockTx.fhirResource.updateMany).toHaveBeenCalledWith({
      where: {
        patientId: SRC_PATIENT,
        resourceId: { in: [encId, docId] },
        resourceType: { not: 'Patient' },
      },
      data: { patientId: TGT_PATIENT },
    });
    // Encounter + DocumentReference queued in fhir_sync_outbox
    expect(mockTx.$executeRaw).toHaveBeenCalledTimes(2);
  });

  it('updates patient_id and organization_id on outbox conflict in queueFhirSyncInTx', async () => {
    const mockTx = { $executeRaw: jest.fn().mockResolvedValue(1) } as unknown as Prisma.TransactionClient;
    await queueFhirSyncInTx(mockTx, {
      patientId: TGT_PATIENT,
      organizationId: ORG_ID,
      resourceType: 'Observation',
      resourceId: '55555555-5555-4555-8555-555555555555',
    });

    const sqlTemplate = (mockTx.$executeRaw as jest.Mock).mock.calls[0][0].join('');
    expect(sqlTemplate).toContain('"patient_id" = EXCLUDED."patient_id"');
    expect(sqlTemplate).toContain('"organization_id" = EXCLUDED."organization_id"');
  });
});
