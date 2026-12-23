import {
  Injectable,
  ConflictException,
  BadRequestException,
  UnauthorizedException,
  ForbiddenException,
  NotFoundException,
  InternalServerErrorException,
  HttpException,
  HttpStatus,
  Logger,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import { generateSecret, generateURI, verifySync } from 'otplib';
import { MailService } from '../mail/mail.service';
import { AuditService } from '../audit/audit.service';
import { IdentityService } from '../identity/identity.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  encryptCnic,
  decryptCnic,
  hashCnicHmac,
  isEncryptedCnic,
  encryptSecret,
  decryptSecret,
  formatCnic,
  maskCnic,
} from '../../common/utils/cnic-crypto.util';
import {
  VerificationChannel,
  VerificationPurpose,
  DevicePlatform,
  PractitionerCategory,
  Gender,
  IdentifierType,
  AuditOutcome,
  UserRole,
  PendingRegistrationType,
  IdentityReviewStatus,
  PendingRegistration,
  OrganizationStatus,
  OrgStaffRole,
  Prisma,
} from '@prisma/client';
import { AuthRepository, UserWithProfiles } from './auth.repository';
import { SessionPolicy, SessionPortal, sessionException } from './session-policy';
import { SessionService } from './session.service';
import {
  LoginDto,
  RegisterPatientDto,
  RegisterPractitionerDto,
  VerifyOtpDto,
  OtpPurpose,
  ResendOtpDto,
  SwitchRoleDto,
  AddPractitionerRoleDto,
  ForgotPasswordDto,
  ResetPasswordDto,
  RefreshTokenDto,
  LogoutDto,
  AuthResponseDto,
  RegisterResponseDto,
  TokenRefreshResponseDto,
  MessageResponseDto,
  UserProfileSummaryDto,
  SwitchRoleResponseDto,
  AddPractitionerRoleResponseDto,
  MfaSetupVerifyDto,
  MfaChallengeDto,
  MfaRegenerateRecoveryCodesDto,
  MfaSetupResponseDto,
  MfaSetupVerifyResponseDto,
  MfaRecoveryCodesResponseDto,
  StartContactVerificationDto,
  ConfirmContactVerificationDto,
  RevealIdentityDto,
} from './dto';
import { isValidIsoAlpha2, normalizePakistaniPhone, normalizeRegistrationNumber } from 'src/common/validators';

