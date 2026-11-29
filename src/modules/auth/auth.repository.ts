import { Injectable } from '@nestjs/common';
import {
  Prisma,
  User,
  Patient,
  Practitioner,
  AdminProfile,
  OrganizationMember,
  Organization,
  RefreshToken,
  VerificationCode,
  VerificationChannel,
  VerificationPurpose,
  DevicePlatform,
} from '@prisma/client';
import { PrismaService } from 'src/database/prisma.service';

export type UserWithProfiles = User & {
  patient: Patient | null;
  practitioner: Practitioner | null;
  adminProfile: AdminProfile | null;
  organizationMembers?: Array<
    OrganizationMember & {
      organization: Organization;
    }
  >;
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
    return this.prisma.user.findFirst({
      where: {
        email: {
          equals: email.trim().toLowerCase(),
          mode: 'insensitive',
        },
      },
      include: {
        patient: true,
        practitioner: true,
        adminProfile: true,
        organizationMembers: {
          include: {
            organization: true,
          },
        },
      },
    });
  }

  /**
   * Find user by phone number (E.164) with profiles
   */
  async findUserByPhone(phone: string): Promise<UserWithProfiles | null> {
    return this.prisma.user.findFirst({
      where: {
        phone: phone.trim(),
      },
      include: {
        patient: true,
        practitioner: true,
        adminProfile: true,
        organizationMembers: {
          include: {
            organization: true,
          },
        },
      },
    });
  }

  /**
   * Find user by UUID with profiles
   */
  async findUserById(id: string): Promise<UserWithProfiles | null> {
    return this.prisma.user.findUnique({
      where: { id },
      include: {
        patient: true,
        practitioner: true,
        adminProfile: true,
        organizationMembers: {
          include: {
            organization: true,
          },
        },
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
    const client = tx || this.prisma;
    return client.patientIdentifier.create({ data });
  }

  /**
   * Find patient identifier by lookup hash or legacy value (for duplicate CNIC detection)
   */
  async findPatientIdentifierByLookupHash(
    lookupHash: string,
    tx?: Prisma.TransactionClient,
  ) {
    const client = tx || this.prisma;
    return client.patientIdentifier.findFirst({
      where: {
        OR: [{ lookupHash }, { value: lookupHash }],
      },
    });
  }

  /**
   * Find patient's primary CNIC identifier
   */
  async findPatientCnicIdentifier(patientId: string, tx?: Prisma.TransactionClient) {
    const client = tx || this.prisma;
    return client.patientIdentifier.findFirst({
      where: {
        patientId,
        OR: [
          { idType: 'cnic' },
          { idType: 'cnic_hash' },
          { system: 'PK-CNIC' },
        ],
      },
    });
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
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: { failedLoginCount: true },
    });

    const newCount = (user?.failedLoginCount ?? 0) + 1;
    const shouldLock = newCount >= 5;

    return this.prisma.user.update({
      where: { id },
      data: {
        failedLoginCount: newCount,
        lockedUntil: shouldLock
          ? new Date(Date.now() + lockDurationMinutes * 60 * 1000)
          : undefined,
      },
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
  }): Promise<RefreshToken> {
    return this.prisma.refreshToken.create({
      data: {
        userId: data.userId,
        tokenHash: data.tokenHash,
        familyId: data.familyId,
        expiresAt: data.expiresAt,
        userAgent: data.userAgent,
        ipAddress: data.ipAddress,
      },
    });
  }

  /**
   * Find refresh token by SHA-256 hash
   */
  async findRefreshTokenByHash(tokenHash: string): Promise<RefreshToken | null> {
    return this.prisma.refreshToken.findUnique({
      where: { tokenHash },
    });
  }

  /**
   * Revoke a single refresh token, optionally setting replacedById
   */
  async revokeRefreshToken(id: string, replacedById?: string): Promise<RefreshToken> {
    return this.prisma.refreshToken.update({
      where: { id },
      data: {
        revokedAt: new Date(),
        replacedById,
      },
    });
  }

  /**
   * Atomically claim an unrevoked refresh token and issue its replacement inside one transaction
   */
  async rotateRefreshToken(params: {
    oldTokenId: string;
    userId: string;
    newTokenHash: string;
    familyId: string;
    expiresAt: Date;
    userAgent?: string;
    ipAddress?: string;
  }): Promise<{ rotated: boolean; token?: RefreshToken }> {
    return this.prisma.$transaction(async (tx) => {
      const claimed = await tx.refreshToken.updateMany({
        where: {
          id: params.oldTokenId,
          revokedAt: null,
        },
        data: {
          revokedAt: new Date(),
        },
      });

      if (claimed.count === 0) {
        return { rotated: false };
      }

      const token = await tx.refreshToken.create({
        data: {
          userId: params.userId,
          tokenHash: params.newTokenHash,
          familyId: params.familyId,
          expiresAt: params.expiresAt,
          userAgent: params.userAgent,
          ipAddress: params.ipAddress,
        },
      });

      await tx.refreshToken.update({
        where: { id: params.oldTokenId },
        data: { replacedById: token.id },
      });

      return { rotated: true, token };
    }, { maxWait: 10000, timeout: 20000 });
  }

  /**
   * Revoke all tokens belonging to a family (used when reuse/theft is detected)
   */
  async revokeTokenFamily(familyId: string): Promise<Prisma.BatchPayload> {
    return this.prisma.refreshToken.updateMany({
      where: {
        familyId,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });
  }

  async revokeAllUserTokens(
    userId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<Prisma.BatchPayload> {
    const client = tx || this.prisma;
    return client.refreshToken.updateMany({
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
  ): Promise<VerificationCode | null> {
    return this.prisma.verificationCode.findFirst({
      where: {
        userId,
        purpose,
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
}
