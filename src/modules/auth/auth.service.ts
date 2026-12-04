import {
  Injectable,
  ConflictException,
  BadRequestException,
  UnauthorizedException,
  ForbiddenException,
  NotFoundException,
  InternalServerErrorException,
  Logger,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import { MailService } from '../mail/mail.service';
import { AuditService } from '../audit/audit.service';
import { IdentityService } from '../identity/identity.service';
import {
  encryptCnic,
  decryptCnic,
  hashCnicHmac,
  isEncryptedCnic,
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
  IdentityReviewStatus,
  PendingRegistration,
  Prisma,
} from '@prisma/client';
import { AuthRepository, UserWithProfiles } from './auth.repository';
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
  AuthResponseDto,
  RegisterResponseDto,
  TokenRefreshResponseDto,
  MessageResponseDto,
  UserProfileSummaryDto,
  SwitchRoleResponseDto,
  AddPractitionerRoleResponseDto,
} from './dto';

// Precomputed valid bcrypt hash for constant-time comparison when user does not exist (ADR-BE-004)
const DUMMY_BCRYPT_HASH = '$2b$10$APkl1P680V3.8zX8heHQYeyo8hKqy.EYDOeWvkUanHx1FqRRWZ3QC';
const CNIC_REGEX = /^\d{5}-?\d{7}-?\d{1}$/;
const FOREIGN_ID_REGEX = /^[A-Za-z0-9-]{4,30}$/;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly saltRounds = 12;

  constructor(
    private readonly authRepository: AuthRepository,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    @Optional() private readonly mailService?: MailService,
    @Optional() private readonly auditService?: AuditService,
    @Optional() private readonly identityService?: IdentityService,
  ) {}

  // ============================================================================
  // 1. PATIENT REGISTRATION (OTP-FIRST: Stage challenge only, NO permanent rows)
  // ============================================================================
  async registerPatient(dto: RegisterPatientDto): Promise<RegisterResponseDto> {
    if (!dto.email && !dto.phone) {
      throw new BadRequestException('Either email or phone number must be provided');
    }

    await this.cleanupExpiredChallengesSafe();

    const nationalityCode = (dto.nationality_code || dto.nationalityCode || 'PK')
      .toUpperCase()
      .slice(0, 2);
    const nationalId = (dto.nationalId || dto.cnic)?.trim();
    const isPk = nationalityCode === 'PK';

    this.validateNationalIdentifier(nationalityCode, nationalId);

    let cnicLookupHash: string | null = null;
    let encryptedCnic: string | null = null;
    if (nationalId && isPk) {
      const encKey = this.getCnicEncryptionKey();
      const hmacSecret = this.getCnicHmacSecret();
      cnicLookupHash = hashCnicHmac(nationalId, hmacSecret);
      encryptedCnic = encryptCnic(nationalId, encKey);

      const existingCnic =
        await this.authRepository.findPatientIdentifierByLookupHash(cnicLookupHash);
      if (existingCnic && (!existingCnic.patient || existingCnic.patient.userId !== null)) {
        throw new ConflictException({
          errorCode: 'REGISTRATION_CONFLICT',
          message: 'Unable to complete registration with the provided details.',
        });
      }
    }

    const normalizedPhone = dto.phone ? this.normalizePhone(dto.phone, nationalityCode) : null;
    const normalizedEmail = dto.email ? dto.email.toLowerCase().trim() : null;
    const names = this.parseNames(dto);
    const dob = dto.dateOfBirth ? new Date(dto.dateOfBirth) : dto.dob ? new Date(dto.dob) : null;

    const existingUser = await this.findExistingUserByContact(
      normalizedEmail,
      normalizedPhone,
      dto.phone?.trim(),
    );
    if (existingUser) {
      throw new ConflictException({
        errorCode: 'REGISTRATION_CONFLICT',
        message: 'Unable to complete registration with the provided details.',
      });
    }

    const passwordHash = await bcrypt.hash(dto.password, this.saltRounds);
    const { code, codeHash } = this.generateOtp();
    const channel: VerificationChannel = normalizedEmail ? 'email' : 'phone';
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    const payloadJson = {
      givenName: names.givenName,
      familyName: names.familyName,
      dob: dob ? dob.toISOString() : null,
      gender: (dto.gender as Gender) || Gender.unknown,
      nationalityCode,
      passwordHash,
      nationalId: nationalId ? (isPk ? encryptedCnic! : nationalId) : null,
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
          registrationType: UserRole.patient,
          email: normalizedEmail,
          phone: normalizedPhone,
          cnicLookupHash,
          channel,
          codeHash,
          payloadJson: payloadJson as unknown as Prisma.InputJsonValue,
          expiresAt,
        },
        tx,
      );
    });

    this.logDevOtp(
      `[DEV OTP] Patient verification OTP for ${normalizedEmail || normalizedPhone} (challenge ${challenge.id}): ${code}`,
    );

    if (normalizedEmail) {
      void this.mailService?.sendOtpEmail(
        normalizedEmail,
        names.givenName || 'Valued Patient',
        code,
        'verify_account',
      );
    }

    void this.auditService?.log({
      actionCode: 'AUTH_REGISTER_CHALLENGE',
      resourceType: 'PendingRegistration',
      resourceId: challenge.id,
      metadata: { role: 'patient', nationalityCode, channel },
    });

    return {
      userId: challenge.id,
      challengeId: challenge.id,
      roles: ['patient'],
      message:
        'Verification code sent. Please verify the 6-digit code sent to your email/phone to complete registration.',
      email: normalizedEmail || undefined,
      phone: normalizedPhone || undefined,
    };
  }

  // ============================================================================
  // 2. PRACTITIONER REGISTRATION (OTP-FIRST: Stage challenge only)
  // ============================================================================
  async registerPractitioner(dto: RegisterPractitionerDto): Promise<RegisterResponseDto> {
    if (!dto.email && !dto.phone) {
      throw new BadRequestException('Either email or phone number must be provided');
    }

    await this.cleanupExpiredChallengesSafe();

    const nationalityCode = (dto.nationality_code || dto.nationalityCode || 'PK')
      .toUpperCase()
      .slice(0, 2);
    const regCountry = (dto.registrationCountry || dto.registration_country || nationalityCode)
      .toUpperCase()
      .slice(0, 2);

    const nationalId = (dto.nationalId || dto.cnic)?.trim();
    const isPk = nationalityCode === 'PK';
    this.validateNationalIdentifier(nationalityCode, nationalId);

    const regNumber = dto.registrationNumber.trim();
    const existingPractitioner =
      await this.authRepository.findPractitionerByRegistrationNumber(regNumber);
    if (existingPractitioner) {
      throw new ConflictException({
        errorCode: 'DUPLICATE_REGISTRATION_NUMBER',
        message: 'A practitioner with this registration number is already registered.',
      });
    }

    let cnicLookupHash: string | null = null;
    let encryptedCnic: string | null = null;
    if (nationalId && isPk) {
      cnicLookupHash = hashCnicHmac(nationalId, this.getCnicHmacSecret());
      encryptedCnic = encryptCnic(nationalId, this.getCnicEncryptionKey());
    }

    const normalizedPhone = dto.phone ? this.normalizePhone(dto.phone, nationalityCode) : null;
    const normalizedEmail = dto.email ? dto.email.toLowerCase().trim() : null;
    const names = this.parseNames(dto);
    const dob = dto.dateOfBirth ? new Date(dto.dateOfBirth) : dto.dob ? new Date(dto.dob) : null;

    const existingUser = await this.findExistingUserByContact(
      normalizedEmail,
      normalizedPhone,
      dto.phone?.trim(),
    );
    if (existingUser) {
      throw new ConflictException({
        errorCode: 'ACCOUNT_EXISTS',
        message:
          'An account with this contact already exists. Existing verified patients must use the authenticated role-addition workflow.',
      });
    }

    const passwordHash = await bcrypt.hash(dto.password, this.saltRounds);
    const { code, codeHash } = this.generateOtp();
    const channel: VerificationChannel = normalizedEmail ? 'email' : 'phone';
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    const payloadJson = {
      givenName: names.givenName,
      familyName: names.familyName,
      dob: dob ? dob.toISOString() : null,
      gender: (dto.gender as Gender) || Gender.unknown,
      nationalityCode,
      passwordHash,
      registrationNumber: regNumber,
      registrationAuthority: dto.registrationAuthority?.trim() || 'PMDC',
      registrationCountry: regCountry,
      category: dto.category as PractitionerCategory,
      qualification: dto.qualification?.trim() || null,
      bio: dto.bio?.trim() || null,
      nationalId: nationalId ? (isPk ? encryptedCnic! : nationalId) : null,
      isPk,
    };

    const challenge = await this.authRepository.transaction(async (tx) => {
      await this.authRepository.deleteStalePendingRegistrationsForIdentity(
        {
          email: normalizedEmail,
          phone: normalizedPhone,
          cnicLookupHash,
          registrationNumber: regNumber,
        },
        tx,
      );

      return this.authRepository.createPendingRegistration(
        {
          registrationType: UserRole.practitioner,
          email: normalizedEmail,
          phone: normalizedPhone,
          cnicLookupHash,
          registrationNumber: regNumber,
          channel,
          codeHash,
          payloadJson: payloadJson as unknown as Prisma.InputJsonValue,
          expiresAt,
        },
        tx,
      );
    });

    this.logDevOtp(
      `[DEV OTP] Practitioner verification OTP for ${normalizedEmail || normalizedPhone} (challenge ${challenge.id}): ${code}`,
    );

    if (normalizedEmail) {
      void this.mailService?.sendOtpEmail(
        normalizedEmail,
        names.givenName || 'Doctor',
        code,
        'verify_account',
      );
    }

    void this.auditService?.log({
      actionCode: 'AUTH_REGISTER_PRACTITIONER_CHALLENGE',
      resourceType: 'PendingRegistration',
      resourceId: challenge.id,
      metadata: {
        role: 'practitioner',
        category: dto.category,
        registrationNumber: regNumber,
      },
    });

    return {
      userId: challenge.id,
      challengeId: challenge.id,
      roles: [],
      message:
        'Verification code sent. Please verify your OTP. Administrator verification and approval are required before portal access is granted.',
      email: normalizedEmail || undefined,
      phone: normalizedPhone || undefined,
    };
  }

  // ============================================================================
  // 2B. AUTHORIZED ROLE-ADDITION WORKFLOW (Verified Patient -> Add Practitioner)
  // ============================================================================
  async addPractitionerRole(
    userId: string,
    dto: AddPractitionerRoleDto,
  ): Promise<AddPractitionerRoleResponseDto> {
    const existingUser = await this.authRepository.findUserById(userId);
    if (!existingUser || existingUser.status !== 'active') {
      throw new ForbiddenException('Account must be active and verified to add a practitioner role');
    }
    if (!existingUser.patient) {
      throw new ForbiddenException('Only verified patient accounts can request practitioner role addition');
    }
    if (existingUser.practitioner) {
      throw new ConflictException('A practitioner profile is already linked to this account');
    }

    const regNumber = dto.registrationNumber.trim();
    const duplicate = await this.authRepository.findPractitionerByRegistrationNumber(regNumber);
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
      const practitioner = await this.authRepository.createPractitioner(
        {
          userId: existingUser.id,
          givenName: parsed.givenName,
          familyName: parsed.familyName,
          gender: (dto.gender as Gender) || existingUser.patient?.gender || Gender.unknown,
          registrationNumber: regNumber,
          registrationAuthority: dto.registrationAuthority?.trim() || 'PMDC',
          category: dto.category as PractitionerCategory,
          qualification: dto.qualification?.trim() || null,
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
              specialtyCode: dto.category || 'general_physician',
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
      metadata: { registrationNumber: regNumber, category: dto.category },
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
  // 3. LOGIN (Email, Phone, or CNIC)
  // ============================================================================
  async login(dto: LoginDto, ipAddress?: string, userAgent?: string): Promise<AuthResponseDto> {
    // CRITICAL SECURITY BLOCKER (UC-M1-19 / FR-097): Admin MFA verification is NOT yet implemented
    // and must be completed before admin production acceptance.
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
      user =
        (normalizedPhone ? await this.authRepository.findUserByPhone(normalizedPhone) : null) ||
        (normalizedPhone !== trimmedIdentifier
          ? await this.authRepository.findUserByPhone(trimmedIdentifier)
          : null);
    }

    if (!user) {
      // Timing equalization against user enumeration (ADR-BE-004)
      await bcrypt.compare(dto.password, DUMMY_BCRYPT_HASH);
      throw new UnauthorizedException('Invalid email or password');
    }

    // Check account lockout
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      const remainingMinutes = Math.ceil((user.lockedUntil.getTime() - Date.now()) / (60 * 1000));
      throw new ForbiddenException(
        `Account is temporarily locked due to multiple failed login attempts. Try again in ${remainingMinutes} minute(s).`,
      );
    }

    // Check account status
    if (user.status === 'suspended') {
      throw new ForbiddenException(
        user.blockedReason
          ? `Account has been suspended: ${user.blockedReason}`
          : 'Account has been suspended. Please contact support.',
      );
    }
    if (user.status === 'blocked') {
      throw new ForbiddenException(
        user.blockedReason
          ? `Account has been blocked: ${user.blockedReason}`
          : 'Account has been blocked. Please contact support.',
      );
    }
    if (user.status === 'locked') {
      throw new ForbiddenException('Account is administratively locked.');
    }

    // Validate password
    const isPasswordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!isPasswordValid) {
      await this.authRepository.incrementFailedLogin(user.id);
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
      throw new UnauthorizedException('Invalid email or password');
    }

    // Check pending verification
    if (user.status === 'pending_verification') {
      throw new ForbiddenException(
        'Account is pending verification. Please verify the OTP code sent to your registered contact.',
      );
    }

    if (user.status !== 'active') {
      throw new ForbiddenException('Account is not active. Please contact support.');
    }

    // Enforce administrator approval for professional/organization accounts
    const effectiveRoles = this.getUserRoles(user);
    if (effectiveRoles.length === 0) {
      if (user.practitioner && user.practitioner.verificationStatus !== 'approved') {
        throw new ForbiddenException({
          errorCode: 'PRACTITIONER_NOT_APPROVED',
          message:
            user.practitioner.verificationStatus === 'rejected'
              ? 'Your practitioner application was rejected by an administrator.'
              : 'Your practitioner account is pending administrator verification and approval.',
        });
      }

      if (user.organizationMembers && user.organizationMembers.length > 0) {
        const hasPendingOrg = user.organizationMembers.some(
          (m: any) => m.organization?.status === 'pending',
        );
        if (hasPendingOrg) {
          throw new ForbiddenException(
            'Your healthcare organization is pending administrator verification and approval.',
          );
        }
        throw new ForbiddenException(
          'Your healthcare organization access has been suspended or rejected by an administrator.',
        );
      }

      throw new ForbiddenException('Account does not have an approved active role.');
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

    // Issue tokens bound to session family
    const tokens = await this.issueTokenPair(user, ipAddress, userAgent);

    void this.auditService?.log({
      actorUserId: user.id,
      actionCode: 'AUTH_LOGIN_SUCCESS',
      resourceType: 'User',
      resourceId: user.id,
      ipAddress,
      userAgent,
      metadata: { platform: dto.platform || 'web' },
    });

    return {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      user: this.formatUserProfileSummary(user),
    };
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
        return this.completePendingRegistrationWithOtp(pending, dto.code);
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
      throw new BadRequestException('Verification code is invalid or has expired');
    }

    const activeCode = await this.authRepository.findActiveVerificationCode(targetUserId, purpose);
    if (!activeCode) {
      throw new BadRequestException('Verification code is invalid or has expired');
    }

    if (activeCode.attempts >= 5) {
      throw new BadRequestException(
        'Verification code has exceeded the maximum allowed attempts. Please request a new one.',
      );
    }

    const inputHash = this.sha256(dto.code);
    if (inputHash !== activeCode.codeHash) {
      await this.authRepository.incrementVerificationCodeAttempts(activeCode.id);
      throw new BadRequestException('Invalid verification code');
    }

    await this.authRepository.consumeVerificationCode(activeCode.id);

    if (purpose === 'verify_account') {
      const now = new Date();
      const updateData: Prisma.UserUpdateInput = { status: 'active' };
      if (activeCode.channel === 'email') {
        updateData.emailVerifiedAt = now;
      } else {
        updateData.phoneVerifiedAt = now;
      }
      await this.authRepository.updateUser(targetUserId, updateData);

      const verifiedUser = await this.authRepository.findUserById(targetUserId);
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
      message:
        purpose === 'verify_account'
          ? 'Account verified successfully. Note: practitioner and organization accounts still require administrator approval before portal login.'
          : 'Verification successful. You may now reset your password.',
    };
  }

  private async completePendingRegistrationWithOtp(
    challenge: PendingRegistration,
    otpCode: string,
  ): Promise<MessageResponseDto> {
    const now = new Date();

    if (!challenge || challenge.consumedAt || challenge.expiresAt <= now) {
      if (challenge && !challenge.consumedAt && challenge.expiresAt <= now) {
        await this.authRepository.cleanupExpiredPendingRegistrations(now);
      }
      throw new BadRequestException('Verification code is invalid or has expired');
    }

    if (challenge.attempts >= 5) {
      throw new BadRequestException(
        'Verification code has exceeded the maximum allowed attempts. Please request a new one.',
      );
    }

    if (this.sha256(otpCode) !== challenge.codeHash) {
      await this.authRepository.incrementPendingRegistrationAttempts(challenge.id);
      throw new BadRequestException('Invalid verification code');
    }

    const payload = (challenge.payloadJson || {}) as Record<string, any>;

    const result = await this.authRepository.transaction(async (tx) => {
      // Advisory transaction locks serialize parallel verification for the same identity
      if (typeof (tx as any).$executeRaw === 'function') {
        await (tx as any).$executeRaw`SELECT set_config('app.system_context', 'true', true)`;
        const lockKeys = [
          challenge.email ? `email:${challenge.email}` : null,
          challenge.phone ? `phone:${challenge.phone}` : null,
          challenge.cnicLookupHash ? `cnic:${challenge.cnicLookupHash}` : null,
          challenge.registrationNumber ? `reg:${challenge.registrationNumber.toLowerCase()}` : null,
        ].filter(Boolean) as string[];

        for (const key of lockKeys) {
          await (tx as any).$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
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
            errorCode: 'REGISTRATION_CONFLICT',
            message: 'Unable to complete registration with the provided details.',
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
            errorCode: 'REGISTRATION_CONFLICT',
            message: 'Unable to complete registration with the provided details.',
          });
        }
      }
      if (challenge.registrationType === UserRole.patient && challenge.cnicLookupHash) {
        const dupCnic = await this.authRepository.findPatientIdentifierByLookupHash(
          challenge.cnicLookupHash,
          tx,
        );
        if (dupCnic && (!dupCnic.patient || dupCnic.patient.userId !== null)) {
          throw new ConflictException({
            errorCode: 'REGISTRATION_CONFLICT',
            message: 'Unable to complete registration with the provided details.',
          });
        }
      }

      const claimed = await this.authRepository.claimPendingRegistration(challenge.id, now, tx);
      if (!claimed) {
        throw new BadRequestException('Verification code is invalid or has expired');
      }

      if (challenge.registrationType === UserRole.practitioner) {
        const regNum = String(challenge.registrationNumber || payload.registrationNumber || '').trim();
        if (regNum && tx.practitioner?.findFirst) {
          const dupPract = await tx.practitioner.findFirst({
            where: { registrationNumber: { equals: regNum, mode: 'insensitive' } },
            select: { id: true },
          });
          if (dupPract) {
            throw new ConflictException({
              errorCode: 'DUPLICATE_REGISTRATION_NUMBER',
              message: 'A practitioner with this registration number is already registered.',
            });
          }
        }

        const newUser = await this.authRepository.createUser(
          {
            id: challenge.id,
            role: UserRole.practitioner,
            email: challenge.email,
            phone: challenge.phone,
            nationalityCode: payload.nationalityCode || 'PK',
            passwordHash: payload.passwordHash,
            status: 'active',
            emailVerifiedAt: challenge.channel === 'email' ? now : null,
            phoneVerifiedAt: challenge.channel === 'phone' ? now : null,
          },
          tx,
        );

        const practitioner = await this.authRepository.createPractitioner(
          {
            userId: newUser.id,
            givenName: payload.givenName,
            familyName: payload.familyName || '',
            gender: (payload.gender as Gender) || Gender.unknown,
            registrationNumber: regNum,
            registrationAuthority: payload.registrationAuthority || 'PMDC',
            category: payload.category as PractitionerCategory,
            qualification: payload.qualification || null,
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
                specialtyCode: payload.category || 'general_physician',
                isActive: true,
              },
            });
          }
        }

        await this.authRepository.deleteStalePendingRegistrationsForIdentity(
          {
            email: challenge.email,
            phone: challenge.phone,
            cnicLookupHash: challenge.cnicLookupHash,
            registrationNumber: regNum,
          },
          tx,
        );

        return { user: newUser, roles: [] as string[], givenName: payload.givenName as string };
      }

      // Patient MPI identity resolution & atomic permanent record creation
      let unclaimedMpiPatientId: string | null = null;
      if (challenge.cnicLookupHash) {
        const existingIdentifier = await this.authRepository.findPatientIdentifierByLookupHash(
          challenge.cnicLookupHash,
          tx,
        );
        if (existingIdentifier) {
          if (!existingIdentifier.patient || existingIdentifier.patient.userId !== null) {
            throw new ConflictException({
              errorCode: 'REGISTRATION_CONFLICT',
              message: 'Unable to complete registration with the provided details.',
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
          emailVerifiedAt: challenge.channel === 'email' ? now : null,
          phoneVerifiedAt: challenge.channel === 'phone' ? now : null,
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
          await this.authRepository.createPatientIdentifier(
            {
              patientId: patient.id,
              organizationId: systemOrgId,
              idType: isPk ? IdentifierType.cnic : IdentifierType.passport,
              system: isPk
                ? 'https://healthdastaan.com/fhir/sid/pk-cnic'
                : 'https://healthdastaan.com/fhir/sid/passport',
              value: payload.nationalId,
              lookupHash: isPk ? challenge.cnicLookupHash : null,
              verifiedStatus: 'verified',
              verifiedAt: now,
            },
            tx,
          );
          newIdentifiersForMpi.push({
            idType: isPk ? IdentifierType.cnic : IdentifierType.passport,
            value: payload.nationalId,
            lookupHash: isPk ? challenge.cnicLookupHash : null,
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
              verifiedStatus: challenge.channel === 'phone' ? 'verified' : 'unverified',
              verifiedAt: challenge.channel === 'phone' ? now : null,
            },
            tx,
          );
        }
        newIdentifiersForMpi.push({ idType: IdentifierType.phone, value: challenge.phone });
      }

      // MPI candidate matching via IdentityService for non-CNIC collisions (walk-in phone / demographics)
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

      await this.authRepository.deleteStalePendingRegistrationsForIdentity(
        {
          email: challenge.email,
          phone: challenge.phone,
          cnicLookupHash: challenge.cnicLookupHash,
        },
        tx,
      );

      return { user: newUser, roles: ['patient'], givenName: payload.givenName as string };
    });

    if (result.user.email) {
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
      message:
        challenge.registrationType === UserRole.practitioner
          ? 'Account verified successfully. Your practitioner application is pending administrator verification and approval.'
          : 'Account verified and activated successfully.',
    };
  }

  // ============================================================================
  // 4B. RESEND OTP (Anti-enumeration, rate-limited, invalidates prior code)
  // ============================================================================
  async resendOtp(dto: ResendOtpDto): Promise<MessageResponseDto> {
    await this.cleanupExpiredChallengesSafe();

    const genericResponse: MessageResponseDto = {
      message:
        'If a pending verification or eligible account matches this identifier, a new verification code has been sent.',
    };

    const purpose: VerificationPurpose =
      dto.purpose === OtpPurpose.RESET_PASSWORD ? 'reset_password' : 'verify_account';

    if (purpose === 'verify_account') {
      const pending = await this.findPendingRegistrationByIdentifierString(dto.identifier);
      if (pending) {
        const { code, codeHash } = this.generateOtp();
        const newExpiry = new Date(Date.now() + 10 * 60 * 1000);
        await this.authRepository.rotatePendingRegistrationOtp(pending.id, codeHash, newExpiry);

        this.logDevOtp(
          `[DEV OTP] Resent verification OTP for ${pending.email || pending.phone} (challenge ${pending.id}): ${code}`,
        );

        if (pending.email) {
          const payload = (pending.payloadJson || {}) as Record<string, any>;
          void this.mailService?.sendOtpEmail(
            pending.email,
            payload.givenName || 'Valued User',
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

    if (purpose === 'verify_account' && user.status !== 'pending_verification') {
      return genericResponse;
    }
    if (purpose === 'reset_password' && user.status !== 'active') {
      return genericResponse;
    }

    const { code, codeHash } = this.generateOtp();
    const channel: VerificationChannel = user.email ? 'email' : 'phone';

    await this.authRepository.transaction(async (tx) => {
      await this.authRepository.invalidateActiveVerificationCodes(user.id, purpose, tx);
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

    this.logDevOtp(`[DEV OTP] Resent ${purpose} OTP for ${dto.identifier} (${user.id}): ${code}`);

    if (user.email) {
      const recipientName =
        user.patient?.givenName || user.practitioner?.givenName || 'Valued User';
      void this.mailService?.sendOtpEmail(user.email, recipientName, code, purpose);
    }

    return genericResponse;
  }

  // ============================================================================
  // 5. FORGOT PASSWORD (Generate Reset OTP)
  // ============================================================================
  async forgotPassword(dto: ForgotPasswordDto): Promise<MessageResponseDto> {
    const user = await this.resolveUserByIdentifier(dto.identifier);

    // Prevent account enumeration: return success even if user does not exist
    if (!user) {
      return {
        message:
          'If an account exists with this email or phone, a password reset code has been sent.',
      };
    }

    const isEmail = dto.identifier.includes('@');
    const { code, codeHash } = this.generateOtp();
    const channel: VerificationChannel = isEmail || user.email ? 'email' : 'phone';

    await this.authRepository.createVerificationCode({
      userId: user.id,
      channel,
      purpose: 'reset_password',
      codeHash,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    });

    this.logDevOtp(`[DEV OTP] Password reset OTP for ${dto.identifier} (${user.id}): ${code}`);

    const recipientEmail = user.email || (isEmail ? dto.identifier.trim().toLowerCase() : null);
    if (recipientEmail) {
      const recipientName =
        user.patient?.givenName || user.practitioner?.givenName || 'User';
      void this.mailService?.sendOtpEmail(recipientEmail, recipientName, code, 'reset_password');
    }

    return {
      message:
        'If an account exists with this email or phone, a password reset code has been sent.',
    };
  }

  // ============================================================================
  // 6. RESET PASSWORD (Verify OTP & Set New Password)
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
      throw new BadRequestException('Reset code is invalid or has expired');
    }

    const activeCode = await this.authRepository.findActiveVerificationCode(
      targetUserId,
      'reset_password',
    );

    if (!activeCode) {
      throw new BadRequestException('Reset code is invalid or has expired');
    }

    if (activeCode.attempts >= 5) {
      throw new BadRequestException(
        'Reset code has exceeded maximum allowed attempts. Please request a new one.',
      );
    }

    const inputHash = this.sha256(dto.code);
    if (inputHash !== activeCode.codeHash) {
      await this.authRepository.incrementVerificationCodeAttempts(activeCode.id);
      throw new BadRequestException('Invalid reset code');
    }

    const newPasswordHash = await bcrypt.hash(dto.newPassword, this.saltRounds);

    await this.authRepository.transaction(async (tx) => {
      await this.authRepository.consumeVerificationCode(activeCode.id, tx);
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
  // 7. TOKEN REFRESH (Rotation & Stolen Token Detection)
  // ============================================================================
  async refreshTokens(
    dto: RefreshTokenDto,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<TokenRefreshResponseDto> {
    const tokenHash = this.sha256(dto.refreshToken);
    const existingToken = await this.authRepository.findRefreshTokenByHash(tokenHash);

    if (!existingToken) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    if (existingToken.revokedAt) {
      this.logger.error(
        `[SECURITY] Replay attack detected for family ${existingToken.familyId}! Revoking entire token lineage.`,
      );
      await this.authRepository.revokeTokenFamily(existingToken.familyId);
      throw new UnauthorizedException(
        'Refresh token reuse detected. All sessions in this family have been terminated for security.',
      );
    }

    if (existingToken.expiresAt < new Date()) {
      throw new UnauthorizedException('Refresh token has expired. Please log in again.');
    }

    const user = await this.authRepository.findUserById(existingToken.userId);
    if (!user || user.status !== 'active') {
      throw new UnauthorizedException('User account is no longer active');
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new UnauthorizedException('User account is temporarily locked');
    }

    if (this.getUserRoles(user).length === 0) {
      throw new UnauthorizedException('Account does not have an approved active role');
    }

    const newRawRefreshToken = uuidv4();
    const newTokenHash = this.sha256(newRawRefreshToken);
    const newExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    if (typeof this.authRepository.rotateRefreshToken === 'function') {
      const rotation = await this.authRepository.rotateRefreshToken({
        oldTokenId: existingToken.id,
        userId: user.id,
        newTokenHash,
        familyId: existingToken.familyId,
        expiresAt: newExpiresAt,
        userAgent: userAgent || existingToken.userAgent || undefined,
        ipAddress: ipAddress || existingToken.ipAddress || undefined,
      });

      if (!rotation.rotated) {
        await this.authRepository.revokeTokenFamily(existingToken.familyId);
        throw new UnauthorizedException(
          'Refresh token reuse detected. All sessions in this family have been terminated for security.',
        );
      }
    } else {
      const newRecord = await this.authRepository.createRefreshToken({
        userId: user.id,
        tokenHash: newTokenHash,
        familyId: existingToken.familyId,
        expiresAt: newExpiresAt,
        userAgent: userAgent || existingToken.userAgent || undefined,
        ipAddress: ipAddress || existingToken.ipAddress || undefined,
      });
      await this.authRepository.revokeRefreshToken(existingToken.id, newRecord.id);
    }

    const accessToken = this.generateAccessToken(user, undefined, existingToken.familyId);

    return {
      accessToken,
      refreshToken: newRawRefreshToken,
    };
  }

  // ============================================================================
  // 7B. ROLE SWITCHING (Dual-Role Approved Role Switching)
  // ============================================================================
  async switchRole(userId: string, dto: SwitchRoleDto): Promise<SwitchRoleResponseDto> {
    const targetRole = dto.role || dto.targetRole;
    if (!targetRole) {
      throw new BadRequestException('Target role is required');
    }

    const user = await this.authRepository.findUserById(userId);
    if (!user || user.status !== 'active') {
      throw new UnauthorizedException('User account is not active');
    }

    if (targetRole === UserRole.practitioner) {
      if (!user.practitioner) {
        throw new ForbiddenException('You do not have a practitioner profile on this account');
      }
      if (user.practitioner.verificationStatus !== 'approved') {
        throw new ForbiddenException({
          errorCode: 'PRACTITIONER_NOT_APPROVED',
          message:
            user.practitioner.verificationStatus === 'rejected'
              ? 'Your practitioner application was rejected by an administrator.'
              : 'Your practitioner account is pending administrator verification and approval.',
        });
      }
    }

    const approvedRoles = this.getUserRoles(user);
    if (!approvedRoles.includes(targetRole)) {
      throw new ForbiddenException(
        `Role '${targetRole}' is not approved or active on this account`,
      );
    }

    const accessToken = this.generateAccessToken(user, targetRole);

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
  // 8. LOGOUT (Revokes the whole session family)
  // ============================================================================
  async logout(refreshToken: string): Promise<MessageResponseDto> {
    const tokenHash = this.sha256(refreshToken);
    const existingToken = await this.authRepository.findRefreshTokenByHash(tokenHash);

    if (existingToken) {
      if (existingToken.familyId && typeof this.authRepository.revokeTokenFamily === 'function') {
        await this.authRepository.revokeTokenFamily(existingToken.familyId);
      } else if (!existingToken.revokedAt) {
        await this.authRepository.revokeRefreshToken(existingToken.id);
      }
      void this.auditService?.log({
        actorUserId: existingToken.userId,
        actionCode: 'AUTH_LOGOUT',
        resourceType: 'RefreshToken',
        resourceId: existingToken.id,
      });
    }

    return {
      message: 'Logged out successfully',
    };
  }

  // ============================================================================
  // 9. CURRENT USER PROFILE
  // ============================================================================
  async getProfile(userId: string): Promise<UserProfileSummaryDto> {
    const user = await this.authRepository.findUserById(userId);
    if (!user) {
      throw new NotFoundException('User profile not found');
    }
    return this.formatUserProfileSummary(user);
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
  }): string | null {
    const p = user.patient || user.practitioner;
    if (!p) return null;
    const parts = [p.givenName, p.familyName].filter(Boolean);
    return parts.length > 0 ? parts.join(' ').trim() : null;
  }

  private validateNationalIdentifier(nationalityCode: string, nationalId?: string | null): void {
    if (!nationalId) return;
    const trimmed = nationalId.trim();
    if (nationalityCode === 'PK') {
      if (!CNIC_REGEX.test(trimmed)) {
        throw new BadRequestException(
          'Invalid Pakistani CNIC format. Expected format: 12345-1234567-1',
        );
      }
    } else if (!FOREIGN_ID_REGEX.test(trimmed)) {
      throw new BadRequestException(
        'Invalid national identifier format for selected nationality.',
      );
    }
  }

  private async cleanupExpiredChallengesSafe(): Promise<void> {
    try {
      await this.authRepository.cleanupExpiredPendingRegistrations?.();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(`Failed cleaning expired pending registrations: ${msg}`);
    }
  }

  private async findExistingUserByContact(
    normalizedEmail: string | null,
    normalizedPhone: string | null,
    rawPhone?: string,
  ): Promise<UserWithProfiles | null> {
    if (normalizedEmail) {
      const byEmail = await this.authRepository.findUserByEmail(normalizedEmail);
      if (byEmail) return byEmail;
    }
    if (normalizedPhone) {
      const byPhone =
        (await this.authRepository.findUserByPhone(normalizedPhone)) ||
        (rawPhone && rawPhone !== normalizedPhone
          ? await this.authRepository.findUserByPhone(rawPhone)
          : null);
      if (byPhone) return byPhone;
    }
    return null;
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
    return (
      (normalizedPhone ? await this.authRepository.findUserByPhone(normalizedPhone) : null) ||
      (normalizedPhone !== trimmed ? await this.authRepository.findUserByPhone(trimmed) : null)
    );
  }

  private async findPendingRegistrationByIdentifierString(identifier: string) {
    if (!this.authRepository.findLatestPendingRegistrationByIdentifier) return null;
    const trimmed = identifier.trim();
    const isEmail = trimmed.includes('@');
    const isCnic = !isEmail && CNIC_REGEX.test(trimmed);
    return this.authRepository.findLatestPendingRegistrationByIdentifier({
      email: isEmail ? trimmed.toLowerCase() : null,
      phone: !isEmail && !isCnic ? this.normalizePhone(trimmed) || trimmed : null,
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

  private normalizePhone(phone?: string | null, nationalityCode = 'PK'): string | null {
    if (!phone) return null;
    const trimmed = phone.trim();
    if (!trimmed) return null;

    if (trimmed.startsWith('+')) {
      const clean = '+' + trimmed.slice(1).replace(/\D/g, '');
      return clean.length >= 8 ? clean : trimmed;
    }

    if (trimmed.startsWith('00')) {
      const clean = '+' + trimmed.slice(2).replace(/\D/g, '');
      return clean.length >= 8 ? clean : trimmed;
    }

    const digits = trimmed.replace(/\D/g, '');
    if (nationalityCode.toUpperCase() === 'PK') {
      if (digits.startsWith('0') && digits.length === 11) {
        return '+92' + digits.slice(1);
      }
      if (digits.startsWith('92') && (digits.length === 12 || digits.length === 11)) {
        return '+' + digits;
      }
      if (digits.length === 10) {
        return '+92' + digits;
      }
    }

    return '+' + digits;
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
    ipAddress?: string,
    userAgent?: string,
  ): Promise<{ accessToken: string; refreshToken: string }> {
    const familyId = uuidv4();
    const accessToken = this.generateAccessToken(user, undefined, familyId);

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
    });

    return { accessToken, refreshToken: rawRefreshToken };
  }

  private generateOtp(): { code: string; codeHash: string } {
    const code = crypto.randomInt(100000, 1000000).toString();
    const codeHash = this.sha256(code);
    return { code, codeHash };
  }

  private logDevOtp(message: string): void {
    const nodeEnv =
      this.configService.get<string>('app.nodeEnv') || process.env.NODE_ENV || 'development';
    if (nodeEnv !== 'production') {
      this.logger.log(message);
    }
  }

  private sha256(input: string): string {
    return crypto.createHash('sha256').update(input).digest('hex');
  }

  private formatUserProfileSummary(user: UserWithProfiles): UserProfileSummaryDto {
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
          registrationNumber: user.practitioner.registrationNumber,
          registrationAuthority: user.practitioner.registrationAuthority,
          category: user.practitioner.category,
        }
      : null;

    return {
      id: user.id,
      roles,
      role: roles[0] || (roles.length === 0 ? 'unverified' : user.role),
      nationality_code: user.nationalityCode || null,
      status: user.status,
      email: user.email,
      phone: user.phone,
      fullName,
      givenName: user.patient?.givenName || user.practitioner?.givenName || undefined,
      familyName: user.patient?.familyName || user.practitioner?.familyName || undefined,
      profileId: user.patient?.id || user.practitioner?.id || user.adminProfile?.id || undefined,
      patientId: user.patient?.id || undefined,
      practitionerId: user.practitioner?.id || undefined,
      practitioner,
      organizations,
    };
  }
}
