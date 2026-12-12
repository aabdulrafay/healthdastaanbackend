import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/database/prisma.service';

@Injectable()
export class NotificationsRepository {
  constructor(private readonly prisma: PrismaService) {}


  async claimDailyOtpSms(keyHash: string, windowFrom: Date, limit: number): Promise<boolean> {
    return this.prisma.withContext({ systemContext: true }, async (tx) => {
      const rows = await tx.$queryRaw<Array<{ attempts: number }>>`
        INSERT INTO registration_rate_limit_buckets (scope, key_hash, window_from, attempts)
        VALUES ('otp_sms_daily', ${keyHash}, ${windowFrom}, 1)
        ON CONFLICT (scope, key_hash, window_from)
        DO UPDATE SET attempts = registration_rate_limit_buckets.attempts + 1
        WHERE registration_rate_limit_buckets.attempts < ${limit}
        RETURNING attempts
      `;
      return rows.length > 0;
    });
  }
}
