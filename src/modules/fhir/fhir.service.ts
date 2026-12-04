import { Injectable, NotFoundException, ForbiddenException, Logger } from '@nestjs/common';
import { PhrRepository } from '../phr/phr.repository';
import { FhirRepository } from './fhir.repository';
import { HapiFhirClient } from './hapi-fhir.client';
import { ConsentService } from '../consent/consent.service';
import { ConsentRepository } from '../consent/consent.repository';
import { AuthenticatedUser } from 'src/common/decorators/current-user.decorator';
import { SYSTEM_ORGANIZATION_ID } from 'src/database/constants';
import { DbContext } from 'src/database/db-context';
import { ConsentDataType, ConsentGranteeType, ConsentPurpose } from '@prisma/client';
import {
  PatientMapper,
  ObservationMapper,
  EncounterMapper,
  ConditionMapper,
  DocumentReferenceMapper,
  BundleMapper,
} from './mappers';
import { FhirBundle, FhirResourceBase } from './types/fhir-r4.types';

@Injectable()
export class FhirService {
  private readonly logger = new Logger(FhirService.name);

  constructor(
    private readonly phrRepository: PhrRepository,
    private readonly fhirRepository: FhirRepository,
    private readonly hapiFhirClient: HapiFhirClient,
    private readonly consentService: ConsentService,
    private readonly consentRepository: ConsentRepository,
  ) {}

  /**
   * Builds an isolated DbContext for RLS multi-tenant execution.
   */
  private async resolveDbContext(
    user: AuthenticatedUser,
    targetPatientId?: string,
  ): Promise<DbContext> {
    let resolvedPatientId = user.patientId || undefined;
    if (!resolvedPatientId && user.roles?.includes('patient')) {
      const ownPatient = await this.phrRepository.findPatientByUserId(user.id);
      if (ownPatient) {
        resolvedPatientId = ownPatient.id;
      }
    }

    const ctx: DbContext = {
      userId: user.id,
      patientId: resolvedPatientId,
      practitionerId: user.practitionerId || undefined,
      organizationId: user.organizationIds?.[0] || undefined,
    };
    if (targetPatientId) {
      ctx.authorizedPatientIds = [targetPatientId];
    }
    return ctx;
  }

  private createDbContext(user: AuthenticatedUser, targetPatientId?: string): DbContext {
    const ctx: DbContext = {
      userId: user.id,
      patientId: user.patientId || undefined,
      practitionerId: user.practitionerId || undefined,
      organizationId: user.organizationIds?.[0] || undefined,
    };
    if (targetPatientId) {
      ctx.authorizedPatientIds = [targetPatientId];
    }
    return ctx;
  }

  /**
   * Verifies that the caller has active consent to access the patient's records.
   * If caller is the patient themselves, access is automatically granted.
   */
  async verifyClinicalAccess(
    user: AuthenticatedUser,
    targetPatientId: string,
    dataType: ConsentDataType = ConsentDataType.all,
    purpose: ConsentPurpose = ConsentPurpose.treatment,
  ): Promise<void> {
    // 1. Patient accessing their own record
    if (user.patientId && user.patientId === targetPatientId) {
      return;
    }

    const ownPatient = await this.phrRepository.findPatientByUserId(user.id);
    if (ownPatient && ownPatient.id === targetPatientId) {
      return;
    }

    // 2. Resolve approved Practitioner or verified Organization grantees
    const candidateGrantees: Array<{ granteeType: ConsentGranteeType; granteeId: string }> = [];

    const practitioner = await this.consentRepository.findPractitionerByUserId(user.id);
    if (practitioner && practitioner.verificationStatus === 'approved') {
      candidateGrantees.push({
        granteeType: ConsentGranteeType.practitioner,
        granteeId: practitioner.id,
      });
    } else if (!practitioner && user.practitionerId && user.practitionerVerificationStatus === 'approved') {
      candidateGrantees.push({
        granteeType: ConsentGranteeType.practitioner,
        granteeId: user.practitionerId,
      });
    }

    const memberships = await this.consentRepository.findUserOrganizationMemberships(user.id);
    for (const membership of memberships) {
      if (membership.organization?.status && membership.organization.status !== 'verified') {
        continue;
      }
      candidateGrantees.push({
        granteeType: ConsentGranteeType.organization,
        granteeId: membership.organizationId,
      });
    }

    if (candidateGrantees.length === 0) {
      throw new ForbiddenException(
        'User is neither the patient nor an administrator-approved practitioner or verified organization staff member',
      );
    }

    // 3. Verify Active Consent across all verified grantee identities
    for (const candidate of candidateGrantees) {
      const hasConsent = await this.consentService.hasActiveConsent({
        patientId: targetPatientId,
        granteeType: candidate.granteeType,
        granteeId: candidate.granteeId,
        dataType,
        purpose,
        actorUserId: user.id,
      });
      if (hasConsent) {
        return;
      }
    }

    const primaryGrantee = candidateGrantees[0].granteeId;
    this.logger.warn(
      `[SECURITY] Access denied to patient ${targetPatientId} for grantee ${primaryGrantee} (${dataType})`,
    );
    throw new ForbiddenException(
      'Access denied: Active, unexpired patient consent is required for clinical data access.',
    );
  }