// Precomputed valid bcrypt hash for constant-time comparison when user does not exist (ADR-BE-004)
const DUMMY_BCRYPT_HASH = '$2b$10$APkl1P680V3.8zX8heHQYeyo8hKqy.EYDOeWvkUanHx1FqRRWZ3QC';
const CNIC_REGEX = /^(?:\d{13}|\d{5}-\d{7}-\d)$/;
const OTP_COOLDOWN_MS = 60 * 1000;
const MFA_CHALLENGE_TTL_MS = 5 * 60 * 1000;
const MFA_RATE_WINDOW_MS = 5 * 60 * 1000;
const MFA_RATE_MAX_ATTEMPTS = 5;
const APPLICATION_SESSION_TTL_MS = 10 * 60 * 1000;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly saltRounds = 12;
  private readonly mfaFailureWindows = new Map<string, number[]>();

  constructor(
    private readonly authRepository: AuthRepository,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly sessions: SessionService,
    private readonly sessionPolicy: SessionPolicy,
    @Optional() private readonly mailService?: MailService,
    @Optional() private readonly auditService?: AuditService,
    @Optional() private readonly identityService?: IdentityService,
    @Optional() private readonly notificationsService?: NotificationsService,
  ) {}

  // ============================================================================
  // 1. PATIENT REGISTRATION (OTP-FIRST: Stage challenge only, NO permanent rows)
  // ============================================================================
  async registerPatient(dto: RegisterPatientDto, ipAddress?: string): Promise<RegisterResponseDto> {
    if (!dto.phone || !dto.email) {
      throw new BadRequestException({
        errorCode: 'BAD_REQUEST',
        message: 'Both phone number and email are required for patient registration',
      });
    }

    await this.cleanupExpiredChallengesSafe();

    const nationalityCode = (dto.nationality_code || dto.nationalityCode || 'PK')
      .toUpperCase()
      .slice(0, 2);
    const nationalId = (dto.nationalId || dto.cnic)?.trim();
    const nationalIdType = dto.nationalIdType || (nationalityCode === 'PK' ? 'cnic' : 'foreign_national_id');
    const issuingCountry = dto.nationalIdIssuingCountry || (nationalIdType === 'cnic' ? 'PK' : undefined);
    const isPk = nationalIdType === 'cnic';
    this.validateNationalIdentifier(nationalIdType, nationalId, issuingCountry);

    const normalizedPhone = this.normalizeAndValidatePhone(dto.phone, nationalityCode);
    const normalizedEmail = dto.email.toLowerCase().trim();
    const names = this.parseNames(dto);
    const dobRaw = dto.dateOfBirth || dto.dob;
    const dob = dobRaw ? new Date(dobRaw) : null;

    let cnicLookupHash: string | null = null;
    let encryptedCnic: string | null = null;
    if (nationalId && isPk) {
      const encKey = this.getCnicEncryptionKey();
      const hmacSecret = this.getCnicHmacSecret();
      cnicLookupHash = hashCnicHmac(nationalId, hmacSecret);
      encryptedCnic = encryptCnic(nationalId, encKey);
    } else if (nationalId && issuingCountry) {
      cnicLookupHash = this.hashForeignIdentifier(nationalId, issuingCountry);
      encryptedCnic = encryptSecret(nationalId, this.getCnicEncryptionKey());
    }

    await this.enforceRegistrationRateLimit('patient', ipAddress, {
      email: normalizedEmail,
      phone: normalizedPhone,
      nationalIdHash: cnicLookupHash,
    });
    await this.assertNoDuplicateRegistration({
      role: 'patient',
      email: normalizedEmail,
      phone: normalizedPhone,
      nationalIdHash: cnicLookupHash,
      nationalIdField: 'nationalId',
      allowUnclaimedPatient: true,
    });

    const passwordHash = await bcrypt.hash(dto.password, this.saltRounds);
    const phoneOtp = this.generateOtp();
    const emailOtp = this.generateOtp();
    const channel: VerificationChannel = VerificationChannel.phone;
    const phoneExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
    const emailExpiresAt = new Date(Date.now() + 10 * 60 * 1000);

    const payloadJson = {
      givenName: names.givenName,
      familyName: names.familyName,
      dob: dob ? dob.toISOString() : null,
      gender: (dto.gender as Gender) || Gender.unknown,
      nationalityCode,
      passwordHash,
      nationalId: nationalId ? encryptedCnic! : null,
      nationalIdType,
      nationalIdIssuingCountry: issuingCountry || null,
      isPk,
    };

    const challenge = await this.authRepository.transaction(async (tx) => {
      await this.authRepository.deleteStalePendingRegistrationsForIdentity(
        {
          email: normalizedEmail,
          phone: normalizedPhone,
          cnicLookupHash,
        },
        tx,
      );

      return this.authRepository.createPendingRegistration(
        {
          registrationType: PendingRegistrationType.patient,
          email: normalizedEmail,
          phone: normalizedPhone,
          cnicLookupHash,
          channel,
          codeHash: phoneOtp.codeHash,
          phoneCodeHash: phoneOtp.codeHash,
          emailCodeHash: emailOtp.codeHash,
          phoneLastSentAt: new Date(),
          emailLastSentAt: new Date(),
          phoneExpiresAt,
          emailExpiresAt,
          payloadJson: payloadJson as unknown as Prisma.InputJsonValue,
          expiresAt: new Date(Math.min(phoneExpiresAt.getTime(), emailExpiresAt.getTime())),
        },
        tx,
      );
    });

    await this.dispatchRegistrationChallenges(
      normalizedPhone,
      normalizedEmail,
      names.givenName,
      phoneOtp.code,
      emailOtp.code,
    );

    void this.auditService?.log({
      actionCode: 'AUTH_REGISTER_CHALLENGE',
      resourceType: 'PendingRegistration',
      resourceId: challenge.id,
      metadata: { role: 'patient', nationalityCode },
    });

    return {
      userId: challenge.id,
      challengeId: challenge.id,
      roles: ['patient'],
      retryAfterSeconds: 60,
      message:
        'Verification codes sent. Verify both your phone number and email address to complete registration.',
      email: normalizedEmail,
      phone: normalizedPhone,
      unverifiedChannels: ['phone', 'email'],
    };
  }

  // ============================================================================
  // 2. PRACTITIONER REGISTRATION (OTP-FIRST: Stage challenge only)
  // ============================================================================
  async registerPractitioner(dto: RegisterPractitionerDto, ipAddress?: string): Promise<RegisterResponseDto> {
    if (!dto.email || !dto.phone) {
      throw new BadRequestException({
        errorCode: 'BAD_REQUEST',
        message: 'Both email and phone number are required',
      });
    }

    await this.cleanupExpiredChallengesSafe();

    const nationalityCode = (dto.nationality_code || dto.nationalityCode || 'PK')
      .toUpperCase()
      .slice(0, 2);
    const regCountry = (dto.registrationCountry || dto.registration_country || nationalityCode)
      .toUpperCase()
      .slice(0, 2);

    const nationalId = (dto.nationalId || dto.cnic)?.trim();
    const nationalIdType = dto.nationalIdType || (nationalityCode === 'PK' ? 'cnic' : 'foreign_national_id');
    const issuingCountry = dto.nationalIdIssuingCountry || (nationalIdType === 'cnic' ? 'PK' : undefined);
    const isPk = nationalIdType === 'cnic';
    this.validateNationalIdentifier(nationalIdType, nationalId, issuingCountry);

    const category = dto.categoryReferenceCode
      ? await this.authRepository.findActivePractitionerReference(dto.categoryReferenceCode)
      : null;
    const requiresReg = category?.requiresRegistrationNumber ?? true;
    const rawReg = dto.registrationNumber?.trim();
    if (requiresReg && !rawReg) {
      throw new BadRequestException({
        errorCode: 'VALIDATION_FAILED',
        field: 'registrationNumber',
        message: 'PMDC registration number is required for this category.',
      });
    }
    const authority = requiresReg
      ? (dto.registrationAuthority?.trim().toUpperCase() || 'PMDC')
      : (rawReg ? (dto.registrationAuthority?.trim().toUpperCase() || 'MEMBERSHIP') : 'NONE');
    const regNumber = rawReg
      ? String(normalizeRegistrationNumber(rawReg, { registrationAuthority: authority })).trim()
      : `NONE-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    await this.practitionerReferenceData(dto);

    let cnicLookupHash: string | null = null;
    let encryptedCnic: string | null = null;
    if (nationalId && isPk) {
      cnicLookupHash = hashCnicHmac(nationalId, this.getCnicHmacSecret());
      encryptedCnic = encryptCnic(nationalId, this.getCnicEncryptionKey());
    } else if (nationalId && issuingCountry) {
      cnicLookupHash = this.hashForeignIdentifier(nationalId, issuingCountry);
      encryptedCnic = encryptSecret(nationalId, this.getCnicEncryptionKey());
    }

    const normalizedPhone = this.normalizeAndValidatePhone(dto.phone, nationalityCode);
    const normalizedEmail = dto.email.toLowerCase().trim();
    const names = this.parseNames(dto);
    const dob = dto.dateOfBirth ? new Date(dto.dateOfBirth) : dto.dob ? new Date(dto.dob) : null;

    await this.enforceRegistrationRateLimit('practitioner', ipAddress, {
      email: normalizedEmail,
      phone: normalizedPhone,
      nationalIdHash: cnicLookupHash,
      registrationNumber: regNumber,
    });
    const existingPractitioner = rawReg
      ? await this.authRepository.findPractitionerByRegistrationNumber(regNumber, authority)
      : null;
    if (existingPractitioner) {
      throw new ConflictException({
        errorCode: 'DUPLICATE_REGISTRATION_NUMBER',
        message: 'A practitioner with this registration number is already registered.',
      });
    }
    await this.assertNoDuplicateRegistration({
      role: 'practitioner',
      email: normalizedEmail,
      phone: normalizedPhone,
      nationalIdHash: cnicLookupHash,
      nationalIdField: 'nationalId',
      allowUnclaimedPatient: true,
    });

    const passwordHash = await bcrypt.hash(dto.password, this.saltRounds);
    const phoneOtp = this.generateOtp();
    const emailOtp = this.generateOtp();
    const phoneExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
    const emailExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
    const channel: VerificationChannel = 'phone';

    const payloadJson = {
      givenName: names.givenName,
      familyName: names.familyName,
      dob: dob ? dob.toISOString() : null,
      gender: (dto.gender as Gender) || Gender.unknown,
      nationalityCode,
      passwordHash,
      registrationNumber: regNumber,
      registrationAuthority: authority,
      categoryReferenceCode: dto.categoryReferenceCode,
      qualificationCodes: dto.qualificationCodes,
      specializationCodes: dto.specializationCodes,
      qualificationYear: dto.qualificationYear,
      otherQualificationText: dto.otherQualificationText,
      registrationCountry: regCountry,
      category: dto.category as PractitionerCategory,
      qualification: dto.qualification?.trim() || null,
      bio: dto.bio?.trim() || null,
      nationalId: nationalId ? encryptedCnic! : null,
      nationalIdType,
      nationalIdIssuingCountry: issuingCountry || null,
      isPk,
    };

    const challenge = await this.authRepository.transaction(async (tx) => {
      await this.authRepository.deleteStalePendingRegistrationsForIdentity(
        {
          email: normalizedEmail,
          phone: normalizedPhone,
          cnicLookupHash,
          registrationNumber: regNumber,
          registrationAuthority: authority,
        },
        tx,
      );

      return this.authRepository.createPendingRegistration(
        {
          registrationType: PendingRegistrationType.practitioner,
          email: normalizedEmail,
          phone: normalizedPhone,
          cnicLookupHash,
          registrationNumber: regNumber,
          channel,
          codeHash: phoneOtp.codeHash,
          phoneCodeHash: phoneOtp.codeHash,
          emailCodeHash: emailOtp.codeHash,
          phoneLastSentAt: new Date(),
          emailLastSentAt: new Date(),
          phoneExpiresAt,
          emailExpiresAt,
          payloadJson: payloadJson as unknown as Prisma.InputJsonValue,
          expiresAt: new Date(Math.min(phoneExpiresAt.getTime(), emailExpiresAt.getTime())),
        },
        tx,
      );
    });

    await this.dispatchRegistrationChallenges(
      normalizedPhone,
      normalizedEmail,
      names.givenName || 'Doctor',
      phoneOtp.code,
      emailOtp.code,
    );

    void this.auditService?.log({
      actionCode: 'AUTH_REGISTER_PRACTITIONER_CHALLENGE',
      resourceType: 'PendingRegistration',
      resourceId: challenge.id,
      metadata: {
        role: 'practitioner',
        category: dto.category,
      },
    });

    return {
      userId: challenge.id,
      challengeId: challenge.id,
      roles: [],
      retryAfterSeconds: 60,
      message:
        'Verification codes sent. Verify both your phone number and email address to complete registration. Administrator approval is required before portal access is granted.',
      email: normalizedEmail,
      phone: normalizedPhone,
      unverifiedChannels: ['phone', 'email'],
    };
  }

  async assertRegistrationContactsAvailable(
    role: string,
    ipAddress: string | undefined,
    email: string,
    phone: string,
    additionalEmails: string[] = [],
  ): Promise<void> {
    await this.enforceRegistrationRateLimit(role, ipAddress, { email, phone, additionalEmails });
    await this.assertNoDuplicateRegistration({ role, email, phone });
  }

  // ============================================================================
  // 2B. AUTHORIZED ROLE-ADDITION WORKFLOW (Verified Patient -> Add Practitioner)
  // ============================================================================
  private async practitionerReferenceData(
    input: {
      categoryReferenceCode?: string;
      qualificationCodes?: string[];
      specializationCodes?: string[];
      qualificationYear?: number;
      otherQualificationText?: string;
    },
    tx?: Prisma.TransactionClient,
  ): Promise<Pick<Prisma.PractitionerUncheckedCreateInput,
    'categoryReferenceCode' | 'qualifications' | 'specializations'>> {
    const categoryCode = input.categoryReferenceCode;
    const qualifications = input.qualificationCodes || [];
    const specializations = input.specializationCodes || [];
    if (!categoryCode && !qualifications.length && !specializations.length &&
      input.qualificationYear == null && !input.otherQualificationText) return {};
    const category = categoryCode &&
      await this.authRepository.findActivePractitionerReference(categoryCode, tx);
    if (!category) {
      const existingCategory = categoryCode && this.authRepository.findPractitionerReferenceByCode
        ? await this.authRepository.findPractitionerReferenceByCode(categoryCode, tx)
        : null;
      if (existingCategory && !existingCategory.active) {
        throw new BadRequestException({
          errorCode: 'PRACTITIONER_CATEGORY_INACTIVE',
          field: 'categoryReferenceCode',
          message: 'This category is not available yet. Please choose another category.',
        });
      }
      throw new BadRequestException({
        errorCode: 'PRACTITIONER_REFERENCE_UNAVAILABLE',
        field: 'categoryReferenceCode',
        message: 'Select an active practitioner category from the reference list.',
      });
    }
    const allowedQualifications = new Set(category.qualifications.map((item) => item.qualificationCode));
    const allowedSpecializations = new Set(category.specializations.map((item) => item.specializationCode));
    if (!qualifications.length || qualifications.some((code) => !allowedQualifications.has(code))) {
      throw new BadRequestException({
        errorCode: 'PRACTITIONER_QUALIFICATION_MISMATCH',
        field: 'qualificationCodes',
        message: 'Select qualifications compatible with the practitioner category.',
      });
    }
    if (!specializations.length || specializations.some((code) => !allowedSpecializations.has(code))) {
      throw new BadRequestException({
        errorCode: 'PRACTITIONER_QUALIFICATION_MISMATCH',
        field: 'specializationCodes',
        message: 'Select at least one specialization compatible with the practitioner category.',
      });
    }
    if (qualifications.some((code) => code.toUpperCase() === 'OTHER') && !input.otherQualificationText?.trim()) {
      throw new BadRequestException({
        errorCode: 'PRACTITIONER_QUALIFICATION_MISMATCH',
        field: 'otherQualificationText',
        message: 'Describe the Other qualification for the verification administrator.',
      });
    }
    return {
      categoryReferenceCode: category.code,
      qualifications: { create: [...new Set(qualifications)].map((qualificationCode) => ({
        qualificationCode,
        qualificationYear: input.qualificationYear ?? null,
      })) },
      specializations: { create: [...new Set(specializations)].map((specializationCode) => ({
        specializationCode,
      })) },
    };
  }

  async addPractitionerRole(
    userId: string,
    dto: AddPractitionerRoleDto,
  ): Promise<AddPractitionerRoleResponseDto> {
    const existingUser = await this.authRepository.findUserById(userId);
    if (!existingUser || existingUser.status !== 'active') {
      throw new ForbiddenException({
        errorCode: 'FORBIDDEN',
        message: 'Account must be active and verified to add a practitioner role',
      });
    }
    if (!existingUser.patient) {
      throw new ForbiddenException({
        errorCode: 'FORBIDDEN',
        message: 'Only verified patient accounts can request practitioner role addition',
      });
    }
    if (existingUser.practitioner) {
      throw new ConflictException({
        errorCode: 'CONFLICT',
        message: 'A practitioner profile is already linked to this account',
      });
    }

    const category = dto.categoryReferenceCode
      ? await this.authRepository.findActivePractitionerReference(dto.categoryReferenceCode)
      : null;
    const requiresReg = category?.requiresRegistrationNumber ?? true;
    const rawReg = dto.registrationNumber?.trim();
    if (requiresReg && !rawReg) {
      throw new BadRequestException({
        errorCode: 'VALIDATION_FAILED',
        field: 'registrationNumber',
        message: 'PMDC registration number is required for this category.',
      });
    }
    const authority = requiresReg
      ? (dto.registrationAuthority?.trim().toUpperCase() || 'PMDC')
      : (rawReg ? (dto.registrationAuthority?.trim().toUpperCase() || 'MEMBERSHIP') : 'NONE');
    const regNumber = rawReg
      ? String(normalizeRegistrationNumber(rawReg, { registrationAuthority: authority })).trim()
      : `NONE-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const duplicate = rawReg
      ? await this.authRepository.findPractitionerByRegistrationNumber(regNumber, authority)
      : null;
    if (duplicate) {
      throw new ConflictException({
        errorCode: 'DUPLICATE_REGISTRATION_NUMBER',
        message: 'A practitioner with this registration number is already registered.',
      });
    }

    const regCountry = (
      dto.registrationCountry ||
      dto.registration_country ||
      existingUser.nationalityCode ||
      'PK'
    )
      .toUpperCase()
      .slice(0, 2);

    const parsed = this.parseNames({
      fullName: dto.fullName,
      givenName: dto.givenName || existingUser.patient.givenName,
      familyName: dto.familyName || existingUser.patient.familyName,
    });

    const createdPractitioner = await this.authRepository.transaction(async (tx) => {
      // Reference and qualification rows are RLS-protected; match the registration flow
      await tx.$executeRaw`SELECT set_config('app.system_context', 'true', true)`;
      const references = await this.practitionerReferenceData(dto, tx);
      const practitioner = await this.authRepository.createPractitioner(
        {
          userId: existingUser.id,
          givenName: parsed.givenName,
          familyName: parsed.familyName,
          gender: (dto.gender as Gender) || existingUser.patient?.gender || Gender.unknown,
          registrationNumber: regNumber,
          registrationAuthority: authority,
          dateOfBirth: dto.dateOfBirth || dto.dob ? new Date(dto.dateOfBirth || dto.dob!) : null,
          ...references,
          category: dto.category as PractitionerCategory,
          qualification: dto.otherQualificationText?.trim() || dto.qualification?.trim() || null,
          bio: dto.bio?.trim() || null,
          registrationCountry: regCountry,
          verificationStatus: 'pending',
        },
        tx,
      );

      if (tx?.organization?.create) {
        const orgName = `Dr. ${parsed.givenName} ${parsed.familyName} Practice`.trim();
        const independentOrg = await tx.organization.create({
          data: {
            name: orgName,
            typeCode: 'clinic',
            status: 'pending',
            isIndividual: true,
            contactEmail: existingUser.email,
            contactPhone: existingUser.phone,
            country: regCountry,
          },
        });

        if (tx?.organizationMember?.create) {
          await tx.organizationMember.create({
            data: {
              userId: existingUser.id,
              organizationId: independentOrg.id,
              staffRole: 'owner',
              status: 'active',
            },
          });
        }

        if (tx?.practitionerRole?.create && practitioner?.id) {
          await tx.practitionerRole.create({
            data: {
              practitionerId: practitioner.id,
              organizationId: independentOrg.id,
              specialtyCode: dto.specializationCodes?.[0] || dto.category || 'general_physician',
              isActive: true,
            },
          });
        }
      }

      return practitioner;
    });

    const updatedUser = await this.authRepository.findUserById(existingUser.id);
    const roles = updatedUser ? this.getUserRoles(updatedUser) : ['patient'];

    void this.auditService?.log({
      actorUserId: existingUser.id,
      actionCode: 'AUTH_ADD_PRACTITIONER_ROLE',
      resourceType: 'Practitioner',
      resourceId: createdPractitioner.id,
      metadata: { category: dto.category },
    });

    return {
      userId: existingUser.id,
      practitionerId: createdPractitioner.id,
      verificationStatus: 'pending',
      roles,
      message:
        'Practitioner application submitted. Only patient role remains active until administrator approval.',
    };
  }

  // ============================================================================
  // 3. LOGIN (Email, Phone, or CNIC) — Admin MFA, Portal Intent, App Session
  // ============================================================================
  async login(dto: LoginDto, ipAddress?: string, userAgent?: string): Promise<AuthResponseDto> {
    const trimmedIdentifier = dto.identifier.trim();
    const isEmail = trimmedIdentifier.includes('@');
    const isCnic = !isEmail && CNIC_REGEX.test(trimmedIdentifier);

    let user: UserWithProfiles | null = null;
    if (isEmail) {
      user = await this.authRepository.findUserByEmail(trimmedIdentifier);
    } else if (isCnic) {
      const cnicHash = this.hashNationalId(trimmedIdentifier);
      user = await this.authRepository.findUserByCnicHash(cnicHash);
    } else {
      const normalizedPhone = this.normalizePhone(trimmedIdentifier);
      user = normalizedPhone ? await this.authRepository.findUserByPhone(normalizedPhone) : null;
    }

    if (!user) {
      // Timing equalization against user enumeration (ADR-BE-004)
      await bcrypt.compare(dto.password, DUMMY_BCRYPT_HASH);
      throw new UnauthorizedException({
        errorCode: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password',
      });
    }

    // S2-15: Verify password BEFORE revealing account lock, suspension, or pending status
    const isPasswordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!isPasswordValid) {
      if (!(user.lockedUntil && user.lockedUntil > new Date())) {
        await this.authRepository.incrementFailedLogin(user.id);
      }
      void this.auditService?.log({
        actorUserId: user.id,
        actionCode: 'AUTH_LOGIN_FAILED',
        outcome: AuditOutcome.failure,
        resourceType: 'User',
        resourceId: user.id,
        ipAddress,
        userAgent,
        metadata: { reason: 'invalid_password' },
      });
      throw new UnauthorizedException({
        errorCode: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password',
      });
    }

    // Check account lockout (after credential verification)
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      const remainingMinutes = Math.ceil((user.lockedUntil.getTime() - Date.now()) / (60 * 1000));
      throw new ForbiddenException({
        errorCode: 'ACCOUNT_LOCKED',
        message: `Account is temporarily locked due to multiple failed login attempts. Try again in ${remainingMinutes} minute(s).`,
      });
    }
    if (user.status === 'locked') {
      throw new ForbiddenException({
        errorCode: 'ACCOUNT_LOCKED',
        message: 'Account is administratively locked.',
      });
    }

    // Check account suspension / block
    if (user.status === 'suspended' || user.status === 'blocked') {
      throw new ForbiddenException({
        errorCode: 'ACCOUNT_SUSPENDED',
        message: user.blockedReason
          ? `Account has been ${user.status}: ${user.blockedReason}`
          : `Account has been ${user.status}. Please contact support.`,
      });
    }

    // Check pending verification
    if (user.status === 'pending_verification') {
      throw new ForbiddenException({
        errorCode: 'PENDING_VERIFICATION',
        message:
          'Account is pending verification. Please verify the OTP code sent to your registered contact.',
      });
    }

    if (user.status !== 'active') {
      throw new ForbiddenException({
        errorCode: 'FORBIDDEN',
        message: 'Account is not active. Please contact support.',
      });
    }

    const isAdminAccount = Boolean(user.adminProfile) || user.role === UserRole.admin;

    // S2-16: Portal eligibility check for admin portal
    if (dto.portal && dto.portal !== 'admin' && isAdminAccount) {
      throw new ForbiddenException({
        errorCode: 'WRONG_PORTAL',
        message: 'Administrator accounts must sign in through the admin portal.',
        destination: 'admin',
      });
    }

    // S2-01: Platform admin accounts ALWAYS require TOTP MFA before any session tokens are issued
    if (isAdminAccount) {
      await this.authRepository.resetFailedLogin(user.id);
      const enrolled = Boolean(user.mfaEnabled && user.mfaSecretEncrypted);
      const purpose: 'enroll' | 'challenge' = enrolled ? 'challenge' : 'enroll';
      const expiresAt = new Date(Date.now() + MFA_CHALLENGE_TTL_MS);

      const challenge = await this.authRepository.createMfaChallenge({
        userId: user.id,
        purpose,
        expiresAt,
        ipAddress,
      });

      const mfaToken = this.signMfaChallengeToken(user.id, challenge.id, purpose);

      void this.auditService?.log({
        actorUserId: user.id,
        actionCode: 'MFA_CHALLENGE_ISSUED',
        resourceType: 'MfaChallenge',
        resourceId: challenge.id,
        ipAddress,
        userAgent,
        metadata: { enrolled, purpose },
      });

      return {
        mfaRequired: true,
        mfaToken,
        enrolled,
      };
    }

    // Evaluate portal intent and practitioner/organization eligibility (S2-05, S2-16)
    const effectiveRoles = this.getUserRoles(user);
    const patientDestination =
      effectiveRoles.length === 1 && effectiveRoles[0] === 'patient'
        ? { destination: 'mobile' }
        : {};
    if (dto.portal === 'admin') {
      throw new ForbiddenException({
        errorCode: 'WRONG_PORTAL',
        message: 'This account is not eligible for the admin portal.',
        ...patientDestination,
      });
    }
    let selectedActiveRole: string | undefined;

    if (dto.portal) {
      if (dto.portal === 'doctor') {
        if (user.practitioner?.verificationStatus === 'approved') {
          selectedActiveRole = 'practitioner';
        } else if (user.practitioner) {
          await this.throwPractitionerApplicationOutcome(user);
        } else {
          throw new ForbiddenException({
            errorCode: 'WRONG_PORTAL',
            message: 'No practitioner profile is associated with this account.',
            ...patientDestination,
          });
        }
      } else if (dto.portal === 'org') {
        const orgMemberships = (user.organizationMembers || []).filter(
          (m: any) => m.status === 'active' && !m.organization?.isIndividual,
        );
        const verifiedOrg = orgMemberships.find(
          (m: any) => m.organization?.status === 'verified',
        );
        if (verifiedOrg) {
          selectedActiveRole = 'org_staff';
        } else if (orgMemberships.some((m: any) => m.organization?.status === 'pending')) {
          throw new ForbiddenException({
            errorCode: 'ORGANIZATION_PENDING',
            message: 'Your healthcare organization is pending administrator verification and approval.',
          });
        } else if (orgMemberships.length > 0) {
          throw new ForbiddenException({
            errorCode: 'FORBIDDEN',
            message:
              'Your healthcare organization access has been suspended or rejected by an administrator.',
          });
        } else {
          throw new ForbiddenException({
            errorCode: 'WRONG_PORTAL',
            message: 'This account does not have an eligible organization membership.',
            ...patientDestination,
          });
        }
      } else if (dto.portal === 'mobile') {
        if (effectiveRoles.includes('patient')) {
          selectedActiveRole = 'patient';
        } else if (effectiveRoles.includes('practitioner')) {
          selectedActiveRole = 'practitioner';
        } else if (user.practitioner && user.practitioner.verificationStatus !== 'approved') {
          await this.throwPractitionerApplicationOutcome(user);
        } else {
          throw new ForbiddenException({
            errorCode: 'WRONG_PORTAL',
            message: 'Use the organization portal to sign in with this account.',
          });
        }
      }
    } else if (effectiveRoles.length === 0) {
      if (user.practitioner && user.practitioner.verificationStatus !== 'approved') {
        await this.throwPractitionerApplicationOutcome(user);
      }

      if (user.organizationMembers && user.organizationMembers.length > 0) {
        const hasPendingOrg = user.organizationMembers.some(
          (m: any) => m.organization?.status === 'pending',
        );
        if (hasPendingOrg) {
          throw new ForbiddenException({
            errorCode: 'ORGANIZATION_PENDING',
            message:
              'Your healthcare organization is pending administrator verification and approval.',
          });
        }
        throw new ForbiddenException({
          errorCode: 'FORBIDDEN',
          message:
            'Your healthcare organization access has been suspended or rejected by an administrator.',
        });
      }

      throw new ForbiddenException({
        errorCode: 'FORBIDDEN',
        message: 'Account does not have an approved active role.',
      });
    }

    // Reset failed login counter and update last login
    await this.authRepository.resetFailedLogin(user.id);

    // Save device token if provided
    if (dto.deviceToken) {
      const platform: DevicePlatform =
        dto.platform === 'android'
          ? DevicePlatform.android
          : dto.platform === 'ios'
            ? DevicePlatform.ios
            : DevicePlatform.web;

      try {
        await this.authRepository.saveDeviceToken(user.id, dto.deviceToken, platform);
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        this.logger.warn(`Failed to save device token for user ${user.id}: ${errorMsg}`);
      }
    }

    const tokens = await this.issueTokenPair(user, ipAddress, userAgent, {
      activeRole: selectedActiveRole,
      portal: dto.portal ?? (dto.platform === 'android' || dto.platform === 'ios'
        ? 'mobile'
        : effectiveRoles[0] === 'practitioner' ? 'doctor' : effectiveRoles[0] === 'org_staff' ? 'org' : 'mobile'),
    });

    void this.auditService?.log({
      actorUserId: user.id,
      actionCode: 'AUTH_LOGIN_SUCCESS',
      resourceType: 'User',
      resourceId: user.id,
      ipAddress,
      userAgent,
      metadata: { platform: dto.platform || 'web', portal: dto.portal || null },
    });

    return {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      user: this.formatUserProfileSummary(user),
    };
  }

  private async throwPractitionerApplicationOutcome(user: UserWithProfiles): Promise<never> {
    const applicationToken = await this.issueApplicationToken(user.id);
    const status = user.practitioner?.verificationStatus;
    if (status === 'rejected') {
      throw new ForbiddenException({
        errorCode: 'PRACTITIONER_REJECTED',
        message: 'Your practitioner application was rejected by an administrator.',
        applicationToken,
        practitionerStatus: 'rejected',
        rejectionReason: user.practitioner?.rejectionReason || null,
      });
    }
    throw new ForbiddenException({
      errorCode: 'PRACTITIONER_NOT_APPROVED',
      message: 'Your practitioner account is pending administrator verification and approval.',
      applicationToken,
      practitionerStatus: 'pending',
    });
  }

  // ============================================================================
  // 3B. ADMIN TOTP MFA ENDPOINTS (S2-01)
  // ============================================================================

  async setupMfa(
    mfaToken: string | undefined,
    ipAddress?: string,
  ): Promise<MfaSetupResponseDto> {
    if (!mfaToken) {
      throw new ForbiddenException({
        errorCode: 'MFA_REQUIRED',
        message: 'A valid MFA enrollment token is required.',
      });
    }

    const { payload, challenge, user } = await this.validateMfaChallengeToken(
      mfaToken,
      'enroll',
      ipAddress,
    );

    if (user.mfaEnabled && user.mfaSecretEncrypted) {
      throw new ConflictException({
        errorCode: 'CONFLICT',
        message: 'MFA is already enrolled for this administrator account.',
      });
    }

    const secret = generateSecret();
    const encryptedSecret = encryptSecret(secret, this.getCnicEncryptionKey());
    await this.authRepository.setMfaChallengePendingSecret(challenge.id, encryptedSecret);

    const otpauthUri = generateURI({
      issuer: 'HealthDastaan',
      label: user.email || user.id,
      secret,
    });

    void this.auditService?.log({
      actorUserId: user.id,
      actionCode: 'MFA_SETUP_STARTED',
      resourceType: 'MfaChallenge',
      resourceId: payload.jti,
      ipAddress,
    });

    return {
      otpauthUri,
      expiresAt: challenge.expiresAt.toISOString(),
    };
  }

  async verifyMfaSetup(
    dto: MfaSetupVerifyDto,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<MfaSetupVerifyResponseDto> {
    const { challenge, user } = await this.validateMfaChallengeToken(
      dto.mfaToken,
      'enroll',
      ipAddress,
    );

    this.assertMfaRateLimit(user.id, ipAddress);

    if (!challenge.pendingSecretEncrypted) {
      throw new BadRequestException({
        errorCode: 'BAD_REQUEST',
        message: 'MFA setup has not been initiated for this challenge. Call /v1/auth/mfa/setup first.',
      });
    }

    const step = this.verifyMfaTotpStep(dto.code, challenge.pendingSecretEncrypted);
    if (step === null) {
      await this.handleMfaVerificationFailure(challenge.id, user.id, ipAddress, 'invalid_totp_enroll');
      throw new UnauthorizedException({
        errorCode: 'MFA_INVALID',
        message: 'Invalid or expired verification code.',
      });
    }

    const now = new Date();
    const { rawCodes, hashedCodes } = this.generateRecoveryCodes();

    await this.authRepository.transaction(async (tx) => {
      const consumed = await this.authRepository.consumeMfaChallenge(challenge.id, now, tx);
      if (!consumed) {
        throw new UnauthorizedException({
          errorCode: 'MFA_INVALID',
          message: 'MFA enrollment challenge has already been used or expired.',
        });
      }

      await this.authRepository.updateUser(
        user.id,
        {
          mfaEnabled: true,
          mfaSecretEncrypted: challenge.pendingSecretEncrypted,
          mfaLastUsedStep: step,
          mfaEnrolledAt: now,
        },
        tx,
      );

      await this.authRepository.replaceMfaRecoveryCodes(user.id, hashedCodes, tx);
    });

    this.clearMfaFailureWindow(user.id, ipAddress);
    const updatedUser = (await this.authRepository.findUserById(user.id)) || user;
    const tokens = await this.issueTokenPair(updatedUser, ipAddress, userAgent, {
      mfaVerified: true,
      portal: 'admin',
    });
    this.notifyAdminSignIn(user);

    void this.auditService?.log({
      actorUserId: user.id,
      actionCode: 'MFA_ENROLLED',
      resourceType: 'User',
      resourceId: user.id,
      ipAddress,
      userAgent,
    });
    void this.auditService?.log({
      actorUserId: user.id,
      actionCode: 'MFA_CHALLENGE_SUCCESS',
      resourceType: 'MfaChallenge',
      resourceId: challenge.id,
      ipAddress,
      userAgent,
      metadata: { method: 'totp_enroll' },
    });

    return {
      enrolled: true,
      recoveryCodes: rawCodes,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      user: this.formatUserProfileSummary(updatedUser),
    };
  }

  async verifyMfaChallenge(
    dto: MfaChallengeDto,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<AuthResponseDto> {
    if (dto.code && dto.recoveryCode) {
      throw new BadRequestException({
        errorCode: 'BAD_REQUEST',
        message: 'Provide either a TOTP code or a recoveryCode, not both.',
      });
    }
    if (!dto.code && !dto.recoveryCode) {
      throw new BadRequestException({
        errorCode: 'BAD_REQUEST',
        message: 'Either code or recoveryCode must be provided.',
      });
    }

    const { challenge, user } = await this.validateMfaChallengeToken(
      dto.mfaToken,
      'challenge',
      ipAddress,
    );

    this.assertMfaRateLimit(user.id, ipAddress);

    if (!user.mfaEnabled || !user.mfaSecretEncrypted) {
      throw new ForbiddenException({
        errorCode: 'MFA_REQUIRED',
        message: 'MFA enrollment is required before completing a challenge.',
      });
    }

    const now = new Date();
    let method: 'totp' | 'recovery_code' = 'totp';

    if (dto.code) {
      const secretEncrypted = user.mfaSecretEncrypted;
      const step = this.verifyMfaTotpStep(dto.code, secretEncrypted);

      const accepted = step !== null && await this.authRepository.transaction(async (tx) => {
        const claimed = await this.authRepository.consumeMfaTotpStep(user.id, secretEncrypted, step, tx);
        if (!claimed) return false;

        const consumed = await this.authRepository.consumeMfaChallenge(challenge.id, now, tx);
        if (!consumed) {
          throw new UnauthorizedException({
            errorCode: 'MFA_INVALID',
            message: 'MFA challenge has already been consumed or expired.',
          });
        }
        return true;
      });

      if (!accepted) {
        await this.handleMfaVerificationFailure(challenge.id, user.id, ipAddress, 'invalid_or_reused_totp');
        throw new UnauthorizedException({
          errorCode: 'MFA_INVALID',
          message: 'Invalid or already-used verification code.',
        });
      }

    } else if (dto.recoveryCode) {
      method = 'recovery_code';
      const normalized = this.normalizeRecoveryCode(dto.recoveryCode);
      const codeHash = this.sha256(normalized);

      const ok = await this.authRepository.transaction(async (tx) => {
        const used = await this.authRepository.consumeMfaRecoveryCode(user.id, codeHash, now, tx);
        if (!used) {
          return false;
        }
        const consumed = await this.authRepository.consumeMfaChallenge(challenge.id, now, tx);
        if (!consumed) {
          throw new UnauthorizedException({
            errorCode: 'MFA_INVALID',
            message: 'MFA challenge has already been consumed or expired.',
          });
        }
        return true;
      });

      if (!ok) {
        await this.handleMfaVerificationFailure(challenge.id, user.id, ipAddress, 'invalid_recovery_code');
        throw new UnauthorizedException({
          errorCode: 'MFA_INVALID',
          message: 'Invalid or already-used recovery code.',
        });
      }

      void this.auditService?.log({
        actorUserId: user.id,
        actionCode: 'MFA_RECOVERY_USED',
        resourceType: 'MfaChallenge',
        resourceId: challenge.id,
        ipAddress,
        userAgent,
      });
    }

    this.clearMfaFailureWindow(user.id, ipAddress);
    await this.authRepository.resetFailedLogin(user.id);
    const tokens = await this.issueTokenPair(user, ipAddress, userAgent, {
      mfaVerified: true,
      portal: 'admin',
    });
    this.notifyAdminSignIn(user);

    void this.auditService?.log({
      actorUserId: user.id,
      actionCode: 'MFA_CHALLENGE_SUCCESS',
      resourceType: 'MfaChallenge',
      resourceId: challenge.id,
      ipAddress,
      userAgent,
      metadata: { method },
    });

    return {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      user: this.formatUserProfileSummary(user),
    };
  }

  async regenerateMfaRecoveryCodes(
    userId: string,
    dto: MfaRegenerateRecoveryCodesDto,
    ipAddress?: string,
  ): Promise<MfaRecoveryCodesResponseDto> {
    const user = await this.authRepository.findUserById(userId);
    if (!user || !user.adminProfile || user.status !== 'active') {
      throw new ForbiddenException({
        errorCode: 'FORBIDDEN',
        message: 'Administrator account required.',
      });
    }
    if (!user.mfaEnabled || !user.mfaSecretEncrypted) {
      throw new ForbiddenException({
        errorCode: 'MFA_REQUIRED',
        message: 'MFA must be enrolled before regenerating recovery codes.',
      });
    }

    this.assertMfaRateLimit(user.id, ipAddress);

    const secretEncrypted = user.mfaSecretEncrypted;
    const step = this.verifyMfaTotpStep(dto.code, secretEncrypted);
    const recoveryCodes = step !== null && await this.authRepository.transaction(async (tx) => {
      const claimed = await this.authRepository.consumeMfaTotpStep(user.id, secretEncrypted, step, tx);
      if (!claimed) return null;

      const { rawCodes, hashedCodes } = this.generateRecoveryCodes();
      await this.authRepository.replaceMfaRecoveryCodes(user.id, hashedCodes, tx);
      return rawCodes;
    });

    if (!recoveryCodes) {
      this.recordMfaRateFailure(user.id, ipAddress);
      void this.auditService?.log({
        actorUserId: user.id,
        actionCode: 'MFA_CHALLENGE_FAILED',
        outcome: AuditOutcome.failure,
        resourceType: 'User',
        resourceId: user.id,
        ipAddress,
        metadata: { reason: 'regenerate_recovery_codes_invalid_totp' },
      });
      throw new UnauthorizedException({
        errorCode: 'MFA_INVALID',
        message: 'Fresh TOTP verification failed.',
      });
    }

    this.clearMfaFailureWindow(user.id, ipAddress);

    void this.auditService?.log({
      actorUserId: user.id,
      actionCode: 'MFA_RECOVERY_CODES_REGENERATED',
      resourceType: 'User',
      resourceId: user.id,
      ipAddress,
    });

    return { recoveryCodes };
  }

  private verifyMfaTotpStep(code: string, secretEncrypted: string): number | null {
    const result = verifySync({
      strategy: 'totp',
      token: code,
      secret: decryptSecret(secretEncrypted, this.getCnicEncryptionKey()),
      epochTolerance: 30,
    });
    return result.valid && 'timeStep' in result ? result.timeStep : null;
  }

  private async validateMfaChallengeToken(
    mfaToken: string,
    expectedPurpose: 'enroll' | 'challenge',
    ipAddress?: string,
  ) {
    const secret =
      this.configService.get<string>('app.jwt.accessSecret') ||
      process.env.JWT_ACCESS_SECRET;
    if (!secret) {
      throw new InternalServerErrorException('JWT_ACCESS_SECRET is not configured');
    }

    let payload: any;
    try {
      payload = this.jwtService.verify(mfaToken, { secret });
    } catch {
      throw new UnauthorizedException({
        errorCode: 'MFA_INVALID',
        message: 'MFA challenge token is invalid or has expired.',
      });
    }

    if (
      !payload?.sub ||
      !payload?.jti ||
      payload?.type !== 'mfa_challenge' ||
      (payload?.purpose !== 'enroll' && payload?.purpose !== 'challenge')
    ) {
      throw new UnauthorizedException({
        errorCode: 'MFA_INVALID',
        message: 'Invalid MFA challenge token.',
      });
    }

    if (payload.purpose !== expectedPurpose) {
      throw new ForbiddenException({
        errorCode: 'MFA_REQUIRED',
        message:
          expectedPurpose === 'enroll'
            ? 'MFA is already enrolled for this account.'
            : 'MFA enrollment must be completed before challenge verification.',
      });
    }

    const challenge = await this.authRepository.findMfaChallengeById(payload.jti);
    const now = new Date();
    if (!challenge || challenge.userId !== payload.sub || challenge.consumedAt || challenge.expiresAt <= now) {
      throw new UnauthorizedException({
        errorCode: 'MFA_INVALID',
        message: 'MFA challenge has expired or already been used.',
      });
    }

    if (challenge.attempts >= MFA_RATE_MAX_ATTEMPTS) {
      void this.auditService?.log({
        actorUserId: payload.sub,
        actionCode: 'MFA_CHALLENGE_FAILED',
        outcome: AuditOutcome.failure,
        resourceType: 'MfaChallenge',
        resourceId: challenge.id,
        ipAddress,
        metadata: { reason: 'max_attempts_exceeded' },
      });
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          errorCode: 'RATE_LIMITED',
          message: 'Maximum MFA verification attempts exceeded. Please sign in again.',
          retryAfterSeconds: 300,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const user = await this.authRepository.findUserById(payload.sub);
    if (!user || !user.adminProfile || user.status !== 'active') {
      throw new UnauthorizedException({
        errorCode: 'MFA_INVALID',
        message: 'Administrator account is unavailable.',
      });
    }

    return { payload, challenge, user };
  }

  private assertMfaRateLimit(userId: string, ipAddress?: string): void {
    const now = Date.now();
    const keys = [`user:${userId}`, ...(ipAddress ? [`ip:${ipAddress}`] : [])];
    for (const key of keys) {
      const timestamps = (this.mfaFailureWindows.get(key) || []).filter(
        (ts) => now - ts < MFA_RATE_WINDOW_MS,
      );
      this.mfaFailureWindows.set(key, timestamps);
      if (timestamps.length >= MFA_RATE_MAX_ATTEMPTS) {
        const oldest = timestamps[0];
        const retryAfterSeconds = Math.max(1, Math.ceil((MFA_RATE_WINDOW_MS - (now - oldest)) / 1000));
        void this.auditService?.log({
          actorUserId: userId,
          actionCode: 'MFA_RATE_LIMITED',
          outcome: AuditOutcome.denied,
          resourceType: 'User',
          resourceId: userId,
          ipAddress,
        });
        throw new HttpException(
          {
            statusCode: HttpStatus.TOO_MANY_REQUESTS,
            errorCode: 'RATE_LIMITED',
            message: 'Too many failed MFA attempts. Please wait and try again.',
            retryAfterSeconds,
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }
  }

  private recordMfaRateFailure(userId: string, ipAddress?: string): void {
    const now = Date.now();
    const keys = [`user:${userId}`, ...(ipAddress ? [`ip:${ipAddress}`] : [])];
    for (const key of keys) {
      const timestamps = (this.mfaFailureWindows.get(key) || []).filter(
        (ts) => now - ts < MFA_RATE_WINDOW_MS,
      );
      timestamps.push(now);
      this.mfaFailureWindows.set(key, timestamps);
    }
  }

  private clearMfaFailureWindow(userId: string, ipAddress?: string): void {
    this.mfaFailureWindows.delete(`user:${userId}`);
    if (ipAddress) {
      this.mfaFailureWindows.delete(`ip:${ipAddress}`);
    }
  }

  private async handleMfaVerificationFailure(
    challengeId: string,
    userId: string,
    ipAddress: string | undefined,
    reason: string,
  ): Promise<void> {
    await this.authRepository.incrementMfaChallengeAttempts(challengeId);
    this.recordMfaRateFailure(userId, ipAddress);
    void this.auditService?.log({
      actorUserId: userId,
      actionCode: 'MFA_CHALLENGE_FAILED',
      outcome: AuditOutcome.failure,
      resourceType: 'MfaChallenge',
      resourceId: challengeId,
      ipAddress,
      metadata: { reason },
    });
  }

  private signMfaChallengeToken(
    userId: string,
    challengeId: string,
    purpose: 'enroll' | 'challenge',
  ): string {
    const secret =
      this.configService.get<string>('app.jwt.accessSecret') ||
      process.env.JWT_ACCESS_SECRET;
    if (!secret) {
      throw new InternalServerErrorException('JWT_ACCESS_SECRET is not configured');
    }

    return this.jwtService.sign(
      {
        sub: userId,
        jti: challengeId,
        type: 'mfa_challenge',
        purpose,
      },
      {
        secret,
        expiresIn: '5m',
      },
    );
  }

  private generateRecoveryCodes(): { rawCodes: string[]; hashedCodes: string[] } {
    const rawCodes: string[] = [];
    const hashedCodes: string[] = [];
    for (let i = 0; i < 10; i++) {
      const raw = crypto.randomBytes(5).toString('hex').toUpperCase();
      const formatted = `${raw.slice(0, 5)}-${raw.slice(5)}`;
      rawCodes.push(formatted);
      hashedCodes.push(this.sha256(this.normalizeRecoveryCode(formatted)));
    }
    return { rawCodes, hashedCodes };
  }

  private normalizeRecoveryCode(code: string): string {
    return code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  }

  // ============================================================================
  // 4. OTP VERIFICATION (Pending Registration Completion + Legacy Pending Users)
  // ============================================================================
  async verifyOtp(dto: VerifyOtpDto): Promise<MessageResponseDto> {
    const purpose: VerificationPurpose =
      dto.purpose === OtpPurpose.RESET_PASSWORD ? 'reset_password' : 'verify_account';

    const lookupId = dto.challengeId || dto.userId;

    if (purpose === 'verify_account') {
      let pending = lookupId
        ? await this.authRepository.findPendingRegistrationById?.(lookupId)
        : null;

      if (!pending && dto.identifier) {
        pending = await this.findPendingRegistrationByIdentifierString(dto.identifier);
      }

      if (pending) {
        return this.completePendingRegistrationWithOtp(pending, dto.code, dto.channel);
      }
    }

    // Fallback Path B: existing pending_verification user or reset_password code
    let targetUserId = lookupId;
    if (!targetUserId && dto.identifier) {
      const foundUser = await this.resolveUserByIdentifier(dto.identifier);
      if (foundUser) {
        targetUserId = foundUser.id;
      }
    }

    if (!targetUserId) {
      throw new BadRequestException({
        errorCode: 'OTP_INVALID',
        message: 'Verification code is invalid or has expired',
      });
    }

    const activeCode = await this.authRepository.findActiveVerificationCode(
      targetUserId,
      purpose,
      dto.channel,
    );
    if (!activeCode) {
      throw new BadRequestException({
        errorCode: 'OTP_INVALID',
        message: 'Verification code is invalid or has expired',
      });
    }

    if (activeCode.attempts >= 5) {
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          errorCode: 'RATE_LIMITED',
          message: 'Verification code has exceeded the maximum allowed attempts. Please request a new one.',
          retryAfterSeconds: 60,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const inputHash = this.sha256(dto.code);
    if (inputHash !== activeCode.codeHash) {
      await this.authRepository.incrementVerificationCodeAttempts(activeCode.id);
      throw new BadRequestException({
        errorCode: 'OTP_INVALID',
        message: 'Invalid verification code',
      });
    }

    await this.authRepository.consumeVerificationCode(activeCode.id);

    let applicationToken: string | undefined;
    if (purpose === 'verify_account') {
      const now = new Date();
      const currentUser = await this.authRepository.findUserById(targetUserId);
      const updateData: Prisma.UserUpdateInput = {};
      if (currentUser?.status === 'pending_verification') {
        updateData.status = 'active';
      }
      if (activeCode.channel === 'email') {
        updateData.emailVerifiedAt = now;
      } else {
        updateData.phoneVerifiedAt = now;
      }
      await this.authRepository.updateUser(targetUserId, updateData);

      const verifiedUser = await this.authRepository.findUserById(targetUserId);
      if (verifiedUser?.practitioner && verifiedUser.practitioner.verificationStatus !== 'approved') {
        applicationToken = await this.issueApplicationToken(verifiedUser.id);
      }
      if (verifiedUser?.email) {
        const recipientName =
          verifiedUser.patient?.givenName ||
          verifiedUser.practitioner?.givenName ||
          'Valued User';
        void this.mailService?.sendWelcomeEmail(
          verifiedUser.email,
          recipientName,
          verifiedUser.role,
        );
      }
    }

    void this.auditService?.log({
      actorUserId: activeCode.userId,
      actionCode: 'AUTH_VERIFY_OTP',
      resourceType: 'User',
      resourceId: activeCode.userId,
      metadata: { purpose },
    });

    const userAfter = await this.authRepository.findUserById(targetUserId);
    return {
      userId: targetUserId,
      roles: userAfter ? this.getUserRoles(userAfter) : undefined,
      unverifiedChannels: userAfter
        ? this.getUnverifiedChannels(userAfter)
        : [],
      ...(applicationToken
        ? {
            applicationToken,
            practitionerStatus: userAfter?.practitioner?.verificationStatus || 'pending',
          }
        : {}),
      message:
        purpose === 'verify_account'
          ? 'Account verified successfully. Note: practitioner and organization accounts still require administrator approval before portal login.'
          : 'Verification successful. You may now reset your password.',
    };
  }

  private async completePendingRegistrationWithOtp(
    challenge: PendingRegistration,
    otpCode: string,
    channel: VerificationChannel,
  ): Promise<MessageResponseDto> {
    const now = new Date();

    if (!challenge || challenge.consumedAt) {
      throw new BadRequestException({
        errorCode: 'OTP_INVALID',
        message: 'Verification code is invalid or has expired',
      });
    }

    const verification = await this.authRepository.transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.system_context', 'true', true)`;
      const lockKey = `pending-registration:${challenge.id}`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
      const fresh = await tx.pendingRegistration.findUnique({ where: { id: challenge.id } });
      if (!fresh || fresh.consumedAt) return { state: 'invalid' as const };

      const channelHash =
        channel === VerificationChannel.phone ? fresh.phoneCodeHash : fresh.emailCodeHash;
      const channelExpiresAt =
        channel === VerificationChannel.phone ? fresh.phoneExpiresAt : fresh.emailExpiresAt;
      const channelAttempts =
        channel === VerificationChannel.phone ? fresh.phoneAttempts : fresh.emailAttempts;
      const channelVerifiedAt =
        channel === VerificationChannel.phone ? fresh.phoneVerifiedAt : fresh.emailVerifiedAt;

      if (!channelHash || channelVerifiedAt) return { state: 'invalid' as const };
      if ((channelExpiresAt || fresh.expiresAt) <= now) return { state: 'expired' as const };
      if (channelAttempts >= 5) return { state: 'limited' as const };
      if (this.sha256(otpCode) !== channelHash) {
        await tx.pendingRegistration.update({
          where: { id: fresh.id },
          data:
            channel === VerificationChannel.phone
              ? { phoneAttempts: { increment: 1 }, attempts: { increment: 1 } }
              : { emailAttempts: { increment: 1 }, attempts: { increment: 1 } },
        });
        return { state: 'invalid' as const };
      }

      await tx.pendingRegistration.update({
        where: { id: fresh.id },
        data:
          channel === VerificationChannel.phone
            ? { phoneVerifiedAt: now }
            : { emailVerifiedAt: now },
      });
      const updated = await tx.pendingRegistration.findUnique({ where: { id: fresh.id } });
      if (!updated) return { state: 'invalid' as const };
      const unverifiedChannels: VerificationChannel[] = [];
      if (!updated.phoneVerifiedAt) unverifiedChannels.push(VerificationChannel.phone);
      if (!updated.emailVerifiedAt) unverifiedChannels.push(VerificationChannel.email);
      return unverifiedChannels.length > 0
        ? { state: 'partial' as const, challenge: updated, unverifiedChannels }
        : { state: 'ready' as const, challenge: updated };
    });

    if (verification.state === 'expired') {
      throw new BadRequestException({
        errorCode: 'OTP_EXPIRED',
        message: 'Verification code has expired. Please request a new one.',
      });
    }
    if (verification.state === 'limited') {
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          errorCode: 'RATE_LIMITED',
          message: 'Verification code has exceeded the maximum allowed attempts. Please request a new one.',
          retryAfterSeconds: 60,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (verification.state === 'invalid') {
      throw new BadRequestException({
        errorCode: 'OTP_INVALID',
        message: 'Invalid verification code',
      });
    }

    challenge = verification.challenge;
    if (verification.state === 'partial') {
      return {
        userId: challenge.id,
        unverifiedChannels: verification.unverifiedChannels,
        message: 'Verification successful. Complete verification for the remaining channel(s).',
      };
    }
    return this.finalizePendingRegistration(challenge, now);
  }

    async startContactVerification(
      userId: string,
      dto: StartContactVerificationDto,
    ): Promise<MessageResponseDto> {
      const user = await this.authRepository.findUserById(userId);
      if (!user || user.adminProfile) {
        throw new NotFoundException({
          errorCode: 'NOT_FOUND',
          message: 'User profile not found',
        });
      }

      const channel =
        dto.channel === 'phone' ? VerificationChannel.phone : VerificationChannel.email;
      const isEmail = channel === VerificationChannel.email;
      const currentValue = isEmail ? user.email : user.phone;
      const currentlyVerified = isEmail ? user.emailVerifiedAt : user.phoneVerifiedAt;
      const now = new Date();
      const { code, codeHash } = this.generateOtp();
      const expiresAt = new Date(now.getTime() + 10 * 60 * 1000);

      if (dto.newValue !== undefined) {
        const newValue = isEmail
          ? dto.newValue.trim().toLowerCase()
          : this.normalizeAndValidatePhone(dto.newValue, user.nationalityCode || 'PK');
        if (newValue === currentValue) {
          throw new BadRequestException({
            errorCode: 'BAD_REQUEST',
            message: 'The new contact value must be different from the current value.',
          });
        }

        const duplicate = isEmail
          ? await this.authRepository.findUserByEmail(newValue)
          : await this.authRepository.findUserByPhone(newValue);
        if (duplicate) {
          throw new ConflictException({
            errorCode: isEmail ? 'EMAIL_ALREADY_REGISTERED' : 'PHONE_ALREADY_REGISTERED',
            field: isEmail ? 'email' : 'phone',
            message: `This ${isEmail ? 'email' : 'phone number'} is already registered. Sign in or reset your password.`,
          });
        }

        const pending = await this.authRepository.findPendingContactChange(userId, channel);
        if (pending && Date.now() - pending.lastSentAt.getTime() < OTP_COOLDOWN_MS) {
          throw new HttpException(
            {
              statusCode: HttpStatus.TOO_MANY_REQUESTS,
              errorCode: 'RATE_LIMITED',
              message: 'Please wait before requesting another verification code.',
              retryAfterSeconds: Math.max(
                1,
                Math.ceil((OTP_COOLDOWN_MS - (Date.now() - pending.lastSentAt.getTime())) / 1000),
              ),
            },
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }
        await this.authRepository.replacePendingContactChange({
          userId,
          channel,
          newValue,
          codeHash,
          expiresAt,
        });
        await this.sendVerificationCode(channel, newValue, user, code, 'verify_account');
        void this.auditService?.log({
          actorUserId: userId,
          actionCode: 'AUTH_CONTACT_CHANGE_STARTED',
          resourceType: 'User',
          resourceId: userId,
          metadata: { channel },
        });
        return {
          message: 'A verification code has been sent to the new contact value.',
          unverifiedChannels: this.getUnverifiedChannels(user),
        };
      }

      if (!currentValue) {
        throw new BadRequestException({
          errorCode: 'BAD_REQUEST',
          message: 'A contact value is required before it can be verified.',
        });
      }
      if (currentlyVerified) {
        throw new ConflictException({
          errorCode: 'CONTACT_ALREADY_VERIFIED',
          message: 'This contact value is already verified.',
        });
      }

      const activeCode = await this.authRepository.findActiveVerificationCode(
        userId,
        VerificationPurpose.verify_account,
        channel,
      );
      if (activeCode && Date.now() - activeCode.createdAt.getTime() < OTP_COOLDOWN_MS) {
        throw new HttpException(
          {
            statusCode: HttpStatus.TOO_MANY_REQUESTS,
            errorCode: 'RATE_LIMITED',
            message: 'Please wait before requesting another verification code.',
            retryAfterSeconds: Math.max(
              1,
              Math.ceil((OTP_COOLDOWN_MS - (Date.now() - activeCode.createdAt.getTime())) / 1000),
            ),
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      await this.authRepository.transaction(async (tx) => {
        await this.authRepository.invalidateActiveVerificationCodes(
          userId,
          VerificationPurpose.verify_account,
          tx,
          channel,
        );
        await this.authRepository.createVerificationCode(
          { userId, channel, purpose: VerificationPurpose.verify_account, codeHash, expiresAt },
          tx,
        );
      });
      await this.sendVerificationCode(channel, currentValue, user, code, 'verify_account');
      return {
        message: 'A verification code has been sent to your contact value.',
        unverifiedChannels: this.getUnverifiedChannels(user),
      };
    }

    async confirmContactVerification(
      userId: string,
      dto: ConfirmContactVerificationDto,
    ): Promise<MessageResponseDto> {
      const user = await this.authRepository.findUserById(userId);
      if (!user || user.adminProfile) {
        throw new NotFoundException({
          errorCode: 'NOT_FOUND',
          message: 'User profile not found',
        });
      }
      const channel =
        dto.channel === 'phone' ? VerificationChannel.phone : VerificationChannel.email;
      const pending = await this.authRepository.findPendingContactChange(userId, channel);
      let isContactChange = false;
      let oldValue: string | null = null;

      if (pending) {
        isContactChange = true;
        const result = await this.authRepository.confirmPendingContactChange({
          userId,
          changeId: pending.id,
          channel,
          codeHash: this.sha256(dto.code),
          now: new Date(),
        });
        if (result.status === 'duplicate') {
          throw new ConflictException({
            errorCode: channel === VerificationChannel.email
              ? 'EMAIL_ALREADY_REGISTERED'
              : 'PHONE_ALREADY_REGISTERED',
            field: channel,
            message: 'This contact value is already registered. Sign in or reset your password.',
          });
        }
        this.throwForVerificationResult(result.status);
        if (result.status !== 'success') {
          throw new BadRequestException({
            errorCode: 'OTP_INVALID',
            message: 'Verification code is invalid or has expired.',
          });
        }
        oldValue = result.oldValue;
      } else {
        const activeCode = await this.authRepository.findActiveVerificationCode(
          userId,
          VerificationPurpose.verify_account,
          channel,
        );
        if (!activeCode) {
          throw new BadRequestException({
            errorCode: 'OTP_INVALID',
            message: 'Verification code is invalid or has expired.',
          });
        }
        const result = await this.authRepository.confirmExistingContactVerification({
          userId,
          codeId: activeCode.id,
          channel,
          codeHash: this.sha256(dto.code),
          now: new Date(),
        });
        this.throwForVerificationResult(result.status);
      }

      if (isContactChange && oldValue) {
        if (channel === VerificationChannel.email) {
          void this.mailService?.sendSecurityAlertEmail(
            oldValue,
            user.patient?.givenName || user.practitioner?.givenName || 'Valued User',
            'Contact detail changed',
            'The email address on your HealthDastaan account was changed. Contact support if you did not make this change.',
          );
        } else {
          void this.notificationsService?.sendContactChangeNotice(oldValue);
        }
      }

      void this.auditService?.log({
        actorUserId: userId,
        actionCode: isContactChange ? 'AUTH_CONTACT_CHANGED' : 'AUTH_CONTACT_VERIFIED',
        resourceType: 'User',
        resourceId: userId,
        metadata: { channel },
        critical: true,
      });
      const updatedUser = await this.authRepository.findUserById(userId);
      return {
        message: isContactChange ? 'Contact value updated and verified.' : 'Contact value verified.',
        unverifiedChannels: updatedUser ? this.getUnverifiedChannels(updatedUser) : [],
      };
    }

    private async sendVerificationCode(
      channel: VerificationChannel,
      destination: string,
      user: UserWithProfiles,
      code: string,
      purpose: 'verify_account' | 'reset_password',
    ): Promise<void> {
      if (channel === VerificationChannel.phone) {
        const delivery = await this.notificationsService?.sendSmsOtp(destination, code, purpose);
        if (delivery?.success) return;
        throw new ServiceUnavailableException({
          errorCode: 'SERVICE_UNAVAILABLE',
          message: 'We could not send the verification code. Please try again shortly.',
        });
      }
      const delivery = await this.mailService?.sendOtpEmail(
        destination,
        user.patient?.givenName || user.practitioner?.givenName || 'Valued User',
        code,
        purpose,
      );
      if (delivery?.success) return;
      throw new ServiceUnavailableException({
        errorCode: 'SERVICE_UNAVAILABLE',
        message: 'We could not send the verification code. Please try again shortly.',
      });
    }

    private async dispatchRegistrationChallenges(
      phone: string,
      email: string,
      recipientName: string,
      phoneCode: string,
      emailCode: string,
    ): Promise<void> {
      const [phoneDelivery, emailDelivery] = await Promise.all([
        this.notificationsService?.sendSmsOtp(phone, phoneCode, 'verify_account'),
        this.mailService?.sendOtpEmail(email, recipientName, emailCode, 'verify_account'),
      ]);
      if (phoneDelivery?.success && emailDelivery?.success) return;
      throw new ServiceUnavailableException({
        errorCode: 'SERVICE_UNAVAILABLE',
        message: 'We could not send all verification codes. Please try again shortly.',
      });
    }

    private throwForVerificationResult(status: 'invalid' | 'expired' | 'limited' | 'duplicate' | 'success'): void {
      if (status === 'expired') {
        throw new BadRequestException({
          errorCode: 'OTP_EXPIRED',
          message: 'Verification code has expired. Please request a new one.',
        });
      }
      if (status === 'limited') {
        throw new HttpException(
          {
            statusCode: HttpStatus.TOO_MANY_REQUESTS,
            errorCode: 'RATE_LIMITED',
            message: 'Verification code has exceeded the maximum allowed attempts. Please request a new one.',
            retryAfterSeconds: 60,
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      if (status === 'invalid') {
        throw new BadRequestException({
          errorCode: 'OTP_INVALID',
          message: 'Verification code is invalid or has expired.',
        });
      }
    }

  private async finalizePendingRegistration(
    challenge: PendingRegistration,
    now: Date,
  ): Promise<MessageResponseDto> {
    const payload = (challenge.payloadJson || {}) as Record<string, any>;

    const result = await this.authRepository.transaction(async (tx) => {
      // Advisory transaction locks serialize parallel verification for the same identity
      await tx.$executeRaw`SELECT set_config('app.system_context', 'true', true)`;
      const lockKeys = [
        challenge.email ? `email:${challenge.email.toLowerCase()}` : null,
        challenge.phone ? `phone:${challenge.phone}` : null,
        challenge.cnicLookupHash ? `cnic:${challenge.cnicLookupHash}` : null,
        challenge.registrationNumber ? `reg:${challenge.registrationNumber.toLowerCase()}` : null,
        payload.officialEmail ? `org:${String(payload.officialEmail).toLowerCase()}` : null,
      ].filter((key): key is string => Boolean(key));

      for (const key of lockKeys) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
      }

      // Re-check challenge inside serialized transaction for same-challenge replay vs expiry
      if (tx.pendingRegistration?.findUnique) {
        const freshChallenge = await tx.pendingRegistration.findUnique({
          where: { id: challenge.id },
        });
        if (!freshChallenge || freshChallenge.consumedAt) {
          throw new BadRequestException({
            errorCode: 'OTP_INVALID',
            message: 'Verification code is invalid or has expired',
          });
        }
        if (freshChallenge.expiresAt <= now) {
          throw new BadRequestException({
            errorCode: 'OTP_EXPIRED',
            message: 'Verification code has expired. Please request a new one.',
          });
        }
        if (!freshChallenge.phoneVerifiedAt || !freshChallenge.emailVerifiedAt) {
          throw new BadRequestException({
            errorCode: 'OTP_INVALID',
            message: 'Verification code is invalid or has expired',
          });
        }
      }

      // Re-check permanent conflicts inside serialized transaction BEFORE claiming challenge
      if (challenge.email && tx.user?.findFirst) {
        const dupEmail = await tx.user.findFirst({
          where: { email: { equals: challenge.email, mode: 'insensitive' } },
          select: { id: true },
        });
        if (dupEmail) {
          throw new ConflictException({
            errorCode: 'EMAIL_ALREADY_REGISTERED',
            field: 'email',
            message: 'This email is already registered. Sign in or reset your password.',
          });
        }
      }
      if (challenge.phone && tx.user?.findFirst) {
        const dupPhone = await tx.user.findFirst({
          where: { phone: challenge.phone },
          select: { id: true },
        });
        if (dupPhone) {
          throw new ConflictException({
            errorCode: 'PHONE_ALREADY_REGISTERED',
            field: 'phone',
            message: 'This phone number is already registered. Sign in or reset your password.',
          });
        }
      }
      if (challenge.registrationType === PendingRegistrationType.patient && challenge.cnicLookupHash) {
        const dupCnic = await this.authRepository.findPatientIdentifierByLookupHash(
          challenge.cnicLookupHash,
          tx,
        );
        if (dupCnic && (!dupCnic.patient || dupCnic.patient.userId !== null)) {
          throw new ConflictException({
            errorCode: 'NATIONAL_ID_ALREADY_REGISTERED',
            field: 'nationalId',
            message: 'This CNIC or passport is already registered. Sign in or reset your password.',
          });
        }
      }

      if (challenge.registrationType === PendingRegistrationType.organization && payload.officialEmail && tx.organization?.findFirst) {
        const dupOrg = await tx.organization.findFirst({
          where: {
            contactEmail: {
              equals: String(payload.officialEmail).trim().toLowerCase(),
              mode: 'insensitive',
            },
          },
          select: { id: true },
        });
        if (dupOrg) {
          throw new ConflictException({
            errorCode: 'EMAIL_ALREADY_REGISTERED',
            field: 'official_email',
            message: 'An organization with this official email already exists',
          });
        }
      }

      const claimed = await this.authRepository.claimPendingRegistration(challenge.id, now, tx);
      if (!claimed) {
        throw new BadRequestException({
          errorCode: 'OTP_INVALID',
          message: 'Verification code is invalid or has expired',
        });
      }

      // Branch 1: Organization registration completion (S2-06)
      if (challenge.registrationType === PendingRegistrationType.organization) {
        const org = await tx.organization.create({
          data: {
            name: String(payload.name || '').trim(),
            typeCode: String(payload.typeCode || 'clinic').toLowerCase(),
            status: OrganizationStatus.pending,
            contactEmail: String(payload.officialEmail || '').trim().toLowerCase(),
            contactPhone: payload.phone ? String(payload.phone).trim() : null,
            address: payload.address ? String(payload.address).trim() : null,
            registrationNumber: payload.registrationNumber ? String(payload.registrationNumber).trim() : null,
            country: String(payload.country || 'PK').toUpperCase().slice(0, 2),
            isIndividual: false,
          },
        });

        const newUser = await this.authRepository.createUser(
          {
            id: challenge.id,
            role: UserRole.org_staff,
            email: challenge.email,
            phone: challenge.phone,
            nationalityCode: payload.nationalityCode || 'PK',
            passwordHash: payload.passwordHash,
            status: 'active',
            emailVerifiedAt: challenge.emailVerifiedAt,
            phoneVerifiedAt: challenge.phoneVerifiedAt,
          },
          tx,
        );

        await tx.organizationMember.create({
          data: {
            organizationId: org.id,
            userId: newUser.id,
            staffRole: OrgStaffRole.owner,
            status: 'active',
          },
        });

        return {
          user: newUser,
          roles: [] as string[],
          givenName: String(payload.adminFullName || 'Administrator'),
          organizationId: org.id,
          organizationName: org.name,
          officialEmail: org.contactEmail,
        };
      }

      // Branch 2: Practitioner registration completion (S2-05)
      if (challenge.registrationType === PendingRegistrationType.practitioner) {
        const regNum = String(challenge.registrationNumber || payload.registrationNumber || '').trim();
        const authority = String(payload.registrationAuthority || 'PMDC').toUpperCase();
        if (regNum && await this.authRepository.findPractitionerByRegistrationNumber(regNum, authority, tx)) {
          throw new ConflictException({
            errorCode: 'DUPLICATE_REGISTRATION_NUMBER',
            message: 'A practitioner with this registration number is already registered for this authority.',
          });
        }
        const referenceData = await this.practitionerReferenceData(payload, tx);

        const newUser = await this.authRepository.createUser(
          {
            id: challenge.id,
            role: UserRole.practitioner,
            email: challenge.email,
            phone: challenge.phone,
            nationalityCode: payload.nationalityCode || 'PK',
            passwordHash: payload.passwordHash,
            status: 'active',
            emailVerifiedAt: challenge.emailVerifiedAt,
            phoneVerifiedAt: challenge.phoneVerifiedAt,
          },
          tx,
        );

        const practitioner = await this.authRepository.createPractitioner(
          {
            userId: newUser.id,
            givenName: payload.givenName,
            familyName: payload.familyName || '',
            dateOfBirth: payload.dob ? new Date(String(payload.dob)) : null,
            gender: (payload.gender as Gender) || Gender.unknown,
            registrationNumber: regNum,
            registrationAuthority: authority,
            ...referenceData,
            nationalIdType: payload.nationalIdType || null,
            nationalIdEncrypted: payload.nationalId || null,
            nationalIdIssuingCountry: payload.nationalIdIssuingCountry || null,
            nationalIdLookupHash: challenge.cnicLookupHash,
            category: payload.category as PractitionerCategory,
            qualification: payload.otherQualificationText || payload.qualification || null,
            bio: payload.bio || null,
            registrationCountry: payload.registrationCountry || payload.nationalityCode || 'PK',
            verificationStatus: 'pending',
          },
          tx,
        );

        if (tx?.organization?.create) {
          const orgName = `Dr. ${payload.givenName} ${payload.familyName || ''}`.trim() + ' Practice';
          const independentOrg = await tx.organization.create({
            data: {
              name: orgName,
              typeCode: 'clinic',
              status: 'pending',
              isIndividual: true,
              contactEmail: challenge.email,
              contactPhone: challenge.phone,
              country: payload.registrationCountry || 'PK',
            },
          });

          if (tx?.organizationMember?.create) {
            await tx.organizationMember.create({
              data: {
                userId: newUser.id,
                organizationId: independentOrg.id,
                staffRole: 'owner',
                status: 'active',
              },
            });
          }

          if (tx?.practitionerRole?.create && practitioner?.id) {
            await tx.practitionerRole.create({
              data: {
                practitionerId: practitioner.id,
                organizationId: independentOrg.id,
                specialtyCode: payload.specializationCodes?.[0] || payload.category || 'general_physician',
                isActive: true,
              },
            });
          }
        }

        const applicationToken = await this.issueApplicationToken(newUser.id, tx);

        await this.authRepository.deleteStalePendingRegistrationsForIdentity(
          {
            email: challenge.email,
            phone: challenge.phone,
            registrationNumber: regNum,
            registrationAuthority: authority,
          },
          tx,
        );

        return {
          user: newUser,
          roles: [] as string[],
          givenName: payload.givenName as string,
          applicationToken,
        };
      }

      // Branch 3: Patient MPI identity resolution & atomic permanent record creation
      let unclaimedMpiPatientId: string | null = null;
      if (challenge.cnicLookupHash) {
        const existingIdentifier = await this.authRepository.findPatientIdentifierByLookupHash(
          challenge.cnicLookupHash,
          tx,
        );
        if (existingIdentifier) {
          if (!existingIdentifier.patient || existingIdentifier.patient.userId !== null) {
            throw new ConflictException({
              errorCode: 'CONFLICT',
              message: 'A record with this identifier already exists',
            });
          }
          unclaimedMpiPatientId = existingIdentifier.patient.id;
        }
      }

      const newUser = await this.authRepository.createUser(
        {
          id: challenge.id,
          role: UserRole.patient,
          email: challenge.email,
          phone: challenge.phone,
          nationalityCode: payload.nationalityCode || 'PK',
          passwordHash: payload.passwordHash,
          status: 'active',
          emailVerifiedAt: challenge.emailVerifiedAt,
          phoneVerifiedAt: challenge.phoneVerifiedAt,
        },
        tx,
      );

      const systemOrgId = await this.authRepository.findOrCreateSystemOrganization(tx);

      let patientId: string;
      const newIdentifiersForMpi: Array<{ idType: string; value: string; lookupHash?: string | null }> = [];

      if (unclaimedMpiPatientId && tx.patient?.update) {
        await tx.patient.update({
          where: { id: unclaimedMpiPatientId },
          data: { userId: newUser.id },
        });
        patientId = unclaimedMpiPatientId;
        if (tx.patientIdentifier?.updateMany) {
          await tx.patientIdentifier.updateMany({
            where: { patientId, lookupHash: challenge.cnicLookupHash },
            data: { verifiedStatus: 'verified', verifiedAt: now },
          });
        }
      } else {
        const patient = await this.authRepository.createPatient(
          {
            userId: newUser.id,
            givenName: payload.givenName,
            familyName: payload.familyName || '',
            dob: payload.dob ? new Date(payload.dob) : null,
            gender: (payload.gender as Gender) || Gender.unknown,
            createdByOrganizationId: systemOrgId,
          },
          tx,
        );
        patientId = patient.id;

        if (payload.nationalId) {
          const isPk = Boolean(payload.isPk);
          const identifierValue = isPk
            ? decryptCnic(payload.nationalId, this.getCnicEncryptionKey())
            : decryptSecret(payload.nationalId, this.getCnicEncryptionKey());
          const identifierType = isPk ? IdentifierType.cnic : IdentifierType.passport;
          await this.authRepository.createPatientIdentifier(
            {
              patientId: patient.id,
              organizationId: systemOrgId,
              idType: identifierType,
              system: isPk
                ? 'https://healthdastaan.com/fhir/sid/pk-cnic'
                : `https://healthdastaan.com/fhir/sid/passport/${payload.nationalIdIssuingCountry}`,
              value: isPk
                ? encryptCnic(identifierValue, this.getCnicEncryptionKey())
                : encryptSecret(identifierValue, this.getCnicEncryptionKey()),
              issuingCountry: isPk ? 'PK' : payload.nationalIdIssuingCountry,
              lookupHash: challenge.cnicLookupHash,
              verifiedStatus: 'verified',
              verifiedAt: now,
            },
            tx,
          );
          newIdentifiersForMpi.push({
            idType: identifierType,
            value: identifierValue,
            lookupHash: challenge.cnicLookupHash,
          });
        }
      }

      if (challenge.phone) {
        const existingPhoneId =
          tx.patientIdentifier?.findFirst
            ? await tx.patientIdentifier.findFirst({
                where: { patientId, idType: IdentifierType.phone, value: challenge.phone },
                select: { id: true },
              })
            : null;
        if (!existingPhoneId) {
          await this.authRepository.createPatientIdentifier(
            {
              patientId,
              organizationId: systemOrgId,
              idType: IdentifierType.phone,
              system: 'https://healthdastaan.com/fhir/sid/phone',
              value: challenge.phone,
              verifiedStatus: 'verified',
              verifiedAt: now,
            },
            tx,
          );
        }
        newIdentifiersForMpi.push({ idType: IdentifierType.phone, value: challenge.phone });
      }

      // MPI candidate matching via IdentityService for non-CNIC collisions
      if (!unclaimedMpiPatientId && this.identityService && tx.patient?.findMany && tx.identityReviewTask?.create) {
        const candidatePatients = await tx.patient.findMany({
          where: {
            id: { not: patientId },
            OR: [
              ...(challenge.phone
                ? [{ identifiers: { some: { idType: IdentifierType.phone, value: challenge.phone } } }]
                : []),
              ...(payload.dob && payload.gender && payload.gender !== Gender.unknown
                ? [{ dob: new Date(payload.dob), gender: payload.gender as Gender }]
                : []),
            ],
          },
          include: { identifiers: true },
          take: 10,
        });

        for (const candidate of candidatePatients) {
          const score = this.identityService.scorePatientPair(
            {
              id: patientId,
              givenName: payload.givenName,
              familyName: payload.familyName || '',
              dob: payload.dob ? new Date(payload.dob) : null,
              gender: (payload.gender as Gender) || Gender.unknown,
              identifiers: newIdentifiersForMpi,
            },
            candidate,
          );

          if (score.matchScore >= 50) {
            await tx.identityReviewTask.create({
              data: {
                patientId,
                candidatePatientId: candidate.id,
                matchScore: score.matchScore,
                matchReason: score.matchReason,
                status: IdentityReviewStatus.open,
              },
            });
          }
        }
      }

      // Keep other unexpired challenges with same CNIC intact so parallel verify calls get 409 CONFLICT
      await this.authRepository.deleteStalePendingRegistrationsForIdentity(
        {
          email: challenge.email,
          phone: challenge.phone,
        },
        tx,
      );

      return { user: newUser, roles: ['patient'], givenName: payload.givenName as string };
    });

    if (challenge.registrationType === PendingRegistrationType.organization) {
      if (result.officialEmail) {
        void this.mailService?.sendOrganizationStatusEmail(
          result.officialEmail,
          result.givenName,
          result.organizationName || 'Organization',
          'pending',
        );
      }
      if (result.user.email) {
        void this.mailService?.sendWelcomeEmail(
          result.user.email,
          result.givenName,
          result.user.role,
        );
      }
      void this.auditService?.log({
        actorUserId: result.user.id,
        actionCode: 'ORGANIZATION_REGISTERED',
        resourceType: 'organizations',
        resourceId: result.organizationId,
        metadata: {
          organizationId: result.organizationId,
          organizationName: result.organizationName,
          adminEmail: result.user.email,
        },
      });
    } else if (result.user.email) {
      void this.mailService?.sendWelcomeEmail(
        result.user.email,
        result.givenName || 'Valued User',
        result.user.role,
      );
    }

    void this.auditService?.log({
      actorUserId: result.user.id,
      actionCode: 'AUTH_VERIFY_OTP',
      resourceType: 'User',
      resourceId: result.user.id,
      metadata: { purpose: 'verify_account', registrationType: challenge.registrationType },
    });

    return {
      userId: result.user.id,
      roles: result.roles,
      ...(result.organizationId ? { organizationId: result.organizationId } : {}),
      ...(result.applicationToken
        ? { applicationToken: result.applicationToken, practitionerStatus: 'pending' }
        : {}),
      message:
        challenge.registrationType === PendingRegistrationType.practitioner
          ? 'Account verified successfully. Your practitioner application is pending administrator verification and approval.'
          : challenge.registrationType === PendingRegistrationType.organization
            ? 'Account verified successfully. Your healthcare organization is pending administrator approval.'
            : 'Account verified and activated successfully.',
    };
  }

  // ============================================================================
  // 4B. RESEND OTP (Anti-enumeration, 60s cooldown, invalidates prior code)
  // ============================================================================
  async resendOtp(dto: ResendOtpDto): Promise<MessageResponseDto> {
    await this.cleanupExpiredChallengesSafe();

    const genericResponse: MessageResponseDto = {
      message:
        'If a pending verification or eligible account matches this identifier, a new verification code has been sent.',
      retryAfterSeconds: 60,
    };

    const purpose: VerificationPurpose =
      dto.purpose === OtpPurpose.RESET_PASSWORD ? 'reset_password' : 'verify_account';

    if (purpose === 'verify_account') {
      const pending = await this.findPendingRegistrationByIdentifierString(dto.identifier);
      if (pending) {
        const alreadyVerified =
          dto.channel === VerificationChannel.phone
            ? pending.phoneVerifiedAt
            : pending.emailVerifiedAt;
        const lastSentAt =
          dto.channel === VerificationChannel.phone
            ? pending.phoneLastSentAt
            : pending.emailLastSentAt;
        const codeHash =
          dto.channel === VerificationChannel.phone
            ? pending.phoneCodeHash
            : pending.emailCodeHash;
        const destination =
          dto.channel === VerificationChannel.phone ? pending.phone : pending.email;
        if (alreadyVerified || !destination || !codeHash) return genericResponse;

        if (lastSentAt && Date.now() - lastSentAt.getTime() < OTP_COOLDOWN_MS) {
          return genericResponse;
        }

        const { code, codeHash: newCodeHash } = this.generateOtp();
        const newExpiry = new Date(Date.now() + 10 * 60 * 1000);
        await this.authRepository.rotatePendingRegistrationOtp(
          pending.id,
          dto.channel,
          newCodeHash,
          newExpiry,
        );

        if (dto.channel === VerificationChannel.phone) {
          void this.notificationsService?.sendSmsOtp(destination, code, 'verify_account');
        } else {
          const payload = (pending.payloadJson || {}) as Record<string, any>;
          void this.mailService?.sendOtpEmail(
            destination,
            payload.givenName || payload.adminFullName || 'Valued User',
            code,
            'verify_account',
          );
        }

        return genericResponse;
      }
    }

    // Check existing permanent User (legacy pending_verification or reset_password)
    const user = await this.resolveUserByIdentifier(dto.identifier);
    if (!user) {
      return genericResponse;
    }

    if (
      purpose === 'verify_account' &&
      (user.status !== 'pending_verification' ||
        (dto.channel === VerificationChannel.phone
          ? Boolean(user.phoneVerifiedAt)
          : Boolean(user.emailVerifiedAt)))
    ) {
      return genericResponse;
    }
    if (purpose === 'reset_password' && (user.status !== 'active' || Boolean(user.adminProfile) || user.role === 'admin')) {
      return genericResponse;
    }
    if (
      purpose === 'reset_password' &&
      (dto.channel === VerificationChannel.phone
        ? !user.phoneVerifiedAt
        : !user.emailVerifiedAt)
    ) {
      return genericResponse;
    }

    const destination =
      dto.channel === VerificationChannel.phone ? user.phone : user.email;
    if (!destination) return genericResponse;

    const activeExisting = await this.authRepository.findActiveVerificationCode(
      user.id,
      purpose,
      dto.channel,
    );
    if (activeExisting?.createdAt) {
      const elapsed = Date.now() - new Date(activeExisting.createdAt).getTime();
      if (elapsed < OTP_COOLDOWN_MS) {
        return genericResponse;
      }
    }

    const { code, codeHash } = this.generateOtp();
    const channel = dto.channel;

    await this.authRepository.transaction(async (tx) => {
      await this.authRepository.invalidateActiveVerificationCodes(
        user.id,
        purpose,
        tx,
        channel,
      );
      await this.authRepository.createVerificationCode(
        {
          userId: user.id,
          channel,
          purpose,
          codeHash,
          expiresAt: new Date(Date.now() + 10 * 60 * 1000),
        },
        tx,
      );
    });

    if (channel === 'email') {
      const recipientName =
        user.patient?.givenName || user.practitioner?.givenName || 'Valued User';
      void this.mailService?.sendOtpEmail(destination, recipientName, code, purpose);
    } else {
      void this.notificationsService?.sendSmsOtp(destination, code, purpose);
    }

    return genericResponse;
  }

  // ============================================================================
  // 5. FORGOT PASSWORD (Verified Channel, Non-Admin, Atomic Rotation)
  // ============================================================================
  async forgotPassword(dto: ForgotPasswordDto): Promise<MessageResponseDto> {
    const genericAck: MessageResponseDto = {
      message:
        'If an account exists with this email or phone, a password reset code has been sent.',
    };

    const user = await this.resolveUserByIdentifier(dto.identifier);

    // S2-20: Reject unknown, inactive, and platform admin accounts with indistinguishable ack
    if (!user || user.status !== 'active' || Boolean(user.adminProfile) || user.role === UserRole.admin) {
      return genericAck;
    }

    const isEmail = dto.identifier.includes('@');
    const channel = this.selectVerifiedChannel(user, isEmail);
    const { code, codeHash } = this.generateOtp();

    await this.authRepository.transaction(async (tx) => {
      await this.authRepository.invalidateActiveVerificationCodes(user.id, 'reset_password', tx);
      await this.authRepository.createVerificationCode(
        {
          userId: user.id,
          channel,
          purpose: 'reset_password',
          codeHash,
          expiresAt: new Date(Date.now() + 10 * 60 * 1000),
        },
        tx,
      );
    });

    if (channel === 'email' && user.email) {
      const recipientName =
        user.patient?.givenName || user.practitioner?.givenName || 'User';
      void this.mailService?.sendOtpEmail(user.email, recipientName, code, 'reset_password');
    } else if (user.phone) {
      void this.notificationsService?.sendSmsOtp(user.phone, code, 'reset_password');
    }

    return genericAck;
  }

  // ============================================================================
  // 6. RESET PASSWORD (Atomic OTP Verification & Session Revocation)
  // ============================================================================
  async resetPassword(dto: ResetPasswordDto): Promise<MessageResponseDto> {
    let targetUserId = dto.userId;
    if (!targetUserId && dto.identifier) {
      const user = await this.resolveUserByIdentifier(dto.identifier);
      if (user) {
        targetUserId = user.id;
      }
    }

    if (!targetUserId) {
      throw new BadRequestException({
        errorCode: 'OTP_INVALID',
        message: 'Reset code is invalid or has expired',
      });
    }

    const userCheck = await this.authRepository.findUserById(targetUserId);
    if (!userCheck || userCheck.status !== 'active' || Boolean(userCheck.adminProfile) || userCheck.role === UserRole.admin) {
      throw new BadRequestException({
        errorCode: 'OTP_INVALID',
        message: 'Reset code is invalid or has expired',
      });
    }

    const activeCode = await this.authRepository.findActiveVerificationCode(
      targetUserId,
      'reset_password',
    );

    if (!activeCode) {
      throw new BadRequestException({
        errorCode: 'OTP_INVALID',
        message: 'Reset code is invalid or has expired',
      });
    }

    if (activeCode.attempts >= 5) {
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          errorCode: 'RATE_LIMITED',
          message: 'Reset code has exceeded maximum allowed attempts. Please request a new one.',
          retryAfterSeconds: 60,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const inputHash = this.sha256(dto.code);
    if (inputHash !== activeCode.codeHash) {
      await this.authRepository.incrementVerificationCodeAttempts(activeCode.id);
      throw new BadRequestException({
        errorCode: 'OTP_INVALID',
        message: 'Invalid reset code',
      });
    }

    const newPasswordHash = await bcrypt.hash(dto.newPassword, this.saltRounds);

    await this.authRepository.transaction(async (tx) => {
      if (tx.verificationCode?.updateMany) {
        const claimed = await tx.verificationCode.updateMany({
          where: {
            id: activeCode.id,
            consumedAt: null,
            expiresAt: { gt: new Date() },
          },
          data: { consumedAt: new Date() },
        });
        if (claimed.count !== 1) {
          throw new BadRequestException({
            errorCode: 'OTP_INVALID',
            message: 'Reset code is invalid or has expired',
          });
        }
      } else {
        await this.authRepository.consumeVerificationCode(activeCode.id, tx);
      }

      await this.authRepository.updateUser(
        targetUserId!,
        {
          passwordHash: newPasswordHash,
          failedLoginCount: 0,
          lockedUntil: null,
        },
        tx,
      );
      await this.authRepository.revokeAllUserTokens(targetUserId!, tx);
      await this.authRepository.revokeAllUserApplicationSessions?.(targetUserId!, tx);
    });

    try {
      const user = await this.authRepository.findUserById(targetUserId);
      if (user?.email && this.mailService) {
        const recipientName =
          (user.patient
            ? `${user.patient.givenName || ''} ${user.patient.familyName || ''}`.trim()
            : null) ||
          (user.practitioner
            ? `${user.practitioner.givenName || ''} ${user.practitioner.familyName || ''}`.trim()
            : null) ||
          'Valued User';

        void this.mailService.sendPasswordChangedEmail(user.email, recipientName);
      }
    } catch (err: any) {
      this.logger.warn(
        `Failed to dispatch password changed email for user ${targetUserId}: ${err.message}`,
      );
    }

    void this.auditService?.log({
      actorUserId: targetUserId,
      actionCode: 'AUTH_RESET_PASSWORD',
      resourceType: 'User',
      resourceId: targetUserId,
    });

    return {
      message: 'Password reset successful. Please log in with your new password.',
    };
  }

  // ============================================================================
  // 7. TOKEN REFRESH (Rotation & Stolen Token Detection + MFA Preservation)
  // ============================================================================
  async refreshTokens(
    dto: RefreshTokenDto,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<TokenRefreshResponseDto> {
    const tokenHash = this.sha256(dto.refreshToken);
    const lookup = await this.authRepository.findRefreshTokenByHash(tokenHash);
    if (!lookup) throw new UnauthorizedException('Invalid refresh token');

    // Verify live eligibility before rotating, then re-read the credential under the session lock.
    const user = await this.authRepository.findUserById(lookup.userId);
    if (!user || user.status !== 'active' || (user.lockedUntil && user.lockedUntil > new Date())) {
      throw new UnauthorizedException('Account is unavailable. Sign in again.');
    }
    const roles = this.getUserRoles(user);
    if (roles.length === 0) throw new UnauthorizedException('Account has no approved active role.');

    const isAdmin = Boolean(user.adminProfile);
    const newRawRefreshToken = uuidv4();
    const result = await this.authRepository.withSessionLock(user.id, async (tx) => {
      const token = await this.authRepository.findRefreshTokenByHash(tokenHash, tx);
      if (!token) return { error: new UnauthorizedException('Invalid refresh token') };

      if (token.revokedAt) {
        const terminal = await tx.refreshToken.findFirst({
          where: { userId: user.id, familyId: token.familyId, sessionExpiryCode: { not: null } },
          select: { sessionExpiryCode: true },
        });
        if (terminal) {
          return { error: sessionException(terminal.sessionExpiryCode === 'SESSION_IDLE_TIMEOUT'
            ? 'SESSION_IDLE_TIMEOUT' : 'SESSION_EXPIRED') };
        }
        if (token.replacedById) {
          await this.sessions.expire(tx, token, 'SESSION_EXPIRED', isAdmin, new Date());
        }
        return { error: new UnauthorizedException('Session has ended. Sign in again.') };
      }

      const now = new Date();
      const code = this.sessionPolicy.expiryCode(token, isAdmin, now);
      if (code) {
        if (this.sessionPolicy.isManaged(token, isAdmin)) {
          await this.sessions.expire(tx, token, code, isAdmin, now);
          return { error: sessionException(code) };
        }
        return { error: new UnauthorizedException('Refresh token has expired. Sign in again.') };
      }

      const preserveMfa = Boolean(token.mfaVerified && isAdmin && user.mfaEnabled);
      if (isAdmin && !preserveMfa) {
        return { error: new ForbiddenException({
          errorCode: 'MFA_REQUIRED',
          message: 'Multi-factor authentication verification is required for administrative sessions.',
        }) };
      }

      const activeRole = token.sessionPortal === 'doctor' ? 'practitioner'
        : token.sessionPortal === 'org' ? 'org_staff' : undefined;
      if (activeRole && !roles.includes(activeRole)) {
        return { error: new UnauthorizedException('The portal role is no longer active.') };
      }

      const rotated = await this.authRepository.rotateRefreshToken({
        oldToken: token,
        newTokenHash: this.sha256(newRawRefreshToken),
        expiresAt: new Date(+now + 7 * 24 * 60 * 60 * 1000),
        userAgent: token.userAgent || userAgent,
        ipAddress: ipAddress || token.ipAddress || undefined,
        mfaVerified: preserveMfa,
      }, tx);
      if (!rotated) return { error: sessionException('SESSION_EXPIRED') };
      return { activeRole, preserveMfa };
    });
    if (result.error) throw result.error;

    return {
      accessToken: this.generateAccessToken(user, result.activeRole, lookup.familyId, result.preserveMfa),
      refreshToken: newRawRefreshToken,
    };
  }

  listSessions(userId: string, familyId: string, isAdmin: boolean) {
    return this.sessions.list(userId, familyId, isAdmin);
  }

  revokeSession(userId: string, familyId: string) {
    return this.sessions.revokeOwn(userId, familyId);
  }

  signOutOtherSessions(userId: string, familyId: string) {
    return this.sessions.revokeOthers(userId, familyId);
  }

  private notifyAdminSignIn(user: UserWithProfiles) {
    if (!user.email || !this.mailService) return;
    void this.mailService.sendSecurityAlertEmail(
      user.email,
      user.adminProfile?.fullName || 'Administrator',
      'Administrator sign-in',
      'Your HealthDastaan administrator account was signed in after MFA. If this was not you, contact support immediately.',
    ).catch(() => this.logger.warn('Administrator sign-in notification could not be delivered.'));
  }

  // ============================================================================
  // 7B. ROLE SWITCHING (Dual-Role Approved Role Switching)
  // ============================================================================
  async switchRole(
    userId: string,
    dto: SwitchRoleDto,
    currentFamilyId?: string,
    currentMfaVerified = false,
  ): Promise<SwitchRoleResponseDto> {
    const targetRole = dto.role || dto.targetRole;
    if (!targetRole) {
      throw new BadRequestException({
        errorCode: 'BAD_REQUEST',
        message: 'Target role is required',
      });
    }

    const user = await this.authRepository.findUserById(userId);
    if (!user || user.status !== 'active') {
      throw new UnauthorizedException({
        errorCode: 'UNAUTHORIZED',
        message: 'User account is not active',
      });
    }

    if (targetRole === UserRole.practitioner) {
      if (!user.practitioner) {
        throw new ForbiddenException({
          errorCode: 'FORBIDDEN',
          message: 'You do not have a practitioner profile on this account',
        });
      }
      if (user.practitioner.verificationStatus !== 'approved') {
        throw new ForbiddenException({
          errorCode:
            user.practitioner.verificationStatus === 'rejected'
              ? 'PRACTITIONER_REJECTED'
              : 'PRACTITIONER_NOT_APPROVED',
          message:
            user.practitioner.verificationStatus === 'rejected'
              ? 'Your practitioner application was rejected by an administrator.'
              : 'Your practitioner account is pending administrator verification and approval.',
        });
      }
    }

    const approvedRoles = this.getUserRoles(user);
    if (!approvedRoles.includes(targetRole)) {
      throw new ForbiddenException({
        errorCode: 'FORBIDDEN',
        message: `Role '${targetRole}' is not approved or active on this account`,
      });
    }

    const accessToken = this.generateAccessToken(
      user,
      targetRole,
      currentFamilyId,
      currentMfaVerified,
    );

    if (targetRole !== 'practitioner' && user.practitioner?.id) {
      await this.authRepository.setPractitionerOfflineByUserId?.(
        user.id,
        'switched_to_patient_mode',
      );
    }

    void this.auditService?.log({
      actorUserId: user.id,
      actionCode: 'AUTH_SWITCH_ROLE',
      resourceType: 'User',
      resourceId: user.id,
      metadata: { targetRole },
    });

    return {
      accessToken,
      activeRole: targetRole,
      roles: approvedRoles,
      user: this.formatUserProfileSummary(user),
    };
  }

  // ============================================================================
  // 8. LOGOUT (Revokes session family or application session, even after access expiry)
  // ============================================================================
  async logout(
    input: string | LogoutDto,
    bearerToken?: string,
  ): Promise<MessageResponseDto> {
    const refreshToken = typeof input === 'string' ? input : input?.refreshToken;
    const applicationToken = typeof input === 'string' ? undefined : input?.applicationToken;

    let revokedSomething = false;

    if (refreshToken) {
      const tokenHash = this.sha256(refreshToken);
      const existingToken = await this.authRepository.findRefreshTokenByHash(tokenHash);

      if (existingToken) {
        await this.sessions.revokeLogout(existingToken.userId, existingToken.familyId);
        revokedSomething = true;
        await this.authRepository.setPractitionerOfflineByUserId?.(
          existingToken.userId,
          'signed_out',
        );
        void this.auditService?.log({
          actorUserId: existingToken.userId,
          actionCode: 'AUTH_LOGOUT',
          resourceType: 'RefreshToken',
          resourceId: existingToken.id,
        });
      }
    }

    const tokenToInspect = applicationToken || bearerToken;
    if (tokenToInspect) {
      const secret =
        this.configService.get<string>('app.jwt.accessSecret') ||
        process.env.JWT_ACCESS_SECRET;
      if (secret) {
        try {
          const decoded = this.jwtService.verify(tokenToInspect, {
            secret,
            ignoreExpiration: true,
          }) as any;

          if (decoded?.type === 'practitioner_application' && decoded?.jti) {
            await this.authRepository.revokeApplicationSession?.(decoded.jti);
            revokedSomething = true;
            void this.auditService?.log({
              actorUserId: decoded.sub,
              actionCode: 'AUTH_LOGOUT',
              resourceType: 'ApplicationSession',
              resourceId: decoded.jti,
            });
          } else if (decoded?.fid && !revokedSomething) {
            await this.sessions.revokeLogout(decoded.sub, decoded.fid);
            revokedSomething = true;
            await this.authRepository.setPractitionerOfflineByUserId?.(
              decoded.sub,
              'signed_out',
            );
            void this.auditService?.log({
              actorUserId: decoded.sub,
              actionCode: 'AUTH_LOGOUT',
              resourceType: 'RefreshToken',
              resourceId: decoded.fid,
            });
          }
        } catch {
          // If bearer token was malformed/tampered and no refreshToken was given, reject cleanly
          if (!refreshToken) {
            throw new UnauthorizedException({
              errorCode: 'UNAUTHORIZED',
              message: 'Invalid session credential for logout',
            });
          }
        }
      }
    }

    if (!refreshToken && !tokenToInspect) {
      throw new UnauthorizedException({
        errorCode: 'UNAUTHORIZED',
        message: 'A session credential is required for logout',
      });
    }

    return {
      message: 'Logged out successfully',
    };
  }

  // ============================================================================
  // 9. CURRENT USER PROFILE
  // ============================================================================
  async getProfile(userId: string, activeRole?: string): Promise<UserProfileSummaryDto> {
    const user = await this.authRepository.findUserById(userId);
    if (!user) {
      throw new NotFoundException({
        errorCode: 'NOT_FOUND',
        message: 'User profile not found',
      });
    }
    return this.formatUserProfileSummary(user, activeRole);
  }

  async revealOwnIdentity(
    userId: string,
    activeRole: string | undefined,
    dto: RevealIdentityDto,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<{ identityType: string; issuingCountry: string | null; value: string }> {
    const user = await this.authRepository.findUserById(userId);
    if (!user) {
      throw new NotFoundException({
        errorCode: 'NOT_FOUND',
        message: 'User profile not found',
      });
    }
    if (activeRole && !['patient', 'practitioner'].includes(activeRole)) {
      throw new ForbiddenException('A patient or practitioner profile is required.');
    }
    if (!(await bcrypt.compare(dto.currentPassword, user.passwordHash))) {
      throw new UnauthorizedException({
        errorCode: 'IDENTITY_RECONFIRMATION_REQUIRED',
        message: 'Current password verification failed.',
      });
    }

    let result:
      | { identityType: string; issuingCountry: string | null; value: string }
      | undefined;
    if (activeRole === 'practitioner' && user.practitioner?.nationalIdEncrypted) {
      const encrypted = user.practitioner.nationalIdEncrypted;
      const identityType = user.practitioner.nationalIdType || IdentifierType.cnic;
      const value = identityType === IdentifierType.cnic
        ? decryptCnic(encrypted, this.getCnicEncryptionKey())
        : decryptSecret(encrypted, this.getCnicEncryptionKey());
      result = {
        identityType,
        issuingCountry: user.practitioner.nationalIdIssuingCountry || (identityType === IdentifierType.cnic ? 'PK' : null),
        value: identityType === IdentifierType.cnic ? formatCnic(value) : value,
      };
    } else if (activeRole !== 'practitioner') {
      const identifier = user.patient?.identifiers?.find(
        (item) =>
          ['cnic', 'passport', 'foreign_national_id'].includes(item.idType) && item.verifiedStatus === 'verified',
      );
      if (identifier) {
        const isCnic = identifier.idType === IdentifierType.cnic;
        const value = isCnic
          ? isEncryptedCnic(identifier.value)
            ? decryptCnic(identifier.value, this.getCnicEncryptionKey())
            : identifier.value.replace(/\D/g, '')
          : isEncryptedCnic(identifier.value)
            ? decryptSecret(identifier.value, this.getCnicEncryptionKey())
            : identifier.value;
        result = {
          identityType: identifier.idType,
          issuingCountry: identifier.issuingCountry || (isCnic ? 'PK' : null),
          value: isCnic ? formatCnic(value) : value,
        };
      }
    }

    if (!result) {
      throw new NotFoundException({
        errorCode: 'IDENTITY_NOT_FOUND',
        message: 'No verified identity number is available for this profile.',
      });
    }
    if (!this.auditService) {
      throw new ServiceUnavailableException({
        errorCode: 'SERVICE_UNAVAILABLE',
        message: 'Identity reveal auditing is unavailable.',
      });
    }
    await this.auditService.log({
      actorUserId: userId,
      patientId: user.patient?.id,
      actionCode: 'IDENTITY_REVEALED',
      resourceType: 'identity',
      outcome: AuditOutcome.success,
      ipAddress,
      userAgent,
      metadata: { identityType: result.identityType, issuingCountry: result.issuingCountry },
      critical: true,
    });
    return result;
  }

  async assertProfileComplete(userId: string, role: string): Promise<void> {
    const user = await this.authRepository.findUserById(userId);
    if (!user) {
      throw new NotFoundException({
        errorCode: 'NOT_FOUND',
        message: 'User profile not found',
      });
    }
    const profile = this.getProfileStatus(user, role);
    if (profile.status === 'incomplete') {
      throw new ForbiddenException({
        errorCode: 'PROFILE_INCOMPLETE',
        message: 'Complete your profile before performing this action.',
        missingFields: profile.missingFields,
      });
    }
  }

  // ============================================================================
  // HELPER METHODS
  // ============================================================================

  getUserRoles(user: {
    patient?: any | null;
    practitioner?: any | null;
    adminProfile?: any | null;
    organizationMembers?: any[] | null;
    role?: string;
  }): string[] {
    const roles: string[] = [];
    if (user.patient) {
      roles.push('patient');
    }

    const isPractitionerApproved = Boolean(
      user.practitioner && user.practitioner.verificationStatus === 'approved',
    );
    if (isPractitionerApproved) {
      roles.push('practitioner');
    }

    const verifiedMemberships = (user.organizationMembers || []).filter(
      (m: any) => m.status === 'active' && m.organization?.status === 'verified',
    );
    if (verifiedMemberships.length > 0) {
      if (!roles.includes('org_staff')) roles.push('org_staff');
      verifiedMemberships.forEach((m: any) => {
        if (m.staffRole && !roles.includes(`org_${m.staffRole}`)) {
          roles.push(`org_${m.staffRole}`);
        }
      });
    }

    if (user.adminProfile) {
      roles.push('admin');
      if (user.adminProfile.isSuperAdmin && !roles.includes('super_admin')) {
        roles.push('super_admin');
      }
      if (Array.isArray(user.adminProfile.roles)) {
        user.adminProfile.roles.forEach((r: string) => {
          if (!roles.includes(r)) roles.push(r);
        });
      }
    }

    if (roles.length === 0 && user.role === 'patient') {
      roles.push('patient');
    }

    return roles;
  }

  getUserFullName(user: {
    patient?: { givenName?: string | null; familyName?: string | null } | null;
    practitioner?: { givenName?: string | null; familyName?: string | null } | null;
    adminProfile?: { fullName?: string | null } | null;
  }): string | null {
    const p = user.patient || user.practitioner;
    if (p) {
      const parts = [p.givenName, p.familyName].filter(Boolean);
      return parts.length > 0 ? parts.join(' ').trim() : null;
    }
    const adminName = user.adminProfile?.fullName?.trim();
    return adminName ? adminName : null;
  }

  private selectVerifiedChannel(user: UserWithProfiles, prefersEmail: boolean): VerificationChannel {
    if (user.emailVerifiedAt && (prefersEmail || !user.phoneVerifiedAt)) {
      return VerificationChannel.email;
    }
    if (user.phoneVerifiedAt) {
      return VerificationChannel.phone;
    }
    // Legacy active user without verified_at timestamps
    if (prefersEmail && user.email) {
      return VerificationChannel.email;
    }
    return user.phone ? VerificationChannel.phone : VerificationChannel.email;
  }

  private validateNationalIdentifier(
    nationalIdType: string,
    nationalId?: string | null,
    issuingCountry?: string,
  ): void {
    if (!nationalId) return;
    const trimmed = nationalId.trim();
    if (nationalIdType === 'cnic') {
      if (!CNIC_REGEX.test(trimmed)) {
        throw new BadRequestException({
          errorCode: 'CNIC_INVALID',
          field: 'nationalId',
          message: 'Invalid Pakistani CNIC format. Expected format: 12345-1234567-1',
        });
      }
    } else if (!/^[A-Z0-9]{6,9}$/.test(trimmed) || !isValidIsoAlpha2(issuingCountry)) {
      const countryInvalid = !isValidIsoAlpha2(issuingCountry);
      throw new BadRequestException({
        errorCode: countryInvalid ? 'COUNTRY_CODE_INVALID' : 'PASSPORT_NUMBER_INVALID',
        field: countryInvalid ? 'nationalIdIssuingCountry' : 'nationalId',
        message: 'Passport or foreign national ID requires 6–9 letters or digits and an ISO 3166 issuing country.',
      });
    }
  }

  private async cleanupExpiredChallengesSafe(): Promise<void> {
    try {
      await this.authRepository.cleanupExpiredPendingRegistrations?.();
      await this.authRepository.cleanupRegistrationRateLimitBuckets(
        new Date(Date.now() - 24 * 60 * 60 * 1000),
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(`Failed cleaning expired pending registrations: ${msg}`);
    }
  }

  private async enforceRegistrationRateLimit(
    role: string,
    ipAddress: string | undefined,
    identifiers: {
      email?: string | null;
      phone?: string | null;
      nationalIdHash?: string | null;
      registrationNumber?: string | null;
      additionalEmails?: string[];
    },
  ): Promise<void> {
    if (!this.authRepository.consumeRegistrationRateLimit) return;

    const windowMs = 15 * 60 * 1000;
    const windowFrom = new Date(Math.floor(Date.now() / windowMs) * windowMs);
    const keys = [
      { scope: 'ip', value: ipAddress?.trim() || 'unknown' },
      ...(identifiers.email ? [{ scope: 'email', value: identifiers.email.trim().toLowerCase() }] : []),
      ...(identifiers.additionalEmails || []).map((email) => ({
        scope: 'email',
        value: email.trim().toLowerCase(),
      })),
      ...(identifiers.phone ? [{ scope: 'phone', value: identifiers.phone.trim() }] : []),
      ...(identifiers.nationalIdHash
        ? [{ scope: 'national_id', value: identifiers.nationalIdHash }]
        : []),
      ...(identifiers.registrationNumber
        ? [{ scope: 'registration_number', value: identifiers.registrationNumber.trim().toLowerCase() }]
        : []),
    ];

    for (const key of keys) {
      const keyHash = crypto
        .createHmac('sha256', this.getCnicHmacSecret())
        .update(`${key.scope}:${key.value}`)
        .digest('hex');
      const bucket = await this.authRepository.consumeRegistrationRateLimit(
        key.scope,
        keyHash,
        windowFrom,
      );
      if (bucket.attempts > 5) {
        void this.auditService?.log({
          actionCode: 'REGISTRATION_DUPLICATE_ATTEMPT',
          resourceType: 'registration',
          outcome: AuditOutcome.failure,
          metadata: { role, scope: key.scope },
        });
        throw new HttpException(
          {
            statusCode: HttpStatus.TOO_MANY_REQUESTS,
            errorCode: 'RATE_LIMITED',
            message: 'Too many registration attempts. Please try again later.',
            retryAfterSeconds: Math.max(
              1,
              Math.ceil((windowFrom.getTime() + windowMs - Date.now()) / 1000),
            ),
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }
  }

  private async assertNoDuplicateRegistration(params: {
    role?: string;
    email?: string | null;
    phone?: string | null;
    nationalIdHash?: string | null;
    nationalIdField?: string;
    allowUnclaimedPatient?: boolean;
  }): Promise<void> {
    if (params.email && (await this.authRepository.findUserByEmail(params.email))) {
      await this.auditRegistrationDuplicate('email', params.role);
      throw new ConflictException({
        errorCode: 'EMAIL_ALREADY_REGISTERED',
        field: 'email',
        message: 'This email is already registered. Sign in or reset your password.',
      });
    }
    if (params.phone && (await this.authRepository.findUserByPhone(params.phone))) {
      await this.auditRegistrationDuplicate('phone', params.role);
      throw new ConflictException({
        errorCode: 'PHONE_ALREADY_REGISTERED',
        field: 'phone',
        message: 'This phone number is already registered. Sign in or reset your password.',
      });
    }
    if (params.nationalIdHash) {
      const identifier = await this.authRepository.findPatientIdentifierByLookupHash(
        params.nationalIdHash,
      );
      const isUnclaimedPatient =
        identifier?.patient !== null && identifier?.patient?.userId === null;
      if (identifier && !(params.allowUnclaimedPatient && isUnclaimedPatient)) {
        await this.auditRegistrationDuplicate('national_id', params.role);
        throw new ConflictException({
          errorCode: 'NATIONAL_ID_ALREADY_REGISTERED',
          field: params.nationalIdField || 'nationalId',
          message: 'This CNIC or passport is already registered. Sign in or reset your password.',
        });
      }
    }
  }

  private async auditRegistrationDuplicate(field: string, role = 'unknown'): Promise<void> {
    await this.auditService?.log({
      actionCode: 'REGISTRATION_DUPLICATE_ATTEMPT',
      resourceType: 'registration',
      outcome: AuditOutcome.failure,
      metadata: { role, field },
    });
  }

  private async resolveUserByIdentifier(identifier: string): Promise<UserWithProfiles | null> {
    const trimmed = identifier.trim();
    const isEmail = trimmed.includes('@');
    if (isEmail) {
      return this.authRepository.findUserByEmail(trimmed);
    }
    if (CNIC_REGEX.test(trimmed)) {
      const cnicHash = this.hashNationalId(trimmed);
      return (await this.authRepository.findUserByCnicHash?.(cnicHash)) || null;
    }
    const normalizedPhone = this.normalizePhone(trimmed);
    return normalizedPhone ? this.authRepository.findUserByPhone(normalizedPhone) : null;
  }

  private async findPendingRegistrationByIdentifierString(identifier: string) {
    if (!this.authRepository.findLatestPendingRegistrationByIdentifier) return null;
    const trimmed = identifier.trim();
    const isEmail = trimmed.includes('@');
    const isCnic = !isEmail && CNIC_REGEX.test(trimmed);
    const normalizedPhone = !isEmail && !isCnic ? this.normalizePhone(trimmed) : null;
    if (!isEmail && !isCnic && !normalizedPhone) return null;
    return this.authRepository.findLatestPendingRegistrationByIdentifier({
      email: isEmail ? trimmed.toLowerCase() : null,
      phone: normalizedPhone,
      cnicLookupHash: isCnic ? this.hashNationalId(trimmed) : null,
    });
  }

  private parseNames(dto: { fullName?: string; givenName?: string; familyName?: string }): {
    givenName: string;
    familyName: string;
    fullName: string;
  } {
    let givenName = (dto.givenName || '').trim();
    let familyName = (dto.familyName || '').trim();

    if (dto.fullName && dto.fullName.trim()) {
      const full = dto.fullName.trim();
      if (!givenName && !familyName) {
        const spaceIdx = full.indexOf(' ');
        if (spaceIdx !== -1) {
          givenName = full.slice(0, spaceIdx).trim();
          familyName = full.slice(spaceIdx + 1).trim();
        } else {
          givenName = full;
          familyName = '';
        }
      }
    }

    const fullName =
      [givenName, familyName].filter(Boolean).join(' ') ||
      (dto.fullName ? dto.fullName.trim() : 'User');
    if (!givenName) {
      givenName = fullName;
    }

    return { givenName, familyName, fullName };
  }

  private normalizeAndValidatePhone(phone: string, _nationalityCode = 'PK'): string {
    const normalized = normalizePakistaniPhone(phone);
    if (typeof normalized !== 'string' || !/^\+923\d{9}$/.test(normalized)) {
      const message = 'Use 03XX-XXXXXXX, 03XXXXXXXXX, or +923XXXXXXXXX.';
      throw new BadRequestException({
        errorCode: 'PHONE_NUMBER_INVALID',
        field: 'phone',
        message,
        errors: [{ field: 'phone', errorCode: 'PHONE_NUMBER_INVALID', message }],
      });
    }
    return normalized;
  }

  private normalizePhone(phone?: string | null, _nationalityCode = 'PK'): string | null {
    if (!phone) return null;
    const normalized = normalizePakistaniPhone(phone);
    return typeof normalized === 'string' && /^\+923\d{9}$/.test(normalized)
      ? normalized
      : null;
  }

  getCnicEncryptionKey(): string {
    const key =
      this.configService.get<string>('app.security.cnicEncryptionKey') ||
      process.env.CNIC_ENCRYPTION_KEY;
    if (key) {
      return key;
    }
    if (process.env.NODE_ENV === 'test') {
      return 'test_cnic_encryption_key_32bytes!';
    }
    throw new InternalServerErrorException('CNIC_ENCRYPTION_KEY is not configured');
  }

  getCnicHmacSecret(): string {
    const secret =
      this.configService.get<string>('app.security.cnicHmacSecret') ||
      process.env.CNIC_HMAC_SECRET;
    if (secret) {
      return secret;
    }
    if (process.env.NODE_ENV === 'test') {
      return 'test_cnic_hmac_secret_key_minimum_32_characters_long';
    }
    throw new InternalServerErrorException('CNIC_HMAC_SECRET is not configured');
  }

  hashNationalId(nationalId: string): string {
    const secret = this.getCnicHmacSecret();
    return hashCnicHmac(nationalId, secret);
  }

  private hashForeignIdentifier(identifier: string, issuingCountry: string): string {
    const normalized = identifier.trim().toUpperCase().replace(/[\s-]/g, '');
    return crypto
      .createHmac('sha256', this.getCnicHmacSecret())
      .update(`${issuingCountry.toUpperCase()}:${normalized}`)
      .digest('hex');
  }

  hashCnic(cnic: string): string {
    return this.hashNationalId(cnic);
  }

  async decryptPatientCnic(patientId: string): Promise<string | null> {
    const identifier = await this.authRepository.findPatientCnicIdentifier(patientId);
    if (!identifier) {
      return null;
    }
    if (!isEncryptedCnic(identifier.value)) {
      return null;
    }
    const key = this.getCnicEncryptionKey();
    return decryptCnic(identifier.value, key);
  }

  private async issueApplicationToken(
    userId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<string> {
    const expiresAt = new Date(Date.now() + APPLICATION_SESSION_TTL_MS);
    const session =
      typeof this.authRepository.createApplicationSession === 'function'
        ? await this.authRepository.createApplicationSession(userId, expiresAt, tx)
        : { id: uuidv4() };

    const secret =
      this.configService.get<string>('app.jwt.accessSecret') ||
      process.env.JWT_ACCESS_SECRET;

    if (!secret) {
      throw new Error('JWT_ACCESS_SECRET is not configured');
    }

    return this.jwtService.sign(
      {
        sub: userId,
        type: 'practitioner_application',
        scope: 'practitioner_application',
        jti: session.id,
      },
      {
        secret,
        audience: 'practitioner_application',
        expiresIn: '10m',
      },
    );
  }

  private generateAccessToken(
    user:
      | UserWithProfiles
      | {
          id: string;
          role?: string;
          email?: string | null;
          phone?: string | null;
          patient?: any;
          practitioner?: any;
        },
    activeRole?: string,
    familyId?: string,
    mfaVerified = false,
  ): string {
    const roles = this.getUserRoles(user as any);
    const resolvedRole = activeRole || roles[0] || 'unverified';
    const payload: Record<string, any> = {
      sub: user.id,
      roles,
      role: resolvedRole,
      activeRole: resolvedRole,
      email: user.email,
      phone: user.phone,
    };
    if (familyId) {
      payload.fid = familyId;
    }
    if (mfaVerified) {
      payload.mfaVerified = true;
    }

    const secret =
      this.configService.get<string>('app.jwt.accessSecret') ||
      process.env.JWT_ACCESS_SECRET;

    if (!secret) {
      throw new Error('JWT_ACCESS_SECRET is not configured');
    }

    const expiresIn =
      this.configService.get<string>('app.jwt.accessExpiration') ||
      process.env.JWT_ACCESS_EXPIRATION ||
      '15m';

    return this.jwtService.sign(payload, {
      secret,
      expiresIn: expiresIn as any,
    });
  }

  private async issueTokenPair(
    user: UserWithProfiles,
    ipAddress: string | undefined,
    userAgent: string | undefined,
    options: { activeRole?: string; mfaVerified?: boolean; portal: SessionPortal },
  ): Promise<{ accessToken: string; refreshToken: string }> {
    const familyId = uuidv4();
    const mfaVerified = Boolean(options.mfaVerified);
    const accessToken = this.generateAccessToken(
      user,
      options.activeRole,
      familyId,
      mfaVerified,
    );

    const rawRefreshToken = uuidv4();
    const tokenHash = this.sha256(rawRefreshToken);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await this.authRepository.createRefreshToken({
      userId: user.id,
      tokenHash,
      familyId,
      expiresAt,
      userAgent,
      ipAddress,
      mfaVerified,
      sessionPortal: options.portal,
    });

    return { accessToken, refreshToken: rawRefreshToken };
  }

  private generateOtp(): { code: string; codeHash: string } {
    const code = crypto.randomInt(100000, 1000000).toString();
    const codeHash = this.sha256(code);
    return { code, codeHash };
  }

  private sha256(input: string): string {
    return crypto.createHash('sha256').update(input).digest('hex');
  }

  private formatUserProfileSummary(
    user: UserWithProfiles,
    activeRole?: string,
  ): UserProfileSummaryDto {
    const roles = this.getUserRoles(user);
    const fullName = this.getUserFullName(user);

    const organizations =
      user.organizationMembers?.map((m) => ({
        id: m.organization.id,
        name: m.organization.name,
        typeCode: m.organization.typeCode,
        role: m.staffRole,
        status: m.organization.status,
        isIndividual: m.organization.isIndividual,
      })) || [];

    const practitioner = user.practitioner
      ? {
          id: user.practitioner.id,
          verificationStatus: user.practitioner.verificationStatus,
          registrationNumber:
            user.practitioner.registrationAuthority?.toUpperCase() === 'NONE'
              ? null
              : user.practitioner.registrationNumber,
          registrationAuthority: user.practitioner.registrationAuthority,
          requiresRegistrationNumber:
            user.practitioner.categoryReference?.requiresRegistrationNumber ??
            (user.practitioner.registrationAuthority?.toUpperCase() !== 'NONE'),
          category: user.practitioner.category,
        }
      : null;
    const identityNumberMasked = this.getMaskedIdentityNumber(user, activeRole);
    const profileRoles = [
      ...(user.patient ? ['patient'] : []),
      ...(user.practitioner ? ['practitioner'] : []),
      ...(user.organizationMembers?.length ? ['org_staff'] : []),
      ...(user.adminProfile ? ['admin'] : []),
    ];
    const profilesByRole = Object.fromEntries(
      profileRoles.map((role) => [role, this.getProfileStatus(user, role)]),
    );
    const activeProfileRole = activeRole?.startsWith('org_') ? 'org_staff' : activeRole;
    const selectedRole =
      activeProfileRole && profilesByRole[activeProfileRole]
        ? activeProfileRole
        : roles.find((role) => profilesByRole[role]) || profileRoles[0] || 'patient';

    return {
      id: user.id,
      roles,
      role: roles[0] || (roles.length === 0 ? 'unverified' : user.role),
      nationality_code: user.nationalityCode || null,
      status: user.status,
      email: user.email,
      phone: user.phone,
      fullName,
      identityNumberMasked,
      givenName: user.patient?.givenName || user.practitioner?.givenName || undefined,
      familyName: user.patient?.familyName || user.practitioner?.familyName || undefined,
      profileId: user.patient?.id || user.practitioner?.id || user.adminProfile?.id || undefined,
      patientId: user.patient?.id || undefined,
      practitionerId: user.practitioner?.id || undefined,
      practitioner,
      adminProfile: user.adminProfile
        ? {
            fullName: user.adminProfile.fullName ?? null,
            department: user.adminProfile.department ?? null,
            isSuperAdmin: user.adminProfile.isSuperAdmin,
          }
        : undefined,
      organizations,
      profile:
        profilesByRole[selectedRole] ||
        this.getProfileStatus(user, selectedRole),
      profilesByRole,
      unverifiedChannels: this.getUnverifiedChannels(user),
    };
  }

  private getMaskedIdentityNumber(
    user: UserWithProfiles,
    activeRole?: string,
  ): string | null {
    if (activeRole === 'practitioner' && user.practitioner?.nationalIdEncrypted) {
      return this.maskIdentityValue(
        user.practitioner.nationalIdEncrypted,
        user.practitioner.nationalIdType || IdentifierType.cnic,
      );
    }

    const patientIdentifier =
      user.patient?.identifiers?.find(
        (identifier) =>
          ['cnic', 'cnic_hash', 'passport', 'foreign_national_id'].includes(identifier.idType) &&
          identifier.verifiedStatus === 'verified' &&
          typeof identifier.value === 'string' &&
          identifier.value.length > 0,
      ) ||
      user.patient?.identifiers?.find((identifier) =>
        ['cnic', 'cnic_hash', 'passport', 'foreign_national_id'].includes(identifier.idType) &&
        typeof identifier.value === 'string' &&
        identifier.value.length > 0,
      );
    if (patientIdentifier) {
      return this.maskIdentityValue(patientIdentifier.value, patientIdentifier.idType);
    }

    if (user.practitioner?.nationalIdEncrypted) {
      return this.maskIdentityValue(
        user.practitioner.nationalIdEncrypted,
        user.practitioner.nationalIdType || IdentifierType.cnic,
      );
    }
    return null;
  }

  private maskIdentityValue(value: string, identityType: string): string {
    const plaintext = isEncryptedCnic(value)
      ? identityType === IdentifierType.cnic
        ? decryptCnic(value, this.getCnicEncryptionKey())
        : decryptSecret(value, this.getCnicEncryptionKey())
      : value;
    if (identityType === IdentifierType.cnic || identityType === IdentifierType.cnic_hash) {
      const digits = plaintext.replace(/\D/g, '');
      return digits.length === 13
        ? maskCnic(digits)
        : '*'.repeat(Math.max(1, digits.length - 1)) + digits.slice(-1);
    }
    if (plaintext.length < 6) return '*'.repeat(plaintext.length);
    return '*'.repeat(plaintext.length - 4) + plaintext.slice(-4);
  }

  private getUnverifiedChannels(user: Pick<UserWithProfiles, 'emailVerifiedAt' | 'phoneVerifiedAt'>) {
    const channels: VerificationChannel[] = [];
    if (!user.phoneVerifiedAt) channels.push(VerificationChannel.phone);
    if (!user.emailVerifiedAt) channels.push(VerificationChannel.email);
    return channels;
  }

  private getProfileStatus(
    user: UserWithProfiles,
    role: string,
  ): { status: 'complete' | 'incomplete' | 'pending_review'; missingFields: string[] } {
    const missingFields: string[] = [];
    if (role === 'patient') {
      const patient = user.patient;
      if (!patient || ![patient.givenName, patient.familyName].some((value) => value?.trim())) {
        missingFields.push('full_name');
      }
      if (!patient?.dob) missingFields.push('date_of_birth');
      if (!patient || patient.gender === Gender.unknown) missingFields.push('sex');
      if (!user.nationalityCode) missingFields.push('nationality');
      if (
        !patient?.identifiers?.some(
          (identifier) =>
            ['cnic', 'cnic_hash', 'passport', 'foreign_national_id'].includes(identifier.idType) &&
            identifier.verifiedStatus === 'verified',
        )
      ) {
        missingFields.push('national_id');
      }
      if (!user.phoneVerifiedAt) missingFields.push('verified_phone');
      if (!user.emailVerifiedAt) missingFields.push('verified_email');
    } else if (role === 'practitioner') {
      const practitioner = user.practitioner;
      const primaryRole =
        practitioner?.roles?.find((practitionerRole) => practitionerRole.isActive) ||
        practitioner?.roles?.[0];
      const hasReferenceCategory = Boolean(practitioner?.categoryReferenceCode);
      if (hasReferenceCategory ? !practitioner?.categoryReference?.active : !practitioner?.category) {
        missingFields.push('category');
      }
      const requiresReg =
        practitioner?.categoryReference?.requiresRegistrationNumber ??
        (practitioner?.registrationAuthority?.toUpperCase() !== 'NONE');
      if (requiresReg) {
        if (!practitioner?.registrationAuthority?.trim()) {
          missingFields.push('registration_authority');
        }
        if (!practitioner?.registrationNumber?.trim()) missingFields.push('registration_number');
      }
      if (practitioner && hasReferenceCategory) {
        const category = practitioner.categoryReference;
        const qualifications = new Set(category?.qualifications.map(({ qualificationCode }) => qualificationCode));
        const specializations = new Set(category?.specializations.map(({ specializationCode }) => specializationCode));
        if (!practitioner.qualifications.length ||
          practitioner.qualifications.some(({ qualificationCode }) => !qualifications.has(qualificationCode))) {
          missingFields.push('qualification');
        }
        if (!practitioner.specializations.length ||
          practitioner.specializations.some(({ specializationCode }) => !specializations.has(specializationCode))) {
          missingFields.push('specialization');
        }
      } else {
        // Unmapped legacy profiles keep their existing requirements during the reference-data rollout.
        if (!practitioner?.qualification?.trim()) missingFields.push('qualification');
        if (!primaryRole?.specialtyCode?.trim()) missingFields.push('specialization');
      }
      if (primaryRole?.feeAmount === null || primaryRole?.feeAmount === undefined) {
        missingFields.push('fee');
      }
      if (primaryRole?.serviceMode !== 'online' && !primaryRole?.organization?.address?.trim()) {
        missingFields.push('practice_address');
      }
      if (
        practitioner?.verificationStatus !== 'approved' &&
        !practitioner?.credentials?.length
      ) {
        missingFields.push('credential_documents');
      }
      if (!user.phoneVerifiedAt) missingFields.push('verified_phone');
      if (!user.emailVerifiedAt) missingFields.push('verified_email');
    } else if (role === 'org_staff') {
      const membership = user.organizationMembers?.find((item) => item.status === 'active');
      const organization = membership?.organization;
      if (!organization?.name.trim()) missingFields.push('organization_name');
      if (!organization?.typeCode.trim()) missingFields.push('organization_type');
      if (!organization?.contactEmail?.trim()) missingFields.push('organization_email');
      if (!organization?.contactPhone?.trim()) missingFields.push('organization_phone');
      if (
        missingFields.length === 0 &&
        organization?.status !== OrganizationStatus.verified
      ) {
        return { status: 'pending_review', missingFields };
      }
    }

    if (role === 'practitioner' && missingFields.length === 0 &&
      user.practitioner?.verificationStatus !== 'approved') {
      return { status: 'pending_review', missingFields };
    }
    return {
      status: missingFields.length === 0 ? 'complete' : 'incomplete',
      missingFields,
    };
  }
}
