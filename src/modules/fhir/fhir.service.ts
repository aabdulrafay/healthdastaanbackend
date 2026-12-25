import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import { queueFhirSyncInTx } from './outbox.util';
import { PhrRepository } from '../phr/phr.repository';
import { FhirRepository } from './fhir.repository';
import { HapiFhirClient } from './hapi-fhir.client';
import { ConsentService } from '../consent/consent.service';
import { ConsentRepository } from '../consent/consent.repository';
import { AuthenticatedUser } from 'src/common/decorators/current-user.decorator';
import { SYSTEM_ORGANIZATION_ID } from 'src/database/constants';
import { DbContext } from 'src/database/db-context';
import {
  ConsentAccessType,
  ConsentDataType,
  ConsentGranteeType,
  ConsentPurpose,
} from '@prisma/client';
import {
  PatientMapper,
  ObservationMapper,
  EncounterMapper,
  ConditionMapper,
  DocumentReferenceMapper,
  AllergyIntoleranceMapper,
  MedicationStatementMapper,
  MedicationRequestMapper,
  BundleMapper,
} from './mappers';
import { FhirBundle, FhirResourceBase } from './types/fhir-r4.types';

const ALLOWED_SINGLE_RESOURCE_TYPES = new Set([
  'patient',
  'observation',
  'condition',
  'allergyintolerance',
  'medicationstatement',
  'medicationrequest',
  'encounter',
  'documentreference',
]);