  /**
   * Exports all consented clinical data for a patient as a standard FHIR R4 Bundle.
   */
  async exportPatientFhirBundle(
    callingUser: AuthenticatedUser,
    patientId: string,
  ): Promise<FhirBundle> {
    await this.verifyClinicalAccess(callingUser, patientId, ConsentDataType.all);

    const ctx = this.createDbContext(callingUser, patientId);
    const patient = await this.phrRepository.findPatientById(patientId, ctx);
    if (!patient) {
      throw new NotFoundException(`Patient with ID ${patientId} not found`);
    }

    const resources: FhirResourceBase[] = [];

    // 1. Patient Resource
    resources.push(PatientMapper.toFhir(patient));

    // 2. Encounters
    const encounters = await this.phrRepository.findEncounters(
      patientId,
      { page: 1, limit: 100 },
      ctx,
    );
    for (const enc of encounters.items) {
      resources.push(EncounterMapper.toFhir(enc));
    }

    // 3. Observations (Vitals / Lab Results)
    const observations = await this.phrRepository.findObservations(
      patientId,
      { page: 1, limit: 100 },
      ctx,
    );
    for (const obs of observations.items) {
      resources.push(ObservationMapper.toFhir(obs));
    }

    // 4. Conditions (Diagnoses)
    const conditions = await this.phrRepository.findConditions(
      patientId,
      { page: 1, limit: 100 },
      ctx,
    );
    for (const cond of conditions.items) {
      resources.push(ConditionMapper.toFhir(cond));
    }

    // 5. Document References (Reports / Summaries)
    const documents = await this.phrRepository.findDocumentReferences(
      patientId,
      { page: 1, limit: 100 },
      ctx,
    );
    for (const doc of documents.items) {
      resources.push(DocumentReferenceMapper.toFhir(doc));
    }

    return BundleMapper.createBundle(resources, 'collection', patientId);
  }

  /**
   * Exports a single FHIR resource by type and ID after verifying consent.
   */
  async exportSingleFhirResource(
    callingUser: AuthenticatedUser,
    resourceType: string,
    id: string,
  ): Promise<FhirResourceBase> {
    const normType = resourceType.toLowerCase();

    if (normType === 'patient') {
      await this.verifyClinicalAccess(callingUser, id, ConsentDataType.demographics);
      const ctx = this.createDbContext(callingUser, id);
      const patient = await this.phrRepository.findPatientById(id, ctx);
      if (!patient) throw new NotFoundException(`Patient with ID ${id} not found`);
      return PatientMapper.toFhir(patient);
    }

    if (normType === 'encounter') {
      const ctx = await this.resolveDbContext(callingUser);
      const encounter = await this.phrRepository.findEncounterById(id, ctx);
      if (!encounter) throw new NotFoundException(`Encounter with ID ${id} not found`);
      await this.verifyClinicalAccess(callingUser, encounter.patientId, ConsentDataType.encounters);
      return EncounterMapper.toFhir(encounter);
    }

    if (normType === 'observation') {
      const ctx = await this.resolveDbContext(callingUser);
      const observation = await this.phrRepository.findObservationById(id, ctx);
      if (!observation || !observation.isActive)
        throw new NotFoundException(`Observation with ID ${id} not found`);
      await this.verifyClinicalAccess(callingUser, observation.patientId, ConsentDataType.vitals);
      return ObservationMapper.toFhir(observation);
    }

    if (normType === 'condition') {
      const ctx = await this.resolveDbContext(callingUser);
      const condition = await this.phrRepository.findConditionById(id, ctx);
      if (!condition) throw new NotFoundException(`Condition with ID ${id} not found`);
      await this.verifyClinicalAccess(callingUser, condition.patientId, ConsentDataType.conditions);
      return ConditionMapper.toFhir(condition);
    }

    if (normType === 'documentreference') {
      const ctx = await this.resolveDbContext(callingUser);
      const doc = await this.phrRepository.findDocumentReferenceById(id, ctx);
      if (!doc) throw new NotFoundException(`DocumentReference with ID ${id} not found`);
      await this.verifyClinicalAccess(callingUser, doc.patientId, ConsentDataType.documents);
      return DocumentReferenceMapper.toFhir(doc);
    }

    throw new NotFoundException(`FHIR resource type ${resourceType} is not supported`);
  }

  /**
   * Synchronizes consented patient clinical data to the remote HAPI FHIR server
   * and records an immutable audit log in the local fhir_resources table.
   */
  async syncPatientToHapiFhir(
    callingUser: AuthenticatedUser,
    patientId: string,
    organizationId: string,
  ): Promise<{ syncedCount: number; errors: string[] }> {
    const bundle = await this.exportPatientFhirBundle(callingUser, patientId);
    let syncedCount = 0;
    const errors: string[] = [];

    if (!bundle.entry || bundle.entry.length === 0) {
      return { syncedCount: 0, errors: [] };
    }

    for (const entry of bundle.entry) {
      const resource = entry.resource;
      if (!resource || !resource.id) continue;

      try {
        // 1. Send to HAPI FHIR server via PUT
        await this.hapiFhirClient.putResource(resource);

        // 2. Record local version audit in fhir_resources table
        await this.fhirRepository.saveResource({
          organizationId,
          resourceType: resource.resourceType,
          resourceId: resource.id,
          patientId,
          json: resource as any,
        });

        syncedCount++;
      } catch (err: any) {
        this.logger.error(
          `Failed to sync ${resource.resourceType}/${resource.id} to HAPI FHIR: ${err.message}`,
        );
        errors.push(`${resource.resourceType}/${resource.id}: ${err.message}`);
      }
    }

    return { syncedCount, errors };
  }

  /**
   * Checks the live health of the remote HAPI FHIR server.
   */
  async checkHapiFhirHealth() {
    return this.hapiFhirClient.checkHealth();
  }
}
