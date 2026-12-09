import { INestApplication } from '@nestjs/common';
import * as crypto from 'crypto';
import * as request from 'supertest';
import { PrismaService } from '../../src/database/prisma.service';

export async function verifyPendingRegistrationBothChannels(
  app: INestApplication,
  prisma: PrismaService,
  challengeId: string,
  code: string,
) {
  const codeHash = crypto.createHash('sha256').update(code).digest('hex');
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
  await prisma.pendingRegistration.update({
    where: { id: challengeId },
    data: {
      phoneCodeHash: codeHash,
      emailCodeHash: codeHash,
      phoneAttempts: 0,
      emailAttempts: 0,
      phoneExpiresAt: expiresAt,
      emailExpiresAt: expiresAt,
      phoneVerifiedAt: null,
      emailVerifiedAt: null,
    },
  });

  await request(app.getHttpServer())
    .post('/v1/auth/verify-otp')
    .send({ challengeId, channel: 'phone', code, purpose: 'verify_account' })
    .expect(200);
  return request(app.getHttpServer())
    .post('/v1/auth/verify-otp')
    .send({ challengeId, channel: 'email', code, purpose: 'verify_account' })
    .expect(200);
}
