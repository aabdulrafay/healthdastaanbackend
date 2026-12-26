import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  ServiceUnavailableException,
  InternalServerErrorException,
  Logger,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { createValidationException, isValidIsoAlpha2, normalizeCnic } from 'src/common/validators';
import { PhrRepository, RecordVersionMetadata } from './phr.repository';
import { QueryTimelineDto } from './dto/timeline.dto';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser } from 'src/common/decorators/current-user.decorator';
import { SYSTEM_ORGANIZATION_ID } from 'src/database/constants';
import { DbContext } from 'src/database/db-context';
import { FileUploadValidator } from 'src/common/validators/file-upload.validator';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { streamPrivateObject } from '../../common/utils/private-object-stream';
import { Readable } from 'stream';
import * as crypto from 'crypto';
import {
  ALLOWED_DOCUMENT_STREAM_MIMES,
  DocumentStreamResult,
} from 'src/common/utils/document-stream.util';
import {
  ConsentAccessType,
  ConsentDataType,
  ConsentGranteeType,
  ConsentPurpose,
  IdentifierType,
  OrganizationStatus,
  VerifiedStatus,
  ObservationStatus,
  ConditionVerificationStatus,
  AllergyVerificationStatus,
  MedicationStatementStatus,
  MedicationDoseStatus,
  DocumentStatus,
  RecordCorrectionRequestStatus,
} from '@prisma/client';
import {
  encryptCnic,
  decryptCnic,
  encryptSecret,
  decryptSecret,
  hashCnicHmac,
  isEncryptedCnic,
  maskCnic,
} from 'src/common/utils/cnic-crypto.util';
import { normalizeVitalObservation } from 'src/common/validators/vital-observation.util';
import { ConsentService } from '../consent/consent.service';
import { ConsentRepository } from '../consent/consent.repository';
import {
  CorrectableRecordType,
  CorrectionDecision,
  CreateRecordCorrectionDto,
  ReviewRecordCorrectionDto,
} from './dto/record-correction.dto';
import {
  UpdatePatientProfileDto,
  CreateIdentifierDto,
  CreateEncounterDto,
  UpdateEncounterDto,
  CreateObservationDto,
  UpdateObservationDto,
  CreateConditionDto,
  UpdateConditionDto,
  CreateMedicationRequestDto,
  UpdateMedicationRequestDto,
  CreateMedicationStatementDto,
  UpdateMedicationStatementDto,
  CreateMedicationDoseLogDto,
  CreateAllergyDto,
  UpdateAllergyDto,
  CreateDocumentDto,
  UpdateDocumentDto,
  CreateContactDto,
  UpdateContactDto,
  QueryEncountersDto,
  QueryObservationsDto,
  QueryConditionsDto,
  QueryMedicationRequestsDto,
  QueryMedicationStatementsDto,
  QueryAllergiesDto,
  QueryDocumentsDto,
} from './dto';

const CORRECTION_DATA_TYPES: Record<CorrectableRecordType, ConsentDataType> = {
  observation: ConsentDataType.vitals,
  condition: ConsentDataType.conditions,
  allergy: ConsentDataType.allergies,
  medication_statement: ConsentDataType.medications,
  document_reference: ConsentDataType.documents,
};

interface CorrectionAmendment {
  id: string;
  ctx: DbContext;
  expectedUpdatedAt: Date;
}

type CorrectableRecord = {
  id: string;
  organizationId: string;
  patientId: string;
  updatedAt: Date;
  recordedByUserId?: string | null;
  uploadedByUserId?: string | null;
  isActive?: boolean;
  status?: string;
  verificationStatus?: string | null;
};

@Injectable()
export class PhrService {
  private readonly logger = new Logger(PhrService.name);
  private s3Client: S3Client | null = null;
  private readonly bucketName: string;

  constructor(
    private readonly phrRepository: PhrRepository,
    private readonly configService: ConfigService,
    private readonly consentService: ConsentService,
    private readonly consentRepository: ConsentRepository,
    @Optional() private readonly auditService?: AuditService,
  ) {
    const storage = this.configService.get('app.storage');
    this.bucketName = storage?.bucketName || 'healthdastaan-docs';

    const isDummyTestStorage =
      process.env.NODE_ENV === 'test' &&
      (String(storage?.endpoint || '').includes('dummy-account') ||
        String(storage?.accessKeyId || '').startsWith('dummy_'));

    if (
      storage?.accessKeyId &&
      storage?.secretAccessKey &&
      storage?.endpoint &&
      !isDummyTestStorage
    ) {
      try {
        const rawEndpoint = storage.endpoint.startsWith('http')
          ? storage.endpoint
          : `https://${storage.endpoint}`;

        this.s3Client = new S3Client({
          region: storage.region || 'auto',
          endpoint: rawEndpoint,
          credentials: {
            accessKeyId: storage.accessKeyId,
            secretAccessKey: storage.secretAccessKey,
          },
          forcePathStyle: true,
        });
        this.logger.log('S3/Cloudflare R2 storage client initialized successfully');
      } catch (err: any) {
        this.logger.warn(`Failed to initialize S3 storage client: ${err?.message || err}`);
      }
    }
  }

  // ============================================================================
  // CONTEXT, IDENTITY & CONSENT RESOLUTION (Zero Client Trust)
  // ============================================================================

