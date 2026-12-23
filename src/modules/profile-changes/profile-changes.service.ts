import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ApprovalStatus,
  AuditOutcome,
  Gender,
  IdentifierType,
  OrganizationStatus,
  ProfileChangeRequestStatus,
  VerifiedStatus,
  Prisma,
} from '@prisma/client';
import { createHmac } from 'crypto';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from 'src/database/prisma.service';
import { AuthenticatedUser } from 'src/common/decorators/current-user.decorator';
import { decryptSecret, encryptCnic, encryptSecret, hashCnicHmac } from 'src/common/utils/cnic-crypto.util';
import {
  isSupportedName,
  isValidBirthDate,
  isValidIsoAlpha2,
  isValidQualificationYear,
  normalizeCnic,
  normalizePassportNumber,
  normalizeRegistrationNumber,
} from 'src/common/validators';
import { SYSTEM_ORGANIZATION_ID } from 'src/database/constants';
import { errorEntry } from 'src/common/utils/api-error.util';
import { AuditService } from '../audit/audit.service';
import { queueFhirSyncInTx } from '../fhir/outbox.util';
import { CreateProfileChangeRequestDto } from './dto/create-profile-change-request.dto';

type RequestRole = 'patient' | 'practitioner' | 'org_staff';
type RequestField =
  | 'full_name'
  | 'identity_number'
  | 'date_of_birth'
  | 'sex'
  | 'category'
  | 'registration_authority'
  | 'registration_number'
  | 'qualifications'
  | 'specializations'
  | 'type';

const FIELDS_BY_ROLE: Record<RequestRole, RequestField[]> = {
  patient: ['full_name', 'identity_number', 'date_of_birth', 'sex'],
  practitioner: [
    'category',
    'registration_authority',
    'registration_number',
    'qualifications',
    'specializations',
  ],
  org_staff: ['type', 'registration_number'],
};

