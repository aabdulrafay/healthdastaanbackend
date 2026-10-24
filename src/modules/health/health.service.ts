import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from 'src/database/prisma.service';
import { HealthResponseDto } from './health.dto';

@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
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
}
