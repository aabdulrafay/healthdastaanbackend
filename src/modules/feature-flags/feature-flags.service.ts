import { Injectable, OnModuleInit, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from 'src/database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { SystemFeatureFlag } from '@prisma/client';

export const DEFAULT_FEATURE_FLAGS = [
  { key: 'auth.register.patient', description: 'Patient registration endpoint' },
  { key: 'auth.register.practitioner', description: 'Practitioner registration endpoint' },
  { key: 'auth.login', description: 'User login authentication' },
  { key: 'auth.forgot_password', description: 'Forgot password reset requests' },
  { key: 'appointments.create', description: 'Appointment booking creation' },
  { key: 'phr.document_upload', description: 'Clinical document uploads' },
  { key: 'organizations.register', description: 'Healthcare organization registration' },
  { key: 'consents.grant', description: 'Patient consent grant operations' },
  { key: 'consents.withdraw', description: 'Patient consent withdrawal operations' },
];

@Injectable()
export class FeatureFlagsService implements OnModuleInit {
  private readonly logger = new Logger(FeatureFlagsService.name);
  private readonly cache = new Map<string, { isEnabled: boolean; disabledReason: string | null }>();
  private lastRefreshedAt = 0;
  private readonly CACHE_TTL_MS = 30_000;

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async onModuleInit() {
    await this.seedDefaultFlags();
    await this.refreshCache();
  }

  async seedDefaultFlags() {
    if (!this.prisma?.systemFeatureFlag?.findUnique) {
      return;
    }
    for (const flag of DEFAULT_FEATURE_FLAGS) {
      try {
        const existing = await this.prisma.systemFeatureFlag.findUnique({
          where: { key: flag.key },
        });

        if (!existing) {
          await this.prisma.systemFeatureFlag.create({
            data: {
              key: flag.key,
              isEnabled: true,
            },
          });
          this.logger.log(`[Feature Flag] Seeded default flag: ${flag.key}`);
        }
      } catch (err) {
        this.logger.warn(`Could not seed flag ${flag.key}: ${err}`);
      }
    }
  }

  async refreshCache() {
    if (!this.prisma?.systemFeatureFlag?.findMany) {
      return;
    }
    try {
      const flags = await this.prisma.systemFeatureFlag.findMany();
      this.cache.clear();
      for (const flag of flags) {
        this.cache.set(flag.key, {
          isEnabled: flag.isEnabled,
          disabledReason: flag.disabledReason,
        });
      }
      this.lastRefreshedAt = Date.now();
    } catch (err) {
      this.logger.error(`Failed to refresh feature flags cache: ${err}`);
    }
  }

  private async ensureFreshCache(): Promise<void> {
    if (this.lastRefreshedAt > 0 && Date.now() - this.lastRefreshedAt > this.CACHE_TTL_MS) {
      await this.refreshCache();
    }
  }

  async isFeatureEnabled(flagKey: string): Promise<boolean> {
    await this.ensureFreshCache();
    if (this.cache.has(flagKey)) {
      return this.cache.get(flagKey)!.isEnabled;
    }

    const flag = await this.prisma.systemFeatureFlag.findUnique({
      where: { key: flagKey },
    });

    if (!flag) {
      // Default to enabled if flag is not defined
      return true;
    }

    this.cache.set(flag.key, {
      isEnabled: flag.isEnabled,
      disabledReason: flag.disabledReason,
    });

    return flag.isEnabled;
  }

  async getFlagDetails(
    flagKey: string,
  ): Promise<{ isEnabled: boolean; disabledReason: string | null }> {
    await this.ensureFreshCache();
    if (this.cache.has(flagKey)) {
      return this.cache.get(flagKey)!;
    }

    const flag = await this.prisma.systemFeatureFlag.findUnique({
      where: { key: flagKey },
    });

    if (!flag) {
      return { isEnabled: true, disabledReason: null };
    }

    const details = { isEnabled: flag.isEnabled, disabledReason: flag.disabledReason };
    this.cache.set(flagKey, details);
    return details;
  }

  async getAllFlags(): Promise<SystemFeatureFlag[]> {
    return this.prisma.systemFeatureFlag.findMany({
      orderBy: { key: 'asc' },
      include: {
        disabledByUser: {
          select: {
            id: true,
            email: true,
            role: true,
          },
        },
      },
    });
  }

  async setFlagStatus(
    key: string,
    isEnabled: boolean,
    reason?: string | null,
    adminUserId?: string,
    ipAddress?: string,
  ): Promise<SystemFeatureFlag> {
    const existing = await this.prisma.systemFeatureFlag.findUnique({
      where: { key },
    });

    if (!existing) {
      throw new NotFoundException(`Feature flag '${key}' not found`);
    }

    const updated = await this.prisma.systemFeatureFlag.update({
      where: { key },
      data: {
        isEnabled,
        disabledReason: isEnabled ? null : reason || 'Temporarily disabled by administrator',
        disabledBy: isEnabled ? null : adminUserId || null,
        disabledAt: isEnabled ? null : new Date(),
      },
    });

    // Update in-memory cache immediately
    this.cache.set(key, {
      isEnabled: updated.isEnabled,
      disabledReason: updated.disabledReason,
    });

    // Write audit log
    await this.auditService.log({
      actorUserId: adminUserId,
      actionCode: isEnabled ? 'FEATURE_FLAG_ENABLED' : 'FEATURE_FLAG_DISABLED',
      resourceType: 'system_feature_flags',
      resourceId: updated.id,
      ipAddress,
      metadata: {
        flagKey: key,
        isEnabled,
        reason: updated.disabledReason,
        previousState: existing.isEnabled,
      },
    });

    this.logger.log(
      `[Feature Flag] Flag '${key}' ${isEnabled ? 'ENABLED' : 'DISABLED'} by admin ${adminUserId || 'system'}`,
    );

    return updated;
  }
}