@Injectable()
export class ProfileChangesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly configService: ConfigService,
  ) {}

  private getEncryptionKey(): string {
    const key =
      this.configService.get<string>('app.security.cnicEncryptionKey') ||
      process.env.CNIC_ENCRYPTION_KEY;
    if (key) return key;
    if (process.env.NODE_ENV === 'test') return 'test_cnic_encryption_key_32bytes!';
    throw new Error('CNIC_ENCRYPTION_KEY is not configured');
  }

  private getHmacSecret(): string {
    const secret =
      this.configService.get<string>('app.security.cnicHmacSecret') ||
      process.env.CNIC_HMAC_SECRET;
    if (secret) return secret;
    if (process.env.NODE_ENV === 'test') {
      return 'test_cnic_hmac_secret_key_minimum_32_characters_long';
    }
    throw new Error('CNIC_HMAC_SECRET is not configured');
  }

  private getRequesterRole(user: AuthenticatedUser): RequestRole {
    const activeRole = user.activeRole as RequestRole | undefined;
    const role =
      (activeRole && user.roles.includes(activeRole) && FIELDS_BY_ROLE[activeRole] ? activeRole : undefined) ||
      (user.roles.find((value) =>
        Object.prototype.hasOwnProperty.call(FIELDS_BY_ROLE, value),
      ) as RequestRole | undefined);
    if (!role) throw new ForbiddenException('A supported profile role is required.');
    return role;
  }

  private context(user: AuthenticatedUser) {
    return {
      userId: user.id,
      patientId: user.patientId || undefined,
      practitionerId: user.practitionerId || undefined,
      organizationId: user.organizationIds?.[0],
      isAdmin: user.roles.some((role) =>
        ['verification_admin', 'super_admin'].includes(role),
      ),
    };
  }

  async create(user: AuthenticatedUser, dto: CreateProfileChangeRequestDto, ipAddress?: string) {
    const role = this.getRequesterRole(user);
    const field = dto.field as RequestField;
    if (!FIELDS_BY_ROLE[role].includes(field)) {
      throw new BadRequestException({
        errorCode: 'PROFILE_CHANGE_FIELD_INVALID',
        field: 'field',
        message: 'This profile field cannot be changed for the selected account type.',
      });
    }

    const reason = dto.reason.trim();
    if (!reason) {
      throw new BadRequestException({ field: 'reason', message: 'A change request reason is required.' });
    }
    const normalizedValue = JSON.stringify(dto.newValue);
    const registrationChange = role === 'practitioner' &&
      (field === 'registration_authority' || field === 'registration_number');
    if (!normalizedValue || (!registrationChange && (normalizedValue === 'null' || normalizedValue === '""'))) {
      throw new BadRequestException({
        errorCode: 'PROFILE_CHANGE_VALUE_INVALID',
        field: 'newValue',
        message: 'A new value is required.',
      });
    }

    return this.prisma.withContext(this.context(user), async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${user.id}::text, 442105))`;
      const threshold = new Date(Date.now() - 86_400_000);
      const count = await tx.profileChangeRequest.count({ where: { userId: user.id, createdAt: { gte: threshold } } });
      if (count >= 5) {
        throw new HttpException('Try submitting another profile change tomorrow.', HttpStatus.TOO_MANY_REQUESTS);
      }
      const target = await this.resolveTarget(tx, user, role);
      if (target.practitionerId && registrationChange) {
        const registration = await tx.practitioner.findUniqueOrThrow({
          where: { id: target.practitionerId },
          select: { registrationAuthority: true, registrationNumber: true },
        });
        this.resolveRegistrationChange(registration, field, dto.newValue);
      }
      if (dto.supportingDocumentId) {
        let documentExists: { id: string } | null;
        if (role === 'practitioner') {
          if (!target.practitionerId) {
            throw new NotFoundException('Practitioner profile was not found.');
          }
          documentExists = await tx.practitionerCredential.findFirst({
            where: { id: dto.supportingDocumentId, practitionerId: target.practitionerId },
            select: { id: true },
          });
        } else {
          documentExists = await tx.documentReference.findFirst({
            where: {
              id: dto.supportingDocumentId,
              patientId: target.patientId || undefined,
              organizationId: target.organizationId || undefined,
            },
            select: { id: true },
          });
        }
        if (!documentExists) {
          throw new BadRequestException({
            errorCode: 'PROFILE_CHANGE_DOCUMENT_INVALID',
            field: 'supportingDocumentId',
            message: 'The supporting document does not belong to this profile.',
          });
        }
      }

      const identityChange = role === 'patient' && field === 'identity_number';
      const previousValue = await this.readPreviousValue(tx, target, role, field);
      const request = await tx.profileChangeRequest.create({
        data: {
          userId: user.id,
          patientId: target.patientId,
          practitionerId: target.practitionerId,
          organizationId: target.organizationId,
          role,
          field,
          newValue: identityChange ? null : normalizedValue,
          newValueEncrypted: identityChange
            ? encryptSecret(normalizedValue, this.getEncryptionKey())
            : null,
          previousValueEncrypted:
            previousValue === null
              ? null
              : encryptSecret(JSON.stringify(previousValue), this.getEncryptionKey()),
          supportingDocumentId:
            role === 'practitioner' ? null : dto.supportingDocumentId || null,
          supportingCredentialId:
            role === 'practitioner' ? dto.supportingDocumentId || null : null,
          reason,
        },
        select: {
          id: true,
          role: true,
          field: true,
          status: true,
          reason: true,
          supportingDocumentId: true,
          supportingCredentialId: true,
          createdAt: true,
        },
      });
      await this.auditService.logInTransaction(tx, {
        actorUserId: user.id,
        patientId: target.patientId,
        organizationId: target.organizationId,
        actionCode: 'FIELD_CHANGE_REQUESTED',
        resourceType: 'profile_change_requests',
        resourceId: request.id,
        outcome: AuditOutcome.success,
        ipAddress,
        metadata: { role, field },
      });
      return request;
    });
  }

  async listOwn(user: AuthenticatedUser, query?: { page?: number; limit?: number }) {
    this.getRequesterRole(user);
    const page = Math.max(1, query?.page ?? 1);
    const limit = Math.min(100, Math.max(1, query?.limit ?? 20));
    const skip = (page - 1) * limit;
    return this.prisma.withContext(this.context(user), async (tx) => {
      const [total, data] = await Promise.all([
        tx.profileChangeRequest.count({ where: { userId: user.id } }),
        tx.profileChangeRequest.findMany({
          where: { userId: user.id },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip,
          take: limit,
          select: {
            id: true,
            role: true,
            field: true,
            status: true,
            reason: true,
            supportingDocumentId: true,
            supportingCredentialId: true,
            reviewedAt: true,
            note: true,
            createdAt: true,
          },
        }),
      ]);
      return {
        data,
        meta: {
          page,
          limit,
          total,
          totalPages: total === 0 ? 0 : Math.ceil(total / limit),
        },
      };
    });
  }

  async cancel(user: AuthenticatedUser, id: string, ipAddress?: string) {
    this.getRequesterRole(user);
    return this.prisma.withContext(this.context(user), async (tx) => {
      const result = await tx.profileChangeRequest.updateMany({
        where: {
          id,
          userId: user.id,
          status: ProfileChangeRequestStatus.pending,
        },
        data: { status: ProfileChangeRequestStatus.cancelled },
      });
      if (result.count !== 1) {
        throw new ConflictException({
          errorCode: 'PROFILE_CHANGE_NOT_CANCELLABLE',
          message: 'Only your pending change requests can be cancelled.',
        });
      }
      const request = await tx.profileChangeRequest.findUniqueOrThrow({ where: { id } });
      await this.auditService.logInTransaction(tx, {
        actorUserId: user.id,
        patientId: request.patientId,
        organizationId: request.organizationId,
        actionCode: 'FIELD_CHANGE_CANCELLED',
        resourceType: 'profile_change_requests',
        resourceId: id,
        outcome: AuditOutcome.success,
        ipAddress,
        metadata: { field: request.field, role: request.role },
      });
      return { id, status: ProfileChangeRequestStatus.cancelled };
    });
  }

  async listForReview(user: AuthenticatedUser, query?: { page?: number; limit?: number }) {
    this.assertReviewer(user);
    const page = Math.max(1, query?.page ?? 1);
    const limit = Math.min(100, Math.max(1, query?.limit ?? 20));
    const skip = (page - 1) * limit;
    return this.prisma.withContext(this.context(user), async (tx) => {
      const where = { status: ProfileChangeRequestStatus.pending };
      const [total, items] = await Promise.all([
        tx.profileChangeRequest.count({ where }),
        tx.profileChangeRequest.findMany({
          where,
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          skip,
          take: limit,
          select: {
            id: true,
            userId: true,
            patientId: true,
            practitionerId: true,
            organizationId: true,
            role: true,
            field: true,
            newValue: true,
            newValueEncrypted: true,
            reason: true,
            supportingDocumentId: true,
            supportingCredentialId: true,
            createdAt: true,
          },
        }),
      ]);
      const data = items.map(({ newValueEncrypted, ...item }) => ({
        ...item,
        valueProvided: Boolean(newValueEncrypted || item.newValue),
      }));
      return {
        data,
        meta: {
          page,
          limit,
          total,
          totalPages: total === 0 ? 0 : Math.ceil(total / limit),
        },
      };
    });
  }

  async review(
    user: AuthenticatedUser,
    id: string,
    approve: boolean,
    note: string,
    ipAddress?: string,
  ) {
    this.assertReviewer(user);
    const trimmedNote = note.trim();
    if (!trimmedNote) {
      throw new BadRequestException({
        errorCode: 'PROFILE_CHANGE_REVIEW_NOTE_REQUIRED',
        field: 'note',
        message: 'A review note is required.',
      });
    }

    return this.prisma.withContext(this.context(user), async (tx) => {
      const request = await tx.profileChangeRequest.findUnique({ where: { id } });
      if (!request) throw new NotFoundException('Profile change request was not found.');
      if (request.status !== ProfileChangeRequestStatus.pending) {
        throw new ConflictException({
          errorCode: 'PROFILE_CHANGE_ALREADY_REVIEWED',
          message: 'This profile change request is no longer pending.',
        });
      }
      const status = approve
        ? ProfileChangeRequestStatus.approved
        : ProfileChangeRequestStatus.rejected;
      const reviewedAt = new Date();
      const changed = await tx.profileChangeRequest.updateMany({
        where: { id, status: ProfileChangeRequestStatus.pending },
        data: {
          status,
          reviewedByUserId: user.id,
          reviewedAt,
          note: trimmedNote,
        },
      });
      if (changed.count !== 1) {
        throw new ConflictException({
          errorCode: 'PROFILE_CHANGE_ALREADY_REVIEWED',
          message: 'This profile change request was reviewed by another administrator.',
        });
      }
      if (approve) await this.applyChange(tx, request);
      await this.auditService.logInTransaction(tx, {
        actorUserId: user.id,
        patientId: request.patientId,
        organizationId: request.organizationId,
        actionCode: approve ? 'FIELD_CHANGE_APPROVED' : 'FIELD_CHANGE_REJECTED',
        resourceType: 'profile_change_requests',
        resourceId: id,
        outcome: AuditOutcome.success,
        ipAddress,
        metadata: { role: request.role, field: request.field },
      });
      return { id, status, reviewedAt, note: trimmedNote };
    });
  }

  private assertReviewer(user: AuthenticatedUser) {
    if (!user.roles.some((role) => ['verification_admin', 'super_admin'].includes(role))) {
      throw new ForbiddenException('Verification administrator role required.');
    }
  }

  private async resolveTarget(
    tx: Prisma.TransactionClient,
    user: AuthenticatedUser,
    role: RequestRole,
  ): Promise<{ patientId: string | null; practitionerId: string | null; organizationId: string | null }> {
    if (role === 'patient') {
      const patient = await tx.patient.findUnique({ where: { userId: user.id }, select: { id: true } });
      if (!patient) throw new NotFoundException('Patient profile was not found.');
      return { patientId: patient.id, practitionerId: null, organizationId: null };
    }
    if (role === 'practitioner') {
      const practitioner = await tx.practitioner.findUnique({
        where: { userId: user.id },
        select: { id: true },
      });
      if (!practitioner) throw new NotFoundException('Practitioner profile was not found.');
      return { patientId: null, practitionerId: practitioner.id, organizationId: null };
    }
    const organizationId = user.organizationIds?.[0];
    if (!organizationId) throw new NotFoundException('Active organization membership was not found.');
    const membership = await tx.organizationMember.findFirst({
      where: { userId: user.id, organizationId, status: 'active' },
      select: { organizationId: true },
    });
    if (!membership) throw new ForbiddenException('Active organization membership is required.');
    return { patientId: null, practitionerId: null, organizationId };
  }

  private async readPreviousValue(
    tx: Prisma.TransactionClient,
    target: {
      patientId: string | null;
      practitionerId: string | null;
      organizationId: string | null;
    },
    role: RequestRole,
    field: RequestField,
  ): Promise<unknown | null> {
    if (role === 'patient' && target.patientId) {
      if (field === 'identity_number') {
        const identifier = await tx.patientIdentifier.findFirst({
          where: {
            patientId: target.patientId,
            idType: {
              in: [
                IdentifierType.cnic,
                IdentifierType.cnic_hash,
                IdentifierType.passport,
                IdentifierType.foreign_national_id,
              ],
            },
          },
          orderBy: { createdAt: 'desc' },
          select: { idType: true, value: true, issuingCountry: true },
        });
        return identifier
          ? {
              idType: identifier.idType,
              value: identifier.value,
              issuingCountry: identifier.issuingCountry,
            }
          : null;
      }
      const patient = await tx.patient.findUnique({
        where: { id: target.patientId },
        select: { givenName: true, familyName: true, dob: true, gender: true },
      });
      if (!patient) return null;
      if (field === 'full_name') {
        return { givenName: patient.givenName, familyName: patient.familyName };
      }
      if (field === 'date_of_birth') {
        return patient.dob ? patient.dob.toISOString().slice(0, 10) : null;
      }
      if (field === 'sex') return patient.gender;
      return null;
    }
    if (role === 'practitioner' && target.practitionerId) {
      const practitioner = await tx.practitioner.findUnique({
        where: { id: target.practitionerId },
        select: {
          categoryReferenceCode: true,
          registrationAuthority: true,
          registrationNumber: true,
          qualifications: { select: { qualificationCode: true, qualificationYear: true } },
          specializations: { select: { specializationCode: true } },
        },
      });
      if (!practitioner) return null;
      if (field === 'category') return practitioner.categoryReferenceCode;
      if (field === 'registration_authority') return practitioner.registrationAuthority;
      if (field === 'registration_number') return practitioner.registrationNumber;
      if (field === 'qualifications') {
        return practitioner.qualifications;
      }
      if (field === 'specializations') {
        return practitioner.specializations.map((item) => item.specializationCode);
      }
      return null;
    }
    if (role === 'org_staff' && target.organizationId) {
      const organization = await tx.organization.findUnique({
        where: { id: target.organizationId },
        select: { typeCode: true, registrationNumber: true },
      });
      if (!organization) return null;
      if (field === 'type') return organization.typeCode;
      if (field === 'registration_number') return organization.registrationNumber;
    }
    return null;
  }

  private async applyChange(
    tx: Prisma.TransactionClient,
    request: {
      id: string;
      userId: string;
      patientId: string | null;
      practitionerId: string | null;
      organizationId: string | null;
      role: string;
      field: string;
      newValue: string | null;
      newValueEncrypted: string | null;
    },
  ) {
    const value = request.newValueEncrypted
      ? JSON.parse(decryptSecret(request.newValueEncrypted, this.getEncryptionKey()))
      : JSON.parse(request.newValue || 'null');
    if (request.role === 'patient' && request.patientId) {
      await this.applyPatientChange(tx, request.patientId, request.field, value);
      await queueFhirSyncInTx(tx, {
        patientId: request.patientId,
        organizationId: SYSTEM_ORGANIZATION_ID,
        resourceType: 'Patient',
        resourceId: request.patientId,
      });
      return;
    }
    if (request.role === 'practitioner' && request.practitionerId) {
      await this.applyPractitionerChange(tx, request.practitionerId, request.field, value);
      return;
    }
    if (request.role === 'org_staff' && request.organizationId) {
      const membership = await tx.organizationMember.findFirst({
        where: { userId: request.userId, organizationId: request.organizationId, status: 'active' },
        select: { organizationId: true },
      });
      if (!membership) throw new ForbiddenException('Active organization membership is required.');
      await this.applyOrganizationChange(tx, request.organizationId, request.field, value);
      return;
    }
    throw new BadRequestException({
      errorCode: 'PROFILE_CHANGE_TARGET_INVALID',
      message: 'The profile change request does not match an account profile.',
    });
  }

  private async applyPatientChange(
    tx: Prisma.TransactionClient,
    patientId: string,
    field: string,
    value: unknown,
  ) {
    if (field === 'full_name') {
      if (!value || typeof value !== 'object') throw this.invalidValue('full_name');
      const names = value as { givenName?: unknown; familyName?: unknown };
      if (
        typeof names.givenName !== 'string' ||
        typeof names.familyName !== 'string' ||
        !isSupportedName(names.givenName.trim()) ||
        !isSupportedName(names.familyName.trim())
      ) throw this.invalidValue('full_name');
      await tx.patient.update({
        where: { id: patientId },
        data: { givenName: names.givenName.trim(), familyName: names.familyName.trim() },
      });
      return;
    }
    if (field === 'date_of_birth') {
      if (!isValidBirthDate(value)) throw this.invalidValue(field);
      await tx.patient.update({ where: { id: patientId }, data: { dob: new Date(value) } });
      return;
    }
    if (field === 'sex') {
      if (typeof value !== 'string' || !Object.values(Gender).includes(value as Gender)) {
        throw this.invalidValue(field);
      }
      await tx.patient.update({ where: { id: patientId }, data: { gender: value as Gender } });
      return;
    }
    if (field === 'identity_number') {
      await this.applyPatientIdentityChange(tx, patientId, value);
      return;
    }
    throw this.invalidValue(field);
  }

  private async applyPatientIdentityChange(
    tx: Prisma.TransactionClient,
    patientId: string,
    value: unknown,
  ) {
    if (!value || typeof value !== 'object') throw this.invalidValue('identity_number');
    const identity = value as { idType?: unknown; value?: unknown; issuingCountry?: unknown };
    if (
      typeof identity.value !== 'string' ||
      !['cnic', 'passport', 'foreign_national_id'].includes(String(identity.idType))
    ) throw this.invalidValue('identity_number');
    const idType = identity.idType as IdentifierType;
    const isCnic = idType === IdentifierType.cnic;
    const normalized = String(isCnic
      ? normalizeCnic(identity.value)
      : normalizePassportNumber(identity.value));
    if (!(isCnic ? /^\d{13}$/ : /^[A-Z0-9]{6,9}$/).test(normalized)) {
      throw this.invalidValue('identity_number');
    }
    const issuingCountry = isCnic ? 'PK' : String(identity.issuingCountry).trim().toUpperCase();
    if (!isValidIsoAlpha2(issuingCountry)) throw this.invalidValue('identity_number');
    const lookupHash = isCnic
      ? hashCnicHmac(normalized, this.getHmacSecret())
      : createHmac('sha256', this.getHmacSecret())
          .update(`${issuingCountry}:${normalized}`)
          .digest('hex');
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lookupHash}))`;
    const duplicate = await tx.patientIdentifier.findFirst({
      where: {
        patientId: { not: patientId },
        verifiedStatus: VerifiedStatus.verified,
        OR: [{ lookupHash }, { value: lookupHash }],
      },
      select: { id: true },
    });
    if (duplicate) {
      throw new ConflictException({
        errorCode: 'IDENTIFIER_ALREADY_REGISTERED',
        field: 'identity_number',
        message: 'This identity number is already verified for another patient.',
      });
    }
    const existing = await tx.patientIdentifier.findFirst({
      where: {
        patientId,
        idType: {
          in: [
            IdentifierType.cnic,
            IdentifierType.passport,
            IdentifierType.foreign_national_id,
          ],
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (!existing) throw new NotFoundException('An existing identity record was not found.');
    await tx.patientIdentifier.update({
      where: { id: existing.id },
      data: {
        idType,
        system: isCnic
          ? 'https://healthdastaan.com/fhir/sid/pk-cnic'
          : `https://healthdastaan.com/fhir/sid/${idType}/${issuingCountry}`,
        value: isCnic
          ? encryptCnic(normalized, this.getEncryptionKey())
          : encryptSecret(normalized, this.getEncryptionKey()),
        issuingCountry,
        lookupHash,
        verifiedStatus: VerifiedStatus.unverified,
        verifiedAt: null,
      },
    });
  }

  private async applyPractitionerChange(
    tx: Prisma.TransactionClient,
    practitionerId: string,
    field: string,
    value: unknown,
  ) {
    const practitioner = await tx.practitioner.findUnique({ where: { id: practitionerId } });
    if (!practitioner) throw new NotFoundException('Practitioner profile was not found.');
    if (field === 'registration_authority' || field === 'registration_number') {
      const { authority, number } = this.resolveRegistrationChange(practitioner, field, value);
      const duplicate = await tx.practitioner.findFirst({
        where: {
          id: { not: practitionerId },
          registrationNumber: { equals: number, mode: 'insensitive' },
          OR: [
            { registrationAuthority: { equals: authority, mode: 'insensitive' } },
            ...(authority === 'PMDC' ? [{ registrationAuthority: null }] : []),
          ],
        },
        select: { id: true },
      });
      if (duplicate) {
        throw new ConflictException({
          errorCode: 'DUPLICATE_REGISTRATION_NUMBER',
          field,
          message: 'This registration number is already registered for this authority.',
        });
      }
      await tx.practitioner.update({
        where: { id: practitionerId },
        data: {
          registrationAuthority: authority,
          registrationNumber: number,
          verificationStatus: ApprovalStatus.pending,
          pmdcRegisterCheckedAt: null,
          pmdcRegisterCheckedByUserId: null,
        },
      });
    } else if (field === 'category') {
      if (typeof value !== 'string') throw this.invalidValue(field);
      const category = await tx.practitionerCategoryReference.findFirst({
        where: { code: value },
        select: { code: true, active: true },
      });
      if (!category) {
        throw new ConflictException({
          errorCode: 'PRACTITIONER_REFERENCE_UNAVAILABLE',
          field,
          message: 'The requested practitioner category has not been approved and activated.',
        });
      }
      if (!category.active) {
        throw new BadRequestException({
          errorCode: 'PRACTITIONER_CATEGORY_INACTIVE',
          field,
          message: 'This category is not available yet. Please choose another category.',
        });
      }
      await tx.practitioner.update({
        where: { id: practitionerId },
        data: {
          categoryReferenceCode: category.code,
          verificationStatus: ApprovalStatus.pending,
        },
      });
    } else if (field === 'qualifications' || field === 'specializations') {
      if (!Array.isArray(value) || value.length === 0) {
        throw this.invalidValue(field);
      }
      const category = practitioner.categoryReferenceCode;
      if (!category) {
        throw new ConflictException({
          errorCode: 'PRACTITIONER_REFERENCE_UNAVAILABLE',
          field,
          message: 'Practitioner reference mappings must be approved before this profile can be changed.',
        });
      }
      if (field === 'qualifications') {
        const requested = this.parseQualifications(value);
        const codes = [...requested.keys()];
        const accepted = await tx.practitionerCategoryQualification.findMany({
          where: { categoryCode: category, qualificationCode: { in: codes }, qualification: { active: true } },
          select: { qualificationCode: true },
        });
        if (accepted.length !== codes.length) throw this.invalidValue(field);
        const existing = await tx.practitionerQualification.findMany({
          where: { practitionerId },
          select: { qualificationCode: true, qualificationYear: true },
        });
        const years = new Map(existing.map((row) => [row.qualificationCode, row.qualificationYear]));
        for (const [code, year] of requested) {
          if (year !== undefined && year !== years.get(code) && !isValidQualificationYear(year, practitioner.dateOfBirth)) {
            throw new BadRequestException({
              errorCode: 'QUALIFICATION_YEAR_INVALID',
              field: 'qualificationYear',
              message: errorEntry('QUALIFICATION_YEAR_INVALID')!.messageEn,
            });
          }
        }
        await tx.practitionerQualification.deleteMany({
          where: { practitionerId, qualificationCode: { notIn: codes } },
        });
        for (const [qualificationCode, qualificationYear] of requested) {
          if (!years.has(qualificationCode)) {
            await tx.practitionerQualification.create({
              data: { practitionerId, qualificationCode, qualificationYear },
            });
          } else if (qualificationYear !== undefined && qualificationYear !== years.get(qualificationCode)) {
            await tx.practitionerQualification.update({
              where: { practitionerId_qualificationCode: { practitionerId, qualificationCode } },
              data: { qualificationYear },
            });
          }
        }
      } else {
        if (!value.every((item) => typeof item === 'string')) throw this.invalidValue(field);
        const accepted = await tx.practitionerCategorySpecialization.findMany({
          where: { categoryCode: category, specializationCode: { in: value as string[] }, specialization: { active: true } },
          select: { specializationCode: true },
        });
        if (accepted.length !== new Set(value).size) throw this.invalidValue(field);
        await tx.practitionerSpecialization.deleteMany({ where: { practitionerId } });
        await tx.practitionerSpecialization.createMany({
          data: (value as string[]).map((specializationCode) => ({ practitionerId, specializationCode })),
        });
      }
      await tx.practitioner.update({
        where: { id: practitionerId },
        data: { verificationStatus: ApprovalStatus.pending },
      });
    } else {
      throw this.invalidValue(field);
    }
  }

  private resolveRegistrationChange(
    practitioner: { registrationAuthority: string | null; registrationNumber: string },
    field: 'registration_authority' | 'registration_number',
    value: unknown,
  ) {
    const isNumber = field === 'registration_number';
    const authority = isNumber
      ? practitioner.registrationAuthority?.trim().toUpperCase() || 'PMDC'
      : typeof value === 'string' ? value.trim().toUpperCase() : '';
    const number = normalizeRegistrationNumber(isNumber ? value : practitioner.registrationNumber, {
      registrationAuthority: authority,
    });
    if (authority === 'PMDC' && (typeof number !== 'string' || !/^\d{1,7}-[A-Z]{1,2}$/.test(number))) {
      throw new BadRequestException({
        errorCode: 'PMDC_NUMBER_INVALID',
        field,
        message: errorEntry('PMDC_NUMBER_INVALID')!.messageEn,
      });
    }
    if (typeof value !== 'string' || value.trim().length < 2 || value.trim().length > 100 ||
      typeof number !== 'string') {
      throw this.invalidValue(field);
    }
    return { authority, number: number.trim() };
  }

  private parseQualifications(input: unknown[]): Map<string, number | undefined> {
    const qualifications = new Map<string, number | undefined>();
    for (const item of input) {
      const entry = typeof item === 'string' ? { qualificationCode: item } : item;
      if (!entry || typeof entry !== 'object' || !('qualificationCode' in entry) ||
        typeof entry.qualificationCode !== 'string' || !entry.qualificationCode.trim()) {
        throw this.invalidValue('qualifications');
      }
      const code = entry.qualificationCode.trim();
      if (qualifications.has(code)) throw this.invalidValue('qualifications');
      if ('qualificationYear' in entry && typeof entry.qualificationYear !== 'number') {
        throw new BadRequestException({
          errorCode: 'QUALIFICATION_YEAR_INVALID',
          field: 'qualificationYear',
          message: errorEntry('QUALIFICATION_YEAR_INVALID')!.messageEn,
        });
      }
      qualifications.set(code, 'qualificationYear' in entry ? entry.qualificationYear as number : undefined);
    }
    return qualifications;
  }

  private async applyOrganizationChange(
    tx: Prisma.TransactionClient,
    organizationId: string,
    field: string,
    value: unknown,
  ) {
    const org = await tx.organization.findUnique({ where: { id: organizationId } });
    if (!org || org.status !== OrganizationStatus.verified) {
      throw new ConflictException({
        errorCode: 'PROFILE_CHANGE_TARGET_INVALID',
        message: 'Only an approved organization profile can use locked-field change requests.',
      });
    }
    if (typeof value !== 'string' || !value.trim()) throw this.invalidValue(field);
    if (field === 'type') {
      await tx.organization.update({ where: { id: organizationId }, data: { typeCode: value.trim(), status: OrganizationStatus.pending } });
    } else if (field === 'registration_number') {
      await tx.organization.update({
        where: { id: organizationId },
        data: { registrationNumber: value.trim(), status: OrganizationStatus.pending },
      });
    } else {
      throw this.invalidValue(field);
    }
  }

  private invalidValue(field: string) {
    return new BadRequestException({
      errorCode: 'PROFILE_CHANGE_VALUE_INVALID',
      field,
      message: 'The proposed profile value is invalid.',
    });
  }
}
