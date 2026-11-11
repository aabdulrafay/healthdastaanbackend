import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PhrRepository } from './phr.repository';
import { AuthenticatedUser } from 'src/common/decorators/current-user.decorator';
import { SYSTEM_ORGANIZATION_ID } from 'src/database/constants';
import { DbContext } from 'src/database/db-context';
import { FileUploadValidator } from 'src/common/validators/file-upload.validator';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import * as crypto from 'crypto';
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
  CreateAllergyDto,
  UpdateAllergyDto,
  CreateDocumentDto,
  UpdateDocumentDto,
  QueryEncountersDto,
  QueryObservationsDto,
  QueryConditionsDto,
  QueryMedicationRequestsDto,
  QueryMedicationStatementsDto,
  QueryAllergiesDto,
  QueryDocumentsDto,
} from './dto';

@Injectable()
export class PhrService {
  private readonly logger = new Logger(PhrService.name);
  private s3Client: S3Client | null = null;
  private readonly bucketName: string;

  constructor(
    private readonly phrRepository: PhrRepository,
    private readonly configService: ConfigService,
  ) {
    const storage = this.configService.get('app.storage');
    this.bucketName = storage?.bucketName || 'healthdastaan-docs';

    if (storage?.accessKeyId && storage?.secretAccessKey && storage?.endpoint) {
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
  // CONTEXT & IDENTITY RESOLUTION (Zero Client Trust)
  // ============================================================================

  /**
   * Resolves the authenticated user's patient profile and builds an RLS DbContext.
   * Never trusts client-supplied patient IDs.
   */
  async resolvePatientContext(user: AuthenticatedUser): Promise<{ patientId: string; ctx: DbContext }> {
    let patientId = user.patientId;

    if (!patientId) {
      const patient = await this.phrRepository.findPatientByUserId(user.id);
      if (!patient) {
        throw new NotFoundException(
          'Patient profile not found for this user account. Please complete patient registration or switch to patient role.',
        );
      }
      patientId = patient.id;
    }

    const ctx: DbContext = {
      patientId,
      userId: user.id,
      organizationId: SYSTEM_ORGANIZATION_ID,
    };

    return { patientId, ctx };
  }

  // ============================================================================
  // 1. PATIENT PROFILE & IDENTIFIERS
  // ============================================================================

  async getProfile(user: AuthenticatedUser) {
    const { patientId, ctx } = await this.resolvePatientContext(user);
    const patient = await this.phrRepository.findPatientById(patientId, ctx);
    if (!patient) {
      throw new NotFoundException('Patient record not found');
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

    return this.phrRepository.updatePatient(patientId, updateData, ctx);
  }

  async addIdentifier(user: AuthenticatedUser, dto: CreateIdentifierDto) {
    const { patientId, ctx } = await this.resolvePatientContext(user);

    let finalValue = dto.value.trim();
    if (dto.idType === 'cnic_hash') {
      // If client sent raw CNIC (13 digits or hyphenated), compute HMAC-SHA256 with secret pepper
      const digitsOnly = finalValue.replace(/\D/g, '');
      if (digitsOnly.length === 13) {
        const cnicSecret =
          this.configService.get<string>('app.security.cnicHmacSecret') ||
          'dev_cnic_hmac_secret_key_minimum_32_characters_long';
        finalValue = crypto.createHmac('sha256', cnicSecret).update(digitsOnly).digest('hex');
      }
    }

    return this.phrRepository.createPatientIdentifier(
      {
        patientId,
        idType: dto.idType,
        system: dto.system.trim(),
        value: finalValue,
        organizationId: dto.organizationId || null,
      },
      ctx,
    );
  }

  async listIdentifiers(user: AuthenticatedUser) {
    const { patientId } = await this.resolvePatientContext(user);
    return this.phrRepository.findPatientIdentifiers(patientId);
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

    return this.phrRepository.createEncounter(
      {
        patientId,
        organizationId: dto.organizationId || SYSTEM_ORGANIZATION_ID,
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

  async listEncounters(user: AuthenticatedUser, query: QueryEncountersDto) {
    const { patientId, ctx } = await this.resolvePatientContext(user);
    return this.phrRepository.findEncounters(patientId, query, ctx);
  }

  async getEncounter(user: AuthenticatedUser, id: string) {
    const { patientId, ctx } = await this.resolvePatientContext(user);
    const encounter = await this.phrRepository.findEncounterById(id, ctx);
    if (!encounter || (patientId && encounter.patientId !== patientId)) {
      throw new NotFoundException(`Encounter with ID '${id}' not found`);
    }
    return encounter;
  }

  async updateEncounter(user: AuthenticatedUser, id: string, dto: UpdateEncounterDto) {
    const { ctx } = await this.resolvePatientContext(user);
    await this.getEncounter(user, id);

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

    if (
      dto.valueNumeric === undefined &&
      dto.valueString === undefined &&
      dto.components === undefined
    ) {
      throw new BadRequestException(
        'Observation must specify at least one finding: valueNumeric, valueString, or components',
      );
    }

    return this.phrRepository.createObservation(
      {
        patientId,
        organizationId: dto.organizationId || SYSTEM_ORGANIZATION_ID,
        encounterId: dto.encounterId || null,
        category: dto.category.trim(),
        code: dto.code.trim(),
        codeDisplay: dto.codeDisplay?.trim() || null,
        status: dto.status || 'final',
        valueNumeric: dto.valueNumeric !== undefined ? dto.valueNumeric : null,
        valueString: dto.valueString?.trim() || null,
        unit: dto.unit?.trim() || null,
        components: dto.components || null,
        referenceLow: dto.referenceLow !== undefined ? dto.referenceLow : null,
        referenceHigh: dto.referenceHigh !== undefined ? dto.referenceHigh : null,
        effectiveTime: dto.effectiveTime ? new Date(dto.effectiveTime) : new Date(),
        recordedByUserId: user.id,
        isActive: true,
      },
      ctx,
    );
  }

  async listObservations(user: AuthenticatedUser, query: QueryObservationsDto) {
    const { patientId, ctx } = await this.resolvePatientContext(user);
    return this.phrRepository.findObservations(patientId, query, ctx);
  }

  async getObservation(user: AuthenticatedUser, id: string) {
    const { patientId, ctx } = await this.resolvePatientContext(user);
    const obs = await this.phrRepository.findObservationById(id, ctx);
    if (!obs || !obs.isActive || (patientId && obs.patientId !== patientId)) {
      throw new NotFoundException(`Observation with ID '${id}' not found`);
    }
    return obs;
  }

  async updateObservation(user: AuthenticatedUser, id: string, dto: UpdateObservationDto) {
    const { ctx } = await this.resolvePatientContext(user);
    await this.getObservation(user, id);

    const updateData: any = {};
    if (dto.status !== undefined) updateData.status = dto.status;
    if (dto.valueNumeric !== undefined) updateData.valueNumeric = dto.valueNumeric;
    if (dto.valueString !== undefined) updateData.valueString = dto.valueString.trim();
    if (dto.unit !== undefined) updateData.unit = dto.unit.trim();
    if (dto.components !== undefined) updateData.components = dto.components;
    if (dto.referenceLow !== undefined) updateData.referenceLow = dto.referenceLow;
    if (dto.referenceHigh !== undefined) updateData.referenceHigh = dto.referenceHigh;
    if (dto.isActive !== undefined) updateData.isActive = dto.isActive;
    if (dto.effectiveTime !== undefined) updateData.effectiveTime = new Date(dto.effectiveTime);

    return this.phrRepository.updateObservation(id, updateData, ctx);
  }

  // ============================================================================
  // 4. CONDITIONS (Diagnoses & Problems)
  // ============================================================================

  async createCondition(user: AuthenticatedUser, dto: CreateConditionDto) {
    const { patientId, ctx } = await this.resolvePatientContext(user);

    return this.phrRepository.createCondition(
      {
        patientId,
        organizationId: dto.organizationId || SYSTEM_ORGANIZATION_ID,
        encounterId: dto.encounterId || null,
        code: dto.code.trim(),
        codeDisplay: dto.codeDisplay?.trim() || null,
        clinicalStatus: dto.clinicalStatus,
        verificationStatus: dto.verificationStatus || 'confirmed',
        onsetDate: dto.onsetDate ? new Date(dto.onsetDate) : null,
        abatementDate: dto.abatementDate ? new Date(dto.abatementDate) : null,
        recordedByUserId: user.id,
      },
      ctx,
    );
  }

  async listConditions(user: AuthenticatedUser, query: QueryConditionsDto) {
    const { patientId, ctx } = await this.resolvePatientContext(user);
    return this.phrRepository.findConditions(patientId, query, ctx);
  }

  async getCondition(user: AuthenticatedUser, id: string) {
    const { patientId, ctx } = await this.resolvePatientContext(user);
    const cond = await this.phrRepository.findConditionById(id, ctx);
    if (!cond || (patientId && cond.patientId !== patientId)) {
      throw new NotFoundException(`Condition with ID '${id}' not found`);
    }
    return cond;
  }

  async updateCondition(user: AuthenticatedUser, id: string, dto: UpdateConditionDto) {
    const { ctx } = await this.resolvePatientContext(user);
    await this.getCondition(user, id);

    const updateData: any = {};
    if (dto.clinicalStatus !== undefined) updateData.clinicalStatus = dto.clinicalStatus;
    if (dto.verificationStatus !== undefined) updateData.verificationStatus = dto.verificationStatus;
    if (dto.codeDisplay !== undefined) updateData.codeDisplay = dto.codeDisplay.trim();
    if (dto.onsetDate !== undefined) updateData.onsetDate = new Date(dto.onsetDate);
    if (dto.abatementDate !== undefined) updateData.abatementDate = new Date(dto.abatementDate);

    return this.phrRepository.updateCondition(id, updateData, ctx);
  }

  // ============================================================================
  // 5. MEDICATION REQUESTS (Prescribed)
  // ============================================================================

  async createMedicationRequest(user: AuthenticatedUser, dto: CreateMedicationRequestDto) {
    const { patientId, ctx } = await this.resolvePatientContext(user);

    return this.phrRepository.createMedicationRequest(
      {
        patientId,
        organizationId: dto.organizationId || SYSTEM_ORGANIZATION_ID,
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
  }

  async listMedicationRequests(user: AuthenticatedUser, query: QueryMedicationRequestsDto) {
    const { patientId, ctx } = await this.resolvePatientContext(user);
    return this.phrRepository.findMedicationRequests(patientId, query, ctx);
  }

  async getMedicationRequest(user: AuthenticatedUser, id: string) {
    const { patientId, ctx } = await this.resolvePatientContext(user);
    const med = await this.phrRepository.findMedicationRequestById(id, ctx);
    if (!med || (patientId && med.patientId !== patientId)) {
      throw new NotFoundException(`Medication request with ID '${id}' not found`);
    }
    return med;
  }

  async updateMedicationRequest(user: AuthenticatedUser, id: string, dto: UpdateMedicationRequestDto) {
    const { ctx } = await this.resolvePatientContext(user);
    await this.getMedicationRequest(user, id);

    const updateData: any = {};
    if (dto.status !== undefined) updateData.status = dto.status;
    if (dto.dosageText !== undefined) updateData.dosageText = dto.dosageText.trim();

    return this.phrRepository.updateMedicationRequest(id, updateData, ctx);
  }

  // ============================================================================
  // 6. MEDICATION STATEMENTS (Patient-Reported)
  // ============================================================================

  async createMedicationStatement(user: AuthenticatedUser, dto: CreateMedicationStatementDto) {
    const { patientId, ctx } = await this.resolvePatientContext(user);

    return this.phrRepository.createMedicationStatement(
      {
        patientId,
        organizationId: dto.organizationId || SYSTEM_ORGANIZATION_ID,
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
  }

  async listMedicationStatements(user: AuthenticatedUser, query: QueryMedicationStatementsDto) {
    const { patientId, ctx } = await this.resolvePatientContext(user);
    return this.phrRepository.findMedicationStatements(patientId, query, ctx);
  }

  async getMedicationStatement(user: AuthenticatedUser, id: string) {
    const { patientId, ctx } = await this.resolvePatientContext(user);
    const med = await this.phrRepository.findMedicationStatementById(id, ctx);
    if (!med || (patientId && med.patientId !== patientId)) {
      throw new NotFoundException(`Medication statement with ID '${id}' not found`);
    }
    return med;
  }

  async updateMedicationStatement(user: AuthenticatedUser, id: string, dto: UpdateMedicationStatementDto) {
    const { ctx } = await this.resolvePatientContext(user);
    await this.getMedicationStatement(user, id);

    const updateData: any = {};
    if (dto.status !== undefined) updateData.status = dto.status;
    if (dto.dosageText !== undefined) updateData.dosageText = dto.dosageText.trim();
    if (dto.effectiveEnd !== undefined) updateData.effectiveEnd = new Date(dto.effectiveEnd);

    return this.phrRepository.updateMedicationStatement(id, updateData, ctx);
  }

  // ============================================================================
  // 7. ALLERGY INTOLERANCES
  // ============================================================================

  async createAllergy(user: AuthenticatedUser, dto: CreateAllergyDto) {
    const { patientId, ctx } = await this.resolvePatientContext(user);

    return this.phrRepository.createAllergy(
      {
        patientId,
        organizationId: dto.organizationId || SYSTEM_ORGANIZATION_ID,
        substanceCode: dto.substanceCode.trim(),
        substanceDisplay: dto.substanceDisplay.trim(),
        reaction: dto.reaction?.trim() || null,
        severity: dto.severity || null,
        clinicalStatus: dto.clinicalStatus || 'active',
        recordedDate: dto.recordedDate ? new Date(dto.recordedDate) : new Date(),
      },
      ctx,
    );
  }

  async listAllergies(user: AuthenticatedUser, query: QueryAllergiesDto) {
    const { patientId, ctx } = await this.resolvePatientContext(user);
    return this.phrRepository.findAllergies(patientId, query, ctx);
  }

  async getAllergy(user: AuthenticatedUser, id: string) {
    const { patientId, ctx } = await this.resolvePatientContext(user);
    const allergy = await this.phrRepository.findAllergyById(id, ctx);
    if (!allergy || (patientId && allergy.patientId !== patientId)) {
      throw new NotFoundException(`Allergy intolerance with ID '${id}' not found`);
    }
    return allergy;
  }

  async updateAllergy(user: AuthenticatedUser, id: string, dto: UpdateAllergyDto) {
    const { ctx } = await this.resolvePatientContext(user);
    await this.getAllergy(user, id);

    const updateData: any = {};
    if (dto.clinicalStatus !== undefined) updateData.clinicalStatus = dto.clinicalStatus;
    if (dto.severity !== undefined) updateData.severity = dto.severity;
    if (dto.reaction !== undefined) updateData.reaction = dto.reaction.trim();

    return this.phrRepository.updateAllergy(id, updateData, ctx);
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
      throw new BadRequestException('A valid clinical document file (PDF, JPEG, or PNG) is required');
    }

    // Enforce size, mime whitelist, svg rejection, and binary magic bytes
    FileUploadValidator.validate(file);

    const { patientId, ctx } = await this.resolvePatientContext(user);

    const checksumSha256 = crypto.createHash('sha256').update(file.buffer).digest('hex');
    const safeOriginalName = (file.originalname || 'document.pdf').replace(/[^a-zA-Z0-9._-]/g, '_');
    const fileKey = `clinical-documents/${patientId}/${Date.now()}-${crypto.randomUUID()}-${safeOriginalName}`;

    // Upload to Cloudflare R2 / S3 if client is configured
    if (this.s3Client) {
      try {
        await this.s3Client.send(
          new PutObjectCommand({
            Bucket: this.bucketName,
            Key: fileKey,
            Body: file.buffer,
            ContentType: file.mimetype || 'application/octet-stream',
          }),
        );
        this.logger.log(`Uploaded document to S3/R2 with key: ${fileKey}`);
      } catch (err: any) {
        this.logger.warn(`Failed to upload to S3: ${err?.message || err}. Continuing with metadata persistence.`);
      }
    }

    return this.phrRepository.createDocumentReference(
      {
        patientId,
        organizationId: dto.organizationId || SYSTEM_ORGANIZATION_ID,
        encounterId: dto.encounterId || null,
        docType: dto.docType,
        status: 'current',
        fileKey,
        fileName: safeOriginalName,
        contentType: file.mimetype || 'application/octet-stream',
        sizeBytes: file.size || file.buffer.length,
        checksumSha256,
        description: dto.description?.trim() || null,
        uploadedByUserId: user.id,
      },
      ctx,
    );
  }

  async listDocuments(user: AuthenticatedUser, query: QueryDocumentsDto) {
    const { patientId, ctx } = await this.resolvePatientContext(user);
    return this.phrRepository.findDocumentReferences(patientId, query, ctx);
  }

  async getDocument(user: AuthenticatedUser, id: string) {
    const { patientId, ctx } = await this.resolvePatientContext(user);
    const doc = await this.phrRepository.findDocumentReferenceById(id, ctx);
    if (!doc || (patientId && doc.patientId !== patientId)) {
      throw new NotFoundException(`Document reference with ID '${id}' not found`);
    }
    return doc;
  }

  async updateDocument(user: AuthenticatedUser, id: string, dto: UpdateDocumentDto) {
    const { ctx } = await this.resolvePatientContext(user);
    await this.getDocument(user, id);

    const updateData: any = {};
    if (dto.status !== undefined) updateData.status = dto.status;
    if (dto.description !== undefined) updateData.description = dto.description.trim();

    return this.phrRepository.updateDocumentReference(id, updateData, ctx);
  }
}
