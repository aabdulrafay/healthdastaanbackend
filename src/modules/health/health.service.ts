import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from 'src/database/prisma.service';
import { HapiFhirClient } from '../fhir/hapi-fhir.client';
import { HealthResponseDto, ReadinessResponseDto } from './health.dto';

@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly hapiClient: HapiFhirClient,
  ) {}

  async checkHealth(): Promise<HealthResponseDto> {
    const version = this.configService.get<string>('app.appVersion', '1.0.0');
    const time = new Date().toISOString();

    // 1. Check Database
    let dbStatus: 'ok' | 'down' = 'down';
    try {
      const isDbOk = await this.prisma.isHealthy();
      dbStatus = isDbOk ? 'ok' : 'down';
    } catch (error) {
      this.logger.warn('Health check DB probe failed', error);
      dbStatus = 'down';
    }

    // 2. Check Python AI Service
    let aiStatus: 'ok' | 'down' | 'unconfigured' = 'unconfigured';
    const aiBaseUrl = this.configService.get<string>('app.aiService.url');

    if (!aiBaseUrl) {
      aiStatus = 'unconfigured';
    } else {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 2000);
        const targetUrl = `${aiBaseUrl.replace(/\/+$/, '')}/health`;

        const res = await fetch(targetUrl, {
          method: 'GET',
          signal: controller.signal,
        });
        clearTimeout(timeoutId);

        aiStatus = res.ok ? 'ok' : 'down';
      } catch (error) {
        this.logger.debug(`Health check AI service probe failed: ${(error as Error).message}`);
        aiStatus = 'down';
      }
    }

    const overallStatus: 'ok' | 'error' = dbStatus === 'ok' ? 'ok' : 'error';

    return {
      status: overallStatus,
      version,
      time,
      db: dbStatus,
      ai: aiStatus,
    };
  }

  async checkReadiness(): Promise<ReadinessResponseDto> {
    const version = this.configService.get<string>('app.appVersion', '1.0.0');
    const time = new Date().toISOString();
    const isProduction =
      this.configService.get<string>('app.nodeEnv') === 'production' ||
      process.env.NODE_ENV === 'production';

    const rlsCheckPromise =
      typeof (this.prisma as any).checkRlsRoleCompliance === 'function'
        ? this.prisma.checkRlsRoleCompliance().catch((err) => {
            this.logger.warn('Readiness check RLS role probe failed', err);
            return {
              enforced: false,
              role: null,
              isSuperuser: false,
              bypassRls: false,
              appUrlConfigured: Boolean(process.env.DATABASE_URL_APP?.trim()),
              reason: 'RLS role check failed',
            };
          })
        : Promise.resolve({
            enforced: false,
            role: null,
            isSuperuser: false,
            bypassRls: false,
            appUrlConfigured: Boolean(process.env.DATABASE_URL_APP?.trim()),
          });

    const [dbResult, hapiResult, rlsResult] = await Promise.all([
      this.prisma.isHealthy().catch((err) => {
        this.logger.warn('Readiness check DB probe failed', err);
        return false;
      }),
      this.hapiClient.checkHealth().catch((err) => {
        this.logger.warn('Readiness check HAPI probe failed', err);
        return { status: 'down' as const, latencyMs: 0 };
      }),
      rlsCheckPromise,
    ]);

    const db: 'ok' | 'down' = dbResult ? 'ok' : 'down';
    const hapi: 'ok' | 'down' = hapiResult.status === 'up' ? 'ok' : 'down';
    const rlsReady = isProduction ? rlsResult.enforced : true;
    const ready = db === 'ok' && hapi === 'ok' && rlsReady;

    const payload: ReadinessResponseDto = {
      status: ready ? 'ready' : 'not_ready',
      version,
      time,
      db,
      hapi,
      rls: rlsResult,
    };

    if (!ready) {
      throw new ServiceUnavailableException(payload);
    }

    return payload;
  }
}
