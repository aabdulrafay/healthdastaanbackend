import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { generateSync } from 'otplib';
import { PrismaClient } from '@prisma/client';
import { decryptSecret } from '../../src/common/utils/cnic-crypto.util';

const cachedSecretsByEmail = new Map<string, string>();

/**
 * Generates a valid 6-digit TOTP code for a base32 TOTP secret (test helper for S2-01).
 */
export function generateTotpCode(secret: string, epochSeconds?: number): string {
  return epochSeconds !== undefined
    ? generateSync({ secret, epoch: epochSeconds })
    : generateSync({ secret });
}

export function extractSecretFromOtpauthUri(otpauthUri: string): string {
  const url = new URL(otpauthUri);
  const secret = url.searchParams.get('secret');
  if (!secret) {
    throw new Error(`Missing TOTP secret in otpauth URI: ${otpauthUri}`);
  }
  return secret;
}

/**
 * Performs the full S2-01 password + TOTP MFA login flow for a platform admin in E2E tests.
 * Automatically enrolls MFA via /v1/auth/mfa/setup + /v1/auth/mfa/setup/verify if the admin
 * is not enrolled yet, or decrypts/reuses the secret and completes /v1/auth/mfa/challenge.
 */
export async function loginAdminWithMfa(
  app: INestApplication,
  email: string,
  password: string,
  options?: {
    secret?: string;
    prisma?: PrismaClient;
    portal?: 'admin';
  },
): Promise<{
  accessToken: string;
  refreshToken: string;
  secret: string;
  recoveryCodes?: string[];
  user: any;
}> {
  const normalizedEmail = email.trim().toLowerCase();

  const loginRes = await request(app.getHttpServer())
    .post('/v1/auth/login')
    .send({
      identifier: normalizedEmail,
      password,
      ...(options?.portal ? { portal: options.portal } : {}),
    })
    .expect(200);

  if (loginRes.body.mfaRequired !== true || !loginRes.body.mfaToken) {
    throw new Error(
      `Expected admin login to return mfaRequired=true and mfaToken, got: ${JSON.stringify(loginRes.body)}`,
    );
  }
  if (loginRes.body.accessToken || loginRes.body.refreshToken) {
    throw new Error('Security violation: admin password login returned session tokens before MFA');
  }

  const mfaToken: string = loginRes.body.mfaToken;

  if (!loginRes.body.enrolled) {
    const setupRes = await request(app.getHttpServer())
      .post('/v1/auth/mfa/setup')
      .send({ mfaToken })
      .expect(200);

    const secret =
      setupRes.body.manualEntryKey || extractSecretFromOtpauthUri(setupRes.body.otpauthUri);
    cachedSecretsByEmail.set(normalizedEmail, secret);

    const code = generateTotpCode(secret);
    const verifyRes = await request(app.getHttpServer())
      .post('/v1/auth/mfa/setup/verify')
      .send({ mfaToken, code })
      .expect(200);

    return {
      accessToken: verifyRes.body.accessToken,
      refreshToken: verifyRes.body.refreshToken,
      secret,
      recoveryCodes: verifyRes.body.recoveryCodes,
      user: verifyRes.body.user,
    };
  }

  let secret = options?.secret || cachedSecretsByEmail.get(normalizedEmail);
  let lastUsedStep: number | null = null;

  if (!secret && options?.prisma) {
    const userRow = await options.prisma.user.findFirst({
      where: { email: { equals: normalizedEmail, mode: 'insensitive' } },
      select: { mfaSecretEncrypted: true, mfaLastUsedStep: true },
    });
    if (userRow?.mfaSecretEncrypted) {
      const encKey = process.env.CNIC_ENCRYPTION_KEY || '';
      secret = decryptSecret(userRow.mfaSecretEncrypted, encKey);
      cachedSecretsByEmail.set(normalizedEmail, secret);
    }
    lastUsedStep = userRow?.mfaLastUsedStep ?? null;
  } else if (options?.prisma) {
    const userRow = await options.prisma.user.findFirst({
      where: { email: { equals: normalizedEmail, mode: 'insensitive' } },
      select: { mfaLastUsedStep: true },
    });
    lastUsedStep = userRow?.mfaLastUsedStep ?? null;
  }

  if (!secret) {
    throw new Error(
      `Admin ${normalizedEmail} is already MFA-enrolled, but no secret or prisma handle was provided to generate TOTP.`,
    );
  }

  const currentStep = Math.floor(Date.now() / 30000);
  const code =
    lastUsedStep !== null && currentStep <= lastUsedStep
      ? generateTotpCode(secret, (lastUsedStep + 1) * 30 + 1)
      : generateTotpCode(secret);

  const challengeRes = await request(app.getHttpServer())
    .post('/v1/auth/mfa/challenge')
    .send({ mfaToken, code })
    .expect(200);

  return {
    accessToken: challengeRes.body.accessToken,
    refreshToken: challengeRes.body.refreshToken,
    secret,
    user: challengeRes.body.user,
  };
}
