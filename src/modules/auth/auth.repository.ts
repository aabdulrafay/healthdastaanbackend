import { Injectable } from '@nestjs/common';
import { lockRefreshSessions } from 'src/database/refresh-session-lock';
import {
  Prisma,
  User,
  UserRole,
  PendingRegistrationType,
  Patient,
  Practitioner,
  AdminProfile,
  OrganizationMember,
  Organization,
  RefreshToken,
  VerificationCode,
  PendingRegistration,
  VerificationChannel,
  VerificationPurpose,
  DevicePlatform,
  MfaChallenge,
  ApplicationSession,
  PendingContactChange,
  RegistrationRateLimitBucket,
} from '@prisma/client';
import { PrismaService } from 'src/database/prisma.service';

const practitionerProfileCategory = {
  select: {
    active: true,
    requiresRegistrationNumber: true,
    qualifications: {
      where: { qualification: { active: true } },
      select: { qualificationCode: true },
    },
    specializations: {
      where: { specialization: { active: true } },
      select: { specializationCode: true },
    },
  },
} as const;

export type UserWithProfiles = Prisma.UserGetPayload<{
  include: {
    patient: { include: { identifiers: true } };
    practitioner: {
      include: {
        credentials: true;
        roles: { include: { organization: true } };
        qualifications: true;
        specializations: true;
        categoryReference: typeof practitionerProfileCategory;
      };
    };
    adminProfile: true;
    organizationMembers: { include: { organization: true } };
  };
}>;

export type ContactChangeVerificationResult =
  | { status: 'invalid' | 'expired' | 'limited' | 'duplicate' }
  | { status: 'success'; oldValue: string | null; newValue: string };

export type ExistingContactVerificationResult = {
  status: 'invalid' | 'expired' | 'limited' | 'success';
};