@Injectable()
export class FhirService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(FhirService.name);
  private outboxTimer: NodeJS.Timeout | null = null;
  private isProcessingOutbox = false;

  constructor(
    private readonly phrRepository: PhrRepository,
    private readonly fhirRepository: FhirRepository,
    private readonly hapiFhirClient: HapiFhirClient,
    private readonly consentService: ConsentService,
    private readonly consentRepository: ConsentRepository,
  ) {}

  onModuleInit() {
    if (process.env.NODE_ENV !== 'test') {
      this.outboxTimer = setInterval(() => {
        void this.processOutboxBatch().catch((err) => {
          this.logger.warn(`Outbox worker tick failed: ${err?.message || err}`);
        });
      }, 15_000);
      this.outboxTimer.unref();
    }
  }

  onModuleDestroy() {
    if (this.outboxTimer) {
      clearInterval(this.outboxTimer);
      this.outboxTimer = null;
    }
  }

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
  private async resolveGranteeCandidates(
    user: AuthenticatedUser,
  ): Promise<Array<{ granteeType: ConsentGranteeType; granteeId: string }>> {
    const candidateGrantees: Array<{ granteeType: ConsentGranteeType; granteeId: string }> = [];

    const practitioner = await this.consentRepository.findPractitionerByUserId(user.id);
    if (practitioner && practitioner.verificationStatus === 'approved') {
      candidateGrantees.push({
        granteeType: ConsentGranteeType.practitioner,
        granteeId: practitioner.id,
      });
    } else if (
      !practitioner &&
      user.practitionerId &&
      user.practitionerVerificationStatus === 'approved'
    ) {
      candidateGrantees.push({
        granteeType: ConsentGranteeType.practitioner,
        granteeId: user.practitionerId,
      });
    }

    const memberships = await this.consentRepository.findUserOrganizationMemberships(user.id);
    for (const membership of memberships) {
      if (
        (membership.organization?.status && membership.organization.status !== 'verified') ||
        membership.staffRole === 'front_desk'
      ) {
        continue;
      }
      candidateGrantees.push({
        granteeType: ConsentGranteeType.organization,
        granteeId: membership.organizationId,
      });
    }

    const isApiClient =
      user.role === 'api_client' ||
      user.activeRole === 'api_client' ||
      (Array.isArray(user.roles) && user.roles.includes('api_client'));
    if (isApiClient && Array.isArray(user.organizationIds)) {
      for (const orgId of user.organizationIds) {
        if (!candidateGrantees.some((c) => c.granteeType === ConsentGranteeType.organization && c.granteeId === orgId)) {
          candidateGrantees.push({
            granteeType: ConsentGranteeType.organization,
            granteeId: orgId,
          });
        }
      }
    }

    return candidateGrantees;
  }

  /**
   * Verifies that the caller has active READ consent to access the patient's records.
   * If caller is the patient themselves, access is automatically granted.
   */
  async verifyClinicalAccess(
    user: AuthenticatedUser,
    targetPatientId: string,
    dataType: ConsentDataType = ConsentDataType.all,
    purpose: ConsentPurpose = ConsentPurpose.treatment,
    options?: { audit?: boolean; bypassCache?: boolean },
  ): Promise<void> {
    // 1. Patient accessing their own record
    if (user.patientId && user.patientId === targetPatientId) {
      return;
    }

    if (user.role !== 'api_client') {
      const ownPatient = await this.phrRepository.findPatientByUserId(user.id);
      if (ownPatient && ownPatient.id === targetPatientId) {
        return;
      }
    }

    // 2. Resolve approved Practitioner or verified Organization grantees
    const candidateGrantees = await this.resolveGranteeCandidates(user);

    if (candidateGrantees.length === 0) {
      throw new ForbiddenException(
        'User is neither the patient nor an administrator-approved practitioner or verified organization staff member',
      );
    }

    const isApiClient =
      user.role === 'api_client' ||
      user.activeRole === 'api_client' ||
      (Array.isArray(user.roles) && user.roles.includes('api_client'));

    // 3. Verify Active READ Consent across all verified grantee identities
    for (const candidate of candidateGrantees) {
      const hasConsent = await this.consentService.hasActiveConsent({
        patientId: targetPatientId,
        granteeType: candidate.granteeType,
        granteeId: candidate.granteeId,
        dataType,
        purpose,
        accessType: ConsentAccessType.read,
        actorUserId: isApiClient ? undefined : user.id,
        audit: options?.audit,
        bypassCache: options?.bypassCache ?? true,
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
      'Access denied: Active, unexpired patient read consent is required for clinical data access.',
    );
  }

  private async hasReadConsentForType(
    candidates: Array<{ granteeType: ConsentGranteeType; granteeId: string }>,
    userId: string,
    patientId: string,
    dataType: ConsentDataType,
    purpose: ConsentPurpose,
  ): Promise<boolean> {
    for (const candidate of candidates) {
      const ok = await this.consentService.hasActiveConsent({
        patientId,
        granteeType: candidate.granteeType,
        granteeId: candidate.granteeId,
        dataType,
        purpose,
        accessType: ConsentAccessType.read,
        actorUserId: userId,
        audit: false,
        bypassCache: true,
      });
      if (ok) return true;
    }
    return false;
  }

  /**
   * Patient self-export: GET /v1/fhir/me/$everything (UC-11).
   */
  async exportMyFhirBundle(callingUser: AuthenticatedUser): Promise<FhirBundle> {
    let patientId = callingUser.patientId || undefined;
    if (!patientId) {
      const ownPatient = await this.phrRepository.findPatientByUserId(callingUser.id);
      if (!ownPatient) {
        throw new NotFoundException('Patient profile not found for this user account');
      }
      patientId = ownPatient.id;
    }

    const ctx: DbContext = { userId: callingUser.id, patientId };
    const patient = await this.phrRepository.findPatientById(patientId, ctx);
    if (!patient) {
      throw new NotFoundException(`Patient with ID ${patientId} not found`);
    }

    const resources: FhirResourceBase[] = [PatientMapper.toFhir(patient)];

    const [encounters, observations, conditions, allergies, medStatements, medRequests, documents] =
      await Promise.all([
        this.phrRepository.findEncounters(patientId, { page: 1, limit: 100 }, ctx),
        this.phrRepository.findObservations(patientId, { page: 1, limit: 100 }, ctx),
        this.phrRepository.findConditions(patientId, { page: 1, limit: 100 }, ctx),
        this.phrRepository.findAllergies(patientId, { page: 1, limit: 100 }, ctx),
        this.phrRepository.findMedicationStatements(patientId, { page: 1, limit: 100 }, ctx),
        this.phrRepository.findMedicationRequests(patientId, { page: 1, limit: 100 }, ctx),
        this.phrRepository.findDocumentReferences(patientId, { page: 1, limit: 100 }, ctx),
      ]);

    for (const enc of encounters.items) resources.push(EncounterMapper.toFhir(enc));
    for (const obs of observations.items) resources.push(ObservationMapper.toFhir(obs));
    for (const cond of conditions.items) resources.push(ConditionMapper.toFhir(cond));
    for (const allergy of allergies.items) resources.push(AllergyIntoleranceMapper.toFhir(allergy));
    for (const ms of medStatements.items) resources.push(MedicationStatementMapper.toFhir(ms));
    for (const mr of medRequests.items) resources.push(MedicationRequestMapper.toFhir(mr));
    for (const doc of documents.items) resources.push(DocumentReferenceMapper.toFhir(doc));

    return BundleMapper.createBundle(resources, 'collection', patientId);
  }

  /**
   * Exports consented clinical data for a patient as a standard FHIR R4 Bundle.
   * For practitioner/org_staff, requires active READ consent for purpose=treatment and
   * includes only consented data types.
   */
  async exportPatientFhirBundle(
    callingUser: AuthenticatedUser,
    patientId: string,
  ): Promise<FhirBundle> {
    const candidates = await this.resolveGranteeCandidates(callingUser);
    if (candidates.length === 0) {
      const ownPatient = await this.phrRepository.findPatientByUserId(callingUser.id);
      if (ownPatient && ownPatient.id === patientId) {
        return this.exportMyFhirBundle(callingUser);
      }
      throw new ForbiddenException(
        'Access denied: Approved practitioner or verified organization staff membership is required.',
      );
    }

    const purpose = ConsentPurpose.treatment;
    const typesToCheck: ConsentDataType[] = [
      ConsentDataType.demographics,
      ConsentDataType.encounters,
      ConsentDataType.vitals,
      ConsentDataType.labs,
      ConsentDataType.conditions,
      ConsentDataType.allergies,
      ConsentDataType.medications,
      ConsentDataType.documents,
    ];

    const grantedTypes = new Set<ConsentDataType>();
    for (const dt of typesToCheck) {
      const ok = await this.hasReadConsentForType(
        candidates,
        callingUser.id,
        patientId,
        dt,
        purpose,
      );
      if (ok) grantedTypes.add(dt);
    }

    if (grantedTypes.size === 0) {
      await this.consentService.hasActiveConsent({
        patientId,
        granteeType: candidates[0].granteeType,
        granteeId: candidates[0].granteeId,
        dataType: ConsentDataType.all,
        purpose,
        accessType: ConsentAccessType.read,
        actorUserId: callingUser.id,
        audit: true,
        bypassCache: true,
      });
      throw new ForbiddenException(
        'Access denied: Active, unexpired patient read consent for treatment is required.',
      );
    }

    await this.consentService.hasActiveConsent({
      patientId,
      granteeType: candidates[0].granteeType,
      granteeId: candidates[0].granteeId,
      dataType: Array.from(grantedTypes)[0],
      purpose,
      accessType: ConsentAccessType.read,
      actorUserId: callingUser.id,
      audit: true,
      bypassCache: true,
    });

    const ctx = this.createDbContext(callingUser, patientId);
    const patient = await this.phrRepository.findPatientById(patientId, ctx);
    if (!patient) {
      throw new NotFoundException(`Patient with ID ${patientId} not found`);
    }

    const resources: FhirResourceBase[] = [PatientMapper.toFhir(patient)];

    if (grantedTypes.has(ConsentDataType.encounters)) {
      const encounters = await this.phrRepository.findEncounters(
        patientId,
        { page: 1, limit: 100 },
        ctx,
      );
      for (const enc of encounters.items) resources.push(EncounterMapper.toFhir(enc));
    }

    if (grantedTypes.has(ConsentDataType.vitals) || grantedTypes.has(ConsentDataType.labs)) {
      const observations = await this.phrRepository.findObservations(
        patientId,
        { page: 1, limit: 100 },
        ctx,
      );
      for (const obs of observations.items) {
        const isLab = obs.category === 'laboratory';
        if (
          (isLab && grantedTypes.has(ConsentDataType.labs)) ||
          (!isLab && grantedTypes.has(ConsentDataType.vitals))
        ) {
          resources.push(ObservationMapper.toFhir(obs));
        }
      }
    }

    if (grantedTypes.has(ConsentDataType.conditions)) {
      const conditions = await this.phrRepository.findConditions(
        patientId,
        { page: 1, limit: 100 },
        ctx,
      );
      for (const cond of conditions.items) resources.push(ConditionMapper.toFhir(cond));
    }

    if (grantedTypes.has(ConsentDataType.allergies)) {
      const allergies = await this.phrRepository.findAllergies(
        patientId,
        { page: 1, limit: 100 },
        ctx,
      );
      for (const allergy of allergies.items) {
        resources.push(AllergyIntoleranceMapper.toFhir(allergy));
      }
    }

    if (grantedTypes.has(ConsentDataType.medications)) {
      const [medStatements, medRequests] = await Promise.all([
        this.phrRepository.findMedicationStatements(patientId, { page: 1, limit: 100 }, ctx),
        this.phrRepository.findMedicationRequests(patientId, { page: 1, limit: 100 }, ctx),
      ]);
      for (const ms of medStatements.items) {
        resources.push(MedicationStatementMapper.toFhir(ms));
      }
      for (const mr of medRequests.items) {
        resources.push(MedicationRequestMapper.toFhir(mr));
      }
    }

    if (grantedTypes.has(ConsentDataType.documents)) {
      const documents = await this.phrRepository.findDocumentReferences(
        patientId,
        { page: 1, limit: 100 },
        ctx,
      );
      for (const doc of documents.items) resources.push(DocumentReferenceMapper.toFhir(doc));
    }

    // Pre-disclosure recheck: ensure consent was not withdrawn while queries were in progress
    let stillAuthorized = false;
    for (const dt of grantedTypes) {
      if (await this.hasReadConsentForType(candidates, callingUser.id, patientId, dt, purpose)) {
        stillAuthorized = true;
        break;
      }
    }
    if (!stillAuthorized) {
      throw new ForbiddenException(
        'Access denied: Consent was withdrawn or expired before clinical disclosure.',
      );
    }

    return BundleMapper.createBundle(resources, 'collection', patientId);
  }

  /**
   * Exports a single FHIR resource by type and ID after verifying READ consent.
   * Allows only: Patient, Observation, Condition, AllergyIntolerance,
   * MedicationStatement, MedicationRequest, Encounter, DocumentReference.
   */
  async exportSingleFhirResource(
    callingUser: AuthenticatedUser,
    resourceType: string,
    id: string,
  ): Promise<FhirResourceBase> {
    const normType = resourceType.toLowerCase();
    if (!ALLOWED_SINGLE_RESOURCE_TYPES.has(normType)) {
      throw new NotFoundException(`FHIR resource type ${resourceType} is not supported`);
    }

    if (normType === 'patient') {
      await this.verifyClinicalAccess(callingUser, id, ConsentDataType.demographics);
      const ctx = await this.resolveDbContext(callingUser, id);
      const patient = await this.phrRepository.findPatientById(id, ctx);
      if (!patient) throw new NotFoundException(`Patient with ID ${id} not found`);
      return PatientMapper.toFhir(patient);
    }

    const ctx = {
      ...(await this.resolveDbContext(callingUser)),
      systemContext: true,
      identityCorrection: true,
    };

    if (normType === 'encounter') {
      const encounter = await this.phrRepository.findEncounterById(id, ctx);
      if (!encounter) throw new NotFoundException(`Encounter with ID ${id} not found`);
      await this.verifyClinicalAccess(callingUser, encounter.patientId, ConsentDataType.encounters);
      return EncounterMapper.toFhir(encounter);
    }

    if (normType === 'observation') {
      const observation = await this.phrRepository.findObservationById(id, ctx);
      if (!observation || !observation.isActive)
        throw new NotFoundException(`Observation with ID ${id} not found`);
      const dt =
        observation.category === 'laboratory' ? ConsentDataType.labs : ConsentDataType.vitals;
      await this.verifyClinicalAccess(callingUser, observation.patientId, dt);
      return ObservationMapper.toFhir(observation);
    }

    if (normType === 'condition') {
      const condition = await this.phrRepository.findConditionById(id, ctx);
      if (!condition) throw new NotFoundException(`Condition with ID ${id} not found`);
      await this.verifyClinicalAccess(callingUser, condition.patientId, ConsentDataType.conditions);
      return ConditionMapper.toFhir(condition);
    }

    if (normType === 'allergyintolerance') {
      const allergy = await this.phrRepository.findAllergyById(id, ctx);
      if (!allergy) throw new NotFoundException(`AllergyIntolerance with ID ${id} not found`);
      await this.verifyClinicalAccess(callingUser, allergy.patientId, ConsentDataType.allergies);
      return AllergyIntoleranceMapper.toFhir(allergy);
    }

    if (normType === 'medicationstatement') {
      const stmt = await this.phrRepository.findMedicationStatementById(id, ctx);
      if (!stmt) throw new NotFoundException(`MedicationStatement with ID ${id} not found`);
      await this.verifyClinicalAccess(callingUser, stmt.patientId, ConsentDataType.medications);
      return MedicationStatementMapper.toFhir(stmt);
    }

    if (normType === 'medicationrequest') {
      const reqRecord = await this.phrRepository.findMedicationRequestById(id, ctx);
      if (!reqRecord) throw new NotFoundException(`MedicationRequest with ID ${id} not found`);
      await this.verifyClinicalAccess(callingUser, reqRecord.patientId, ConsentDataType.medications);
      return MedicationRequestMapper.toFhir(reqRecord);
    }

    const doc = await this.phrRepository.findDocumentReferenceById(id, ctx);
    if (!doc) throw new NotFoundException(`DocumentReference with ID ${id} not found`);
    await this.verifyClinicalAccess(callingUser, doc.patientId, ConsentDataType.documents);
    return DocumentReferenceMapper.toFhir(doc);
  }

  /**
   * Processes pending entries from the `fhir_sync_outbox` table with atomic claiming
   * and exponential backoff retries. Ensures a record is never pushed twice.
   */
  async processOutboxBatch(
    limit = 20,
  ): Promise<{ processed: number; synced: number; failed: number }> {
    if (this.isProcessingOutbox) {
      return { processed: 0, synced: 0, failed: 0 };
    }

    this.isProcessingOutbox = true;
    let processed = 0;
    let synced = 0;
    let failed = 0;

    try {
      const batch = await this.fhirRepository.claimPendingOutboxBatch(limit);
      for (const row of batch) {
        processed++;
        try {
          const resource = await this.buildFhirResourceForOutbox(
            row.resourceType,
            row.resourceId,
            row.patientId,
            row.organizationId,
          );
          if (!resource) {
            await this.fhirRepository.markOutboxSynced(row.id);
            synced++;
            continue;
          }

          await this.hapiFhirClient.putResource(resource);
          await this.fhirRepository.saveResource({
            organizationId: row.organizationId,
            resourceType: resource.resourceType,
            resourceId: row.resourceId,
            patientId: row.patientId,
            json: resource as any,
          });
          await this.fhirRepository.markOutboxSynced(row.id);
          synced++;
        } catch (err: any) {
          failed++;
          await this.fhirRepository.markOutboxRetryOrFailed(
            row.id,
            row.attempts,
            row.maxAttempts,
            err?.message || 'Unknown HAPI FHIR sync error',
          );
        }
      }
      return { processed, synced, failed };
    } finally {
      this.isProcessingOutbox = false;
    }
  }

  private async buildFhirResourceForOutbox(
    resourceType: string,
    resourceId: string,
    patientId: string,
    organizationId: string,
  ): Promise<FhirResourceBase | null> {
    const sysCtx: DbContext = {
      systemContext: true,
      isAdmin: true,
      patientId,
      organizationId,
    };

    switch (resourceType) {
      case 'Patient': {
        const p = await this.phrRepository.findPatientById(resourceId, sysCtx);
        return p ? PatientMapper.toFhir(p) : null;
      }
      case 'Observation': {
        const obs = await this.phrRepository.findObservationById(resourceId, sysCtx);
        return obs ? ObservationMapper.toFhir(obs) : null;
      }
      case 'Condition': {
        const cond = await this.phrRepository.findConditionById(resourceId, sysCtx);
        return cond ? ConditionMapper.toFhir(cond) : null;
      }
      case 'AllergyIntolerance': {
        const allergy = await this.phrRepository.findAllergyById(resourceId, sysCtx);
        return allergy ? AllergyIntoleranceMapper.toFhir(allergy) : null;
      }
      case 'MedicationStatement': {
        const ms = await this.phrRepository.findMedicationStatementById(resourceId, sysCtx);
        return ms ? MedicationStatementMapper.toFhir(ms) : null;
      }
      case 'MedicationRequest': {
        const mr = await this.phrRepository.findMedicationRequestById(resourceId, sysCtx);
        return mr ? MedicationRequestMapper.toFhir(mr) : null;
      }
      case 'Encounter': {
        const enc = await this.phrRepository.findEncounterById(resourceId, sysCtx);
        return enc ? EncounterMapper.toFhir(enc) : null;
      }
      case 'DocumentReference': {
        const doc = await this.phrRepository.findDocumentReferenceById(resourceId, sysCtx);
        return doc ? DocumentReferenceMapper.toFhir(doc) : null;
      }
      default:
        return null;
    }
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

  private operationOutcomeError(code: 'invalid' | 'forbidden' | 'not-found', diagnostics: string, errorCode: string) {
    return {
      resourceType: 'OperationOutcome',
      issue: [{ severity: 'error', code, diagnostics }],
      errorCode,
      message: diagnostics,
    };
  }

  async ingestFhirResource(
    callingUser: AuthenticatedUser,
    resourceTypeParam: string,
    payload: Record<string, any>,
  ): Promise<FhirResourceBase> {
    const supportedWriteTypes = ['Observation', 'Condition', 'AllergyIntolerance', 'MedicationStatement', 'DocumentReference'];
    const matchedType = supportedWriteTypes.find((t) => t.toLowerCase() === resourceTypeParam.toLowerCase());
    if (!matchedType) {
      throw new BadRequestException(
        this.operationOutcomeError('invalid', `Unsupported FHIR resourceType '${resourceTypeParam}' for ingestion`, 'FHIR_VALIDATION_ERROR'),
      );
    }

    if (!payload || typeof payload !== 'object' || payload.resourceType !== matchedType) {
      throw new BadRequestException(
        this.operationOutcomeError('invalid', `Payload resourceType must equal '${matchedType}'`, 'FHIR_VALIDATION_ERROR'),
      );
    }

    const ref = typeof payload.subject?.reference === 'string' ? payload.subject.reference.trim() : '';
    const refMatch = /^Patient\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(ref);
    if (!refMatch) {
      throw new BadRequestException(
        this.operationOutcomeError('invalid', `subject.reference must be 'Patient/<uuid>'`, 'FHIR_VALIDATION_ERROR'),
      );
    }
    const patientId = refMatch[1];

    const candidates = await this.resolveGranteeCandidates(callingUser);
    const orgCandidate = candidates.find((c) => c.granteeType === ConsentGranteeType.organization);
    if (!orgCandidate) {
      throw new ForbiddenException(
        this.operationOutcomeError('forbidden', 'Verified organization or API client credentials required', 'FORBIDDEN'),
      );
    }
    const organizationId = orgCandidate.granteeId;

    const dataTypeMap: Record<string, ConsentDataType> = {
      Observation: payload.category?.[0]?.coding?.[0]?.code === 'laboratory' ? ConsentDataType.labs : ConsentDataType.vitals,
      Condition: ConsentDataType.conditions,
      AllergyIntolerance: ConsentDataType.allergies,
      MedicationStatement: ConsentDataType.medications,
      DocumentReference: ConsentDataType.documents,
    };
    const requiredDataType = dataTypeMap[matchedType];

    const isApiClient =
      callingUser.role === 'api_client' ||
      callingUser.activeRole === 'api_client' ||
      (Array.isArray(callingUser.roles) && callingUser.roles.includes('api_client'));

    let hasWriteConsent = false;
    for (const candidate of candidates) {
      const ok = await this.consentService.hasActiveConsent({
        patientId,
        granteeType: candidate.granteeType,
        granteeId: candidate.granteeId,
        dataType: requiredDataType,
        purpose: ConsentPurpose.treatment,
        accessType: ConsentAccessType.write,
        actorUserId: isApiClient ? undefined : callingUser.id,
        audit: true,
        bypassCache: true,
      });
      if (ok) {
        hasWriteConsent = true;
        break;
      }
    }

    if (!hasWriteConsent) {
      throw new ForbiddenException(
        this.operationOutcomeError(
          'forbidden',
          `Active write consent for '${requiredDataType}' is missing, expired, or revoked`,
          'CONSENT_REQUIRED',
        ),
      );
    }

    const prisma = this.phrRepository['prisma'];
    const patient = await prisma.withContext({ systemContext: true }, (tx: any) =>
      tx.patient.findUnique({ where: { id: patientId } }),
    );
    if (!patient) {
      throw new NotFoundException(
        this.operationOutcomeError('not-found', `Patient '${patientId}' not found`, 'NOT_FOUND'),
      );
    }

    const ctx: DbContext = {
      userId: callingUser.id,
      patientId,
      organizationId,
      authorizedPatientIds: [patientId],
      systemContext: true,
    };

    if (matchedType === 'Observation') {
      const coding = payload.code?.coding?.[0];
      if (!coding?.code || !coding?.display) {
        throw new BadRequestException(
          this.operationOutcomeError('invalid', 'Observation requires code.coding[0].code and display', 'FHIR_VALIDATION_ERROR'),
        );
      }
      const valNum = payload.valueQuantity?.value;
      const valStr = payload.valueString;
      if (valNum === undefined && !valStr && !Array.isArray(payload.component)) {
        throw new BadRequestException(
          this.operationOutcomeError('invalid', 'Observation requires valueQuantity, valueString, or component', 'FHIR_VALIDATION_ERROR'),
        );
      }
      return prisma.withContext(ctx, async (tx: any) => {
        const created = await tx.observation.create({
          data: {
            patientId,
            organizationId,
            status: 'final',
            category: payload.category?.[0]?.coding?.[0]?.code === 'laboratory' ? 'laboratory' : 'vital_signs',
            code: String(coding.code),
            codeSystem: coding.system || 'http://loinc.org',
            codeDisplay: String(coding.display),
            valueNumeric: valNum !== undefined ? Number(valNum) : null,
            valueString: valStr ? String(valStr) : null,
            unit: payload.valueQuantity?.unit || null,
            unitCode: payload.valueQuantity?.code || null,
            effectiveTime: payload.effectiveDateTime ? new Date(payload.effectiveDateTime) : new Date(),
            sourceSystem: 'fhir_api',
          },
        });
        await queueFhirSyncInTx(tx, {
          organizationId,
          resourceType: 'Observation',
          resourceId: created.id,
          patientId,
        });
        return ObservationMapper.toFhir(created);
      });
    }

    if (matchedType === 'Condition') {
      const coding = payload.code?.coding?.[0];
      const display = coding?.display || payload.code?.text;
      if (!coding?.code || !display) {
        throw new BadRequestException(
          this.operationOutcomeError('invalid', 'Condition requires code.coding[0].code and display', 'FHIR_VALIDATION_ERROR'),
        );
      }
      return prisma.withContext(ctx, async (tx: any) => {
        const created = await tx.condition.create({
          data: {
            patientId,
            organizationId,
            code: String(coding.code),
            codeSystem: coding.system || 'http://hl7.org/fhir/sid/icd-10',
            codeDisplay: String(display),
            clinicalStatus: payload.clinicalStatus?.coding?.[0]?.code || 'active',
            verificationStatus: payload.verificationStatus?.coding?.[0]?.code || 'confirmed',
            onsetDate: payload.onsetDateTime ? new Date(payload.onsetDateTime) : new Date(),
            sourceSystem: 'fhir_api',
          },
        });
        await queueFhirSyncInTx(tx, {
          organizationId,
          resourceType: 'Condition',
          resourceId: created.id,
          patientId,
        });
        return ConditionMapper.toFhir(created);
      });
    }

    if (matchedType === 'AllergyIntolerance') {
      const coding = payload.code?.coding?.[0];
      const substance = coding?.display || payload.code?.text;
      if (!substance) {
        throw new BadRequestException(
          this.operationOutcomeError('invalid', 'AllergyIntolerance requires code.coding[0].display or code.text', 'FHIR_VALIDATION_ERROR'),
        );
      }
      return prisma.withContext(ctx, async (tx: any) => {
        const created = await tx.allergyIntolerance.create({
          data: {
            patientId,
            organizationId,
            substance: String(substance),
            code: coding?.code ? String(coding.code) : null,
            codeSystem: coding?.system || null,
            clinicalStatus: payload.clinicalStatus?.coding?.[0]?.code || 'active',
            verificationStatus: 'confirmed',
            criticality: payload.criticality === 'high' ? 'high' : 'low',
            reaction: payload.reaction?.[0]?.manifestation?.[0]?.text || null,
            sourceSystem: 'fhir_api',
          },
        });
        await queueFhirSyncInTx(tx, {
          organizationId,
          resourceType: 'AllergyIntolerance',
          resourceId: created.id,
          patientId,
        });
        return AllergyIntoleranceMapper.toFhir(created);
      });
    }

    if (matchedType === 'MedicationStatement') {
      const medText =
        payload.medicationCodeableConcept?.coding?.[0]?.display ||
        payload.medicationCodeableConcept?.text;
      if (!medText) {
        throw new BadRequestException(
          this.operationOutcomeError('invalid', 'MedicationStatement requires medicationCodeableConcept.text or coding[0].display', 'FHIR_VALIDATION_ERROR'),
        );
      }
      return prisma.withContext(ctx, async (tx: any) => {
        const created = await tx.medicationStatement.create({
          data: {
            patientId,
            organizationId,
            medicationName: String(medText),
            code: payload.medicationCodeableConcept?.coding?.[0]?.code || null,
            codeSystem: payload.medicationCodeableConcept?.coding?.[0]?.system || null,
            status: payload.status || 'active',
            dosageText: payload.dosage?.[0]?.text || null,
            effectiveStart: payload.effectiveDateTime ? new Date(payload.effectiveDateTime) : new Date(),
            sourceSystem: 'fhir_api',
          },
        });
        await queueFhirSyncInTx(tx, {
          organizationId,
          resourceType: 'MedicationStatement',
          resourceId: created.id,
          patientId,
        });
        return MedicationStatementMapper.toFhir(created);
      });
    }

    // DocumentReference
    const attachment = payload.content?.[0]?.attachment;
    if (!attachment?.contentType || !attachment?.url) {
      throw new BadRequestException(
        this.operationOutcomeError('invalid', 'DocumentReference requires content[0].attachment.contentType and url', 'FHIR_VALIDATION_ERROR'),
      );
    }
    return prisma.withContext(ctx, async (tx: any) => {
      const created = await tx.documentReference.create({
        data: {
          patientId,
          organizationId,
          docType: payload.type?.coding?.[0]?.code || 'clinical_note',
          title: payload.description || attachment.title || 'External Document',
          contentType: String(attachment.contentType),
          storageKey: String(attachment.url),
          sizeBytes: attachment.size ? Number(attachment.size) : 0,
          sourceSystem: 'fhir_api',
        },
      });
      await queueFhirSyncInTx(tx, {
        organizationId,
        resourceType: 'DocumentReference',
        resourceId: created.id,
        patientId,
      });
      return DocumentReferenceMapper.toFhir(created);
    });
  }
}
