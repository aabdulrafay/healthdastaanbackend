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
import {
  encryptCnic,
  decryptCnic,
  hashCnicHmac,
  isEncryptedCnic,
  maskCnic,
  formatCnic,
} from '../../common/utils/cnic-crypto.util';
import {
  VerificationChannel,
  VerificationPurpose,
  DevicePlatform,
  PractitionerCategory,
  Gender,
  IdentifierType,
  AuditOutcome,
} from '@prisma/client';
import { AuthRepository, UserWithProfiles } from './auth.repository';
import {
  LoginDto,
  RegisterPatientDto,
  RegisterPractitionerDto,
  VerifyOtpDto,
  OtpPurpose,
  ForgotPasswordDto,
  ResetPasswordDto,
  RefreshTokenDto,
  AuthResponseDto,
  RegisterResponseDto,
  TokenRefreshResponseDto,
  MessageResponseDto,
  UserProfileSummaryDto,
} from './dto';

// Precomputed valid bcrypt hash for constant-time comparison when user does not exist (ADR-BE-004)
const DUMMY_BCRYPT_HASH = '$2b$10$APkl1P680V3.8zX8heHQYeyo8hKqy.EYDOeWvkUanHx1FqRRWZ3QC';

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
  ) {}

  // ============================================================================
  // 1. PATIENT REGISTRATION
  // ============================================================================
  async registerPatient(dto: RegisterPatientDto): Promise<RegisterResponseDto> {
    if (!dto.email && !dto.phone) {
      throw new BadRequestException('Either email or phone number must be provided');
    }

    const nationalityCode = (dto.nationality_code || dto.nationalityCode || 'PK')
      .toUpperCase()
      .slice(0, 2);
    const nationalId = dto.nationalId || dto.cnic;
    if (nationalId && nationalityCode === 'PK') {
      const cnicRegex = /^\d{5}-?\d{7}-?\d{1}$/;
      if (!cnicRegex.test(nationalId.trim())) {
        throw new BadRequestException(
          'Invalid Pakistani CNIC format. Expected format: 12345-1234567-1',
        );
      }
    }

    const isPk = nationalityCode === 'PK';
    let cnicLookupHash: string | null = null;
    let encryptedCnic: string | null = null;
    if (nationalId && isPk) {
      const encKey = this.getCnicEncryptionKey();
      const hmacSecret = this.getCnicHmacSecret();
      cnicLookupHash = hashCnicHmac(nationalId, hmacSecret);
      encryptedCnic = encryptCnic(nationalId, encKey);

      const existingCnic =
        await this.authRepository.findPatientIdentifierByLookupHash(cnicLookupHash);
      if (existingCnic) {
        throw new ConflictException('A patient with this CNIC is already registered');
      }
    }

    const normalizedPhone = dto.phone ? this.normalizePhone(dto.phone, nationalityCode) : null;
    const normalizedEmail = dto.email ? dto.email.toLowerCase().trim() : null;
    const names = this.parseNames(dto);
    const dob = dto.dateOfBirth ? new Date(dto.dateOfBirth) : dto.dob ? new Date(dto.dob) : null;

    // Check if user already exists
    let existingUser: UserWithProfiles | null = null;
    if (normalizedEmail) {
      existingUser = await this.authRepository.findUserByEmail(normalizedEmail);
    }
    if (!existingUser && normalizedPhone) {
      existingUser =
        (await this.authRepository.findUserByPhone(normalizedPhone)) ||
        (await this.authRepository.findUserByPhone(dto.phone!.trim()));
    }

    // Role linking or conflict
    if (existingUser) {
      if (existingUser.patient) {
        throw new ConflictException('This account is already registered as a patient');
      }

      // User exists as practitioner (or other role), linking patient role:
      const isPasswordValid = await bcrypt.compare(dto.password, existingUser.passwordHash);
      if (!isPasswordValid) {
        throw new UnauthorizedException(
          'Existing account password does not match.',
        );
      }

      let roleLinkOtp: string | null = null;
      await this.authRepository.transaction(async (tx) => {
        if (!existingUser.nationalityCode && nationalityCode) {
          await this.authRepository.updateUser(existingUser.id, { nationalityCode }, tx);
        }

        const systemOrgId = await this.authRepository.findOrCreateSystemOrganization(tx);

        const patient = await this.authRepository.createPatient(
          {
            userId: existingUser.id,
            givenName: names.givenName,
            familyName: names.familyName,
            dob,
            gender: (dto.gender as Gender) || Gender.unknown,
            createdByOrganizationId: systemOrgId,
          },
          tx,
        );

        if (nationalId) {
          const storedValue = isPk ? encryptedCnic! : nationalId.trim();
          await this.authRepository.createPatientIdentifier(
            {
              patientId: patient.id,
              organizationId: systemOrgId,
              idType: isPk ? IdentifierType.cnic : IdentifierType.passport,
              system: isPk ? 'PK-CNIC' : 'PASSPORT',
              value: storedValue,
              lookupHash: isPk ? cnicLookupHash : null,
              verifiedStatus: 'unverified',
            },
            tx,
          );
        }

        const phoneToStore = normalizedPhone || existingUser.phone;
        if (phoneToStore) {
          await this.authRepository.createPatientIdentifier(
            {
              patientId: patient.id,
              organizationId: systemOrgId,
              idType: IdentifierType.phone,
              system: 'PHONE',
              value: phoneToStore,
              verifiedStatus: 'unverified',
            },
            tx,
          );
        }

        const { code, codeHash } = this.generateOtp();
        roleLinkOtp = code;
        const channel: VerificationChannel = existingUser.email ? 'email' : 'phone';

        await this.authRepository.createVerificationCode(
          {
            userId: existingUser.id,
            channel,
            purpose: 'verify_account',
            codeHash,
            expiresAt: new Date(Date.now() + 10 * 60 * 1000),
          },
          tx,
        );

        this.logDevOtp(
          `[DEV OTP] Account verification OTP for role linking ${existingUser.email || existingUser.phone} (${existingUser.id}): ${code}`,
        );
      });

      if (existingUser.email && roleLinkOtp) {
        const recipientName =
          existingUser.practitioner?.givenName ||
          names.givenName ||
          'Valued User';
        void this.mailService?.sendOtpEmail(
          existingUser.email,
          recipientName,
          roleLinkOtp,
          'verify_account',
        );
      }

      const updatedUser = await this.authRepository.findUserById(existingUser.id);
      const roles = updatedUser ? this.getUserRoles(updatedUser) : ['practitioner', 'patient'];

      return {
        userId: existingUser.id,
        roles,
        message:
          'Patient profile linked successfully. Please verify the 6-digit code sent to your email/phone.',
        email: existingUser.email || undefined,
        phone: existingUser.phone || undefined,
      };
    }

    // New patient registration
    const passwordHash = await bcrypt.hash(dto.password, this.saltRounds);

    let newPatientOtp: string | null = null;
    const user = await this.authRepository.transaction(async (tx) => {
      const newUser = await this.authRepository.createUser(
        {
          role: 'patient',
          email: normalizedEmail,
          phone: normalizedPhone,
          nationalityCode,
          passwordHash,
          status: 'pending_verification',
        },
        tx,
      );

      const systemOrgId = await this.authRepository.findOrCreateSystemOrganization(tx);

      const patient = await this.authRepository.createPatient(
        {
          userId: newUser.id,
          givenName: names.givenName,
          familyName: names.familyName,
          dob,
          gender: (dto.gender as Gender) || Gender.unknown,
          createdByOrganizationId: systemOrgId,
        },
        tx,
      );

      if (nationalId) {
        const storedValue = isPk ? encryptedCnic! : nationalId.trim();
        await this.authRepository.createPatientIdentifier(
          {
            patientId: patient.id,
            organizationId: systemOrgId,
            idType: isPk ? IdentifierType.cnic : IdentifierType.passport,
            system: isPk ? 'PK-CNIC' : 'PASSPORT',
            value: storedValue,
            lookupHash: isPk ? cnicLookupHash : null,
            verifiedStatus: 'unverified',
          },
          tx,
        );
      }

      if (normalizedPhone) {
        await this.authRepository.createPatientIdentifier(
          {
            patientId: patient.id,
            organizationId: systemOrgId,
            idType: IdentifierType.phone,
            system: 'PHONE',
            value: normalizedPhone,
            verifiedStatus: 'unverified',
          },
          tx,
        );
      }

      const { code, codeHash } = this.generateOtp();
      newPatientOtp = code;
      const channel: VerificationChannel = normalizedEmail ? 'email' : 'phone';

      await this.authRepository.createVerificationCode(
        {
          userId: newUser.id,
          channel,
          purpose: 'verify_account',
          codeHash,
          expiresAt: new Date(Date.now() + 10 * 60 * 1000),
        },
        tx,
      );

      this.logDevOtp(
        `[DEV OTP] Account verification OTP for ${normalizedEmail || normalizedPhone} (${newUser.id}): ${code}`,
      );

      return newUser;
    });

    if (user.email && newPatientOtp) {
      void this.mailService?.sendOtpEmail(
        user.email,
        names.givenName || 'Valued Patient',
        newPatientOtp,
        'verify_account',
      );
    }

    void this.auditService?.log({
      actorUserId: user.id,
      actionCode: 'AUTH_REGISTER_PATIENT',
      resourceType: 'User',
      resourceId: user.id,
      metadata: { role: 'patient', nationalityCode },
    });

    return {
      userId: user.id,
      roles: ['patient'],
      message:
        'Account created successfully. Please verify the 6-digit code sent to your email/phone.',
      email: user.email || undefined,
      phone: user.phone || undefined,
    };
  }

  // ============================================================================
  // 2. PRACTITIONER REGISTRATION
  // ============================================================================
  async registerPractitioner(dto: RegisterPractitionerDto): Promise<RegisterResponseDto> {
    if (!dto.email && !dto.phone) {
      throw new BadRequestException('Either email or phone number must be provided');
    }

    const nationalityCode = (dto.nationality_code || dto.nationalityCode || 'PK')
      .toUpperCase()
      .slice(0, 2);
    const regCountry = (dto.registrationCountry || dto.registration_country || nationalityCode)
      .toUpperCase()
      .slice(0, 2);

    const nationalId = dto.nationalId || dto.cnic;
    if (nationalId && nationalityCode === 'PK') {
      const cnicRegex = /^\d{5}-?\d{7}-?\d{1}$/;
      if (!cnicRegex.test(nationalId.trim())) {
        throw new BadRequestException(
          'Invalid Pakistani CNIC format. Expected format: 12345-1234567-1',
        );
      }
    }

    const normalizedPhone = dto.phone ? this.normalizePhone(dto.phone, nationalityCode) : null;
    const normalizedEmail = dto.email ? dto.email.toLowerCase().trim() : null;
    const names = this.parseNames(dto);

    // Check if user already exists
    let existingUser: UserWithProfiles | null = null;
    if (normalizedEmail) {
      existingUser = await this.authRepository.findUserByEmail(normalizedEmail);
    }
    if (!existingUser && normalizedPhone) {
      existingUser =
        (await this.authRepository.findUserByPhone(normalizedPhone)) ||
        (await this.authRepository.findUserByPhone(dto.phone!.trim()));
    }

    if (existingUser) {
      if (existingUser.practitioner) {
        throw new ConflictException('This account is already registered as a practitioner');
      }

      // User exists as patient, linking practitioner role:
      const isPasswordValid = await bcrypt.compare(dto.password, existingUser.passwordHash);
      if (!isPasswordValid) {
        throw new UnauthorizedException(
          'Existing account password does not match.',
        );
      }

      let roleLinkOtp: string | null = null;
      await this.authRepository.transaction(async (tx) => {
        if (!existingUser.nationalityCode && nationalityCode) {
          await this.authRepository.updateUser(existingUser.id, { nationalityCode }, tx);
        }

        const practitioner = await this.authRepository.createPractitioner(
          {
            userId: existingUser.id,
            givenName: names.givenName,
            familyName: names.familyName,
            gender: (dto.gender as Gender) || Gender.unknown,
            registrationNumber: dto.registrationNumber.trim(),
            registrationAuthority: dto.registrationAuthority?.trim() || 'PMDC',
            category: dto.category as PractitionerCategory,
            qualification: dto.qualification?.trim() || null,
            bio: dto.bio?.trim() || null,
            registrationCountry: regCountry,
            verified: false,
            verificationStatus: 'pending',
          },
          tx,
        );

        // Automatic one-person organization for independent practitioner (pending until admin approval)
        if (tx?.organization?.create) {
          const orgName = `Dr. ${names.givenName} ${names.familyName} Practice`;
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

        const { code, codeHash } = this.generateOtp();
        roleLinkOtp = code;
        const channel: VerificationChannel = existingUser.email ? 'email' : 'phone';

        await this.authRepository.createVerificationCode(
          {
            userId: existingUser.id,
            channel,
            purpose: 'verify_account',
            codeHash,
            expiresAt: new Date(Date.now() + 10 * 60 * 1000),
          },
          tx,
        );

        this.logDevOtp(
          `[DEV OTP] Practitioner verification OTP for role linking ${existingUser.email || existingUser.phone} (${existingUser.id}): ${code}`,
        );
      });

      if (existingUser.email && roleLinkOtp) {
        const recipientName =
          dto.givenName ||
          existingUser.patient?.givenName ||
          'Doctor';
        void this.mailService?.sendOtpEmail(
          existingUser.email,
          recipientName,
          roleLinkOtp,
          'verify_account',
        );
      }

      const updatedUser = await this.authRepository.findUserById(existingUser.id);
      const roles = updatedUser ? this.getUserRoles(updatedUser) : ['patient'];

      return {
        userId: existingUser.id,
        roles,
        message:
          'Practitioner account linked. Please verify your OTP. Administrator verification and approval are required before portal access is granted.',
        email: existingUser.email || undefined,
        phone: existingUser.phone || undefined,
      };
    }

    // New practitioner registration
    const passwordHash = await bcrypt.hash(dto.password, this.saltRounds);

    let newPractitionerOtp: string | null = null;
    const user = await this.authRepository.transaction(async (tx) => {
      const newUser = await this.authRepository.createUser(
        {
          role: 'practitioner',
          email: normalizedEmail,
          phone: normalizedPhone,
          nationalityCode,
          passwordHash,
          status: 'pending_verification',
        },
        tx,
      );

      const practitioner = await this.authRepository.createPractitioner(
        {
          userId: newUser.id,
          givenName: names.givenName,
          familyName: names.familyName,
          gender: (dto.gender as Gender) || Gender.unknown,
          registrationNumber: dto.registrationNumber.trim(),
          registrationAuthority: dto.registrationAuthority?.trim() || 'PMDC',
          category: dto.category as PractitionerCategory,
          qualification: dto.qualification?.trim() || null,
          bio: dto.bio?.trim() || null,
          registrationCountry: regCountry,
          verified: false,
          verificationStatus: 'pending',
        },
        tx,
      );

      // Automatic one-person organization for independent practitioner (pending until admin approval)
      if (tx?.organization?.create) {
        const orgName = `Dr. ${names.givenName} ${names.familyName} Practice`;
        const independentOrg = await tx.organization.create({
          data: {
            name: orgName,
            typeCode: 'clinic',
            status: 'pending',
            isIndividual: true,
            contactEmail: normalizedEmail,
            contactPhone: normalizedPhone,
            country: regCountry,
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
              specialtyCode: dto.category || 'general_physician',
              isActive: true,
            },
          });
        }
      }

      const { code, codeHash } = this.generateOtp();
      newPractitionerOtp = code;
      const channel: VerificationChannel = normalizedEmail ? 'email' : 'phone';

      await this.authRepository.createVerificationCode(
        {
          userId: newUser.id,
          channel,
          purpose: 'verify_account',
          codeHash,
          expiresAt: new Date(Date.now() + 10 * 60 * 1000),
        },
        tx,
      );

      this.logDevOtp(
        `[DEV OTP] Practitioner verification OTP for ${normalizedEmail || normalizedPhone} (${newUser.id}): ${code}`,
      );

      return newUser;
    });

    if (user.email && newPractitionerOtp) {
      void this.mailService?.sendOtpEmail(
        user.email,
        names.givenName || 'Doctor',
        newPractitionerOtp,
        'verify_account',
      );
    }

    void this.auditService?.log({
      actorUserId: user.id,
      actionCode: 'AUTH_REGISTER_PRACTITIONER',
      resourceType: 'User',
      resourceId: user.id,
      metadata: { role: 'practitioner', category: dto.category, registrationNumber: dto.registrationNumber },
    });

    return {
      userId: user.id,
      roles: [],
      message:
        'Practitioner account created. Please verify your OTP. Administrator verification and approval are required before portal access is granted.',
      email: user.email || undefined,
      phone: user.phone || undefined,
    };
  }

  // ============================================================================
  // 3. LOGIN (Web & Mobile)
  // ============================================================================
  async login(dto: LoginDto, ipAddress?: string, userAgent?: string): Promise<AuthResponseDto> {
    const isEmail = dto.identifier.includes('@');
    const normalizedPhone = !isEmail ? this.normalizePhone(dto.identifier) : null;
    const user = isEmail
      ? await this.authRepository.findUserByEmail(dto.identifier)
      : (await this.authRepository.findUserByPhone(normalizedPhone || dto.identifier)) ||
        (normalizedPhone && normalizedPhone !== dto.identifier.trim()
          ? await this.authRepository.findUserByPhone(dto.identifier)
          : null);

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
      if (user.practitioner) {
        if (user.practitioner.verificationStatus === 'rejected') {
          throw new ForbiddenException(
            'Your practitioner application was rejected by an administrator.',
          );
        }
        throw new ForbiddenException(
          'Your practitioner account is pending administrator verification and approval.',
        );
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

    // Issue tokens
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
  // 4. OTP VERIFICATION
  // ============================================================================
  async verifyOtp(dto: VerifyOtpDto): Promise<MessageResponseDto> {
    const purpose: VerificationPurpose =
      dto.purpose === OtpPurpose.RESET_PASSWORD ? 'reset_password' : 'verify_account';

    const activeCode = await this.authRepository.findActiveVerificationCode(dto.userId, purpose);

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

    // Consume the OTP
    await this.authRepository.consumeVerificationCode(activeCode.id);

    // If verifying account, mark user as active and verify contact
    if (purpose === 'verify_account') {
      const updateData: any = {
        status: 'active',
      };
      if (activeCode.channel === 'email') {
        updateData.emailVerifiedAt = new Date();
      } else {
        updateData.phoneVerifiedAt = new Date();
      }
      await this.authRepository.updateUser(dto.userId, updateData);

      const verifiedUser = await this.authRepository.findUserById(dto.userId);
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

    return {
      message:
        purpose === 'verify_account'
          ? 'Account verified successfully. Note: practitioner and organization accounts still require administrator approval before portal login.'
          : 'Verification successful. You may now reset your password.',
    };
  }

  // ============================================================================
  // 5. FORGOT PASSWORD (Generate Reset OTP)
  // ============================================================================
  async forgotPassword(dto: ForgotPasswordDto): Promise<MessageResponseDto> {
    const isEmail = dto.identifier.includes('@');
    const normalizedPhone = !isEmail ? this.normalizePhone(dto.identifier) : null;
    const user = isEmail
      ? await this.authRepository.findUserByEmail(dto.identifier)
      : (await this.authRepository.findUserByPhone(normalizedPhone || dto.identifier)) ||
        (normalizedPhone && normalizedPhone !== dto.identifier.trim()
          ? await this.authRepository.findUserByPhone(dto.identifier)
          : null);

    // Prevent account enumeration: return success even if user does not exist
    if (!user) {
      return {
        message:
          'If an account exists with this email or phone, a password reset code has been sent.',
      };
    }

    const { code, codeHash } = this.generateOtp();
    const channel: VerificationChannel = isEmail ? 'email' : 'phone';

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
        user.patient?.givenName ||
        user.practitioner?.givenName ||
        'User';
      void this.mailService?.sendOtpEmail(
        recipientEmail,
        recipientName,
        code,
        'reset_password',
      );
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
      const isEmail = dto.identifier.includes('@');
      const normalizedPhone = !isEmail ? this.normalizePhone(dto.identifier) : null;
      const user = isEmail
        ? await this.authRepository.findUserByEmail(dto.identifier)
        : (await this.authRepository.findUserByPhone(normalizedPhone || dto.identifier)) ||
          (normalizedPhone && normalizedPhone !== dto.identifier.trim()
            ? await this.authRepository.findUserByPhone(dto.identifier)
            : null);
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
      // 1. Consume the reset code
      await this.authRepository.consumeVerificationCode(activeCode.id, tx);

      // 2. Update user password
      await this.authRepository.updateUser(
        targetUserId,
        {
          passwordHash: newPasswordHash,
          failedLoginCount: 0,
          lockedUntil: null,
        },
        tx,
      );

      // 3. Revoke all existing refresh tokens (force re-login on all devices)
      await this.authRepository.revokeAllUserTokens(targetUserId, tx);
    });

    // 4. Dispatch password changed security notification email
    try {
      const user = await this.authRepository.findUserById(targetUserId);
      if (user?.email && this.mailService) {
        const recipientName =
          (user.patient ? `${user.patient.givenName || ''} ${user.patient.familyName || ''}`.trim() : null) ||
          (user.practitioner ? `${user.practitioner.givenName || ''} ${user.practitioner.familyName || ''}`.trim() : null) ||
          'Valued User';

        void this.mailService.sendPasswordChangedEmail(user.email, recipientName);
      }
    } catch (err: any) {
      this.logger.warn(`Failed to dispatch password changed email for user ${targetUserId}: ${err.message}`);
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

    // STOLEN TOKEN DETECTION: If a revoked token is presented again, someone replayed it!
    if (existingToken.revokedAt) {
      this.logger.error(
        `[SECURITY] Replay attack detected for family ${existingToken.familyId}! Revoking entire token lineage.`,
      );
      await this.authRepository.revokeTokenFamily(existingToken.familyId);
      throw new UnauthorizedException(
        'Refresh token reuse detected. All sessions in this family have been terminated for security.',
      );
    }

    // Check expiration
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

    // Generate new refresh token in the SAME lineage (same familyId) atomically
    const newRawRefreshToken = uuidv4();
    const newTokenHash = this.sha256(newRawRefreshToken);
    const newExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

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

    // Sign new access token
    const accessToken = this.generateAccessToken(user);

    return {
      accessToken,
      refreshToken: newRawRefreshToken,
    };
  }

  // ============================================================================
  // 8. LOGOUT
  // ============================================================================
  async logout(refreshToken: string): Promise<MessageResponseDto> {
    const tokenHash = this.sha256(refreshToken);
    const existingToken = await this.authRepository.findRefreshTokenByHash(tokenHash);

    if (existingToken && !existingToken.revokedAt) {
      await this.authRepository.revokeRefreshToken(existingToken.id);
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
      user.practitioner &&
        user.practitioner.verified === true &&
        user.practitioner.verificationStatus === 'approved',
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
  ): string {
    const roles = this.getUserRoles(user as any);
    const payload = {
      sub: user.id,
      roles,
      role: roles[0] || 'unverified',
      email: user.email,
      phone: user.phone,
    };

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
    const accessToken = this.generateAccessToken(user);

    const rawRefreshToken = uuidv4();
    const tokenHash = this.sha256(rawRefreshToken);
    const familyId = uuidv4();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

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
          verified: Boolean(user.practitioner.verified),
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