@Injectable()
export class AuthRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Run operations inside a Prisma transaction
   */
  async transaction<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(fn, { maxWait: 10000, timeout: 20000 });
  }

  /**
   * Find user by lowercase email address with profiles
   */
  async findUserByEmail(email: string): Promise<UserWithProfiles | null> {
    return this.prisma.withContext({ systemContext: true }, (tx) =>
      tx.user.findFirst({
        where: {
          email: {
            equals: email.trim().toLowerCase(),
            mode: 'insensitive',
          },
        },
        include: {
          patient: { include: { identifiers: true } },
          practitioner: {
            include: {
              credentials: true,
              roles: { include: { organization: true } },
              qualifications: true,
              specializations: true,
              categoryReference: practitionerProfileCategory,
            },
          },
          adminProfile: true,
          organizationMembers: {
            include: {
              organization: true,
            },
          },
        },
      }),
    );
  }

  /**
   * Find user by phone number (E.164) with profiles
   */
  async findUserByPhone(phone: string): Promise<UserWithProfiles | null> {
    return this.prisma.withContext({ systemContext: true }, (tx) =>
      tx.user.findFirst({
        where: {
          phone: phone.trim(),
        },
        include: {
          patient: { include: { identifiers: true } },
          practitioner: {
            include: {
              credentials: true,
              roles: { include: { organization: true } },
              qualifications: true,
              specializations: true,
              categoryReference: practitionerProfileCategory,
            },
          },
          adminProfile: true,
          organizationMembers: {
            include: {
              organization: true,
            },
          },
        },
      }),
    );
  }

  /**
   * Find user by UUID with profiles
   */
  async findUserById(id: string): Promise<UserWithProfiles | null> {
    return this.prisma.withContext({ systemContext: true }, (tx) =>
      tx.user.findUnique({
        where: { id },
        include: {
          patient: { include: { identifiers: true } },
          practitioner: {
            include: {
              credentials: true,
              roles: { include: { organization: true } },
              qualifications: true,
              specializations: true,
              categoryReference: practitionerProfileCategory,
            },
          },
          adminProfile: true,
          organizationMembers: {
            include: {
              organization: true,
            },
          },
        },
      }),
    );
  }

  async findApiClientById(id: string) {
    return this.prisma.apiClient.findUnique({
      where: { id },
      include: {
        organization: true,
      },
    });
  }

  /**
   * Create a new user record
   */
  async createUser(data: Prisma.UserCreateInput, tx?: Prisma.TransactionClient): Promise<User> {
    const client = tx || this.prisma;
    return client.user.create({ data });
  }

  /**
   * Create a patient profile record
   */
  async createPatient(
    data: Prisma.PatientUncheckedCreateInput,
    tx?: Prisma.TransactionClient,
  ): Promise<Patient> {
    const client = tx || this.prisma;
    return client.patient.create({ data });
  }

  /**
   * Create a patient identifier record (e.g. encrypted CNIC or lookup hash)
   */
  async createPatientIdentifier(
    data: Prisma.PatientIdentifierUncheckedCreateInput,
    tx?: Prisma.TransactionClient,
  ) {
    if (tx) {
      return tx.patientIdentifier.create({ data });
    }
    return this.prisma.withContext({ systemContext: true }, (t) =>
      t.patientIdentifier.create({ data }),
    );
  }

  /**
   * Find patient identifier by lookup hash or legacy value (for duplicate CNIC detection)
   */
  async findPatientIdentifierByLookupHash(
    lookupHash: string,
    tx?: Prisma.TransactionClient,
  ) {
    const query = (client: Prisma.TransactionClient) =>
      client.patientIdentifier.findFirst({
        where: {
          OR: [{ lookupHash }, { value: lookupHash }],
        },
        include: {
          patient: true,
        },
      });
    return tx ? query(tx) : this.prisma.withContext({ systemContext: true }, query);
  }

  /**
   * Find existing user owning a verified/linked patient CNIC lookup hash (for CNIC login & conflict checks)
   */
  async findUserByCnicHash(lookupHash: string): Promise<UserWithProfiles | null> {
    const identifier = await this.prisma.withContext({ systemContext: true }, (tx) =>
      tx.patientIdentifier.findFirst({
        where: {
          OR: [{ lookupHash }, { value: lookupHash }],
          patient: {
            userId: { not: null },
          },
        },
        include: {
          patient: {
            select: { userId: true },
          },
        },
      }),
    );

    if (!identifier?.patient?.userId) {
      return null;
    }

    return this.findUserById(identifier.patient.userId);
  }

  /**
   * Find practitioner by registration / license number (case-insensitive)
   */
  async findPractitionerByRegistrationNumber(
    registrationNumber: string,
    registrationAuthority: string,
    tx?: Prisma.TransactionClient,
  ): Promise<Practitioner | null> {
    const client = tx || this.prisma;
    return client.practitioner.findFirst({
      where: {
        registrationNumber: { equals: registrationNumber.trim(), mode: 'insensitive' },
        OR: [
          { registrationAuthority: { equals: registrationAuthority, mode: 'insensitive' } },
          ...(registrationAuthority === 'PMDC' ? [{ registrationAuthority: null }] : []),
        ],
      },
    });
  }

  async findActivePractitionerReference(code: string, tx?: Prisma.TransactionClient) {
    const query = (client: Prisma.TransactionClient) =>
      client.practitionerCategoryReference.findFirst({
        where: { code, active: true },
        include: {
          qualifications: { where: { qualification: { active: true } } },
          specializations: { where: { specialization: { active: true } } },
        },
      });
    return tx ? query(tx) : this.prisma.withContext({}, query);
  }

  async findPractitionerReferenceByCode(code: string, _tx?: Prisma.TransactionClient) {
    return this.prisma.withContext({ systemContext: true }, (client) =>
      client.practitionerCategoryReference.findUnique({
        where: { code },
        select: { code: true, active: true },
      }),
    );
  }

  /**
   * Find patient's primary CNIC identifier
   */
  async findPatientCnicIdentifier(patientId: string, tx?: Prisma.TransactionClient) {
    const query = (client: Prisma.TransactionClient) =>
      client.patientIdentifier.findFirst({
        where: {
          patientId,
          OR: [
            { idType: 'cnic' },
            { idType: 'cnic_hash' },
            { system: 'https://healthdastaan.com/fhir/sid/pk-cnic' },
            { system: 'PK-CNIC' },
          ],
        },
      });
    return tx ? query(tx) : this.prisma.withContext({ systemContext: true }, query);
  }

  /**
   * Create a practitioner profile record
   */
  async createPractitioner(
    data: Prisma.PractitionerUncheckedCreateInput,
    tx?: Prisma.TransactionClient,
  ): Promise<Practitioner> {
    const client = tx || this.prisma;
    return client.practitioner.create({ data });
  }

  /**
   * Update user record
   */
  async updateUser(
    id: string,
    data: Prisma.UserUpdateInput,
    tx?: Prisma.TransactionClient,
  ): Promise<User> {
    const client = tx || this.prisma;
    return client.user.update({
      where: { id },
      data,
    });
  }

  /**
   * Handle failed login attempt: increment counter and optionally lock account
   */
  async incrementFailedLogin(id: string, lockDurationMinutes = 15): Promise<User> {
    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id },
        data: { failedLoginCount: { increment: 1 } },
      });
      if (user.failedLoginCount < 5) return user;

      return tx.user.update({
        where: { id },
        data: { lockedUntil: new Date(Date.now() + lockDurationMinutes * 60 * 1000) },
      });
    });
  }

  /**
   * Reset failed login counter and set last login timestamp
   */
  async resetFailedLogin(id: string): Promise<User> {
    return this.prisma.user.update({
      where: { id },
      data: {
        failedLoginCount: 0,
        lockedUntil: null,
        lastLoginAt: new Date(),
      },
    });
  }

  /**
   * Persist a new refresh token
   */
  async createRefreshToken(data: {
    userId: string;
    tokenHash: string;
    familyId: string;
    expiresAt: Date;
    userAgent?: string;
    ipAddress?: string;
    mfaVerified?: boolean;
    sessionPortal?: string;
  }): Promise<RefreshToken> {
    const now = new Date();
    return this.prisma.refreshToken.create({
      data: {
        userId: data.userId,
        tokenHash: data.tokenHash,
        familyId: data.familyId,
        expiresAt: data.expiresAt,
        userAgent: data.userAgent,
        ipAddress: data.ipAddress,
        mfaVerified: Boolean(data.mfaVerified),
        sessionPortal: data.sessionPortal,
        sessionCreatedAt: now,
        lastActivityAt: now,
      },
    });
  }

  /**
   * Find refresh token by SHA-256 hash
   */
  async findRefreshTokenByHash(tokenHash: string, tx?: Prisma.TransactionClient): Promise<RefreshToken | null> {
    return (tx ?? this.prisma).refreshToken.findUnique({
      where: { tokenHash },
    });
  }

  /**
   * Atomically claim an unrevoked refresh token and issue its replacement inside one transaction
   */
  async rotateRefreshToken(params: {
    oldToken: RefreshToken;
    newTokenHash: string;
    expiresAt: Date;
    userAgent?: string;
    ipAddress?: string;
    mfaVerified?: boolean;
  }, tx: Prisma.TransactionClient): Promise<boolean> {
    const oldToken = params.oldToken;
    const claimed = await tx.refreshToken.updateMany({
      where: {
        id: oldToken.id,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });

    if (claimed.count === 0) {
      return false;
    }

    const token = await tx.refreshToken.create({
      data: {
        userId: oldToken.userId,
        tokenHash: params.newTokenHash,
        familyId: oldToken.familyId,
        expiresAt: params.expiresAt,
        userAgent: params.userAgent,
        ipAddress: params.ipAddress,
        mfaVerified: Boolean(params.mfaVerified),
        sessionCreatedAt: oldToken.sessionCreatedAt ?? oldToken.createdAt,
        lastActivityAt: oldToken.lastActivityAt ?? oldToken.createdAt,
        sessionPortal: oldToken.sessionPortal,
      },
    });

    await tx.refreshToken.update({
      where: { id: oldToken.id },
      data: { replacedById: token.id },
    });

    return true;
  }

  async withSessionLock<T>(
    userId: string,
    callback: (tx: Prisma.TransactionClient) => Promise<T>,
    actorUserId = userId,
  ): Promise<T> {
    return this.prisma.withContext({ userId: actorUserId, isAdmin: actorUserId !== userId }, async (tx) => {
      await lockRefreshSessions(tx, userId);
      return callback(tx);
    });
  }

  async revokeAllUserTokens(
    userId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<Prisma.BatchPayload> {
    if (!tx) {
      return this.prisma.withContext({ userId }, (client) => this.revokeAllUserTokens(userId, client));
    }
    await lockRefreshSessions(tx, userId);
    return tx.refreshToken.updateMany({
      where: {
        userId,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });
  }

  async createVerificationCode(
    data: {
      userId: string;
      channel: VerificationChannel;
      purpose: VerificationPurpose;
      codeHash: string;
      expiresAt: Date;
    },
    tx?: Prisma.TransactionClient,
  ): Promise<VerificationCode> {
    const client = tx || this.prisma;
    return client.verificationCode.create({
      data: {
        userId: data.userId,
        channel: data.channel,
        purpose: data.purpose,
        codeHash: data.codeHash,
        expiresAt: data.expiresAt,
      },
    });
  }

  /**
   * Find active (unexpired, unconsumed) verification code for user & purpose
   */
  async findActiveVerificationCode(
    userId: string,
    purpose: VerificationPurpose,
    channel?: VerificationChannel,
  ): Promise<VerificationCode | null> {
    return this.prisma.verificationCode.findFirst({
      where: {
        userId,
        purpose,
        ...(channel ? { channel } : {}),
        consumedAt: null,
        expiresAt: {
          gt: new Date(),
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  /**
   * Increment failed OTP verification attempts
   */
  async incrementVerificationCodeAttempts(id: string): Promise<VerificationCode> {
    return this.prisma.verificationCode.update({
      where: { id },
      data: {
        attempts: {
          increment: 1,
        },
      },
    });
  }

  /**
   * Mark OTP code as consumed
   */
  async consumeVerificationCode(
    id: string,
    tx?: Prisma.TransactionClient,
  ): Promise<VerificationCode> {
    const client = tx || this.prisma;
    return client.verificationCode.update({
      where: { id },
      data: {
        consumedAt: new Date(),
      },
    });
  }

  /**
   * Invalidate all active verification codes for a user and purpose (used on resend)
   */
  async invalidateActiveVerificationCodes(
    userId: string,
    purpose: VerificationPurpose,
    tx?: Prisma.TransactionClient,
    channel?: VerificationChannel,
  ): Promise<Prisma.BatchPayload> {
    const client = tx || this.prisma;
    return client.verificationCode.updateMany({
      where: {
        userId,
        purpose,
        ...(channel ? { channel } : {}),
        consumedAt: null,
      },
      data: {
        consumedAt: new Date(),
      },
    });
  }

  // ============================================================================
  // Pending Registrations (OTP-First Staging)
  // ============================================================================

  async cleanupExpiredPendingRegistrations(now: Date = new Date()): Promise<Prisma.BatchPayload> {
    return this.prisma.pendingRegistration.deleteMany({
      where: {
        consumedAt: null,
        expiresAt: { lte: now },
      },
    });
  }

  async createPendingRegistration(
    data: {
      registrationType: PendingRegistrationType;
      email?: string | null;
      phone?: string | null;
      cnicLookupHash?: string | null;
      registrationNumber?: string | null;
      channel: VerificationChannel;
      codeHash: string;
      phoneCodeHash?: string | null;
      emailCodeHash?: string | null;
      phoneLastSentAt?: Date | null;
      emailLastSentAt?: Date | null;
      phoneExpiresAt?: Date | null;
      emailExpiresAt?: Date | null;
      payloadJson: Prisma.InputJsonValue;
      expiresAt: Date;
    },
    tx?: Prisma.TransactionClient,
  ): Promise<PendingRegistration> {
    const client = tx || this.prisma;
    return client.pendingRegistration.create({
      data: {
        registrationType: data.registrationType,
        email: data.email || null,
        phone: data.phone || null,
        cnicLookupHash: data.cnicLookupHash || null,
        registrationNumber: data.registrationNumber || null,
        channel: data.channel,
        codeHash: data.codeHash,
        phoneCodeHash: data.phoneCodeHash || null,
        emailCodeHash: data.emailCodeHash || null,
        phoneLastSentAt: data.phoneLastSentAt || null,
        emailLastSentAt: data.emailLastSentAt || null,
        phoneExpiresAt: data.phoneExpiresAt || null,
        emailExpiresAt: data.emailExpiresAt || null,
        payloadJson: data.payloadJson,
        expiresAt: data.expiresAt,
      },
    });
  }

  async deleteStalePendingRegistrationsForIdentity(
    params: {
      email?: string | null;
      phone?: string | null;
      cnicLookupHash?: string | null;
      registrationNumber?: string | null;
      registrationAuthority?: string;
    },
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const client = tx || this.prisma;
    const orClauses: Prisma.PendingRegistrationWhereInput[] = [];
    if (params.email) orClauses.push({ email: { equals: params.email, mode: 'insensitive' } });
    if (params.phone) orClauses.push({ phone: params.phone });
    if (params.registrationNumber && params.registrationAuthority) {
      orClauses.push({
        registrationNumber: {
          equals: params.registrationNumber,
          mode: 'insensitive',
        },
        payloadJson: { path: ['registrationAuthority'], equals: params.registrationAuthority },
        expiresAt: { lte: new Date() },
      });
    }
    // Note: Do NOT delete unexpired challenges of other emails solely by cnicLookupHash,
    // so parallel registrations with the same CNIC deterministically resolve with 409 CONFLICT.
    if (params.cnicLookupHash) {
      orClauses.push({
        cnicLookupHash: params.cnicLookupHash,
        expiresAt: { lte: new Date() },
      });
    }
    if (orClauses.length === 0) return;

    await client.pendingRegistration.deleteMany({
      where: {
        consumedAt: null,
        OR: orClauses,
      },
    });
  }

  async findPendingRegistrationById(
    id: string,
    tx?: Prisma.TransactionClient,
  ): Promise<PendingRegistration | null> {
    const client = tx || this.prisma;
    return client.pendingRegistration.findUnique({
      where: { id },
    });
  }

  async findLatestPendingRegistrationByIdentifier(params: {
    email?: string | null;
    phone?: string | null;
    cnicLookupHash?: string | null;
  }): Promise<PendingRegistration | null> {
    const orClauses: Prisma.PendingRegistrationWhereInput[] = [];
    if (params.email) {
      orClauses.push({ email: { equals: params.email, mode: 'insensitive' } });
    }
    if (params.phone) {
      orClauses.push({ phone: params.phone });
    }
    if (params.cnicLookupHash) {
      orClauses.push({ cnicLookupHash: params.cnicLookupHash });
    }
    if (orClauses.length === 0) return null;

    return this.prisma.pendingRegistration.findFirst({
      where: {
        consumedAt: null,
        expiresAt: { gt: new Date() },
        OR: orClauses,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async incrementPendingRegistrationAttempts(id: string): Promise<PendingRegistration> {
    return this.prisma.pendingRegistration.update({
      where: { id },
      data: {
        attempts: { increment: 1 },
      },
    });
  }

  async rotatePendingRegistrationOtp(
    id: string,
    channel: VerificationChannel,
    codeHash: string,
    expiresAt: Date,
  ): Promise<PendingRegistration> {
    const pending = await this.prisma.pendingRegistration.findUnique({ where: { id } });
    const otherChannelExpiry =
      channel === VerificationChannel.phone
        ? pending?.emailExpiresAt
        : pending?.phoneExpiresAt;
    const registrationExpiry =
      otherChannelExpiry && otherChannelExpiry > expiresAt ? otherChannelExpiry : expiresAt;
    return this.prisma.pendingRegistration.update({
      where: { id },
      data: {
        channel,
        codeHash,
        expiresAt: registrationExpiry,
        attempts: 0,
        resendCount: { increment: 1 },
        lastSentAt: new Date(),
        ...(channel === VerificationChannel.phone
          ? {
              phoneCodeHash: codeHash,
              phoneExpiresAt: expiresAt,
              phoneAttempts: 0,
              phoneResendCount: { increment: 1 },
              phoneLastSentAt: new Date(),
            }
          : {
              emailCodeHash: codeHash,
              emailExpiresAt: expiresAt,
              emailAttempts: 0,
              emailResendCount: { increment: 1 },
              emailLastSentAt: new Date(),
            }),
      },
    });
  }

  async incrementPendingRegistrationChannelAttempts(
    id: string,
    channel: VerificationChannel,
  ): Promise<void> {
    await this.prisma.pendingRegistration.update({
      where: { id },
      data:
        channel === VerificationChannel.phone
          ? { phoneAttempts: { increment: 1 }, attempts: { increment: 1 } }
          : { emailAttempts: { increment: 1 }, attempts: { increment: 1 } },
    });
  }

  async consumeRegistrationRateLimit(
    scope: string,
    keyHash: string,
    windowFrom: Date,
  ): Promise<RegistrationRateLimitBucket> {
    return this.prisma.withContext({ systemContext: true }, (tx) =>
      tx.registrationRateLimitBucket.upsert({
        where: {
          scope_keyHash_windowFrom: { scope, keyHash, windowFrom },
        },
        create: { scope, keyHash, windowFrom, attempts: 1 },
        update: { attempts: { increment: 1 } },
      }),
    );
  }

  async cleanupRegistrationRateLimitBuckets(before: Date): Promise<number> {
    const result = await this.prisma.withContext({ systemContext: true }, (tx) =>
      tx.registrationRateLimitBucket.deleteMany({ where: { windowFrom: { lt: before } } }),
    );
    return result.count;
  }

  async findPendingContactChange(
    userId: string,
    channel: VerificationChannel,
  ): Promise<PendingContactChange | null> {
    return this.prisma.withContext({ systemContext: true }, (tx) =>
      tx.pendingContactChange.findFirst({
        where: { userId, channel, consumedAt: null },
        orderBy: { createdAt: 'desc' },
      }),
    );
  }

  async replacePendingContactChange(data: {
    userId: string;
    channel: VerificationChannel;
    newValue: string;
    codeHash: string;
    expiresAt: Date;
  }): Promise<PendingContactChange> {
    return this.prisma.withContext({ systemContext: true }, async (tx) => {
      await tx.pendingContactChange.updateMany({
        where: { userId: data.userId, channel: data.channel, consumedAt: null },
        data: { consumedAt: new Date() },
      });
      return tx.pendingContactChange.create({ data });
    });
  }

  async incrementPendingContactChangeAttempts(id: string): Promise<void> {
    await this.prisma.withContext({ systemContext: true }, (tx) =>
      tx.pendingContactChange.update({
        where: { id },
        data: { attempts: { increment: 1 } },
      }),
    );
  }

  async consumePendingContactChange(
    id: string,
    userId: string,
    now: Date,
    tx: Prisma.TransactionClient,
  ): Promise<boolean> {
    const updated = await tx.pendingContactChange.updateMany({
      where: { id, userId, consumedAt: null, expiresAt: { gt: now }, attempts: { lt: 5 } },
      data: { consumedAt: now },
    });
    return updated.count === 1;
  }

  async confirmPendingContactChange(params: {
    userId: string;
    changeId: string;
    channel: VerificationChannel;
    codeHash: string;
    now: Date;
  }): Promise<ContactChangeVerificationResult> {
    return this.prisma.withContext({ systemContext: true }, async (tx) => {
      const lockKey = `pending-contact-change:${params.changeId}`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
      const change = await tx.pendingContactChange.findFirst({
        where: {
          id: params.changeId,
          userId: params.userId,
          channel: params.channel,
          consumedAt: null,
        },
      });
      if (!change) return { status: 'invalid' };
      if (change.expiresAt <= params.now) return { status: 'expired' };
      if (change.attempts >= 5) return { status: 'limited' };
      if (change.codeHash !== params.codeHash) {
        await tx.pendingContactChange.update({
          where: { id: change.id },
          data: { attempts: { increment: 1 } },
        });
        return { status: 'invalid' };
      }

      const duplicate = await tx.user.findFirst({
        where: {
          id: { not: params.userId },
          ...(params.channel === VerificationChannel.email
            ? { email: { equals: change.newValue, mode: 'insensitive' } }
            : { phone: change.newValue }),
        },
        select: { id: true },
      });
      if (duplicate) return { status: 'duplicate' };

      const claimed = await this.consumePendingContactChange(
        change.id,
        params.userId,
        params.now,
        tx,
      );
      if (!claimed) return { status: 'invalid' };

      const user = await tx.user.findUnique({
        where: { id: params.userId },
        select: { email: true, phone: true },
      });
      if (!user) return { status: 'invalid' };

      if (params.channel === VerificationChannel.email) {
        await tx.user.update({
          where: { id: params.userId },
          data: { email: change.newValue, emailVerifiedAt: params.now },
        });
        return { status: 'success', oldValue: user.email, newValue: change.newValue };
      }

      await tx.user.update({
        where: { id: params.userId },
        data: { phone: change.newValue, phoneVerifiedAt: params.now },
      });
      return { status: 'success', oldValue: user.phone, newValue: change.newValue };
    });
  }

  async confirmExistingContactVerification(params: {
    userId: string;
    codeId: string;
    channel: VerificationChannel;
    codeHash: string;
    now: Date;
  }): Promise<ExistingContactVerificationResult> {
    return this.prisma.withContext({ systemContext: true }, async (tx) => {
      const lockKey = `verification-code:${params.codeId}`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
      const code = await tx.verificationCode.findFirst({
        where: {
          id: params.codeId,
          userId: params.userId,
          purpose: VerificationPurpose.verify_account,
          channel: params.channel,
          consumedAt: null,
        },
      });
      if (!code) return { status: 'invalid' };
      if (code.expiresAt <= params.now) return { status: 'expired' };
      if (code.attempts >= 5) return { status: 'limited' };
      if (code.codeHash !== params.codeHash) {
        await tx.verificationCode.update({
          where: { id: code.id },
          data: { attempts: { increment: 1 } },
        });
        return { status: 'invalid' };
      }

      const consumed = await tx.verificationCode.updateMany({
        where: {
          id: code.id,
          consumedAt: null,
          expiresAt: { gt: params.now },
          attempts: { lt: 5 },
        },
        data: { consumedAt: params.now },
      });
      if (consumed.count !== 1) return { status: 'invalid' };
      await tx.user.update({
        where: { id: params.userId },
        data:
          params.channel === VerificationChannel.email
            ? { emailVerifiedAt: params.now }
            : { phoneVerifiedAt: params.now },
      });
      return { status: 'success' };
    });
  }

  async claimPendingRegistration(
    id: string,
    now: Date,
    tx: Prisma.TransactionClient,
  ): Promise<boolean> {
    const res = await tx.pendingRegistration.updateMany({
      where: {
        id,
        consumedAt: null,
        expiresAt: { gt: now },
      },
      data: {
        consumedAt: now,
      },
    });
    return res.count === 1;
  }

  /**
   * Find or create system organization for patient onboarding
   */
  async findOrCreateSystemOrganization(tx?: Prisma.TransactionClient): Promise<string> {
    const client = tx || this.prisma;
    const systemOrg = await client.organization.findFirst({
      where: { isSystem: true },
    });

    if (systemOrg) {
      return systemOrg.id;
    }

    const created = await client.organization.create({
      data: {
        id: '00000000-0000-4000-8000-000000000001',
        name: 'HealthDastaan National Health Network',
        typeCode: 'prov',
        isSystem: true,
        status: 'verified',
      },
    });

    return created.id;
  }

  /**
   * Upsert device push notification token
   */
  async saveDeviceToken(userId: string, token: string, platform: DevicePlatform) {
    return this.prisma.deviceToken.upsert({
      where: { token },
      update: {
        userId,
        platform,
        lastSeenAt: new Date(),
      },
      create: {
        userId,
        token,
        platform,
        lastSeenAt: new Date(),
      },
    });
  }

  // ============================================================================
  // Admin TOTP MFA & Recovery Codes (S2-01)
  // ============================================================================

  async createMfaChallenge(data: {
    userId: string;
    purpose: 'enroll' | 'challenge';
    expiresAt: Date;
    ipAddress?: string;
  }): Promise<MfaChallenge> {
    return this.prisma.mfaChallenge.create({
      data: {
        userId: data.userId,
        purpose: data.purpose,
        expiresAt: data.expiresAt,
        ipAddress: data.ipAddress || null,
      },
    });
  }

  async findMfaChallengeById(id: string): Promise<MfaChallenge | null> {
    return this.prisma.mfaChallenge.findUnique({ where: { id } });
  }

  async setMfaChallengePendingSecret(id: string, pendingSecretEncrypted: string): Promise<MfaChallenge> {
    return this.prisma.mfaChallenge.update({
      where: { id },
      data: { pendingSecretEncrypted },
    });
  }

  async incrementMfaChallengeAttempts(id: string): Promise<MfaChallenge> {
    return this.prisma.mfaChallenge.update({
      where: { id },
      data: { attempts: { increment: 1 } },
    });
  }

  async consumeMfaChallenge(
    id: string,
    now: Date,
    tx?: Prisma.TransactionClient,
  ): Promise<boolean> {
    const client = tx || this.prisma;
    const res = await client.mfaChallenge.updateMany({
      where: { id, consumedAt: null, expiresAt: { gt: now } },
      data: { consumedAt: now },
    });
    return res.count === 1;
  }

  async consumeMfaTotpStep(
    userId: string,
    secretEncrypted: string,
    step: number,
    tx: Prisma.TransactionClient,
  ): Promise<boolean> {
    const result = await tx.user.updateMany({
      where: {
        id: userId,
        status: 'active',
        adminProfile: { isNot: null },
        mfaEnabled: true,
        mfaSecretEncrypted: secretEncrypted,
        OR: [{ mfaLastUsedStep: null }, { mfaLastUsedStep: { lt: step } }],
      },
      data: { mfaLastUsedStep: step },
    });
    return result.count === 1;
  }

  async replaceMfaRecoveryCodes(
    userId: string,
    codeHashes: string[],
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const client = tx || this.prisma;
    await client.mfaRecoveryCode.deleteMany({ where: { userId } });
    if (codeHashes.length > 0) {
      await client.mfaRecoveryCode.createMany({
        data: codeHashes.map((codeHash) => ({ userId, codeHash })),
      });
    }
  }

  async consumeMfaRecoveryCode(
    userId: string,
    codeHash: string,
    now: Date,
    tx?: Prisma.TransactionClient,
  ): Promise<boolean> {
    const client = tx || this.prisma;
    const existing = await client.mfaRecoveryCode.findFirst({
      where: { userId, codeHash, usedAt: null },
      select: { id: true },
    });
    if (!existing) return false;

    const updated = await client.mfaRecoveryCode.updateMany({
      where: { id: existing.id, usedAt: null },
      data: { usedAt: now },
    });
    return updated.count === 1;
  }

  // ============================================================================
  // Limited Practitioner Application Sessions (S2-05)
  // ============================================================================

  async createApplicationSession(
    userId: string,
    expiresAt: Date,
    tx?: Prisma.TransactionClient,
  ): Promise<ApplicationSession> {
    const client = tx || this.prisma;
    return client.applicationSession.create({
      data: {
        userId,
        scope: 'practitioner_application',
        expiresAt,
      },
    });
  }

  async findActiveApplicationSession(id: string, userId: string): Promise<ApplicationSession | null> {
    return this.prisma.applicationSession.findFirst({
      where: {
        id,
        userId,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
    });
  }

  async revokeApplicationSession(id: string): Promise<void> {
    await this.prisma.applicationSession.updateMany({
      where: { id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async revokeAllUserApplicationSessions(
    userId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const client = tx || this.prisma;
    await client.applicationSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async setPractitionerOfflineByUserId(userId: string, reason: string): Promise<void> {
    await this.prisma.withContext({ systemContext: true }, (tx) =>
      tx.practitioner.updateMany({
        where: {
          userId,
          availabilityStatus: { not: 'offline' },
        },
        data: {
          availabilityStatus: 'offline',
          offlineReason: reason,
          availabilityChangedAt: new Date(),
        },
      }),
    );
  }
}
