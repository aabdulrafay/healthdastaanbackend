import {
  Injectable,
  OnModuleInit,
  Logger,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { errorEntry } from 'src/common/utils/api-error.util';
import { PrismaService } from 'src/database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuditOutcome, SystemFeatureFlag } from '@prisma/client';

export interface FeatureFlagDescriptor {
  key: string;
  name: string;
  description: string;
  category: 'auth' | 'compliance' | 'telehealth' | 'infrastructure';
  criticality: 'low' | 'medium' | 'high' | 'critical';
  isProtected: boolean;
  protectedReason: string | null;
  affectedApis: string[];
  internal?: boolean;
  serviceGroup?: boolean;
}

export const DEFAULT_FEATURE_FLAGS: FeatureFlagDescriptor[] = [
  {
    key: 'auth.register.patient',
    name: 'Patient Registration',
    description: 'Patient account onboarding and OTP challenge creation',
    category: 'auth',
    criticality: 'high',
    isProtected: false,
    protectedReason: null,
    affectedApis: ['/v1/auth/register/patient'],
  },
  {
    key: 'auth.register.practitioner',
    name: 'Practitioner Registration',
    description: 'Healthcare practitioner onboarding and credential application flow',
    category: 'auth',
    criticality: 'high',
    isProtected: false,
    protectedReason: null,
    affectedApis: ['/v1/auth/register/practitioner'],
  },
  {
    key: 'auth.login',
    internal: true,
    name: 'User Login Authentication',
    description:
      'Core credential authentication across patient, doctor, organization, and admin portals',
    category: 'auth',
    criticality: 'critical',
    isProtected: true,
    protectedReason:
      'Mandatory authentication safeguard cannot be disabled (prevents administrator and clinical lockout).',
    affectedApis: ['/v1/auth/login'],
  },
  {
    key: 'auth.forgot_password',
    name: 'Password Recovery',
    description: 'Forgot-password OTP challenge delivery and credential recovery',
    category: 'auth',
    criticality: 'medium',
    isProtected: false,
    protectedReason: null,
    affectedApis: ['/v1/auth/forgot-password'],
  },
  {
    key: 'appointments',
    serviceGroup: true,
    name: 'Appointments Scheduling & Lifecycle',
    description:
      'Doctor availability slots, directory slot browsing, atomic appointment booking, cancellation, and consultation completion',
    category: 'telehealth',
    criticality: 'medium',
    isProtected: false,
    protectedReason: null,
    affectedApis: [
      '/v1/practitioners/me/slots',
      '/v1/practitioners/me/appointments',
      '/v1/directory/practitioners/:id/slots',
      '/v1/appointments',
      '/v1/appointments/me',
      '/v1/appointments/:id/cancel',
      '/v1/appointments/:id/complete',
    ],
  },
  {
    key: 'payments',
    name: 'Test-mode appointment payments',
    description: 'Allow patients to start a mock checkout for appointments',
    category: 'telehealth',
    criticality: 'medium',
    isProtected: false,
    protectedReason: null,
    affectedApis: ['/v1/appointments', '/v1/payments'],
  },
  {
    key: 'instant_consultation',
    name: 'Instant Consultations',
    description: 'Doctor online availability and instant consultation requests',
    category: 'telehealth',
    criticality: 'medium',
    isProtected: false,
    protectedReason: null,
    affectedApis: [
      '/v1/practitioners/me/availability',
      '/v1/directory/practitioners/available-now',
      '/v1/consultation-requests',
    ],
  },
  {
    key: 'appointments.create',
    internal: true,
    name: 'Appointment Booking Creation',
    description: 'Legacy alias reserved for consultation appointment booking',
    category: 'telehealth',
    criticality: 'medium',
    isProtected: false,
    protectedReason: null,
    affectedApis: ['/v1/appointments'],
  },
  {
    key: 'phr.document_upload',
    name: 'Clinical Document Uploads',
    description: 'Patient clinical document upload pipeline (PDF, JPEG, PNG)',
    category: 'infrastructure',
    criticality: 'medium',
    isProtected: false,
    protectedReason: null,
    affectedApis: ['/v1/phr/documents'],
  },
  {
    key: 'organizations.register',
    name: 'Organization Registration',
    description: 'Healthcare organization onboarding and OTP registration workflow',
    category: 'infrastructure',
    criticality: 'high',
    isProtected: false,
    protectedReason: null,
    affectedApis: ['/v1/organizations/register'],
  },
  {
    key: 'consents.grant',
    name: 'Consent Grant Operations',
    description: 'Patient consent authorization grant endpoint',
    category: 'compliance',
    criticality: 'high',
    isProtected: false,
    protectedReason: null,
    affectedApis: ['/v1/consents'],
  },
  {
    key: 'consents.withdraw',
    internal: true,
    name: 'Patient Consent Withdrawal',
    description:
      'Mandatory patient privacy safeguard for immediate consent revocation and embedding purge',
    category: 'compliance',
    criticality: 'critical',
    isProtected: true,
    protectedReason:
      'Mandatory patient privacy and safety safeguard cannot be disabled (BR-M9-09).',
    affectedApis: ['/v1/consents/:id/withdraw'],
  },
  {
    key: 'ai_assistant_preview',
    name: 'AI Assistant Preview',
    description: 'Show non-functional AI mood & support assistant preview card on patient home',
    category: 'infrastructure',
    criticality: 'low',
    isProtected: false,
    protectedReason: null,
    affectedApis: [],
  },
];

const FEATURE_FLAG_CATALOGUE = new Map<string, FeatureFlagDescriptor>(
  DEFAULT_FEATURE_FLAGS.map((entry) => [entry.key, entry]),
);

const flagActorInclude = {
  disabledByUser: { select: { id: true, email: true, role: true } },
} as const;

export type EnrichedFeatureFlag = SystemFeatureFlag & {
  name: string;
  description: string;
  category: FeatureFlagDescriptor['category'];
  criticality: FeatureFlagDescriptor['criticality'];
  isProtected: boolean;
  protectedReason: string | null;
  affectedApis: string[];
  lastToggledAt: string | null;
  lastToggledBy: { id: string; email: string | null; role: string } | null;
};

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
          const isProd = process.env.NODE_ENV === 'production';
          await this.prisma.systemFeatureFlag.create({
            data: {
              key: flag.key,
              isEnabled: flag.key === 'ai_assistant_preview' ? !isProd : true,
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
        const descriptor = FEATURE_FLAG_CATALOGUE.get(flag.key);
        this.cache.set(flag.key, {
          isEnabled: descriptor?.isProtected ? true : flag.isEnabled,
          disabledReason: descriptor?.isProtected ? null : flag.disabledReason,
        });
      }
      this.lastRefreshedAt = Date.now();
    } catch (err) {
      this.cache.clear();
      this.logger.error(`Failed to refresh feature flags cache: ${err}`);
    }
  }

  private async ensureFreshCache(): Promise<void> {
    if (Date.now() - this.lastRefreshedAt > this.CACHE_TTL_MS) {
      await this.refreshCache();
    }
  }

  async isFeatureEnabled(flagKey: string): Promise<boolean> {
    const details = await this.getFlagDetails(flagKey);
    return details.isEnabled;
  }

  async getFlagDetails(
    flagKey: string,
  ): Promise<{ isEnabled: boolean; disabledReason: string | null }> {
    const descriptor = FEATURE_FLAG_CATALOGUE.get(flagKey);
    if (!descriptor) {
      return { isEnabled: false, disabledReason: 'Feature flag is not registered.' };
    }
    if (descriptor.isProtected) {
      return { isEnabled: true, disabledReason: null };
    }

    await this.ensureFreshCache();
    if (this.cache.has(flagKey)) {
      return this.cache.get(flagKey)!;
    }

    const flag = await this.prisma.systemFeatureFlag.findUnique({
      where: { key: flagKey },
    });

    if (!flag) {
      // Fail closed for unregistered or missing feature flags (BR-M9-09)
      return {
        isEnabled: false,
        disabledReason: `Feature flag '${flagKey}' is not registered or enabled.`,
      };
    }

    const details = { isEnabled: flag.isEnabled, disabledReason: flag.disabledReason };
    this.cache.set(flagKey, details);
    return details;
  }

  private enrichFlagRecord(
    flag: SystemFeatureFlag & {
      disabledByUser?: { id: string; email: string | null; role: string } | null;
    },
  ): EnrichedFeatureFlag {
    const descriptor = FEATURE_FLAG_CATALOGUE.get(flag.key);
    return {
      ...flag,
      ...(descriptor?.isProtected ? { isEnabled: true, disabledReason: null } : {}),
      name: descriptor?.name ?? flag.key,
      description: descriptor?.description ?? `Managed flag ${flag.key}`,
      category: descriptor?.category ?? 'infrastructure',
      criticality: descriptor?.criticality ?? 'medium',
      isProtected: descriptor?.isProtected ?? false,
      protectedReason: descriptor?.protectedReason ?? null,
      affectedApis: descriptor?.affectedApis ?? [],
      lastToggledAt: flag.disabledAt ? flag.disabledAt.toISOString() : null,
      lastToggledBy: flag.disabledByUser ?? null,
    };
  }

  async getAllFlags(): Promise<EnrichedFeatureFlag[]> {
    const approvedKeys = DEFAULT_FEATURE_FLAGS.map((f) => f.key);
    const flags = await this.prisma.systemFeatureFlag.findMany({
      where: { key: { in: approvedKeys } },
      orderBy: { key: 'asc' },
      include: flagActorInclude,
    });
    return flags.map((flag) => this.enrichFlagRecord(flag));
  }

  private publicCatalogue?: Awaited<ReturnType<FeatureFlagsService['loadPublicCatalogue']>>;
  private publicCatalogueUntil = 0;

  private async loadPublicCatalogue() {
    const entries = DEFAULT_FEATURE_FLAGS.filter((flag) => !flag.internal);
    const flags = await this.prisma.systemFeatureFlag.findMany({
      where: { key: { in: entries.map((entry) => entry.key) } },
      select: { key: true, isEnabled: true },
    });
    const effective = new Map(flags.map((flag) => [flag.key, flag.isEnabled]));
    return entries.map(({ key, serviceGroup }) => {
      const enabled = effective.get(key) ?? false;
      const code = serviceGroup ? 'SERVICE_TEMPORARILY_DISABLED' : 'FEATURE_DISABLED';
      return { key, enabled, message: enabled ? null : errorEntry(code)!.messageEn };
    });
  }

  async getPublicCatalogue() {
    const now = Date.now();
    if (!this.publicCatalogue || now >= this.publicCatalogueUntil) {
      this.publicCatalogue = await this.loadPublicCatalogue();
      this.publicCatalogueUntil = now + 60_000;
    }
    return this.publicCatalogue;
  }

  async setFlagStatus(
    key: string,
    isEnabled: boolean,
    reason?: string | null,
    adminUserId?: string,
    ipAddress?: string,
  ): Promise<EnrichedFeatureFlag> {
    const descriptor = FEATURE_FLAG_CATALOGUE.get(key);
    if (!descriptor) {
      throw new NotFoundException(`Feature flag '${key}' not found`);
    }
    const existing = await this.prisma.systemFeatureFlag.findUnique({
      where: { key },
      include: flagActorInclude,
    });

    if (!existing) {
      throw new NotFoundException(`Feature flag '${key}' not found`);
    }

    if (descriptor.isProtected && !isEnabled) {
      await this.auditService.log({
        actorUserId: adminUserId,
        actionCode: 'FEATURE_FLAG_CHANGE_DENIED',
        resourceType: 'system_feature_flags',
        resourceId: existing.id,
        outcome: AuditOutcome.denied,
        critical: true,
        ipAddress,
        metadata: {
          flagKey: key,
          attemptedState: false,
          reason: reason || null,
          protectedReason: descriptor.protectedReason,
        },
      });
      throw new ForbiddenException(
        descriptor.protectedReason ||
          `Mandatory safety or authentication safeguard '${key}' cannot be disabled.`,
      );
    }

    if (existing.isEnabled === isEnabled) {
      return this.enrichFlagRecord(existing);
    }

    const updated = await this.prisma.withContext(
      { userId: adminUserId, isAdmin: true },
      async (tx) => {
        const persisted = await tx.systemFeatureFlag.update({
          where: { key, updatedAt: existing.updatedAt },
          data: {
            isEnabled,
            disabledReason: isEnabled ? null : reason || 'Temporarily disabled by administrator',
            disabledBy: isEnabled ? null : adminUserId || null,
            disabledAt: isEnabled ? null : new Date(),
          },
          include: flagActorInclude,
        });

        await this.auditService.logInTransaction(tx, {
          actorUserId: adminUserId,
          actionCode: isEnabled ? 'FEATURE_FLAG_ENABLED' : 'FEATURE_FLAG_DISABLED',
          resourceType: 'system_feature_flags',
          resourceId: persisted.id,
          ipAddress,
          metadata: {
            flagKey: key,
            isEnabled,
            reason: persisted.disabledReason,
            previousState: existing.isEnabled,
          },
        });

        return persisted;
      },
    );

    this.lastRefreshedAt = 0;
    this.cache.delete(key);
    this.publicCatalogueUntil = 0;

    this.logger.log(
      `[Feature Flag] Flag '${key}' ${isEnabled ? 'ENABLED' : 'DISABLED'} by admin ${adminUserId || 'system'}`,
    );

    return this.enrichFlagRecord(updated);
  }
}
