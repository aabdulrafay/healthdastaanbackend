import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import * as request from 'supertest';
import * as fs from 'fs';
import * as path from 'path';
import * as bcrypt from 'bcrypt';
import {
  AdminRole,
  ApprovalStatus,
  ConsentAccessType,
  ConsentDataType,
  ConsentPurpose,
  Gender,
  MemberStatus,
  OrgStaffRole,
  OrganizationStatus,
  PractitionerCategory,
  UserRole,
  UserStatus,
} from '@prisma/client';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { SYSTEM_ORGANIZATION_ID } from '../src/database/constants';
import { buildOpenApiDocument } from '../src/swagger.config';
import { GlobalExceptionFilter } from '../src/common/filters/global-exception.filter';
import { loginAdminWithMfa } from './helpers/mfa.helper';

jest.setTimeout(180000);

interface RouteSpec {
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  path: string;
}

describe('Zero-Trust Authorization & Contract Parity (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const runId = Date.now().toString().slice(-6);
  const password = 'Password123!';

  let patientAId: string;
  let patientAUserId: string;
  let patientAToken: string;

  let patientBId: string;
  let patientBUserId: string;
  let patientBToken: string;

  let suspendedUserId: string;
  let suspendedToken: string;

  let doctorApprovedId: string;
  let doctorApprovedUserId: string;
  let doctorApprovedToken: string;

  let dualPendingUserId: string;
  let dualPendingToken: string;

  let verifiedOrgId: string;
  let orgStaffUserId: string;
  let orgStaffToken: string;

  let otherOrgId: string;
  let otherOrgStaffUserId: string;
  let otherOrgStaffToken: string;

  let adminUserId: string;
  let adminToken: string;

  let apiClientId: string;
  let apiClientSecret: string;
  let apiClientToken: string;
  let orgApiClientRecordId: string;

  let obsAId: string;
  let condAId: string;
  let contactAId: string;
  let consentDocReadId: string;
  let consentOrgWriteId: string;

  let liveRoutes: RouteSpec[] = [];

  const createdUserIds: string[] = [];
  const createdOrgIds: string[] = [];

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalFilters(new GlobalExceptionFilter());
    await app.init();

    prisma = app.get(PrismaService);

    // Discover all live registered routes via OpenAPI document builder
    const liveDoc = buildOpenApiDocument(app);
    for (const [p, methods] of Object.entries(liveDoc.paths)) {
      for (const m of Object.keys(methods)) {
        const upper = m.toUpperCase();
        if (upper === 'GET' || upper === 'POST' || upper === 'PATCH' || upper === 'DELETE') {
          liveRoutes.push({ method: upper, path: p });
        }
      }
    }

    const pwHash = await bcrypt.hash(password, 10);

    // 1. Patient A & Patient B (under admin/system context for RLS)
    const { uPatA, uPatB, uSusp } = await prisma.withContext(
      { isAdmin: true, systemContext: true, identityCorrection: true },
      async (tx) => {
        const a = await tx.user.create({
          data: {
            email: `zt.pata.${runId}@test.local`,
            phone: `+9230011${runId}`,
            passwordHash: pwHash,
            role: UserRole.patient,
            status: UserStatus.active,
            nationalityCode: 'PK',
            emailVerifiedAt: new Date(),
            phoneVerifiedAt: new Date(),
            patient: {
              create: {
                givenName: 'Zero',
                familyName: 'PatientA',
                gender: Gender.female,
                dob: new Date('1994-03-10'),
                identifiers: {
                  create: [
                    {
                      idType: 'cnic',
                      system: 'PK-CNIC',
                      value: `42101-${runId.padStart(7, '1')}-3`,
                      verifiedStatus: 'verified',
                      verifiedAt: new Date(),
                    },
                  ],
                },
              },
            },
          },
          include: { patient: true },
        });
        const b = await tx.user.create({
          data: {
            email: `zt.patb.${runId}@test.local`,
            phone: `+9230012${runId}`,
            passwordHash: pwHash,
            role: UserRole.patient,
            status: UserStatus.active,
            nationalityCode: 'PK',
            emailVerifiedAt: new Date(),
            phoneVerifiedAt: new Date(),
            patient: {
              create: {
                givenName: 'Zero',
                familyName: 'PatientB',
                gender: Gender.male,
                dob: new Date('1991-07-22'),
                identifiers: {
                  create: [
                    {
                      idType: 'cnic',
                      system: 'PK-CNIC',
                      value: `42102-${runId.padStart(7, '2')}-5`,
                      verifiedStatus: 'verified',
                      verifiedAt: new Date(),
                    },
                  ],
                },
              },
            },
          },
          include: { patient: true },
        });
        const s = await tx.user.create({
          data: {
            email: `zt.susp.${runId}@test.local`,
            phone: `+9230013${runId}`,
            passwordHash: pwHash,
            role: UserRole.patient,
            status: UserStatus.active,
            nationalityCode: 'PK',
            patient: {
              create: {
                givenName: 'Suspended',
                familyName: 'User',
                gender: Gender.male,
              },
            },
          },
        });
        return { uPatA: a, uPatB: b, uSusp: s };
      },
    );

    patientAUserId = uPatA.id;
    patientAId = uPatA.patient!.id;
    createdUserIds.push(patientAUserId);

    patientBUserId = uPatB.id;
    patientBId = uPatB.patient!.id;
    createdUserIds.push(patientBUserId);

    suspendedUserId = uSusp.id;
    createdUserIds.push(suspendedUserId);

    // 3. Approved Doctor
    const uDoc = await prisma.user.create({
      data: {
        email: `zt.doc.${runId}@test.local`,
        phone: `+9230014${runId}`,
        passwordHash: pwHash,
        role: UserRole.practitioner,
        status: UserStatus.active,
        nationalityCode: 'PK',
        emailVerifiedAt: new Date(),
        phoneVerifiedAt: new Date(),
        practitioner: {
          create: {
            givenName: 'Tariq',
            familyName: 'Approved',
            registrationNumber: `${runId}-ZT`,
            registrationAuthority: 'PMDC',
            category: PractitionerCategory.general_physician,
            qualification: 'MBBS',
            verificationStatus: ApprovalStatus.approved,
            verifiedAt: new Date(),
          },
        },
      },
      include: { practitioner: true },
    });
    doctorApprovedUserId = uDoc.id;
    doctorApprovedId = uDoc.practitioner!.id;
    createdUserIds.push(doctorApprovedUserId);

    // 4. Dual-role patient with pending practitioner application
    const uDual = await prisma.withContext({ isAdmin: true, systemContext: true }, (tx) =>
      tx.user.create({
        data: {
          email: `zt.dual.${runId}@test.local`,
          phone: `+9230015${runId}`,
          passwordHash: pwHash,
          role: UserRole.patient,
          status: UserStatus.active,
          nationalityCode: 'PK',
          emailVerifiedAt: new Date(),
          phoneVerifiedAt: new Date(),
          patient: {
            create: {
              givenName: 'Dual',
              familyName: 'PendingDoc',
              gender: Gender.female,
              dob: new Date('1992-11-18'),
              identifiers: {
                create: [
                  {
                    idType: 'cnic',
                    system: 'PK-CNIC',
                    value: `42103-${runId.padStart(7, '3')}-7`,
                    verifiedStatus: 'verified',
                    verifiedAt: new Date(),
                  },
                ],
              },
            },
          },
          practitioner: {
            create: {
              givenName: 'Dual',
              familyName: 'PendingDoc',
              registrationNumber: `${runId}-ZP`,
              registrationAuthority: 'PMDC',
              category: PractitionerCategory.general_physician,
              verificationStatus: ApprovalStatus.pending,
            },
          },
        },
      }),
    );
    dualPendingUserId = uDual.id;
    createdUserIds.push(dualPendingUserId);

    // 5. Two verified organizations + org_staff users
    const org1 = await prisma.organization.create({
      data: {
        name: `ZT Verified Clinic ${runId}`,
        typeCode: 'clinic',
        status: OrganizationStatus.verified,
        country: 'PK',
        address: '100 Synthetic Street, Islamabad',
        contactEmail: `zt.clinic1.${runId}@test.local`,
        contactPhone: `+923101${runId}`,
      },
    });
    verifiedOrgId = org1.id;
    createdOrgIds.push(verifiedOrgId);

    await prisma.practitionerRole.create({
      data: {
        practitionerId: doctorApprovedId,
        organizationId: verifiedOrgId,
        specialtyCode: PractitionerCategory.general_physician,
        languages: ['English', 'Urdu'],
        feeAmount: 1000,
        feeCurrency: 'PKR',
      },
    });
    await prisma.practitionerCredential.create({
      data: {
        practitionerId: doctorApprovedId,
        docType: 'pmdc_license',
        fileKey: `private/credentials/zt-doctor-${runId}.pdf`,
        fileName: 'synthetic-pmdc-license.pdf',
        contentType: 'application/pdf',
        sizeBytes: 512,
        status: ApprovalStatus.approved,
      },
    });

    const org2 = await prisma.organization.create({
      data: {
        name: `ZT Other Clinic ${runId}`,
        typeCode: 'clinic',
        status: OrganizationStatus.verified,
        country: 'PK',
        address: '200 Synthetic Street, Islamabad',
        contactEmail: `zt.clinic2.${runId}@test.local`,
        contactPhone: `+923102${runId}`,
      },
    });
    otherOrgId = org2.id;
    createdOrgIds.push(otherOrgId);

    const uStaff1 = await prisma.user.create({
      data: {
        email: `zt.staff1.${runId}@test.local`,
        phone: `+9230016${runId}`,
        passwordHash: pwHash,
        role: UserRole.org_staff,
        status: UserStatus.active,
        nationalityCode: 'PK',
        organizationMembers: {
          create: {
            organizationId: verifiedOrgId,
            staffRole: OrgStaffRole.owner,
            status: MemberStatus.active,
          },
        },
      },
    });
    orgStaffUserId = uStaff1.id;
    createdUserIds.push(orgStaffUserId);

    const uStaff2 = await prisma.user.create({
      data: {
        email: `zt.staff2.${runId}@test.local`,
        phone: `+9230017${runId}`,
        passwordHash: pwHash,
        role: UserRole.org_staff,
        status: UserStatus.active,
        nationalityCode: 'PK',
        organizationMembers: {
          create: {
            organizationId: otherOrgId,
            staffRole: OrgStaffRole.owner,
            status: MemberStatus.active,
          },
        },
      },
    });
    otherOrgStaffUserId = uStaff2.id;
    createdUserIds.push(otherOrgStaffUserId);

    // 6. Admin user
    const uAdmin = await prisma.user.create({
      data: {
        email: `zt.admin.${runId}@test.local`,
        phone: `+9230018${runId}`,
        passwordHash: pwHash,
        role: UserRole.admin,
        status: UserStatus.active,
        nationalityCode: 'PK',
        adminProfile: {
          create: {
            isSuperAdmin: true,
            roles: [AdminRole.super_admin, AdminRole.api_control_admin],
          },
        },
      },
    });
    adminUserId = uAdmin.id;
    createdUserIds.push(adminUserId);

    // 7. API Client for verifiedOrgId
    apiClientId = `zt_client_${runId}`;
    apiClientSecret = `zt_secret_${runId}_XYZ!`;
    const secretHash = await bcrypt.hash(apiClientSecret, 10);
    const createdApiClient = await prisma.apiClient.create({
      data: {
        organizationId: verifiedOrgId,
        name: `ZT Client ${runId}`,
        clientId: apiClientId,
        secretHash,
        scopes: ['fhir:write'],
        status: 'active',
      },
    });
    orgApiClientRecordId = createdApiClient.id;

    // 8. Log in all actors
    const login = async (email: string) => {
      const res = await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ identifier: email, password })
        .expect(200);
      return res.body.accessToken ?? res.body.data?.accessToken;
    };

    patientAToken = await login(`zt.pata.${runId}@test.local`);
    patientBToken = await login(`zt.patb.${runId}@test.local`);
    suspendedToken = await login(`zt.susp.${runId}@test.local`);
    doctorApprovedToken = await login(`zt.doc.${runId}@test.local`);
    dualPendingToken = await login(`zt.dual.${runId}@test.local`);
    orgStaffToken = await login(`zt.staff1.${runId}@test.local`);
    otherOrgStaffToken = await login(`zt.staff2.${runId}@test.local`);
    adminToken = (
      await loginAdminWithMfa(app, `zt.admin.${runId}@test.local`, password, { prisma })
    ).accessToken;

    // Suspend suspendedUser AFTER issuing token so we verify live JwtStrategy check
    await prisma.user.update({
      where: { id: suspendedUserId },
      data: { status: UserStatus.suspended, blockedReason: 'ZT eligibility check' },
    });

    const clientTokenRes = await request(app.getHttpServer())
      .post('/v1/auth/client-credentials')
      .send({ clientId: apiClientId, clientSecret: apiClientSecret })
      .expect(200);
    apiClientToken = clientTokenRes.body.data?.access_token ?? clientTokenRes.body.access_token;

    // Ensure system organization exists for self-reported PHR observations
    await prisma.withContext(
      { isAdmin: true, systemContext: true, identityCorrection: true },
      async (tx) => {
        await tx.organization.upsert({
          where: { id: SYSTEM_ORGANIZATION_ID },
          update: {
            name: 'HealthDastaan Patient Self-Reported',
            typeCode: 'system',
            isSystem: true,
            status: OrganizationStatus.verified,
            country: 'PK',
          },
          create: {
            id: SYSTEM_ORGANIZATION_ID,
            name: 'HealthDastaan Patient Self-Reported',
            typeCode: 'system',
            isSystem: true,
            status: OrganizationStatus.verified,
            country: 'PK',
          },
        });
      },
    );

    // 9. Seed Patient A clinical records + emergency contact + consents
    const obsRes = await request(app.getHttpServer())
      .post('/v1/phr/observations')
      .set('Authorization', `Bearer ${patientAToken}`)
      .send({
        category: 'vital-signs',
        code: '8867-4',
        codeDisplay: 'Heart rate',
        valueNumeric: 75,
        unit: 'bpm',
      })
      .expect(201);
    obsAId = obsRes.body.data.id;

    const condRes = await request(app.getHttpServer())
      .post('/v1/phr/conditions')
      .set('Authorization', `Bearer ${patientAToken}`)
      .send({
        code: 'E11.9',
        codeDisplay: 'Type 2 diabetes mellitus',
        clinicalStatus: 'active',
      })
      .expect(201);
    condAId = condRes.body.data.id;

    const contactRes = await request(app.getHttpServer())
      .post('/v1/phr/me/contacts')
      .set('Authorization', `Bearer ${patientAToken}`)
      .send({
        name: 'ICE Contact',
        relationship: 'spouse',
        phone: '+923009998877',
      })
      .expect(201);
    contactAId = contactRes.body.data.id;

    const futureDate = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();

    const docConsentRes = await request(app.getHttpServer())
      .post('/v1/consents')
      .set('Authorization', `Bearer ${patientAToken}`)
      .send({
        granteeType: 'practitioner',
        granteeId: doctorApprovedId,
        dataType: ConsentDataType.vitals,
        accessType: ConsentAccessType.read,
        purpose: ConsentPurpose.treatment,
        periodEnd: futureDate,
      })
      .expect(201);
    consentDocReadId = docConsentRes.body.data.id;

    const orgConsentRes = await request(app.getHttpServer())
      .post('/v1/consents')
      .set('Authorization', `Bearer ${patientAToken}`)
      .send({
        granteeType: 'organization',
        granteeId: verifiedOrgId,
        dataType: ConsentDataType.labs,
        accessType: ConsentAccessType.write,
        purpose: ConsentPurpose.treatment,
        periodEnd: futureDate,
      })
      .expect(201);
    consentOrgWriteId = orgConsentRes.body.data.id;
  }, 90000);

  afterAll(async () => {
    try {
      const patIds = [patientAId, patientBId].filter(Boolean);
      await prisma.withContext(
        { isAdmin: true, systemContext: true, identityCorrection: true },
        async (tx) => {
          if (patIds.length > 0) {
            await tx.fhirSyncOutbox.deleteMany({ where: { patientId: { in: patIds } } });
            await tx.patientContact.deleteMany({ where: { patientId: { in: patIds } } });
            await tx.observation.deleteMany({ where: { patientId: { in: patIds } } });
            await tx.condition.deleteMany({ where: { patientId: { in: patIds } } });
            await tx.consent.deleteMany({ where: { patientId: { in: patIds } } });
            await tx.patientIdentifier.deleteMany({ where: { patientId: { in: patIds } } });
          }
          if (createdOrgIds.length > 0) {
            await tx.apiClient.deleteMany({ where: { organizationId: { in: createdOrgIds } } });
            await tx.organizationMember.deleteMany({
              where: { organizationId: { in: createdOrgIds } },
            });
            await tx.practitionerRole.deleteMany({
              where: { practitionerId: doctorApprovedId },
            });
            await tx.practitionerCredential.deleteMany({
              where: { practitionerId: doctorApprovedId },
            });
            await tx.organization.deleteMany({ where: { id: { in: createdOrgIds } } });
          }
          if (createdUserIds.length > 0) {
            await tx.refreshToken.deleteMany({ where: { userId: { in: createdUserIds } } });
            await tx.adminProfile.deleteMany({ where: { userId: { in: createdUserIds } } });
            await tx.practitioner.deleteMany({ where: { userId: { in: createdUserIds } } });
            await tx.patient.deleteMany({ where: { userId: { in: createdUserIds } } });
          }
        },
      );
    } catch (err) {
      console.warn('zero-trust cleanup warning:', err);
    }
    await app.close();
  }, 45000);

  describe('1. Contract Parity: Live Routes vs openapi.json vs API_CATALOGUE.md', () => {
    it('live registered NestJS routes match docs/03-api/openapi.json with zero drift', () => {
      const openapiPath = path.resolve(__dirname, '../docs/03-api/openapi.json');
      const spec = JSON.parse(fs.readFileSync(openapiPath, 'utf8'));

      const openapiSet = new Set<string>();
      for (const [p, methods] of Object.entries<Record<string, unknown>>(spec.paths)) {
        for (const m of Object.keys(methods)) {
          openapiSet.add(`${m.toUpperCase()} ${p}`);
        }
      }

      const liveSet = new Set(liveRoutes.map((r) => `${r.method} ${r.path}`));
      const undocumentedInOpenApi = [...liveSet].filter((r) => !openapiSet.has(r));
      const staleInOpenApi = [...openapiSet].filter((r) => !liveSet.has(r));

      expect(undocumentedInOpenApi).toEqual([]);
      expect(staleInOpenApi).toEqual([]);
    });

    it('every live route path is documented in docs/03-api/API_CATALOGUE.md', () => {
      const catPath = path.resolve(__dirname, '../docs/03-api/API_CATALOGUE.md');
      const catalogueText = fs.readFileSync(catPath, 'utf8');

      // Expand grouped notations in API_CATALOGUE.md like /{observations|conditions|...}
      const normalizedPaths = new Set<string>();
      const pathMatches = catalogueText.match(/\/v1\/[A-Za-z0-9_/:${}|-]+/g) || [];
      for (const raw of pathMatches) {
        if (raw.includes('{') && raw.includes('|')) {
          const m = raw.match(/^(.*)\{([^}]+)\}(.*)$/);
          if (m) {
            for (const opt of m[2].split(/\\?\|/)) {
              normalizedPaths.add(`${m[1]}${opt}${m[3]}`.replace(/:([A-Za-z0-9_]+)/g, '{$1}'));
            }
            continue;
          }
        }
        normalizedPaths.add(raw.replace(/:([A-Za-z0-9_]+)/g, '{$1}'));
      }

      const missingFromCatalogue = [...new Set(liveRoutes.map((r) => r.path))].filter((p) => {
        if (normalizedPaths.has(p)) return false;
        if (
          p === '/v1/directory/practitioners/{id}' &&
          normalizedPaths.has('/v1/directory/practitioners')
        ) {
          return false;
        }
        if (p === '/v1/phr/me/contacts/{id}' && normalizedPaths.has('/v1/phr/me/contacts')) {
          return false;
        }
        if (
          p.startsWith('/v1/shared/patients/{patientId}/') &&
          normalizedPaths.has('/v1/shared/patients/{patientId}/summary')
        ) {
          const suffix = p.replace('/v1/shared/patients/{patientId}/', '');
          if (catalogueText.includes(suffix)) return false;
        }
        return true;
      });

      expect(missingFromCatalogue).toEqual([]);
    });
  });

  describe('2. Unauthenticated (401) & Current Account Eligibility', () => {
    const guardedSamples: RouteSpec[] = [
      { method: 'GET', path: '/v1/auth/me' },
      { method: 'POST', path: '/v1/me/identity/reveal' },
      { method: 'POST', path: '/v1/auth/switch-role' },
      { method: 'POST', path: '/v1/auth/roles/practitioner' },
      { method: 'GET', path: '/v1/phr/me' },
      { method: 'GET', path: '/v1/phr/me/contacts' },
      { method: 'GET', path: '/v1/phr/observations' },
      { method: 'GET', path: '/v1/consents/me' },
      { method: 'GET', path: '/v1/consents/received' },
      { method: 'GET', path: '/v1/access-log/me' },
      { method: 'GET', path: '/v1/shared/patients' },
      { method: 'GET', path: '/v1/practitioners/me' },
      { method: 'GET', path: '/v1/fhir/health' },
      { method: 'GET', path: '/v1/fhir/me/$everything' },
      { method: 'GET', path: '/v1/admin/users' },
      { method: 'GET', path: '/v1/admin/practitioners' },
      { method: 'GET', path: '/v1/identity/review-tasks' },
      { method: 'GET', path: '/v1/organizations/me/api-clients' },
      {
        method: 'PATCH',
        path: '/v1/admin/reference/practitioner-categories/clinical_psychologist/capabilities',
      },
      {
        method: 'POST',
        path: '/v1/admin/practitioners/00000000-0000-4000-8000-000000000009/pmdc-register-check',
      },
      { method: 'GET', path: '/v1/phr/record-correction-requests' },
      {
        method: 'POST',
        path: '/v1/phr/records/observation/00000000-0000-4000-8000-000000000009/correction-requests',
      },
      {
        method: 'PATCH',
        path: '/v1/phr/record-correction-requests/00000000-0000-4000-8000-000000000009',
      },
      { method: 'POST', path: '/v1/me/profile-change-requests' },
      { method: 'GET', path: '/v1/me/profile-change-requests' },
      {
        method: 'PATCH',
        path: '/v1/me/profile-change-requests/00000000-0000-4000-8000-000000000009/cancel',
      },
      { method: 'GET', path: '/v1/admin/profile-change-requests' },
      {
        method: 'PATCH',
        path: '/v1/admin/profile-change-requests/00000000-0000-4000-8000-000000000009/approve',
      },
      {
        method: 'PATCH',
        path: '/v1/admin/profile-change-requests/00000000-0000-4000-8000-000000000009/reject',
      },
    ];

    it.each(guardedSamples)('rejects unauthenticated $method $path with 401', async (route) => {
      const res = await (request(app.getHttpServer()) as any)[route.method.toLowerCase()](
        route.path,
      );
      expect(res.status).toBe(401);
    });

    it('rejects suspended account JWT with 401 across endpoints', async () => {
      await request(app.getHttpServer())
        .get('/v1/phr/me')
        .set('Authorization', `Bearer ${suspendedToken}`)
        .expect(401);

      await request(app.getHttpServer())
        .get('/v1/consents/me')
        .set('Authorization', `Bearer ${suspendedToken}`)
        .expect(401);
    });

    it('blocks dual-role user with pending practitioner from switching to practitioner role (403 PRACTITIONER_NOT_APPROVED)', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/auth/switch-role')
        .set('Authorization', `Bearer ${dualPendingToken}`)
        .send({ targetRole: 'practitioner' })
        .expect(403);

      expect(res.body.errorCode).toBe('PRACTITIONER_NOT_APPROVED');
    });

    it('allows public liveness GET /v1/health, readiness GET /v1/health/ready, and public practitioner directory', async () => {
      const liveRes = await request(app.getHttpServer()).get('/v1/health').expect(200);
      expect(liveRes.body.data?.db ?? liveRes.body.db).toBe('ok');

      const readyRes = await request(app.getHttpServer()).get('/v1/health/ready');
      expect([200, 503]).toContain(readyRes.status);

      await request(app.getHttpServer()).get('/v1/directory/practitioners').expect(200);
    });

    it.each([
      '/v1/reference/practitioner-categories',
      '/v1/reference/qualifications',
      '/v1/reference/specializations',
    ])('serves public cached reference list GET %s without authentication', async (path) => {
      const res = await request(app.getHttpServer()).get(path).expect(200);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.headers['cache-control']).toContain('public');
    });
  });

  describe('3. Role-Based Access Control (403)', () => {
    it('blocks non-patient roles from patient-only PHR, Consent, AccessLog, and FHIR /me routes', async () => {
      const nonPatients = [doctorApprovedToken, orgStaffToken, adminToken, apiClientToken];
      const patientRoutes: RouteSpec[] = [
        { method: 'GET', path: '/v1/phr/me' },
        { method: 'GET', path: '/v1/phr/me/contacts' },
        { method: 'GET', path: '/v1/consents/me' },
        { method: 'GET', path: '/v1/access-log/me' },
        { method: 'GET', path: '/v1/fhir/me/$everything' },
      ];

      for (const token of nonPatients) {
        for (const r of patientRoutes) {
          const res = await (request(app.getHttpServer()) as any)
            [r.method.toLowerCase()](r.path)
            .set('Authorization', `Bearer ${token}`);
          expect(res.status).toBe(403);
        }
      }
    });

    it('blocks patient role from clinician/org/admin/identity routes with 403', async () => {
      const clinicianAndAdminRoutes: RouteSpec[] = [
        { method: 'POST', path: '/v1/phr/encounters' },
        { method: 'POST', path: '/v1/phr/medication-requests' },
        { method: 'GET', path: '/v1/consents/received' },
        { method: 'GET', path: '/v1/shared/patients' },
        { method: 'GET', path: `/v1/shared/patients/${patientAId}/summary` },
        { method: 'GET', path: `/v1/fhir/patients/${patientAId}/$everything` },
        { method: 'GET', path: '/v1/practitioners/me' },
        { method: 'GET', path: '/v1/organizations/me/api-clients' },
        { method: 'GET', path: '/v1/fhir/health' },
        { method: 'GET', path: '/v1/admin/users' },
        { method: 'GET', path: '/v1/admin/practitioners' },
        { method: 'GET', path: '/v1/identity/review-tasks' },
      ];

      for (const r of clinicianAndAdminRoutes) {
        const res = await (request(app.getHttpServer()) as any)
          [r.method.toLowerCase()](r.path)
          .set('Authorization', `Bearer ${patientAToken}`);
        expect(res.status).toBe(403);
      }
    });
  });

  describe('4. Ownership, Cross-Tenant & Organization Isolation', () => {
    it('prevents Patient B from accessing or mutating Patient A PHR, contacts, FHIR resource, or consents', async () => {
      const obsRes = await request(app.getHttpServer())
        .get(`/v1/phr/observations/${obsAId}`)
        .set('Authorization', `Bearer ${patientBToken}`);
      expect([403, 404]).toContain(obsRes.status);

      await request(app.getHttpServer())
        .patch(`/v1/phr/me/contacts/${contactAId}`)
        .set('Authorization', `Bearer ${patientBToken}`)
        .send({ name: 'Hijack' })
        .expect(404);

      await request(app.getHttpServer())
        .delete(`/v1/phr/me/contacts/${contactAId}`)
        .set('Authorization', `Bearer ${patientBToken}`)
        .expect(404);

      await request(app.getHttpServer())
        .post(`/v1/consents/${consentDocReadId}/withdraw`)
        .set('Authorization', `Bearer ${patientBToken}`)
        .expect(403);

      await request(app.getHttpServer())
        .get(`/v1/fhir/Observation/${obsAId}`)
        .set('Authorization', `Bearer ${patientBToken}`)
        .expect(403);
    });

    it('isolates organizations from each other API clients and consents', async () => {
      // Other org cannot revoke verifiedOrg's API client
      await request(app.getHttpServer())
        .delete(`/v1/organizations/me/api-clients/${orgApiClientRecordId}`)
        .set('Authorization', `Bearer ${otherOrgStaffToken}`)
        .expect(403);

      // Other org cannot submit clinical data under verifiedOrg's write consent
      await request(app.getHttpServer())
        .post(`/v1/shared/patients/${patientAId}/observations`)
        .set('Authorization', `Bearer ${otherOrgStaffToken}`)
        .send({
          organizationId: verifiedOrgId,
          category: 'laboratory',
          code: '718-7',
          valueNumeric: 13.5,
          unit: 'g/dL',
        })
        .expect(403);
    });
  });

  describe('5. Manipulated Identifiers & Payload Tampering', () => {
    it('rejects malformed UUIDs, unsupported FHIR resource types, and credential-locked practitioner edits', async () => {
      await request(app.getHttpServer())
        .get('/v1/shared/patients/not-a-uuid/summary')
        .set('Authorization', `Bearer ${doctorApprovedToken}`)
        .expect(400);

      await request(app.getHttpServer())
        .get(`/v1/fhir/Procedure/${obsAId}`)
        .set('Authorization', `Bearer ${patientAToken}`)
        .expect(404);

      const lockedRes = await request(app.getHttpServer())
        .patch('/v1/practitioners/me')
        .set('Authorization', `Bearer ${doctorApprovedToken}`)
        .send({ registrationNumber: 'PMDC-SPOOFED-999' })
        .expect(409);
      expect(lockedRes.body?.errorCode).toBe('FIELD_LOCKED');
    });
  });

  describe('6. Consent Scope Enforcement (Consent-Gated Endpoints Only)', () => {
    it('enforces read dataType scope on /v1/shared/* and /v1/fhir/*', async () => {
      // Doctor has READ vitals ONLY on Patient A
      const obsRes = await request(app.getHttpServer())
        .get(`/v1/shared/patients/${patientAId}/observations`)
        .set('Authorization', `Bearer ${doctorApprovedToken}`)
        .expect(200);
      expect(obsRes.body.data.length).toBeGreaterThanOrEqual(1);

      await request(app.getHttpServer())
        .get(`/v1/shared/patients/${patientAId}/conditions`)
        .set('Authorization', `Bearer ${doctorApprovedToken}`)
        .expect(403);

      await request(app.getHttpServer())
        .post(`/v1/shared/patients/${patientAId}/observations`)
        .set('Authorization', `Bearer ${doctorApprovedToken}`)
        .send({
          category: 'vital-signs',
          code: '8867-4',
          valueNumeric: 80,
          unit: 'bpm',
        })
        .expect(403);

      await request(app.getHttpServer())
        .get(`/v1/fhir/Observation/${obsAId}`)
        .set('Authorization', `Bearer ${doctorApprovedToken}`)
        .expect(200);

      await request(app.getHttpServer())
        .get(`/v1/fhir/Condition/${condAId}`)
        .set('Authorization', `Bearer ${doctorApprovedToken}`)
        .expect(403);

      const bundleRes = await request(app.getHttpServer())
        .get(`/v1/fhir/patients/${patientAId}/$everything`)
        .set('Authorization', `Bearer ${doctorApprovedToken}`)
        .expect(200);
      const resourceTypes = bundleRes.body.entry.map((e: any) => e.resource.resourceType);
      expect(resourceTypes).toContain('Observation');
      expect(resourceTypes).not.toContain('Condition');
    });

    it('enforces write-only consent isolation on /v1/shared/* and /v1/fhir/*', async () => {
      // VerifiedOrg has WRITE labs ONLY on Patient A -> cannot read summary or FHIR
      await request(app.getHttpServer())
        .get(`/v1/shared/patients/${patientAId}/summary`)
        .set('Authorization', `Bearer ${orgStaffToken}`)
        .expect(403);

      await request(app.getHttpServer())
        .get(`/v1/fhir/patients/${patientAId}/$everything`)
        .set('Authorization', `Bearer ${orgStaffToken}`)
        .expect(403);

      // Cannot write unconsented dataType (conditions)
      await request(app.getHttpServer())
        .post(`/v1/shared/patients/${patientAId}/conditions`)
        .set('Authorization', `Bearer ${orgStaffToken}`)
        .send({ code: 'J06.9', codeDisplay: 'Acute URI' })
        .expect(403);

      // Can write consented dataType (labs) and forged organizationId is ignored
      const writeRes = await request(app.getHttpServer())
        .post(`/v1/shared/patients/${patientAId}/observations`)
        .set('Authorization', `Bearer ${orgStaffToken}`)
        .send({
          organizationId: otherOrgId,
          category: 'laboratory',
          code: '718-7',
          valueNumeric: 14.1,
          unit: 'g/dL',
        })
        .expect(201);
      expect(writeRes.body.data.id).toBeDefined();
      expect(writeRes.body.data.status).toBe('final');
    });
  });
});
