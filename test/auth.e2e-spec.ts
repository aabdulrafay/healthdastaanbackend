import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, Logger, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { configureE2ERegistrationClientIps } from './helpers/registration-rate-limit.e2e';

jest.setTimeout(60000);

describe('Authentication Module (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  // Test state variables across tests
  const testRunId = Date.now().toString().slice(-6);
  const patientEmail = `patient_${testRunId}@test.com`;
  const patientPhone = `+92300${testRunId.padStart(7, '0')}`;
  const patientCnic = `42101-${testRunId.padStart(7, '1')}-1`;
  const practitionerEmail = `doc_${testRunId}@test.com`;
  const practitionerPhone = `+92302${testRunId.padStart(7, '0')}`;
  const rawPassword = 'StrongPassword123!';
  const newPassword = 'NewStrongPassword456!';

  let patientUserId: string;
  let practitionerUserId: string;
  let accessToken: string;
  let refreshToken: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureE2ERegistrationClientIps(app);
    app.setGlobalPrefix('v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();

    prisma = app.get<PrismaService>(PrismaService);

    // Ensure all critical auth feature flags are enabled before test execution
    await prisma.systemFeatureFlag.updateMany({
      where: { key: 'auth.forgot_password' },
      data: { isEnabled: true, disabledReason: null },
    });
  });

  afterAll(async () => {
    // Cleanup created test records
    try {
      await prisma.pendingRegistration.deleteMany({
        where: { email: { in: [patientEmail, practitionerEmail] } },
      });
      if (patientUserId) {
        await prisma.practitionerRole.deleteMany({
          where: { practitioner: { userId: patientUserId } },
        });
        await prisma.organizationMember.deleteMany({ where: { userId: patientUserId } });
        await prisma.organization.deleteMany({
          where: { contactEmail: patientEmail, isIndividual: true },
        });
        await prisma.practitioner.deleteMany({ where: { userId: patientUserId } });
        await prisma.withContext({ isAdmin: true, systemContext: true }, async (tx) => {
          await tx.patientIdentifier.deleteMany({
            where: { patient: { userId: patientUserId } },
          });
          await tx.patient.deleteMany({ where: { userId: patientUserId } });
        });
        await prisma.refreshToken.deleteMany({ where: { userId: patientUserId } });
        await prisma.verificationCode.deleteMany({ where: { userId: patientUserId } });
        await prisma.user.deleteMany({ where: { id: patientUserId } });
      }
      if (practitionerUserId) {
        await prisma.practitioner.deleteMany({ where: { userId: practitionerUserId } });
        await prisma.refreshToken.deleteMany({ where: { userId: practitionerUserId } });
        await prisma.verificationCode.deleteMany({ where: { userId: practitionerUserId } });
        await prisma.user.deleteMany({ where: { id: practitionerUserId } });
      }
    } catch (e) {
      // cleanup best effort
    }

    if (app) {
      await app.close();
    }
  });

  // ============================================================================
  // Validation Tests for Registration
  // ============================================================================
  it('0a. POST /v1/auth/register/patient -> should reject weak password', async () => {
    const res = await request(app.getHttpServer()).post('/v1/auth/register/patient').send({
      email: 'valid.email@example.com',
      phone: '+923001112200',
      gender: 'male',
      dob: '1990-01-01',
      fullName: 'Test User',
      nationality_code: 'PK',
      password: 'weak', // no uppercase, numbers, symbols, length < 8
    });

    expect(res.status).toBe(400);
    expect(res.body.message).toContain('Password must be at least 8 characters long');
  });

  it('0b. POST /v1/auth/register/patient -> should reject when phone is missing (S2-13)', async () => {
    const res = await request(app.getHttpServer()).post('/v1/auth/register/patient').send({
      fullName: 'Test User',
      nationality_code: 'PK',
      gender: 'male',
      dob: '1990-01-01',
      password: rawPassword,
    });

    expect(res.status).toBe(400);
    expect(res.body.message).toContain('Phone number');
  });

  it('0c. POST /v1/auth/register/patient -> should reject when neither fullName nor givenName is provided', async () => {
    const res = await request(app.getHttpServer()).post('/v1/auth/register/patient').send({
      email: 'noname@example.com',
      phone: '+923001112201',
      gender: 'male',
      dob: '1990-01-01',
      nationality_code: 'PK',
      password: rawPassword,
    });

    expect(res.status).toBe(400);
    expect(res.body.message).toContain('Either fullName or givenName must be provided');
  });

  it('0d. POST /v1/auth/register/patient -> should reject when acceptedTerms is false', async () => {
    const res = await request(app.getHttpServer()).post('/v1/auth/register/patient').send({
      email: 'declined@example.com',
      phone: '+923001112202',
      gender: 'male',
      dob: '1990-01-01',
      fullName: 'Declined User',
      nationality_code: 'PK',
      password: rawPassword,
      acceptedTerms: false,
    });

    expect(res.status).toBe(400);
    expect(res.body.message).toContain('Terms of Service');
  });

  // ============================================================================
  // API 1: POST /v1/auth/register/patient
  // ============================================================================
  it('1. POST /v1/auth/register/patient -> should register patient and dispatch OTP', async () => {
    const payload = {
      email: patientEmail,
      phone: patientPhone,
      password: rawPassword,
      nationality_code: 'PK',
      givenName: 'Ayesha',
      familyName: 'Siddiqui',
      dob: '1998-05-15',
      gender: 'female',
      cnic: patientCnic,
    };

    const res = await request(app.getHttpServer())
      .post('/v1/auth/register/patient')
      .send(payload)
      .expect(201);

    expect(res.body).toHaveProperty('userId');
    expect(res.body).toHaveProperty('message');
    expect(res.body.roles).toContain('patient');
    expect(res.body.email).toBe(patientEmail);
    expect(res.body.phone).toBe(patientPhone);

    patientUserId = res.body.userId;

    // OTP-first rule (BR-M1-01): NO permanent User, Patient, or PatientIdentifier rows exist yet
    const userBeforeOtp = await prisma.user.findUnique({ where: { id: patientUserId } });
    expect(userBeforeOtp).toBeNull();
    const pendingRow = await prisma.pendingRegistration.findUnique({
      where: { id: patientUserId },
    });
    expect(pendingRow).toBeDefined();
    expect(pendingRow?.registrationType).toBe('patient');
    expect(pendingRow?.consumedAt).toBeNull();
  });

  // ============================================================================
  // API 2: POST /v1/auth/register/practitioner
  // ============================================================================
  it('2. POST /v1/auth/register/practitioner -> should stage doctor challenge before OTP', async () => {
    const payload = {
      email: practitionerEmail,
      phone: practitionerPhone,
      password: rawPassword,
      nationality_code: 'PK',
      registrationCountry: 'PK',
      givenName: 'Dr. Tariq',
      familyName: 'Mahmood',
      gender: 'male',
      registrationNumber: `PMDC-${testRunId}`,
      registrationAuthority: 'PMDC',
      category: 'psychiatrist',
      qualification: 'MBBS, FCPS Psychiatry',
      bio: 'Senior consultant psychiatrist',
    };

    const res = await request(app.getHttpServer())
      .post('/v1/auth/register/practitioner')
      .send(payload)
      .expect(201);

    expect(res.body).toHaveProperty('userId');
    expect(res.body).toHaveProperty('message');
    expect(res.body.roles).toEqual([]);

    practitionerUserId = res.body.userId;

    // OTP-first rule: NO permanent User or Practitioner created before OTP verification
    const docBeforeOtp = await prisma.user.findUnique({ where: { id: practitionerUserId } });
    expect(docBeforeOtp).toBeNull();
    const pendingDoc = await prisma.pendingRegistration.findUnique({
      where: { id: practitionerUserId },
    });
    expect(pendingDoc).toBeDefined();
    expect(pendingDoc?.registrationType).toBe('practitioner');
    expect(pendingDoc?.registrationNumber).toBe(`PMDC-${testRunId}`);
  });

  // ============================================================================
  // Pre-activation check: Login before OTP verification should be rejected
  // ============================================================================
  it('Login before OTP verification -> should reject with 401 Unauthorized', async () => {
    await request(app.getHttpServer())
      .post('/v1/auth/login')
      .send({
        identifier: patientEmail,
        password: rawPassword,
      })
      .expect(401);
  });

  // ============================================================================
  // API 3: POST /v1/auth/verify-otp
  // ============================================================================
  it('3. POST /v1/auth/verify-otp -> should create permanent User & Patient on valid code', async () => {
    const crypto = await import('crypto');
    const testCode = '654321';
    const testCodeHash = crypto.createHash('sha256').update(testCode).digest('hex');

    await prisma.pendingRegistration.update({
      where: { id: patientUserId },
      data: {
        phoneCodeHash: testCodeHash,
        emailCodeHash: testCodeHash,
        phoneAttempts: 0,
        emailAttempts: 0,
        phoneExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
        emailExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
      },
    });

    const phoneRes = await request(app.getHttpServer())
      .post('/v1/auth/verify-otp')
      .send({
        userId: patientUserId,
        code: testCode,
        channel: 'phone',
        purpose: 'verify_account',
      })
      .expect(200);
    expect(phoneRes.body.unverifiedChannels).toEqual(['email']);
    expect(await prisma.user.findUnique({ where: { id: patientUserId } })).toBeNull();

    const res = await request(app.getHttpServer())
      .post('/v1/auth/verify-otp')
      .send({
        userId: patientUserId,
        code: testCode,
        channel: 'email',
        purpose: 'verify_account',
      })
      .expect(200);

    expect(res.body.message).toContain('verified');

    // Verify user + patient + identifiers are now created & active in database
    const userInDb = await prisma.withContext({ isAdmin: true, systemContext: true }, (tx) =>
      tx.user.findUnique({
        where: { id: patientUserId },
        include: { patient: { include: { identifiers: true } } },
      }),
    );
    expect(userInDb).toBeDefined();
    expect(userInDb?.status).toBe('active');
    expect(userInDb?.emailVerifiedAt).toBeDefined();
    expect(userInDb?.phoneVerifiedAt).toBeDefined();
    expect(userInDb?.patient?.givenName).toBe('Ayesha');
    expect(userInDb?.patient?.identifiers.some((i) => i.idType === 'cnic')).toBe(true);
    expect(userInDb?.patient?.identifiers.some((i) => i.idType === 'phone')).toBe(true);
  });

  // ============================================================================
  // API 4: POST /v1/auth/login
  // ============================================================================
  it('4. POST /v1/auth/login -> should authenticate activated user and return tokens', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/auth/login')
      .send({
        identifier: patientEmail,
        password: rawPassword,
        platform: 'android',
        deviceToken: `fcm_token_${testRunId}`,
      })
      .expect(200);

    expect(res.body).toHaveProperty('accessToken');
    expect(res.body).toHaveProperty('refreshToken');
    expect(res.body).toHaveProperty('user');
    expect(res.body.user.id).toBe(patientUserId);
    expect(res.body.user.roles).toContain('patient');
    expect(res.body.user.nationality_code).toBe('PK');
    expect(res.body.user.fullName).toBe('Ayesha Siddiqui');

    accessToken = res.body.accessToken;
    refreshToken = res.body.refreshToken;

    // Verify refresh token is saved as hash in database
    const tokenHash = (await import('crypto'))
      .createHash('sha256')
      .update(refreshToken)
      .digest('hex');

    const tokenInDb = await prisma.refreshToken.findUnique({ where: { tokenHash } });
    expect(tokenInDb).toBeDefined();
    expect(tokenInDb?.userId).toBe(patientUserId);
    expect(tokenInDb?.revokedAt).toBeNull();
  });

  // Also test phone number login
  it('4b. POST /v1/auth/login -> should authenticate using phone number as identifier', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/auth/login')
      .send({
        identifier: patientPhone,
        password: rawPassword,
      })
      .expect(200);

    expect(res.body.accessToken).toBeDefined();
    expect(res.body.user.id).toBe(patientUserId);
  });

  // ============================================================================
  // API 5: GET /v1/auth/me
  // ============================================================================
  it('5. GET /v1/auth/me -> should return current user profile with valid Bearer token', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(res.body.id).toBe(patientUserId);
    expect(res.body.email).toBe(patientEmail);
    expect(res.body.roles).toContain('patient');
    expect(res.body.nationality_code).toBe('PK');
    expect(res.body.fullName).toBe('Ayesha Siddiqui');
    expect(res.body.profileId).toBeDefined();
  });

  it('5b. GET /v1/auth/me without token -> should reject with 401 Unauthorized', async () => {
    await request(app.getHttpServer()).get('/v1/auth/me').expect(401);
  });

  // ============================================================================
  // API 6: POST /v1/auth/forgot-password
  // ============================================================================
  it('6. POST /v1/auth/forgot-password -> should accept request and dispatch OTP', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/auth/forgot-password')
      .send({
        identifier: patientEmail,
      })
      .expect(200);

    expect(res.body.message).toContain('password reset code has been sent');

    // Verify OTP was stored in DB
    const resetCode = await prisma.verificationCode.findFirst({
      where: {
        userId: patientUserId,
        purpose: 'reset_password',
        consumedAt: null,
      },
      orderBy: { createdAt: 'desc' },
    });
    expect(resetCode).toBeDefined();
  });

  // ============================================================================
  // API 7: POST /v1/auth/reset-password
  // ============================================================================
  it('7. POST /v1/auth/reset-password -> should reset password and revoke old sessions', async () => {
    const crypto = await import('crypto');
    const resetCode = '789123';
    const resetCodeHash = crypto.createHash('sha256').update(resetCode).digest('hex');

    await prisma.verificationCode.create({
      data: {
        userId: patientUserId,
        channel: 'email',
        purpose: 'reset_password',
        codeHash: resetCodeHash,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      },
    });

    const res = await request(app.getHttpServer())
      .post('/v1/auth/reset-password')
      .send({
        userId: patientUserId,
        code: resetCode,
        newPassword: newPassword,
      })
      .expect(200);

    expect(res.body.message).toContain('Password reset successful');

    // Old password should fail
    await request(app.getHttpServer())
      .post('/v1/auth/login')
      .send({
        identifier: patientEmail,
        password: rawPassword,
      })
      .expect(401);

    // New password should succeed
    const loginRes = await request(app.getHttpServer())
      .post('/v1/auth/login')
      .send({
        identifier: patientEmail,
        password: newPassword,
      })
      .expect(200);

    accessToken = loginRes.body.accessToken;
    refreshToken = loginRes.body.refreshToken;
  });

  // ============================================================================
  // API 8: POST /v1/auth/refresh
  // ============================================================================
  it('8. POST /v1/auth/refresh -> should rotate refresh token and return new pair', async () => {
    const oldRefreshToken = refreshToken;

    const res = await request(app.getHttpServer())
      .post('/v1/auth/refresh')
      .send({
        refreshToken: oldRefreshToken,
      })
      .expect(200);

    expect(res.body).toHaveProperty('accessToken');
    expect(res.body).toHaveProperty('refreshToken');
    expect(res.body.refreshToken).not.toBe(oldRefreshToken);

    const newAccessToken = res.body.accessToken;
    const newRefreshToken = res.body.refreshToken;

    // New access token works
    await request(app.getHttpServer())
      .get('/v1/auth/me')
      .set('Authorization', `Bearer ${newAccessToken}`)
      .expect(200);

    // STOLEN TOKEN REUSE DETECTION TEST:
    await request(app.getHttpServer())
      .post('/v1/auth/refresh')
      .send({
        refreshToken: oldRefreshToken,
      })
      .expect(401);

    const freshLogin = await request(app.getHttpServer())
      .post('/v1/auth/login')
      .send({
        identifier: patientEmail,
        password: newPassword,
      })
      .expect(200);

    accessToken = freshLogin.body.accessToken;
    refreshToken = freshLogin.body.refreshToken;
  });

  // ============================================================================
  // Dual Role Test: Verified Patient uses authorized role-addition workflow
  // ============================================================================
  it('9. Dual Role: Existing active patient adds practitioner role via authorized workflow', async () => {
    // Public unauthenticated registration endpoint must reject existing accounts (409)
    await request(app.getHttpServer())
      .post('/v1/auth/register/practitioner')
      .send({
        email: patientEmail,
        phone: `+92311${testRunId.slice(-7).padStart(7, '0')}`,
        password: newPassword,
        nationality_code: 'PK',
        registrationCountry: 'PK',
        fullName: 'Dr. Ayesha Siddiqui',
        registrationNumber: `PMDC-DUAL-${testRunId}`,
        category: 'general_physician',
      })
      .expect(409);

    const res = await request(app.getHttpServer())
      .post('/v1/auth/roles/practitioner')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        registrationCountry: 'PK',
        fullName: 'Dr. Ayesha Siddiqui',
        registrationNumber: `PMDC-DUAL-${testRunId}`,
        category: 'general_physician',
      })
      .expect(201);

    expect(res.body.userId).toBe(patientUserId);
    expect(res.body.roles).toContain('patient');
    expect(res.body.roles).not.toContain('practitioner');

    // Verify in database: user has both patient and practitioner profiles!
    const userInDb = await prisma.withContext({ isAdmin: true, systemContext: true }, (tx) =>
      tx.user.findUnique({
        where: { id: patientUserId },
        include: { patient: true, practitioner: true },
      }),
    );

    expect(userInDb?.patient).toBeDefined();
    expect(userInDb?.practitioner).toBeDefined();
    expect(userInDb?.practitioner?.registrationNumber).toBe(`PMDC-DUAL-${testRunId}`);
  });

  // ============================================================================
  // API 10: POST /v1/auth/logout
  // ============================================================================
  it('10. POST /v1/auth/logout -> should revoke refresh token', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/auth/logout')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        refreshToken: refreshToken,
      })
      .expect(200);

    expect(res.body.message).toContain('Logged out successfully');

    // Trying to refresh with the logged out token should now fail
    await request(app.getHttpServer())
      .post('/v1/auth/refresh')
      .send({
        refreshToken: refreshToken,
      })
      .expect(401);
  });
});