  /**
   * Verifies that the caller has active consent to access the target patient's clinical data.
   * If caller is the patient themselves, access is automatically granted.
   */
  async verifyClinicalAccess(
    user: AuthenticatedUser,
    targetPatientId: string,
    dataType: ConsentDataType,
    purpose: ConsentPurpose = ConsentPurpose.treatment,
  ): Promise<void> {
    // 1. If caller is patient accessing their own record, access is implicitly granted
    if (user.patientId && user.patientId === targetPatientId) {
      return;
    }

    // 2. Check if user's registered patient profile matches targetPatientId
    const ownPatient = await this.phrRepository.findPatientByUserId(user.id);
    if (ownPatient && ownPatient.id === targetPatientId) {
      return;
    }

    // 3. Caller is an administrator-approved practitioner or verified organization staff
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
        'User is neither the patient nor an administrator-approved practitioner or verified organization',
      );
    }

    // 4. Verify active consent across all verified grantee identities
    let hasConsent = false;
    for (const candidate of candidateGrantees) {
      const granted = await this.consentService.hasActiveConsent({
        patientId: targetPatientId,
        granteeType: candidate.granteeType,
        granteeId: candidate.granteeId,
        dataType,
        purpose,
        actorUserId: user.id,
      });
      if (granted) {
        hasConsent = true;
        break;
      }
    }

    if (!hasConsent) {
      throw new ForbiddenException('No active consent for this clinical data access');
    }
  }

  /**
   * Resolves the authenticated user's patient profile and builds an RLS DbContext.
   * Enforces consent checks if accessing records on behalf of another patient.
   */
  async resolvePatientContext(
    user: AuthenticatedUser,
    requestedPatientId?: string,
    dataType?: ConsentDataType,
  ): Promise<{ patientId: string; ctx: DbContext }> {
    let patientId = requestedPatientId;

    if (!patientId) {
      patientId = user.patientId || undefined;
      if (!patientId) {
        const patient = await this.phrRepository.findPatientByUserId(user.id);
        if (patient) {
          patientId = patient.id;
        } else {
          throw new NotFoundException(
            'Patient profile not found for this user account. Please complete patient registration or switch to patient role.',
          );
        }
      }
    }

    if (dataType) {
      await this.verifyClinicalAccess(user, patientId, dataType);
    }

    let ownPatientId = user.patientId || undefined;
    if (!ownPatientId && user.roles?.includes('patient')) {
      const ownPatient = await this.phrRepository.findPatientByUserId(user.id);
      if (ownPatient) {
        ownPatientId = ownPatient.id;
      }
    }

    const isSelfAccess =
      Boolean(ownPatientId && ownPatientId === patientId) || !requestedPatientId;

    const ctx: DbContext = {
      patientId: isSelfAccess ? patientId : undefined,
      userId: user.id,
      practitionerId: user.practitionerId || undefined,
      organizationId: user.organizationIds?.[0] || undefined,
      authorizedPatientIds: [patientId],
    };

    return { patientId, ctx };
  }

  private getRecordEditWindowMs(): number {
    const hours = this.configService.get<number>('app.recordEditWindowHours') ?? 24;
    if (!Number.isFinite(hours) || hours < 0) {
      throw new InternalServerErrorException(
        'RECORD_EDIT_WINDOW_HOURS must be a non-negative number',
      );
    }
    return hours * 60 * 60 * 1000;
  }

  private async getRecordVersionMetadata(
    user: AuthenticatedUser,
    record: {
      id: string;
      patientId: string;
      organizationId: string;
      createdAt: Date;
      recordedByUserId?: string | null;
      uploadedByUserId?: string | null;
    },
    ctx: DbContext,
    reason: string | undefined,
    isRemoval: boolean,
    correction?: CorrectionAmendment,
  ): Promise<{ version: RecordVersionMetadata; isWithinEditWindow: boolean }> {
    if (correction) {
      return {
        isWithinEditWindow: false,
        version: {
          actorUserId: user.id,
          reason,
          changeStatus: isRemoval ? 'entered-in-error' : 'amended',
          correctionRequestId: correction.id,
          expectedUpdatedAt: correction.expectedUpdatedAt,
        },
      };
    }
    const patient = await this.phrRepository.findPatientById(record.patientId, ctx);
    if (
      record.organizationId !== SYSTEM_ORGANIZATION_ID ||
      patient?.userId !== user.id ||
      (record.recordedByUserId && record.recordedByUserId !== user.id) ||
      (record.uploadedByUserId && record.uploadedByUserId !== user.id)
    ) {
      throw new ForbiddenException({
        errorCode: 'RECORD_NOT_EDITABLE_BY_PATIENT',
        message: 'This record was not entered by you. Submit a correction request to its author.',
      });
    }

    const ageMs = Date.now() - record.createdAt.getTime();
    const isWithinEditWindow = ageMs >= 0 && ageMs <= this.getRecordEditWindowMs();
    const normalizedReason = reason?.trim();
    if (!isWithinEditWindow && !normalizedReason) {
      throw new BadRequestException({
        errorCode: 'RECORD_AMENDMENT_REASON_REQUIRED',
        field: 'reason',
        message: 'A reason is required to amend or remove a record after the edit window.',
      });
    }
    return {
      isWithinEditWindow,
      version: {
        actorUserId: user.id,
        reason: normalizedReason || null,
        changeStatus: isRemoval
          ? 'entered-in-error'
          : isWithinEditWindow
            ? 'edited'
            : 'amended',
      },
    };
  }

  // ============================================================================
  // 1. PATIENT PROFILE & IDENTIFIERS
  // ============================================================================

  async getTimeline(user: AuthenticatedUser, query: QueryTimelineDto) {
    if (!user.roles.includes('patient')) {
      throw new ForbiddenException('Patient role required');
    }
    const from = query.from ? new Date(query.from) : null;
    const to = query.to ? new Date(query.to) : null;
    if ((from && !Number.isFinite(from.getTime())) || (to && !Number.isFinite(to.getTime())) ||
        (from && to && from > to)) {
      throw new BadRequestException('Timeline date range is invalid');
    }
    const { patientId, ctx } = await this.resolvePatientContext(user);
    return this.phrRepository.findTimeline(patientId, query.types, from, to, query.page, query.limit, ctx);
  }

  async getProfile(user: AuthenticatedUser) {
    const { patientId, ctx } = await this.resolvePatientContext(user);
    const patient = await this.phrRepository.findPatientById(patientId, ctx);
    if (!patient) {
      throw new NotFoundException('Patient record not found');
    }
    if (patient.identifiers && Array.isArray(patient.identifiers)) {
      patient.identifiers = patient.identifiers.map((ident: any) =>
        this.maskIdentifierIfCnic(ident),
      );
    }
    return patient;
  }

  async updateProfile(user: AuthenticatedUser, dto: UpdatePatientProfileDto) {
    const { patientId, ctx } = await this.resolvePatientContext(user);

    const updateData: any = {};
    if (dto.givenName !== undefined) updateData.givenName = dto.givenName;
    if (dto.familyName !== undefined) updateData.familyName = dto.familyName;
    if (dto.dob !== undefined) {
      const dobDate = new Date(dto.dob);
      if (dobDate > new Date()) {
        throw new BadRequestException('Date of birth cannot be in the future');
      }
      updateData.dob = dobDate;
    }
    if (dto.gender !== undefined) updateData.gender = dto.gender;
    if (dto.bloodType !== undefined) updateData.bloodType = dto.bloodType;

    const lockedField =
      dto.givenName !== undefined || dto.familyName !== undefined
        ? 'full_name'
        : dto.dob !== undefined
          ? 'date_of_birth'
          : dto.gender !== undefined
            ? 'sex'
            : dto.nationalityCode !== undefined
              ? 'nationality'
              : null;
    if (lockedField && await this.phrRepository.isPatientIdentityLocked(patientId, ctx)) {
      throw new ConflictException({
        errorCode: 'FIELD_LOCKED',
        field: lockedField,
        message: 'This identity field is locked. Submit a profile change request for review.',
      });
    }

    const updated = await this.phrRepository.updatePatient(patientId, updateData, ctx);
    if (dto.nationalityCode !== undefined) {
      await this.phrRepository.updateUserNationality(user.id, dto.nationalityCode, ctx);
    }
    void this.auditService?.log({
      actorUserId: user.id,
      patientId,
      actionCode: 'PHR_PROFILE_UPDATE',
      resourceType: 'Patient',
      resourceId: updated.id,
    });
    return updated;
  }

  async addIdentifier(user: AuthenticatedUser, dto: CreateIdentifierDto) {
    const { patientId, ctx } = await this.resolvePatientContext(user);

    let finalValue = dto.value.trim();
    let lookupHash: string | null = null;
    const idTypeStr = String(dto.idType || '');
    const isCnic =
      idTypeStr === 'cnic' ||
      idTypeStr === 'cnic_hash' ||
      dto.system === 'PK-CNIC' ||
      dto.system === 'https://healthdastaan.com/fhir/sid/pk-cnic';
    const isPassport = idTypeStr === 'passport';
    const isForeignNationalId = idTypeStr === 'foreign_national_id';

    let canonicalSystem = dto.system.trim();
    let resolvedOrganizationId = SYSTEM_ORGANIZATION_ID;
    let verifiedStatus: VerifiedStatus | undefined;

    if (isCnic) {
      canonicalSystem = 'https://healthdastaan.com/fhir/sid/pk-cnic';
    } else if (isPassport || isForeignNationalId) {
      if (!isValidIsoAlpha2(dto.issuingCountry) || !/^[A-Za-z0-9]{6,9}$/.test(finalValue)) {
        throw new BadRequestException({
          errorCode: 'COUNTRY_CODE_INVALID',
          field: 'issuingCountry',
          message: 'A valid ISO 3166 issuing country is required for passport identifiers.',
        });
      }
      canonicalSystem = `https://healthdastaan.com/fhir/sid/${idTypeStr}/${dto.issuingCountry}`;
    } else if (idTypeStr === 'phone') {
      canonicalSystem = 'https://healthdastaan.com/fhir/sid/phone';
    } else if (idTypeStr === 'hospital_mrn') {
      if (!dto.organizationId) {
        throw new BadRequestException({
          errorCode: 'BAD_REQUEST',
          message: 'organizationId is required when adding a hospital MRN identifier',
        });
      }
      const org = await this.phrRepository.findOrganizationById(dto.organizationId);
      if (!org) {
        throw new NotFoundException({
          errorCode: 'NOT_FOUND',
          message: `Hospital/organization '${dto.organizationId}' not found`,
        });
      }
      if (org.status !== OrganizationStatus.verified) {
        throw new BadRequestException({
          errorCode: 'BAD_REQUEST',
          message: 'Hospital/organization must be verified and active to add an MRN identifier',
        });
      }
      resolvedOrganizationId = org.id;
      verifiedStatus = VerifiedStatus.unverified;
      canonicalSystem = `https://healthdastaan.com/fhir/sid/org/${org.id}/mrn`;
    }

    if (isCnic) {
      const digitsOnly = String(normalizeCnic(finalValue));
      if (!/^\d{13}$/.test(digitsOnly)) {
        throw new BadRequestException({ errorCode: 'CNIC_INVALID', field: 'value', message: 'Enter a 13-digit CNIC.' });
      }
      if (digitsOnly.length === 13) {
        const { encKey, cnicSecret } = this.getCnicKeys();

        finalValue = encryptCnic(digitsOnly, encKey);
        lookupHash = hashCnicHmac(digitsOnly, cnicSecret);

        const existingGlobal = await this.phrRepository.findPatientIdentifierByLookupHash(lookupHash);
        if (
          existingGlobal &&
          existingGlobal.patientId !== patientId &&
          existingGlobal.verifiedStatus === 'verified'
        ) {
          throw new ConflictException(
            'This national identifier is already registered to another verified patient record',
          );
        }

        // Safe migration / re-verification for existing records:
        // Check if patient already has a legacy hash record
        const existingIdentifiers = await this.phrRepository.findPatientIdentifiers(patientId);
        const legacyRecord = existingIdentifiers.find(
          (id) =>
            (String(id.idType) === 'cnic_hash' || String(id.idType) === 'cnic') &&
            !isEncryptedCnic(id.value),
        );

        if (legacyRecord) {
          // If the provided CNIC's HMAC matches the legacy hash, upgrade it in-place!
          if (legacyRecord.value === lookupHash || legacyRecord.lookupHash === lookupHash) {
            const upgraded = await this.phrRepository.updatePatientIdentifier(
              legacyRecord.id,
              {
                value: finalValue,
                lookupHash,
                idType: IdentifierType.cnic,
                verifiedStatus: 'verified',
                verifiedAt: new Date(),
              },
              ctx,
            );
            void this.auditService?.log({
              actorUserId: user.id,
              patientId,
              actionCode: 'PHR_IDENTIFIER_UPGRADE',
              resourceType: 'PatientIdentifier',
              resourceId: upgraded.id,
            });
            return this.maskIdentifierIfCnic(upgraded);
          }
        }
      }
    }

    if ((isCnic || isPassport || isForeignNationalId) &&
      await this.phrRepository.isPatientIdentityLocked(patientId, ctx)) {
      throw new ConflictException({
        errorCode: 'FIELD_LOCKED',
        field: 'identity_number',
        message: 'This identity field is locked. Submit a profile change request for review.',
      });
    }

    if (isPassport || isForeignNationalId) {
      const { encKey, cnicSecret } = this.getCnicKeys();
      lookupHash = crypto
        .createHmac('sha256', cnicSecret)
        .update(`${dto.issuingCountry}:${finalValue.trim().toUpperCase().replace(/[\s-]/g, '')}`)
        .digest('hex');
      const existingGlobal = await this.phrRepository.findPatientIdentifierByLookupHash(lookupHash);
      if (
        existingGlobal &&
        existingGlobal.patientId !== patientId &&
        existingGlobal.verifiedStatus === 'verified'
      ) {
        throw new ConflictException({
          errorCode: 'IDENTIFIER_ALREADY_REGISTERED',
          message: 'This identity number is already registered to another verified patient record.',
        });
      }
      finalValue = encryptSecret(finalValue.trim().toUpperCase().replace(/[\s-]/g, ''), encKey);
    }

    const created = await this.phrRepository.createPatientIdentifier(
      {
        patientId,
        idType: isCnic ? IdentifierType.cnic : dto.idType,
        system: canonicalSystem,
        value: finalValue,
        issuingCountry: isCnic ? 'PK' : dto.issuingCountry,
        lookupHash,
        organizationId: resolvedOrganizationId,
        ...(verifiedStatus !== undefined ? { verifiedStatus, verifiedAt: null } : {}),
      },
      ctx,
    );

    void this.auditService?.log({
      actorUserId: user.id,
      patientId,
      actionCode: 'PHR_IDENTIFIER_ADD',
      resourceType: 'PatientIdentifier',
      resourceId: created.id,
    });

    return this.maskIdentifierIfCnic(created);
  }

  async listIdentifiers(user: AuthenticatedUser) {
    const { patientId } = await this.resolvePatientContext(user);
    const identifiers = await this.phrRepository.findPatientIdentifiers(patientId);
    return identifiers.map((ident) => this.maskIdentifierIfCnic(ident));
  }

  private getCnicKeys(): { encKey: string; cnicSecret: string } {
    const encKey =
      this.configService.get<string>('app.security.cnicEncryptionKey') ||
      process.env.CNIC_ENCRYPTION_KEY;
    const cnicSecret =
      this.configService.get<string>('app.security.cnicHmacSecret') ||
      process.env.CNIC_HMAC_SECRET;

    if (encKey && cnicSecret) {
      return { encKey, cnicSecret };
    }
    if (process.env.NODE_ENV === 'test') {
      return {
        encKey: encKey || 'test_cnic_encryption_key_32bytes!',
        cnicSecret: cnicSecret || 'test_cnic_hmac_secret_key_minimum_32_characters_long',
      };
    }
    throw new InternalServerErrorException('CNIC cryptographic keys are not configured');
  }

  private maskIdentifierIfCnic<
    T extends {
      idType?: string;
      system?: string;
      value: string;
      issuingCountry?: string | null;
      maskedValue?: string;
    },
  >(ident: T): T {
    const { lookupHash: _hash, ...safe } = ident as T & { lookupHash?: string | null };
    const idTypeStr = String(ident.idType || '');
    const isCnic =
      idTypeStr === 'cnic' ||
      idTypeStr === 'cnic_hash' ||
      ident.system === 'PK-CNIC' ||
      ident.system === 'https://healthdastaan.com/fhir/sid/pk-cnic';

    if (idTypeStr === 'passport' || idTypeStr === 'foreign_national_id') {
      if (isEncryptedCnic(ident.value)) {
        const { encKey } = this.getCnicKeys();
        const value = decryptSecret(ident.value, encKey);
        const masked = value.length >= 6 ? `****${value.slice(-4)}` : '******';
        return { ...safe, value: masked, maskedValue: masked } as T;
      }
      const masked = ident.value.length >= 6 ? `****${ident.value.slice(-4)}` : '******';
      return { ...safe, value: masked, maskedValue: masked } as T;
    }

    if (!isCnic) {
      return safe as T;
    }

    if (isEncryptedCnic(ident.value)) {
      try {
        const { encKey } = this.getCnicKeys();
        const decrypted = decryptCnic(ident.value, encKey);
        return {
          ...safe,
          value: maskCnic(decrypted),
          maskedValue: maskCnic(decrypted),
        } as T;
      } catch {
        return {
          ...safe,
          value: '[Encrypted CNIC - Decryption Error]',
          maskedValue: '[Encrypted CNIC - Decryption Error]',
        } as T;
      }
    }

    // Legacy un-decryptable hash record
    return {
      ...safe,
      value: '[Legacy Hash - Re-verification Required]',
      maskedValue: '[Legacy Hash - Re-verification Required]',
    } as T;
  }

  // ============================================================================
  // 2. ENCOUNTERS
  // ============================================================================

  async createEncounter(user: AuthenticatedUser, dto: CreateEncounterDto) {
    const { patientId, ctx } = await this.resolvePatientContext(user);

    const periodStartDate = new Date(dto.periodStart);
    let periodEndDate: Date | undefined;
    if (dto.periodEnd) {
      periodEndDate = new Date(dto.periodEnd);
      if (periodEndDate < periodStartDate) {
        throw new BadRequestException('periodEnd cannot be earlier than periodStart');
      }
    }

    const isPatientWrite = (user.activeRole || user.role) === 'patient';
    return this.phrRepository.createEncounter(
      {
        patientId,
        organizationId: isPatientWrite
          ? SYSTEM_ORGANIZATION_ID
          : dto.organizationId || user.organizationIds?.[0] || SYSTEM_ORGANIZATION_ID,
        status: dto.status,
        encounterClass: dto.encounterClass || 'ambulatory',
        reason: dto.reason?.trim() || null,
        periodStart: periodStartDate,
        periodEnd: periodEndDate || null,
        appointmentId: dto.appointmentId || null,
        practitionerRoleId: dto.practitionerRoleId || null,
      },
      ctx,
    );
  }

  private async buildQueryContext(user: AuthenticatedUser): Promise<DbContext> {
    const authorizedIds = new Set<string>();
    const shouldResolveGrantee =
      Boolean(user.practitionerId && user.practitionerVerificationStatus === 'approved') ||
      Boolean(user.organizationIds && user.organizationIds.length > 0) ||
      !user.patientId;

    if (shouldResolveGrantee) {
      const practitioner = await this.consentRepository.findPractitionerByUserId(user.id);
      if (practitioner && practitioner.verificationStatus === 'approved') {
        const ids = await this.consentService.getAuthorizedPatientIds(
          ConsentGranteeType.practitioner,
          practitioner.id,
        );
        ids.forEach((id) => authorizedIds.add(id));
      } else if (!practitioner && user.practitionerId && user.practitionerVerificationStatus === 'approved') {
        const ids = await this.consentService.getAuthorizedPatientIds(
          ConsentGranteeType.practitioner,
          user.practitionerId,
        );
        ids.forEach((id) => authorizedIds.add(id));
      }

      const memberships = await this.consentRepository.findUserOrganizationMemberships(user.id);
      for (const m of memberships) {
        if (m.organization?.status && m.organization.status !== 'verified') continue;
        const ids = await this.consentService.getAuthorizedPatientIds(
          ConsentGranteeType.organization,
          m.organizationId,
        );
        ids.forEach((id) => authorizedIds.add(id));
      }
    }

    let resolvedPatientId = user.patientId || undefined;
    if (!resolvedPatientId && user.roles?.includes('patient')) {
      const patient = await this.phrRepository.findPatientByUserId(user.id);
      if (patient) {
        resolvedPatientId = patient.id;
      }
    }

    return {
      userId: user.id,
      patientId: resolvedPatientId,
      practitionerId: user.practitionerId || undefined,
      organizationId: user.organizationIds?.[0] || undefined,
      authorizedPatientIds: Array.from(authorizedIds),
    };
  }

  async listEncounters(user: AuthenticatedUser, query: QueryEncountersDto) {
    const { patientId, ctx } = await this.resolvePatientContext(
      user,
      query?.patientId,
      ConsentDataType.encounters,
    );
    return this.phrRepository.findEncounters(patientId, query, ctx);
  }

  async getEncounter(user: AuthenticatedUser, id: string) {
    const ctx = await this.buildQueryContext(user);
    const encounter = await this.phrRepository.findEncounterById(id, ctx);
    if (!encounter) {
      throw new NotFoundException(`Encounter with ID '${id}' not found`);
    }
    await this.verifyClinicalAccess(user, encounter.patientId, ConsentDataType.encounters);
    return encounter;
  }

  async updateEncounter(user: AuthenticatedUser, id: string, dto: UpdateEncounterDto) {
    const encounter = await this.getEncounter(user, id);
    const { ctx } = await this.resolvePatientContext(
      user,
      encounter.patientId,
      ConsentDataType.encounters,
    );

    const updateData: any = {};
    if (dto.status !== undefined) updateData.status = dto.status;
    if (dto.encounterClass !== undefined) updateData.encounterClass = dto.encounterClass;
    if (dto.reason !== undefined) updateData.reason = dto.reason.trim();
    if (dto.periodStart !== undefined) updateData.periodStart = new Date(dto.periodStart);
    if (dto.periodEnd !== undefined) updateData.periodEnd = new Date(dto.periodEnd);

    return this.phrRepository.updateEncounter(id, updateData, ctx);
  }

  // ============================================================================
  // 3. OBSERVATIONS (Vitals & Labs)
  // ============================================================================

  async createObservation(user: AuthenticatedUser, dto: CreateObservationDto) {
    const { patientId, ctx } = await this.resolvePatientContext(user);
    const patient = await this.phrRepository.findPatientById(patientId, ctx);
    if (!patient) {
      throw new NotFoundException(`Patient with ID '${patientId}' not found`);
    }

    if (
      dto.valueNumeric === undefined &&
      dto.valueString === undefined &&
      dto.components === undefined
    ) {
      throw new BadRequestException(
        'Observation must specify at least one finding: valueNumeric, valueString, or components',
      );
    }
    const normalized = normalizeVitalObservation(dto, patient.dob);

    const obs = await this.phrRepository.createObservation(
      {
        patientId,
        organizationId: SYSTEM_ORGANIZATION_ID,
        encounterId: dto.encounterId || null,
        category: dto.category.trim(),
        codeSystem: dto.codeSystem?.trim() || 'http://loinc.org',
        code: dto.code.trim(),
        codeDisplay: dto.codeDisplay?.trim() || null,
        status: dto.status || 'final',
        valueNumeric: normalized.valueNumeric,
        valueString: dto.valueString?.trim() || null,
        unit: normalized.unit,
        unitCode: normalized.unitCode,
        components: normalized.components,
        referenceLow: dto.referenceLow !== undefined ? dto.referenceLow : null,
        referenceHigh: dto.referenceHigh !== undefined ? dto.referenceHigh : null,
        effectiveTime: normalized.effectiveTime,
        recordedByUserId: user.id,
        isActive: true,
      },
      ctx,
    );

    void this.auditService?.log({
      actorUserId: user.id,
      patientId,
      actionCode: 'PHR_OBSERVATION_CREATE',
      resourceType: 'Observation',
      resourceId: obs.id,
      metadata: { category: dto.category, code: dto.code },
    });

    return obs;
  }

  async listObservations(user: AuthenticatedUser, query: QueryObservationsDto) {
    const { patientId, ctx } = await this.resolvePatientContext(
      user,
      query?.patientId,
      ConsentDataType.vitals,
    );
    return this.phrRepository.findObservations(patientId, query, ctx);
  }

  async getLatestVitals(user: AuthenticatedUser, patientId?: string) {
    const { patientId: targetPatientId, ctx } = await this.resolvePatientContext(
      user,
      patientId,
      ConsentDataType.vitals,
    );
    const codes = ['85354-9', '8867-4', '2339-0', '8310-5', '59408-5', '29463-7', '8302-2'];
    const items = await this.phrRepository.findLatestVitals(targetPatientId, codes, ctx);
    const byCode: Record<string, (typeof items)[number]> = {};
    for (const item of items) {
      if (!byCode[item.code]) {
        byCode[item.code] = item;
      }
    }
    const weightItem = byCode['29463-7'];
    const heightItem = byCode['8302-2'];
    const weightKg = weightItem?.valueNumeric != null ? Number(weightItem.valueNumeric) : null;
    const heightCm = heightItem?.valueNumeric != null ? Number(heightItem.valueNumeric) : null;

    let bmiValue: number | null = null;
    let bmiCategory: 'underweight' | 'normal' | 'overweight' | 'obese' | null = null;
    let measuredAt: string | null = null;
    if (weightKg != null && weightKg > 0 && heightCm != null && heightCm > 0) {
      const heightM = heightCm / 100;
      bmiValue = Math.round((weightKg / (heightM * heightM)) * 10) / 10;
      if (bmiValue < 18.5) bmiCategory = 'underweight';
      else if (bmiValue < 25) bmiCategory = 'normal';
      else if (bmiValue < 30) bmiCategory = 'overweight';
      else bmiCategory = 'obese';
      const wTime = new Date(weightItem.effectiveTime).getTime();
      const hTime = new Date(heightItem.effectiveTime).getTime();
      measuredAt = new Date(Math.max(wTime, hTime)).toISOString();
    }

    return {
      items,
      byCode,
      bmi: {
        value: bmiValue,
        category: bmiCategory,
        unit: 'kg/m2',
        weightKg,
        heightCm,
        measuredAt,
        missingWeight: weightKg == null,
        missingHeight: heightCm == null,
      },
    };
  }

  async getObservation(user: AuthenticatedUser, id: string) {
    const ctx = await this.buildQueryContext(user);
    const obs = await this.phrRepository.findObservationById(id, ctx);
    if (!obs || !obs.isActive || obs.status === ObservationStatus.entered_in_error) {
      throw new NotFoundException(`Observation with ID '${id}' not found`);
    }
    await this.verifyClinicalAccess(user, obs.patientId, ConsentDataType.vitals);
    return obs;
  }

  async updateObservation(
    user: AuthenticatedUser,
    id: string,
    dto: UpdateObservationDto,
    correction?: CorrectionAmendment,
  ) {
    const obs = correction
      ? this.requireCorrectableRecord(await this.phrRepository.findObservationById(id, correction.ctx))
      : await this.getObservation(user, id);
    const { ctx } = correction || await this.resolvePatientContext(
      user,
      obs.patientId,
      ConsentDataType.vitals,
    );
    const isRemoval =
      dto.isActive === false || dto.status === ObservationStatus.entered_in_error;
    const lifecycle = await this.getRecordVersionMetadata(
      user,
      obs,
      ctx,
      dto.reason,
      isRemoval,
      correction,
    );
    const patient = await this.phrRepository.findPatientById(obs.patientId, ctx);
    const normalized = normalizeVitalObservation(
      {
        category: obs.category,
        code: obs.code,
        valueNumeric:
          dto.valueNumeric ?? (obs.valueNumeric === null ? null : Number(obs.valueNumeric)),
        unit: dto.unit ?? obs.unit,
        unitCode: dto.unitCode ?? obs.unitCode,
        components: dto.components ?? obs.components,
        effectiveTime: dto.effectiveTime ?? obs.effectiveTime,
      },
      patient?.dob,
    );

    const updateData: any = {};
    const isVital = obs.category.toLowerCase().replace(/_/g, '-') === 'vital-signs' || obs.code === '2339-0';
    if (dto.status !== undefined) updateData.status = dto.status;
    if (isRemoval) {
      updateData.status = ObservationStatus.entered_in_error;
      updateData.isActive = false;
    } else if (!lifecycle.isWithinEditWindow) {
      updateData.status = ObservationStatus.amended;
    }
    if (dto.valueNumeric !== undefined || isVital) {
      updateData.valueNumeric = normalized.valueNumeric;
    }
    if (dto.valueString !== undefined) updateData.valueString = dto.valueString.trim();
    if (dto.unit !== undefined || isVital) updateData.unit = normalized.unit;
    if (dto.unitCode !== undefined || isVital) {
      updateData.unitCode = normalized.unitCode;
    }
    if (dto.components !== undefined || isVital) {
      updateData.components = normalized.components;
    }
    if (dto.referenceLow !== undefined) updateData.referenceLow = dto.referenceLow;
    if (dto.referenceHigh !== undefined) updateData.referenceHigh = dto.referenceHigh;
    if (!isRemoval && dto.isActive !== undefined) updateData.isActive = dto.isActive;
    if (dto.effectiveTime !== undefined || isVital) {
      updateData.effectiveTime = normalized.effectiveTime;
    }

    const updated = await this.phrRepository.updateObservation(id, updateData, ctx, lifecycle.version);
    void this.auditService?.log({
      actorUserId: user.id,
      actionCode: 'PHR_OBSERVATION_UPDATE',
      resourceType: 'Observation',
      resourceId: updated.id,
    });
    return updated;
  }

  // ============================================================================
  // 4. CONDITIONS (Diagnoses & Problems)
  // ============================================================================

  async createCondition(user: AuthenticatedUser, dto: CreateConditionDto) {
    const { patientId, ctx } = await this.resolvePatientContext(user);

    const cond = await this.phrRepository.createCondition(
      {
        patientId,
        organizationId: SYSTEM_ORGANIZATION_ID,
        encounterId: dto.encounterId || null,
        code: dto.code.trim(),
        codeDisplay: dto.codeDisplay?.trim() || null,
        clinicalStatus: dto.clinicalStatus,
        verificationStatus: dto.verificationStatus || 'unconfirmed',
        onsetDate: dto.onsetDate ? new Date(dto.onsetDate) : null,
        abatementDate: dto.abatementDate ? new Date(dto.abatementDate) : null,
        recordedByUserId: user.id,
      },
      ctx,
    );

    void this.auditService?.log({
      actorUserId: user.id,
      patientId,
      actionCode: 'PHR_CONDITION_CREATE',
      resourceType: 'Condition',
      resourceId: cond.id,
      metadata: { code: dto.code },
    });

    return cond;
  }

  async listConditions(user: AuthenticatedUser, query: QueryConditionsDto) {
    const { patientId, ctx } = await this.resolvePatientContext(
      user,
      query?.patientId,
      ConsentDataType.conditions,
    );
    return this.phrRepository.findConditions(patientId, query, ctx);
  }

  async getCondition(user: AuthenticatedUser, id: string) {
    const ctx = await this.buildQueryContext(user);
    const cond = await this.phrRepository.findConditionById(id, ctx);
    if (!cond || cond.verificationStatus === ConditionVerificationStatus.entered_in_error) {
      throw new NotFoundException(`Condition with ID '${id}' not found`);
    }
    await this.verifyClinicalAccess(user, cond.patientId, ConsentDataType.conditions);
    return cond;
  }

  async updateCondition(
    user: AuthenticatedUser,
    id: string,
    dto: UpdateConditionDto,
    correction?: CorrectionAmendment,
  ) {
    const cond = correction
      ? this.requireCorrectableRecord(await this.phrRepository.findConditionById(id, correction.ctx))
      : await this.getCondition(user, id);
    const { ctx } = correction || await this.resolvePatientContext(
      user,
      cond.patientId,
      ConsentDataType.conditions,
    );
    const isRemoval = dto.verificationStatus === ConditionVerificationStatus.entered_in_error;
    const lifecycle = await this.getRecordVersionMetadata(
      user,
      cond,
      ctx,
      dto.reason,
      isRemoval,
      correction,
    );

    const updateData: any = {};
    if (dto.clinicalStatus !== undefined) updateData.clinicalStatus = dto.clinicalStatus;
    if (isRemoval) updateData.verificationStatus = ConditionVerificationStatus.entered_in_error;
    if (dto.verificationStatus !== undefined)
      updateData.verificationStatus = dto.verificationStatus;
    if (dto.codeDisplay !== undefined) updateData.codeDisplay = dto.codeDisplay.trim();
    if (dto.onsetDate !== undefined) updateData.onsetDate = new Date(dto.onsetDate);
    if (dto.abatementDate !== undefined) updateData.abatementDate = new Date(dto.abatementDate);

    const updated = await this.phrRepository.updateCondition(id, updateData, ctx, lifecycle.version);
    void this.auditService?.log({
      actorUserId: user.id,
      actionCode: 'PHR_CONDITION_UPDATE',
      resourceType: 'Condition',
      resourceId: updated.id,
    });
    return updated;
  }

  // ============================================================================
  // 5. MEDICATION REQUESTS (Prescribed)
  // ============================================================================

  async createMedicationRequest(user: AuthenticatedUser, dto: CreateMedicationRequestDto) {
    const { patientId, ctx } = await this.resolvePatientContext(user);

    const isPatientWrite = (user.activeRole || user.role) === 'patient';
    const med = await this.phrRepository.createMedicationRequest(
      {
        patientId,
        organizationId: isPatientWrite
          ? SYSTEM_ORGANIZATION_ID
          : dto.organizationId || user.organizationIds?.[0] || SYSTEM_ORGANIZATION_ID,
        encounterId: dto.encounterId || null,
        code: dto.code.trim(),
        codeDisplay: dto.codeDisplay.trim(),
        dosageText: dto.dosageText?.trim() || null,
        status: dto.status,
        authoredOn: dto.authoredOn ? new Date(dto.authoredOn) : new Date(),
        requesterName: dto.requesterName?.trim() || null,
        requesterRoleId: dto.requesterRoleId || null,
      },
      ctx,
    );

    void this.auditService?.log({
      actorUserId: user.id,
      patientId,
      actionCode: 'PHR_MEDICATION_REQUEST_CREATE',
      resourceType: 'MedicationRequest',
      resourceId: med.id,
    });

    return med;
  }

  async listMedicationRequests(user: AuthenticatedUser, query: QueryMedicationRequestsDto) {
    const { patientId, ctx } = await this.resolvePatientContext(
      user,
      query?.patientId,
      ConsentDataType.medications,
    );
    return this.phrRepository.findMedicationRequests(patientId, query, ctx);
  }

  async getMedicationRequest(user: AuthenticatedUser, id: string) {
    const ctx = await this.buildQueryContext(user);
    const med = await this.phrRepository.findMedicationRequestById(id, ctx);
    if (!med) {
      throw new NotFoundException(`Medication request with ID '${id}' not found`);
    }
    await this.verifyClinicalAccess(user, med.patientId, ConsentDataType.medications);
    return med;
  }

  async updateMedicationRequest(
    user: AuthenticatedUser,
    id: string,
    dto: UpdateMedicationRequestDto,
  ) {
    const med = await this.getMedicationRequest(user, id);
    const { ctx } = await this.resolvePatientContext(
      user,
      med.patientId,
      ConsentDataType.medications,
    );

    const updateData: any = {};
    if (dto.status !== undefined) updateData.status = dto.status;
    if (dto.dosageText !== undefined) updateData.dosageText = dto.dosageText.trim();

    const updated = await this.phrRepository.updateMedicationRequest(id, updateData, ctx);
    void this.auditService?.log({
      actorUserId: user.id,
      actionCode: 'PHR_MEDICATION_REQUEST_UPDATE',
      resourceType: 'MedicationRequest',
      resourceId: updated.id,
    });
    return updated;
  }

  // ============================================================================
  // 6. MEDICATION STATEMENTS (Patient-Reported)
  // ============================================================================

  async createMedicationStatement(user: AuthenticatedUser, dto: CreateMedicationStatementDto) {
    const { patientId, ctx } = await this.resolvePatientContext(user);

    const medStatement = await this.phrRepository.createMedicationStatement(
      {
        patientId,
        recordedByUserId: user.id,
        organizationId: SYSTEM_ORGANIZATION_ID,
        code: dto.code.trim(),
        codeDisplay: dto.codeDisplay.trim(),
        dosageText: dto.dosageText?.trim() || null,
        status: dto.status,
        informationSource: dto.informationSource || 'patient',
        effectiveStart: dto.effectiveStart ? new Date(dto.effectiveStart) : null,
        effectiveEnd: dto.effectiveEnd ? new Date(dto.effectiveEnd) : null,
      },
      ctx,
    );

    void this.auditService?.log({
      actorUserId: user.id,
      patientId,
      actionCode: 'PHR_MEDICATION_STATEMENT_CREATE',
      resourceType: 'MedicationStatement',
      resourceId: medStatement.id,
    });

    return medStatement;
  }

  async listMedicationStatements(user: AuthenticatedUser, query: QueryMedicationStatementsDto) {
    const { patientId, ctx } = await this.resolvePatientContext(
      user,
      query?.patientId,
      ConsentDataType.medications,
    );
    return this.phrRepository.findMedicationStatements(patientId, query, ctx);
  }

  async getMedicationStatement(user: AuthenticatedUser, id: string) {
    const ctx = await this.buildQueryContext(user);
    const med = await this.phrRepository.findMedicationStatementById(id, ctx);
    if (!med || med.status === MedicationStatementStatus.entered_in_error) {
      throw new NotFoundException(`Medication statement with ID '${id}' not found`);
    }
    await this.verifyClinicalAccess(user, med.patientId, ConsentDataType.medications);
    return med;
  }

  async updateMedicationStatement(
    user: AuthenticatedUser,
    id: string,
    dto: UpdateMedicationStatementDto,
    correction?: CorrectionAmendment,
  ) {
    const med = correction
      ? this.requireCorrectableRecord(await this.phrRepository.findMedicationStatementById(id, correction.ctx))
      : await this.getMedicationStatement(user, id);
    const { ctx } = correction || await this.resolvePatientContext(
      user,
      med.patientId,
      ConsentDataType.medications,
    );
    const isRemoval = dto.status === MedicationStatementStatus.entered_in_error;
    const lifecycle = await this.getRecordVersionMetadata(
      user,
      med,
      ctx,
      dto.reason,
      isRemoval,
      correction,
    );

    const updateData: any = {};
    if (dto.status !== undefined) updateData.status = dto.status;
    if (isRemoval) updateData.status = MedicationStatementStatus.entered_in_error;
    if (dto.dosageText !== undefined) updateData.dosageText = dto.dosageText.trim();
    if (dto.effectiveEnd !== undefined) updateData.effectiveEnd = new Date(dto.effectiveEnd);

    const updated = await this.phrRepository.updateMedicationStatement(
      id,
      updateData,
      ctx,
      lifecycle.version,
    );
    void this.auditService?.log({
      actorUserId: user.id,
      actionCode: 'PHR_MEDICATION_STATEMENT_UPDATE',
      resourceType: 'MedicationStatement',
      resourceId: updated.id,
    });
    return updated;
  }

  // ============================================================================
  // 7. ALLERGY INTOLERANCES
  // ============================================================================

  async createAllergy(user: AuthenticatedUser, dto: CreateAllergyDto) {
    const { patientId, ctx } = await this.resolvePatientContext(user);

    const allergy = await this.phrRepository.createAllergy(
      {
        patientId,
        recordedByUserId: user.id,
        organizationId: SYSTEM_ORGANIZATION_ID,
        substanceCode: dto.substanceCode.trim(),
        substanceDisplay: dto.substanceDisplay.trim(),
        category: dto.category || null,
        type: dto.type || null,
        criticality: dto.criticality || null,
        reaction: dto.reaction?.trim() || null,
        severity: dto.severity || null,
        clinicalStatus: dto.clinicalStatus || 'active',
        verificationStatus: dto.verificationStatus || 'unconfirmed',
        recordedDate: dto.recordedDate ? new Date(dto.recordedDate) : new Date(),
      },
      ctx,
    );

    void this.auditService?.log({
      actorUserId: user.id,
      patientId,
      actionCode: 'PHR_ALLERGY_CREATE',
      resourceType: 'AllergyIntolerance',
      resourceId: allergy.id,
    });

    return allergy;
  }

  async listAllergies(user: AuthenticatedUser, query: QueryAllergiesDto) {
    const { patientId, ctx } = await this.resolvePatientContext(
      user,
      query?.patientId,
      ConsentDataType.allergies,
    );
    return this.phrRepository.findAllergies(patientId, query, ctx);
  }

  async getAllergy(user: AuthenticatedUser, id: string) {
    const ctx = await this.buildQueryContext(user);
    const allergy = await this.phrRepository.findAllergyById(id, ctx);
    if (!allergy || allergy.verificationStatus === AllergyVerificationStatus.entered_in_error) {
      throw new NotFoundException(`Allergy intolerance with ID '${id}' not found`);
    }
    await this.verifyClinicalAccess(user, allergy.patientId, ConsentDataType.allergies);
    return allergy;
  }

  async updateAllergy(
    user: AuthenticatedUser,
    id: string,
    dto: UpdateAllergyDto,
    correction?: CorrectionAmendment,
  ) {
    const allergy = correction
      ? this.requireCorrectableRecord(await this.phrRepository.findAllergyById(id, correction.ctx))
      : await this.getAllergy(user, id);
    const { ctx } = correction || await this.resolvePatientContext(
      user,
      allergy.patientId,
      ConsentDataType.allergies,
    );
    const isRemoval = dto.verificationStatus === AllergyVerificationStatus.entered_in_error;
    const lifecycle = await this.getRecordVersionMetadata(
      user,
      allergy,
      ctx,
      dto.reason,
      isRemoval,
      correction,
    );

    const updateData: any = {};
    if (dto.clinicalStatus !== undefined) updateData.clinicalStatus = dto.clinicalStatus;
    if (isRemoval) updateData.verificationStatus = AllergyVerificationStatus.entered_in_error;
    if (dto.category !== undefined) updateData.category = dto.category;
    if (dto.type !== undefined) updateData.type = dto.type;
    if (dto.criticality !== undefined) updateData.criticality = dto.criticality;
    if (dto.verificationStatus !== undefined) updateData.verificationStatus = dto.verificationStatus;
    if (dto.severity !== undefined) updateData.severity = dto.severity;
    if (dto.reaction !== undefined) updateData.reaction = dto.reaction.trim();

    const updated = await this.phrRepository.updateAllergy(id, updateData, ctx, lifecycle.version);
    void this.auditService?.log({
      actorUserId: user.id,
      actionCode: 'PHR_ALLERGY_UPDATE',
      resourceType: 'AllergyIntolerance',
      resourceId: updated.id,
    });
    return updated;
  }

  // ============================================================================
  // 8. DOCUMENT REFERENCES (Upload & Management)
  // ============================================================================

  async uploadDocument(
    user: AuthenticatedUser,
    file: {
      originalname?: string;
      mimetype?: string;
      size?: number;
      buffer?: Buffer;
    },
    dto: CreateDocumentDto,
  ) {
    if (!file || !file.buffer) {
      throw new BadRequestException(
        'A valid clinical document file (PDF, JPEG, or PNG) is required',
      );
    }

    // Enforce size, mime whitelist, svg rejection, and binary magic bytes
    FileUploadValidator.validate(file);

    const { patientId, ctx } = await this.resolvePatientContext(user);

    const checksumSha256 = crypto.createHash('sha256').update(file.buffer).digest('hex');
    const safeOriginalName = (file.originalname || 'document.pdf').replace(/[^a-zA-Z0-9._-]/g, '_');
    const fileKey = `clinical-documents/${patientId}/${Date.now()}-${crypto.randomUUID()}`;

    await this.uploadPrivateDocumentObject(
      fileKey,
      file.buffer,
      file.mimetype || 'application/octet-stream',
    );

    const doc = await this.phrRepository.createDocumentReference(
      {
        patientId,
        organizationId: SYSTEM_ORGANIZATION_ID,
        encounterId: dto.encounterId || null,
        docType: dto.docType,
        status: 'current',
        fileKey,
        fileName: safeOriginalName,
        contentType: file.mimetype || 'application/octet-stream',
        sizeBytes: file.size || file.buffer.length,
        checksumSha256,
        description: dto.description?.trim() || null,
        title: dto.title?.trim() || null,
        uploadedByUserId: user.id,
      },
      ctx,
    );

    void this.auditService?.log({
      actorUserId: user.id,
      patientId,
      actionCode: 'PHR_DOCUMENT_UPLOAD',
      resourceType: 'DocumentReference',
      resourceId: doc.id,
      metadata: { docType: dto.docType },
    });

    return this.sanitizeDocumentRecord(doc);
  }

  async uploadPrivateDocumentObject(
    fileKey: string,
    buffer: Buffer,
    contentType: string,
  ): Promise<void> {
    if (!this.s3Client) return;
    try {
      await this.s3Client.send(
        new PutObjectCommand({
          Bucket: this.bucketName,
          Key: fileKey,
          Body: buffer,
          ContentType: contentType,
        }),
      );
    } catch {
      this.logger.error('Failed to upload clinical document to object storage');
      throw new ServiceUnavailableException(
        'Document storage upload failed. Please try again later.',
      );
    }
  }

  private sanitizeDocumentRecord<T extends Record<string, any>>(
    doc: T,
    downloadUrl?: string,
  ): Omit<T, 'fileKey'> & { downloadUrl: string } {
    const { fileKey: _ignoredFileKey, ...rest } = doc;
    return {
      ...rest,
      title: doc.title || doc.fileName,
      downloadUrl: downloadUrl ?? `/v1/phr/documents/${doc.id}/download`,
    };
  }

  async streamDocumentByVerifiedRecord(
    doc: {
      id: string;
      patientId: string;
      fileKey?: string | null;
      fileName?: string | null;
      contentType?: string | null;
      sizeBytes?: number | null;
    },
    actorUserId: string,
    actionCode: string,
    ipAddress?: string,
  ): Promise<DocumentStreamResult> {
    const rawMime = (doc.contentType || '').split(';')[0].trim().toLowerCase();
    const contentType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
    if (!ALLOWED_DOCUMENT_STREAM_MIMES.has(contentType)) {
      throw new BadRequestException(
        `Document content type '${doc.contentType || 'unknown'}' is not permitted for streaming`,
      );
    }

    if (!this.s3Client) {
      throw new ServiceUnavailableException(
        'Object storage is not configured in this environment',
      );
    }

    if (!doc.fileKey) {
      throw new NotFoundException(`Document binary key is missing for '${doc.id}'`);
    }

    const stream = await streamPrivateObject(this.s3Client, this.bucketName, doc.fileKey);

    void this.auditService?.log({
      actorUserId,
      patientId: doc.patientId,
      actionCode,
      resourceType: 'DocumentReference',
      resourceId: doc.id,
      ipAddress,
      metadata: {
        contentType,
        fileName: doc.fileName || 'document',
      },
    });

    return {
      stream,
      contentType,
      fileName: doc.fileName || 'document',
      sizeBytes: doc.sizeBytes ?? undefined,
    };
  }

  async listDocuments(user: AuthenticatedUser, query: QueryDocumentsDto) {
    const { patientId, ctx } = await this.resolvePatientContext(
      user,
      query?.patientId,
      ConsentDataType.documents,
    );
    const result = await this.phrRepository.findDocumentReferences(patientId, query, ctx);
    return {
      ...result,
      items: (result.items || []).map((doc: any) => this.sanitizeDocumentRecord(doc)),
    };
  }

  async getDocument(user: AuthenticatedUser, id: string) {
    const ctx = await this.buildQueryContext(user);
    const doc = await this.phrRepository.findDocumentReferenceById(id, ctx);
    if (!doc || doc.status === DocumentStatus.entered_in_error) {
      throw new NotFoundException(`Document reference with ID '${id}' not found`);
    }
    await this.verifyClinicalAccess(user, doc.patientId, ConsentDataType.documents);
    return this.sanitizeDocumentRecord(doc);
  }

  async downloadDocument(
    user: AuthenticatedUser,
    id: string,
    ipAddress?: string,
  ): Promise<DocumentStreamResult> {
    const ctx = await this.buildQueryContext(user);
    const doc = await this.phrRepository.findDocumentReferenceById(id, ctx);
    if (!doc || doc.status === DocumentStatus.entered_in_error) {
      throw new NotFoundException(`Document reference with ID '${id}' not found`);
    }
    await this.verifyClinicalAccess(user, doc.patientId, ConsentDataType.documents);
    return this.streamDocumentByVerifiedRecord(doc, user.id, 'PHR_DOCUMENT_DOWNLOAD', ipAddress);
  }

  async updateDocument(
    user: AuthenticatedUser,
    id: string,
    dto: UpdateDocumentDto,
    correction?: CorrectionAmendment,
  ) {
    const doc = correction
      ? this.requireCorrectableRecord(await this.phrRepository.findDocumentReferenceById(id, correction.ctx))
      : await this.getDocument(user, id);
    const { ctx } = correction || await this.resolvePatientContext(
      user,
      doc.patientId,
      ConsentDataType.documents,
    );
    const isRemoval = dto.status === DocumentStatus.entered_in_error;
    const lifecycle = await this.getRecordVersionMetadata(
      user,
      doc,
      ctx,
      dto.reason,
      isRemoval,
      correction,
    );

    const updateData: any = {};
    if (dto.status !== undefined) updateData.status = dto.status;
    if (isRemoval) updateData.status = DocumentStatus.entered_in_error;
    if (dto.description !== undefined) updateData.description = dto.description.trim();
    if (dto.title !== undefined) updateData.title = dto.title.trim();

    const updated = await this.phrRepository.updateDocumentReference(
      id,
      updateData,
      ctx,
      lifecycle.version,
    );
    void this.auditService?.log({
      actorUserId: user.id,
      actionCode: 'PHR_DOCUMENT_UPDATE',
      resourceType: 'DocumentReference',
      resourceId: updated.id,
    });
    return this.sanitizeDocumentRecord(updated);
  }

  async requestRecordCorrection(
    user: AuthenticatedUser,
    recordType: CorrectableRecordType,
    recordId: string,
    dto: CreateRecordCorrectionDto,
  ) {
    const { patientId, ctx } = await this.resolvePatientContext(user);
    const record = this.requireCorrectableRecord(
      await this.findRecordForHistory(recordType, recordId, ctx),
    );
    if (record.patientId !== patientId) {
      throw new NotFoundException('Clinical record was not found.');
    }
    const authorUserId = this.recordAuthor(record);
    if (authorUserId === user.id || !authorUserId) {
      throw new ConflictException({
        errorCode: 'RECORD_CORRECTION_AUTHOR_UNAVAILABLE',
        message: 'This record does not have a confirmed provider author for a correction request.',
      });
    }
    return this.phrRepository.createCorrectionRequest(ctx, {
      patientId,
      recordType,
      recordId,
      authorUserId,
      requestedByUserId: user.id,
      reason: dto.reason,
    });
  }

  async listRecordCorrections(
    user: AuthenticatedUser,
    query?: { page?: number; limit?: number },
  ) {
    const ctx = await this.buildQueryContext(user);
    const requests = await this.phrRepository.findCorrectionRequests(ctx, user.id);
    const visible = [];
    for (const request of requests) {
      if (request.requestedByUserId === user.id) {
        visible.push(request);
        continue;
      }
      if (request.authorUserId !== user.id) continue;
      const recordType = request.recordType as CorrectableRecordType;
      const record = await this.findRecordForHistory(recordType, request.recordId, ctx);
      if (
        record &&
        record.patientId === request.patientId &&
        await this.getCorrectionAuthorContext(user, record, recordType, ConsentAccessType.read)
      ) {
        visible.push(request);
      }
    }
    const page = Math.max(1, query?.page ?? 1);
    const limit = Math.min(100, Math.max(1, query?.limit ?? 20));
    const skip = (page - 1) * limit;
    const total = visible.length;
    return {
      data: visible.slice(skip, skip + limit),
      meta: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  async reviewRecordCorrection(
    user: AuthenticatedUser,
    id: string,
    dto: ReviewRecordCorrectionDto,
  ) {
    const queryContext = await this.buildQueryContext(user);
    const request = await this.phrRepository.findAuthoredCorrection(queryContext, id, user.id);
    if (!request) throw new NotFoundException('Record correction request was not found.');
    if (request.status !== RecordCorrectionRequestStatus.pending) {
      throw new ConflictException({
        errorCode: 'RECORD_CORRECTION_ALREADY_REVIEWED',
        message: 'The correction request is no longer pending.',
      });
    }
    const recordType = request.recordType as CorrectableRecordType;
    const record = this.requireCorrectableRecord(
      await this.findRecordForHistory(recordType, request.recordId, queryContext),
    );
    const ctx = record.patientId === request.patientId &&
      await this.getCorrectionAuthorContext(user, record, recordType, ConsentAccessType.write);
    if (!ctx) {
      throw new ForbiddenException({
        errorCode: 'RECORD_CORRECTION_ACCESS_DENIED',
        message: 'Only the recorded author with active treatment write consent can review this request.',
      });
    }
    if (dto.decision === CorrectionDecision.decline) {
      if (dto.changes !== undefined) {
        throw new BadRequestException({
          field: 'changes',
          message: 'A declined request cannot contain record changes.',
        });
      }
      return this.phrRepository.declineCorrection(ctx, request, dto.note);
    }
    if (!dto.changes || Object.keys(dto.changes).length === 0 ||
      Object.hasOwn(dto.changes, 'reason') || Object.values(dto.changes).some((value) => value === null)) {
      throw new BadRequestException({
        field: 'changes',
        message: 'Provide non-null clinical changes. Use the review note for the reason.',
      });
    }
    const correction = {
      id,
      ctx: { ...ctx, recordCorrectionRequestId: id },
      expectedUpdatedAt: record.updatedAt,
    };
    const fields = { ...dto.changes, reason: dto.note };
    switch (recordType) {
      case CorrectableRecordType.observation:
        await this.updateObservation(user, record.id, await this.validateCorrection(UpdateObservationDto, fields), correction);
        break;
      case CorrectableRecordType.condition:
        await this.updateCondition(user, record.id, await this.validateCorrection(UpdateConditionDto, fields), correction);
        break;
      case CorrectableRecordType.allergy:
        await this.updateAllergy(user, record.id, await this.validateCorrection(UpdateAllergyDto, fields), correction);
        break;
      case CorrectableRecordType.medication_statement:
        await this.updateMedicationStatement(user, record.id, await this.validateCorrection(UpdateMedicationStatementDto, fields), correction);
        break;
      case CorrectableRecordType.document_reference:
        await this.updateDocument(user, record.id, await this.validateCorrection(UpdateDocumentDto, fields), correction);
        break;
    }
    return { id, status: RecordCorrectionRequestStatus.approved };
  }

  private async validateCorrection<T extends object>(
    dto: new () => T,
    fields: Record<string, unknown>,
  ): Promise<T> {
    const change = plainToInstance(dto, fields);
    const errors = await validate(change, {
      whitelist: true,
      forbidNonWhitelisted: true,
      validationError: { target: false, value: false },
    });
    if (errors.length) throw createValidationException(errors);
    return change;
  }

  private recordAuthor(record: CorrectableRecord): string | null {
    return record.recordedByUserId || record.uploadedByUserId || null;
  }

  private requireCorrectableRecord<T extends CorrectableRecord>(record: T | null): T {
    if (!record || record.isActive === false ||
      record.status === 'entered_in_error' || record.verificationStatus === 'entered_in_error') {
      throw new NotFoundException('Clinical record was not found.');
    }
    return record;
  }

  private async getCorrectionAuthorContext(
    user: AuthenticatedUser,
    record: CorrectableRecord,
    recordType: CorrectableRecordType,
    access: ConsentAccessType,
  ): Promise<DbContext | null> {
    if (this.recordAuthor(record) !== user.id) return null;
    const dataType = CORRECTION_DATA_TYPES[recordType];
    if (!dataType) return null;
    const common = {
      patientId: record.patientId,
      dataType,
      purpose: ConsentPurpose.treatment,
      actorUserId: user.id,
      bypassCache: true,
    };
    const candidates: Array<{ granteeType: ConsentGranteeType; granteeId: string }> = [];
    if (user.roles.includes('practitioner')) {
      const practitioner = await this.consentRepository.findPractitionerByUserId(user.id);
      if (practitioner?.verificationStatus === 'approved') {
        candidates.push({ granteeType: ConsentGranteeType.practitioner, granteeId: practitioner.id });
      }
    }
    if (user.roles.includes('org_staff')) {
      const memberships = await this.consentRepository.findUserOrganizationMemberships(user.id);
      if (memberships.some((item) => item.organizationId === record.organizationId)) {
        candidates.push({ granteeType: ConsentGranteeType.organization, granteeId: record.organizationId });
      }
    }
    for (const candidate of candidates) {
      const params = { ...common, ...candidate };
      if (await this.consentService.hasActiveConsent({ ...params, accessType: access }) ||
        (access === ConsentAccessType.read &&
          await this.consentService.hasActiveConsent({ ...params, accessType: ConsentAccessType.write }))) {
        return {
          userId: user.id,
          authorizedPatientIds: [record.patientId],
          ...(candidate.granteeType === ConsentGranteeType.practitioner
            ? { practitionerId: candidate.granteeId }
            : { organizationId: candidate.granteeId }),
        };
      }
    }
    return null;
  }

  async getRecordHistory(
    user: AuthenticatedUser,
    recordType: string,
    recordId: string,
    query?: { page?: number; limit?: number },
  ) {
    const dataType = {
      observation: ConsentDataType.vitals,
      condition: ConsentDataType.conditions,
      allergy: ConsentDataType.allergies,
      medication_statement: ConsentDataType.medications,
      document_reference: ConsentDataType.documents,
    }[recordType];
    if (!dataType) {
      throw new BadRequestException({
        errorCode: 'RECORD_TYPE_INVALID',
        message: 'Record type does not support version history.',
      });
    }
    const ctx = await this.buildQueryContext(user);
    const record = await this.findRecordForHistory(recordType, recordId, ctx);
    if (!record) {
      throw new NotFoundException({
        errorCode: 'NOT_FOUND',
        message: 'Clinical record was not found.',
      });
    }
    await this.verifyClinicalAccess(user, record.patientId, dataType);
    const { ctx: authorizedContext } = await this.resolvePatientContext(
      user,
      record.patientId,
      dataType,
    );
    const all = await this.phrRepository.findRecordVersions(
      record.patientId,
      recordType,
      recordId,
      authorizedContext,
    );
    const page = Math.max(1, query?.page ?? 1);
    const limit = Math.min(100, Math.max(1, query?.limit ?? 20));
    const skip = (page - 1) * limit;
    const total = all.length;
    return {
      data: all.slice(skip, skip + limit),
      meta: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  private findRecordForHistory(
    recordType: string,
    recordId: string,
    ctx: DbContext,
  ) {
    switch (recordType) {
      case 'observation':
        return this.phrRepository.findObservationById(recordId, ctx);
      case 'condition':
        return this.phrRepository.findConditionById(recordId, ctx);
      case 'allergy':
        return this.phrRepository.findAllergyById(recordId, ctx);
      case 'medication_statement':
        return this.phrRepository.findMedicationStatementById(recordId, ctx);
      case 'document_reference':
        return this.phrRepository.findDocumentReferenceById(recordId, ctx);
      default:
        return Promise.resolve(null);
    }
  }

  // ============================================================================
  // 9. EMERGENCY CONTACTS (UC-12)
  // ============================================================================

  async listContacts(user: AuthenticatedUser) {
    const { patientId, ctx } = await this.resolvePatientContext(user);
    return this.phrRepository.findContacts(patientId, ctx);
  }

  async createContact(user: AuthenticatedUser, dto: CreateContactDto) {
    const { patientId, ctx } = await this.resolvePatientContext(user);
    return this.phrRepository.createContact(
      {
        patientId,
        name: dto.name.trim(),
        relationship: dto.relationship.trim(),
        phone: dto.phone.trim(),
        isEmergency: dto.isEmergency ?? true,
      },
      ctx,
    );
  }

  async updateContact(user: AuthenticatedUser, id: string, dto: UpdateContactDto) {
    const { patientId, ctx } = await this.resolvePatientContext(user);
    const existing = await this.phrRepository.findContactById(id, ctx);
    if (!existing || existing.patientId !== patientId) {
      throw new NotFoundException(`Emergency contact with ID '${id}' not found`);
    }

    const updateData: any = {};
    if (dto.name !== undefined) updateData.name = dto.name.trim();
    if (dto.relationship !== undefined) updateData.relationship = dto.relationship.trim();
    if (dto.phone !== undefined) updateData.phone = dto.phone.trim();
    if (dto.isEmergency !== undefined) updateData.isEmergency = dto.isEmergency;

    return this.phrRepository.updateContact(id, updateData, ctx);
  }

  async deleteContact(user: AuthenticatedUser, id: string) {
    const { patientId, ctx } = await this.resolvePatientContext(user);
    const existing = await this.phrRepository.findContactById(id, ctx);
    if (!existing || existing.patientId !== patientId) {
      throw new NotFoundException(`Emergency contact with ID '${id}' not found`);
    }
    await this.phrRepository.deleteContact(id, patientId, ctx);
    return { id, deleted: true };
  }

  // ============================================================================
  // 10. MEDICATION DOSE LOGS (FR-022)
  // ============================================================================

  async logMedicationDose(
    user: AuthenticatedUser,
    medicationStatementId: string,
    dto: CreateMedicationDoseLogDto,
  ) {
    const { patientId, ctx } = await this.resolvePatientContext(user);
    const statement = await this.phrRepository.findMedicationStatementById(
      medicationStatementId,
      ctx,
    );
    if (
      !statement ||
      statement.patientId !== patientId ||
      statement.status === MedicationStatementStatus.entered_in_error
    ) {
      throw new NotFoundException(
        `Medication statement with ID '${medicationStatementId}' not found`,
      );
    }

    const created = await this.phrRepository.createMedicationDoseLog(
      {
        organizationId: SYSTEM_ORGANIZATION_ID,
        patientId,
        medicationStatementId,
        scheduledAt: new Date(dto.scheduledAt),
        status: dto.status,
        recordedAt: dto.recordedAt ? new Date(dto.recordedAt) : new Date(),
      },
      ctx,
    );

    void this.auditService?.log({
      actorUserId: user.id,
      patientId,
      actionCode: 'MEDICATION_DOSE_LOGGED',
      resourceType: 'MedicationDoseLog',
      resourceId: created.id,
      metadata: {
        medicationStatementId,
        status: created.status,
      },
    });

    return created;
  }

  async listMedicationDoseLogs(
    user: AuthenticatedUser,
    medicationStatementId: string,
    query?: { page?: number; limit?: number },
  ) {
    const { patientId, ctx } = await this.resolvePatientContext(user);
    const statement = await this.phrRepository.findMedicationStatementById(
      medicationStatementId,
      ctx,
    );
    if (
      !statement ||
      statement.patientId !== patientId ||
      statement.status === MedicationStatementStatus.entered_in_error
    ) {
      throw new NotFoundException(
        `Medication statement with ID '${medicationStatementId}' not found`,
      );
    }

    const items = await this.phrRepository.findMedicationDoseLogs(
      patientId,
      medicationStatementId,
      ctx,
    );

    const nowMs = Date.now();
    const computeWindow = (days: number) => {
      const cutoffMs = nowMs - days * 24 * 60 * 60 * 1000;
      const inWindow = items.filter((item) => {
        const t = new Date(item.scheduledAt).getTime();
        return t >= cutoffMs && t <= nowMs;
      });
      const taken = inWindow.filter((i) => i.status === MedicationDoseStatus.taken).length;
      const missed = inWindow.filter((i) => i.status === MedicationDoseStatus.missed).length;
      const skipped = inWindow.filter((i) => i.status === MedicationDoseStatus.skipped).length;
      const total = inWindow.length;
      return {
        days,
        total,
        taken,
        missed,
        skipped,
        adherenceRate: total > 0 ? Math.round((taken / total) * 1000) / 10 : null,
      };
    };

    const page = Math.max(1, query?.page ?? 1);
    const limit = Math.min(100, Math.max(1, query?.limit ?? 20));
    const skip = (page - 1) * limit;
    const total = items.length;
    const paged = items.slice(skip, skip + limit);

    return {
      medicationStatementId,
      data: paged,
      items: paged,
      meta: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
      adherence: {
        last7Days: computeWindow(7),
        last30Days: computeWindow(30),
      },
    };
  }

  // ============================================================================
  // 11. EMERGENCY ICE CARD (FR-014)
  // ============================================================================

  private normalizeIceSectionConfig(raw: unknown): {
    bloodGroup: boolean;
    allergies: boolean;
    conditions: boolean;
    medications: boolean;
    contacts: boolean;
  } {
    const obj =
      raw && typeof raw === 'object' && !Array.isArray(raw)
        ? (raw as Record<string, unknown>)
        : {};
    return {
      bloodGroup: obj.bloodGroup !== false,
      allergies: obj.allergies !== false,
      conditions: obj.conditions !== false,
      medications: obj.medications !== false,
      contacts: obj.contacts !== false,
    };
  }

  async getIceCard(user: AuthenticatedUser) {
    const { patientId, ctx } = await this.resolvePatientContext(user);
    return (this.phrRepository as any).prisma.withContext(ctx, async (tx: any) => {
      const patient = await tx.patient.findUnique({
        where: { id: patientId },
        select: {
          id: true,
          givenName: true,
          familyName: true,
          dob: true,
          gender: true,
          bloodType: true,
          emergencyCardConfig: true,
        },
      });
      if (!patient) {
        throw new NotFoundException('Patient profile not found');
      }

      const [allergies, conditions, medStatements, medRequests, contacts] = await Promise.all([
        tx.allergyIntolerance.findMany({
          where: { patientId, clinicalStatus: 'active' },
          orderBy: { createdAt: 'desc' },
          take: 25,
          select: {
            id: true,
            substanceDisplay: true,
            category: true,
            criticality: true,
            reaction: true,
          },
        }),
        tx.condition.findMany({
          where: { patientId, clinicalStatus: 'active' },
          orderBy: { createdAt: 'desc' },
          take: 25,
          select: {
            id: true,
            codeDisplay: true,
            clinicalStatus: true,
          },
        }),
        tx.medicationStatement.findMany({
          where: { patientId, status: 'active' },
          orderBy: { createdAt: 'desc' },
          take: 25,
          select: {
            id: true,
            codeDisplay: true,
            dosageText: true,
          },
        }),
        tx.medicationRequest.findMany({
          where: { patientId, status: 'active' },
          orderBy: { createdAt: 'desc' },
          take: 25,
          select: {
            id: true,
            codeDisplay: true,
            dosageText: true,
          },
        }),
        tx.patientContact.findMany({
          where: { patientId, isEmergency: true },
          orderBy: { createdAt: 'desc' },
          take: 10,
          select: {
            id: true,
            name: true,
            relationship: true,
            phone: true,
            isEmergency: true,
          },
        }),
      ]);

      const medications = [
        ...medStatements.map((m: any) => ({
          id: m.id,
          name: m.codeDisplay,
          dosage: m.dosageText ?? null,
          source: 'statement' as const,
        })),
        ...medRequests.map((m: any) => ({
          id: m.id,
          name: m.codeDisplay,
          dosage: m.dosageText ?? null,
          source: 'prescription' as const,
        })),
      ];

      return {
        patient: {
          id: patient.id,
          fullName: `${patient.givenName} ${patient.familyName}`.trim(),
          dob: patient.dob,
          gender: patient.gender,
          bloodType: patient.bloodType,
        },
        sectionConfig: this.normalizeIceSectionConfig(patient.emergencyCardConfig),
        allergies: allergies.map((a: any) => ({
          id: a.id,
          codeDisplay: a.substanceDisplay,
          category: a.category,
          criticality: a.criticality,
          reaction: a.reaction,
        })),
        conditions,
        medications,
        contacts,
        updatedAt: new Date().toISOString(),
      };
    });
  }

  async updateIceCardConfig(
    user: AuthenticatedUser,
    patch: Partial<{
      bloodGroup: boolean;
      allergies: boolean;
      conditions: boolean;
      medications: boolean;
      contacts: boolean;
    }>,
  ) {
    const { patientId, ctx } = await this.resolvePatientContext(user);
    await (this.phrRepository as any).prisma.withContext(ctx, async (tx: any) => {
      const existing = await tx.patient.findUnique({
        where: { id: patientId },
        select: { emergencyCardConfig: true },
      });
      if (!existing) {
        throw new NotFoundException('Patient profile not found');
      }
      const current = this.normalizeIceSectionConfig(existing.emergencyCardConfig);
      const nextConfig = {
        bloodGroup: typeof patch.bloodGroup === 'boolean' ? patch.bloodGroup : current.bloodGroup,
        allergies: typeof patch.allergies === 'boolean' ? patch.allergies : current.allergies,
        conditions: typeof patch.conditions === 'boolean' ? patch.conditions : current.conditions,
        medications:
          typeof patch.medications === 'boolean' ? patch.medications : current.medications,
        contacts: typeof patch.contacts === 'boolean' ? patch.contacts : current.contacts,
      };
      await tx.patient.update({
        where: { id: patientId },
        data: { emergencyCardConfig: nextConfig },
      });
    });
    return this.getIceCard(user);
  }
}
