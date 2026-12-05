import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { PrismaClient, Prisma } from '@prisma/client';
import { DbContext } from './db-context';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function validateUuid(id: string, fieldName: string): void {
  if (!UUID_REGEX.test(id)) {
    throw new Error(`Invalid UUID format for ${fieldName}: "${id}"`);
  }
}

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    const appUrl = process.env.DATABASE_URL_APP;
    super({
      datasources: appUrl
        ? {
            db: {
              url: appUrl,
            },
          }
        : undefined,
    });
  }

  async onModuleInit() {
    if (process.env.NODE_ENV === 'production' && !process.env.DATABASE_URL_APP) {
      this.logger.warn(
        'Running in production without DATABASE_URL_APP. Row-Level Security may be bypassed if database owner role is used.',
      );
    }

    try {
      await this.$connect();
      this.logger.log('Database connected successfully');
    } catch (error) {
      this.logger.error('Failed to connect to PostgreSQL database on startup', error);
    }
  }

  async onModuleDestroy() {
    await this.$disconnect();
    this.logger.log('Database connection closed');
  }

  async isHealthy(): Promise<boolean> {
    try {
      await this.$queryRaw`SELECT 1`;
      return true;
    } catch (error) {
      this.logger.error('Database health check query failed', error);
      return false;
    }
  }

  /**
   * Execute operations within an interactive transaction scoped to a DbContext.
   * Parameterizes and sets transaction-local session variables for PostgreSQL RLS policies.
   */
  async withContext<T>(
    ctx: DbContext,
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
    options?: { maxWait?: number; timeout?: number },
  ): Promise<T> {
    if (ctx.userId) validateUuid(ctx.userId, 'userId');
    if (ctx.organizationId) validateUuid(ctx.organizationId, 'organizationId');
    if (ctx.patientId) validateUuid(ctx.patientId, 'patientId');
    if (ctx.practitionerId) validateUuid(ctx.practitionerId, 'practitionerId');
    if (ctx.authorizedPatientIds && ctx.authorizedPatientIds.length > 0) {
      for (const authId of ctx.authorizedPatientIds) {
        validateUuid(authId, 'authorizedPatientId');
      }
    }

    const txOptions = {
      maxWait: options?.maxWait ?? 10000,
      timeout: options?.timeout ?? (ctx.identityCorrection ? 30000 : 20000),
    };

    return this.$transaction(async (tx) => {
      if (ctx.userId) {
        await tx.$executeRaw`SELECT set_config('app.user_id', ${ctx.userId}, true)`;
      }
      if (ctx.organizationId) {
        await tx.$executeRaw`SELECT set_config('app.current_org_id', ${ctx.organizationId}, true)`;
      }
      if (ctx.patientId) {
        await tx.$executeRaw`SELECT set_config('app.current_patient_id', ${ctx.patientId}, true)`;
      }
      if (ctx.practitionerId) {
        await tx.$executeRaw`SELECT set_config('app.current_practitioner_id', ${ctx.practitionerId}, true)`;
      }
      if (ctx.authorizedPatientIds && ctx.authorizedPatientIds.length > 0) {
        const joined = ctx.authorizedPatientIds.join(',');
        await tx.$executeRaw`SELECT set_config('app.authorized_patient_ids', ${joined}, true)`;
      }
      if (ctx.identityCorrection) {
        const flag = 'true';
        await tx.$executeRaw`SELECT set_config('app.identity_correction', ${flag}, true)`;
      }
      if (ctx.isAdmin) {
        const flag = 'true';
        await tx.$executeRaw`SELECT set_config('app.is_admin', ${flag}, true)`;
      }
      if (ctx.systemContext) {
        const flag = 'true';
        await tx.$executeRaw`SELECT set_config('app.system_context', ${flag}, true)`;
      }

      return await fn(tx);
    }, txOptions);
  }
}
