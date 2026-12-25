import { ExecutionContext, ForbiddenException, BadRequestException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ScopesGuard } from '../../common/guards/scopes.guard';
import { FhirService } from './fhir.service';
import { ConsentAccessType, ConsentDataType, ConsentPurpose } from '@prisma/client';

describe('ScopesGuard & FhirService G4/G5 unit tests', () => {
  it('ScopesGuard allows interactive users and enforces scopes for api_client with OperationOutcome', () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(['fhir:write']),
    } as unknown as Reflector;
    const guard = new ScopesGuard(reflector);

    const interactiveCtx = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({ user: { id: 'u1', role: 'practitioner', roles: ['practitioner'] } }),
      }),
    } as unknown as ExecutionContext;
    expect(guard.canActivate(interactiveCtx)).toBe(true);

    const apiMissingCtx = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({
          user: { id: 'c1', role: 'api_client', roles: ['api_client'], scopes: ['fhir:read'] },
        }),
      }),
    } as unknown as ExecutionContext;
    expect(() => guard.canActivate(apiMissingCtx)).toThrow(ForbiddenException);

    const apiOkCtx = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({
          user: { id: 'c1', role: 'api_client', roles: ['api_client'], scopes: ['fhir:write'] },
        }),
      }),
    } as unknown as ExecutionContext;
    expect(guard.canActivate(apiOkCtx)).toBe(true);
  });

  it('ingestFhirResource returns OperationOutcome on invalid resourceType or missing subject', async () => {
    const service = new FhirService({} as any, {} as any, {} as any, {} as any, {} as any);
    const apiUser: any = { id: 'c1', role: 'api_client', roles: ['api_client'], organizationIds: ['org-1'] };

    await expect(service.ingestFhirResource(apiUser, 'Medication', {})).rejects.toThrow(BadRequestException);
    await expect(
      service.ingestFhirResource(apiUser, 'Observation', { resourceType: 'Condition' }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.ingestFhirResource(apiUser, 'Observation', { resourceType: 'Observation', subject: { reference: 'bad' } }),
    ).rejects.toThrow(BadRequestException);
  });

  it('ingestFhirResource checks active write consent and rejects with OperationOutcome when absent', async () => {
    const consentService = {
      hasActiveConsent: jest.fn().mockResolvedValue(false),
    };
    const consentRepo = {
      findPractitionerByUserId: jest.fn().mockResolvedValue(null),
      findUserOrganizationMemberships: jest.fn().mockResolvedValue([]),
    };
    const service = new FhirService({} as any, {} as any, {} as any, consentService as any, consentRepo as any);
    const apiUser: any = { id: 'c1', role: 'api_client', roles: ['api_client'], organizationIds: ['org-1'] };

    await expect(
      service.ingestFhirResource(apiUser, 'Observation', {
        resourceType: 'Observation',
        subject: { reference: 'Patient/11111111-1111-4111-8111-111111111111' },
      }),
    ).rejects.toThrow(ForbiddenException);

    expect(consentService.hasActiveConsent).toHaveBeenCalledWith(
      expect.objectContaining({
        dataType: ConsentDataType.vitals,
        purpose: ConsentPurpose.treatment,
        accessType: ConsentAccessType.write,
        bypassCache: true,
      }),
    );
  });

  it('processOutboxBatch records retry backoff and failure on HAPI error', async () => {
    const claimPendingOutboxBatch = jest.fn().mockResolvedValue([
      {
        id: 'ob-1',
        organizationId: 'org-1',
        resourceType: 'Observation',
        resourceId: 'res-1',
        patientId: 'pat-1',
        attempts: 0,
        maxAttempts: 5,
      },
    ]);
    const markOutboxRetryOrFailed = jest.fn().mockResolvedValue(undefined);
    const fhirRepo = { claimPendingOutboxBatch, markOutboxRetryOrFailed };
    const phrRepo = {
      findObservationById: jest.fn().mockResolvedValue({
        id: 'res-1',
        patientId: 'pat-1',
        status: 'final',
        category: 'vital_signs',
        code: '8867-4',
        codeDisplay: 'Heart rate',
        valueNumeric: 72,
        unit: '/min',
        isActive: true,
        effectiveTime: new Date('2026-12-25T00:00:00Z'),
      }),
    };
    const hapiClient = {
      putResource: jest.fn().mockRejectedValue(new Error('HAPI FHIR PUT failed (HTTP 404)')),
    };

    const service = new FhirService(phrRepo as any, fhirRepo as any, hapiClient as any, {} as any, {} as any);
    await service.processOutboxBatch();

    expect(hapiClient.putResource).toHaveBeenCalled();
    expect(markOutboxRetryOrFailed).toHaveBeenCalledWith(
      'ob-1',
      0,
      5,
      expect.stringContaining('HTTP 404'),
    );
  });
});