describe('OTP Console Mode (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const originalConsoleEnabled = process.env.OTP_CONSOLE_ENABLED;
  const originalConsoleUntil = process.env.OTP_CONSOLE_UNTIL;
  const originalSmsProviderUrl = process.env.SMS_PROVIDER_URL;

  const testRunId = `${Date.now().toString().slice(-6)}9`;
  const consolePatientEmail = `console_patient_${testRunId}@test.com`;
  const consolePatientPhone = `+92301${testRunId.padStart(7, '0')}`;
  let createdUserId = '';

  beforeAll(async () => {
    process.env.OTP_CONSOLE_ENABLED = 'true';
    process.env.OTP_CONSOLE_UNTIL = '2099-12-31';
    delete process.env.SMS_PROVIDER_URL;

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureE2ERegistrationClientIps(app);
    app.setGlobalPrefix('v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();

    prisma = app.get<PrismaService>(PrismaService);
  });

  afterAll(async () => {
    try {
      await prisma?.pendingRegistration.deleteMany({
        where: { email: consolePatientEmail },
      });
      if (createdUserId) {
        await prisma?.withContext({ isAdmin: true, systemContext: true }, async (tx) => {
          await tx.patientIdentifier.deleteMany({
            where: { patient: { userId: createdUserId } },
          });
          await tx.patient.deleteMany({ where: { userId: createdUserId } });
        });
        await prisma?.refreshToken.deleteMany({ where: { userId: createdUserId } });
        await prisma?.verificationCode.deleteMany({ where: { userId: createdUserId } });
        await prisma?.user.deleteMany({ where: { id: createdUserId } });
      }
    } catch {
      // best-effort cleanup
    }

    if (originalConsoleEnabled === undefined) delete process.env.OTP_CONSOLE_ENABLED;
    else process.env.OTP_CONSOLE_ENABLED = originalConsoleEnabled;

    if (originalConsoleUntil === undefined) delete process.env.OTP_CONSOLE_UNTIL;
    else process.env.OTP_CONSOLE_UNTIL = originalConsoleUntil;

    if (originalSmsProviderUrl === undefined) delete process.env.SMS_PROVIDER_URL;
    else process.env.SMS_PROVIDER_URL = originalSmsProviderUrl;

    if (app) {
      await app.close();
    }
  });

  it('captures OTP from server console log during patient registration and verifies account without leaking OTP in API responses or DB', async () => {
    const logSpy = jest.spyOn(Logger.prototype, 'log');

    try {
      const registerRes = await request(app.getHttpServer())
        .post('/v1/auth/register/patient')
        .send({
          email: consolePatientEmail,
          phone: consolePatientPhone,
          password: 'StrongPassword123!',
          nationality_code: 'PK',
          givenName: 'Console',
          familyName: 'Tester',
          dob: '1997-04-12',
          gender: 'male',
        })
        .expect(201);

      createdUserId = registerRes.body.userId;

      const logLines = logSpy.mock.calls
        .map((call) => String(call[0]))
        .filter((msg) => msg.includes('purpose=verify_account'));

      const smsLine = logLines.find((msg) => msg.includes('[DEV SMS OTP]'));
      const emailLine = logLines.find((msg) => msg.includes('[DEV EMAIL OTP]'));
      expect(smsLine).toBeDefined();
      expect(emailLine).toBeDefined();
      const smsCode = smsLine!.match(/code=(\d{6})/)?.[1];
      const emailCode = emailLine!.match(/code=(\d{6})/)?.[1];
      expect(smsCode).toBeDefined();
      expect(emailCode).toBeDefined();

      expect(JSON.stringify(registerRes.body)).not.toContain(smsCode);
      expect(JSON.stringify(registerRes.body)).not.toContain(emailCode);

      const pendingRow = await prisma.pendingRegistration.findUnique({
        where: { id: createdUserId },
      });
      expect(pendingRow).toBeDefined();
      expect(pendingRow?.phoneCodeHash).not.toBe(smsCode);
      expect(pendingRow?.emailCodeHash).not.toBe(emailCode);
      expect(JSON.stringify(pendingRow?.payloadJson)).not.toContain(smsCode);
      expect(JSON.stringify(pendingRow?.payloadJson)).not.toContain(emailCode);

      const auditRows = await prisma.withContext({ isAdmin: true, systemContext: true }, (tx) =>
        tx.auditLog.findMany({
          where: { resourceId: createdUserId },
        }),
      );
      for (const row of auditRows) {
        expect(JSON.stringify(row.metadata)).not.toContain(smsCode);
        expect(JSON.stringify(row.metadata)).not.toContain(emailCode);
      }

      const phoneVerifyRes = await request(app.getHttpServer())
        .post('/v1/auth/verify-otp')
        .send({
          userId: createdUserId,
          code: smsCode,
          channel: 'phone',
          purpose: 'verify_account',
        })
        .expect(200);
      expect(phoneVerifyRes.body.unverifiedChannels).toEqual(['email']);
      expect(await prisma.user.findUnique({ where: { id: createdUserId } })).toBeNull();

      const verifyRes = await request(app.getHttpServer())
        .post('/v1/auth/verify-otp')
        .send({
          userId: createdUserId,
          code: emailCode,
          channel: 'email',
          purpose: 'verify_account',
        })
        .expect(200);

      expect(verifyRes.body.message).toContain('verified');
      expect(JSON.stringify(verifyRes.body)).not.toContain(smsCode);
      expect(JSON.stringify(verifyRes.body)).not.toContain(emailCode);
    } finally {
      logSpy.mockRestore();
    }
  });
});
