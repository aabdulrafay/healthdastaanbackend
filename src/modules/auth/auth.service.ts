import {
  Injectable,
  ConflictException,
  BadRequestException,
  UnauthorizedException,
  ForbiddenException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import {
  VerificationChannel,
  VerificationPurpose,
  DevicePlatform,
  PractitionerCategory,
  Gender,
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

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly saltRounds = 12;

  constructor(
    private readonly authRepository: AuthRepository,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  // ============================================================================
  // 1. PATIENT REGISTRATION
  // ============================================================================
  async registerPatient(dto: RegisterPatientDto): Promise<RegisterResponseDto> {
    if (!dto.email && !dto.phone) {
      throw new BadRequestException('Either email or phone number must be provided');
    }

    if (dto.email) {
      const existing = await this.authRepository.findUserByEmail(dto.email);
      if (existing) {
        throw new ConflictException('An account with this email already exists');
      }
    }

    if (dto.phone) {
      const existing = await this.authRepository.findUserByPhone(dto.phone);
      if (existing) {
        throw new ConflictException('An account with this phone number already exists');
      }
    }

    const passwordHash = await bcrypt.hash(dto.password, this.saltRounds);

    const user = await this.authRepository.transaction(async (tx) => {
      // 1. Create User record
      const newUser = await this.authRepository.createUser(
        {
          role: 'patient',
          email: dto.email ? dto.email.toLowerCase().trim() : null,
          phone: dto.phone ? dto.phone.trim() : null,
          passwordHash,
          status: 'pending_verification',
        },
        tx,
      );

      // 2. Ensure System Organization exists for attribution
      const systemOrgId = await this.authRepository.findOrCreateSystemOrganization(tx);

      // 3. Create Patient Profile
      const patient = await this.authRepository.createPatient(
        {
          userId: newUser.id,
          givenName: dto.givenName.trim(),
          familyName: dto.familyName.trim(),
          dob: dto.dob ? new Date(dto.dob) : null,
          gender: (dto.gender as Gender) || Gender.unknown,
          createdByOrganizationId: systemOrgId,
        },
        tx,
      );

      // 4. If CNIC is provided, store HMAC-SHA256 hashed value in patient_identifiers
      if (dto.cnic) {
        const cnicHmac = this.hashCnic(dto.cnic);
        await this.authRepository.createPatientIdentifier(
          {
            patientId: patient.id,
            organizationId: systemOrgId,
            idType: 'cnic_hash',
            system: 'urn:healthdastaan:identifier:cnic-hmac',
            value: cnicHmac,
            verifiedStatus: 'unverified',
          },
          tx,
        );
      }

      // 5. Generate and store 6-digit OTP
      const { code, codeHash } = this.generateOtp();
      const channel: VerificationChannel = dto.email ? 'email' : 'phone';

      await this.authRepository.createVerificationCode(
        {
          userId: newUser.id,
          channel,
          purpose: 'verify_account',
          codeHash,
          expiresAt: new Date(Date.now() + 10 * 60 * 1000), // 10 minutes
        },
        tx,
      );

      // Log OTP in development for testing convenience
      this.logger.log(
        `[DEV OTP] Account verification OTP for ${dto.email || dto.phone} (${newUser.id}): ${code}`,
      );

      return newUser;
    });

    return {
      userId: user.id,
      message: 'Account created successfully. Please verify the 6-digit code sent to your email/phone.',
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

    if (dto.email) {
      const existing = await this.authRepository.findUserByEmail(dto.email);
      if (existing) {
        throw new ConflictException('An account with this email already exists');
      }
    }

    if (dto.phone) {
      const existing = await this.authRepository.findUserByPhone(dto.phone);
      if (existing) {
        throw new ConflictException('An account with this phone number already exists');
      }
    }

    const passwordHash = await bcrypt.hash(dto.password, this.saltRounds);

    const user = await this.authRepository.transaction(async (tx) => {
      // 1. Create User record
      const newUser = await this.authRepository.createUser(
        {
          role: 'practitioner',
          email: dto.email ? dto.email.toLowerCase().trim() : null,
          phone: dto.phone ? dto.phone.trim() : null,
          passwordHash,
          status: 'pending_verification',
        },
        tx,
      );

      // 2. Create Practitioner profile
      await this.authRepository.createPractitioner(
        {
          userId: newUser.id,
          givenName: dto.givenName.trim(),
          familyName: dto.familyName.trim(),
          gender: (dto.gender as Gender) || Gender.unknown,
          registrationNumber: dto.registrationNumber.trim(),
          registrationAuthority: dto.registrationAuthority?.trim() || 'PMDC',
          category: dto.category as PractitionerCategory,
          qualification: dto.qualification?.trim() || null,
          bio: dto.bio?.trim() || null,
          verificationStatus: 'pending',
        },
        tx,
      );

      // 3. Generate and store OTP
      const { code, codeHash } = this.generateOtp();
      const channel: VerificationChannel = dto.email ? 'email' : 'phone';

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

      this.logger.log(
        `[DEV OTP] Practitioner verification OTP for ${dto.email || dto.phone} (${newUser.id}): ${code}`,
      );

      return newUser;
    });

    return {
      userId: user.id,
      message:
        'Practitioner account created. Please verify your OTP. License credentials will be reviewed by admin.',
      email: user.email || undefined,
      phone: user.phone || undefined,
    };
  }

  // ============================================================================
  // 3. LOGIN (Web & Mobile)
  // ============================================================================
  async login(
    dto: LoginDto,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<AuthResponseDto> {
    const isEmail = dto.identifier.includes('@');
    const user = isEmail
      ? await this.authRepository.findUserByEmail(dto.identifier)
      : await this.authRepository.findUserByPhone(dto.identifier);

    if (!user) {
      throw new UnauthorizedException('Invalid email/phone or password');
    }

    // Check account lockout
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      const remainingMinutes = Math.ceil(
        (user.lockedUntil.getTime() - Date.now()) / (60 * 1000),
      );
      throw new ForbiddenException(
        `Account is temporarily locked due to multiple failed login attempts. Try again in ${remainingMinutes} minute(s).`,
      );
    }

    // Check account status
    if (user.status === 'suspended') {
      throw new ForbiddenException('Account has been suspended. Please contact support.');
    }
    if (user.status === 'locked') {
      throw new ForbiddenException('Account is administratively locked.');
    }

    // Validate password
    const isPasswordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!isPasswordValid) {
      await this.authRepository.incrementFailedLogin(user.id);
      throw new UnauthorizedException('Invalid email/phone or password');
    }

    // Check pending verification
    if (user.status === 'pending_verification') {
      throw new ForbiddenException(
        'Account is pending verification. Please verify the OTP code sent to your registered contact.',
      );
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

    const activeCode = await this.authRepository.findActiveVerificationCode(
      dto.userId,
      purpose,
    );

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
    }

    return {
      message:
        purpose === 'verify_account'
          ? 'Account verified successfully. You may now log in.'
          : 'Verification successful. You may now reset your password.',
    };
  }

  // ============================================================================
  // 5. FORGOT PASSWORD (Generate Reset OTP)
  // ============================================================================
  async forgotPassword(dto: ForgotPasswordDto): Promise<MessageResponseDto> {
    const isEmail = dto.identifier.includes('@');
    const user = isEmail
      ? await this.authRepository.findUserByEmail(dto.identifier)
      : await this.authRepository.findUserByPhone(dto.identifier);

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

    this.logger.log(
      `[DEV OTP] Password reset OTP for ${dto.identifier} (${user.id}): ${code}`,
    );

    return {
      message:
        'If an account exists with this email or phone, a password reset code has been sent.',
    };
  }

  // ============================================================================
  // 6. RESET PASSWORD (Verify OTP & Set New Password)
  // ============================================================================
  async resetPassword(dto: ResetPasswordDto): Promise<MessageResponseDto> {
    const activeCode = await this.authRepository.findActiveVerificationCode(
      dto.userId,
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
        dto.userId,
        {
          passwordHash: newPasswordHash,
          failedLoginCount: 0,
          lockedUntil: null,
        },
        tx,
      );

      // 3. Revoke all existing refresh tokens (force re-login on all devices)
      await this.authRepository.revokeAllUserTokens(dto.userId, tx);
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

    // Generate new refresh token in the SAME lineage (same familyId)
    const newRawRefreshToken = uuidv4();
    const newTokenHash = this.sha256(newRawRefreshToken);

    const newExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

    const newRecord = await this.authRepository.createRefreshToken({
      userId: user.id,
      tokenHash: newTokenHash,
      familyId: existingToken.familyId,
      expiresAt: newExpiresAt,
      userAgent: userAgent || existingToken.userAgent || undefined,
      ipAddress: ipAddress || existingToken.ipAddress || undefined,
    });

    // Mark previous token as revoked and point to the replacement
    await this.authRepository.revokeRefreshToken(existingToken.id, newRecord.id);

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

  private generateAccessToken(user: UserWithProfiles | { id: string; role: string; email?: string | null; phone?: string | null }): string {
    const payload = {
      sub: user.id,
      role: user.role,
      email: user.email,
      phone: user.phone,
    };

    const secret =
      this.configService.get<string>('app.jwt.accessSecret') ||
      process.env.JWT_ACCESS_SECRET ||
      'dev_jwt_access_secret_change_in_production_min_32_chars';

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
    const code = Math.floor(100000 + Math.random() * 900000).toString();
    const codeHash = this.sha256(code);
    return { code, codeHash };
  }

  private sha256(input: string): string {
    return crypto.createHash('sha256').update(input).digest('hex');
  }

  private hashCnic(cnic: string): string {
    const secret =
      this.configService.get<string>('app.security.cnicHmacSecret') ||
      process.env.CNIC_HMAC_SECRET ||
      'dev_cnic_hmac_secret_key_minimum_32_characters_long';

    // Normalize CNIC: remove hyphens and whitespace
    const normalized = cnic.replace(/[^0-9]/g, '');
    return crypto.createHmac('sha256', secret).update(normalized).digest('hex');
  }

  private formatUserProfileSummary(user: UserWithProfiles): UserProfileSummaryDto {
    return {
      id: user.id,
      role: user.role,
      status: user.status,
      email: user.email,
      phone: user.phone,
      givenName: user.patient?.givenName || user.practitioner?.givenName || undefined,
      familyName: user.patient?.familyName || user.practitioner?.familyName || undefined,
      profileId: user.patient?.id || user.practitioner?.id || undefined,
    };
  }
}
